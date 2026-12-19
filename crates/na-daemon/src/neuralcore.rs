//! Optional connection to the user's NeuralCore (docs/notes/neuralcore.md).
//!
//! NeuralAgent works fully without it. Only when a Core URL and an app token are configured does
//! the daemon advertise the feature "neuralcore" and answer `Request::CoreQuery`; otherwise nothing
//! about it is visible anywhere. Configuration, in this order:
//! - environment `NEURALCORE_URL` plus `NEURALCORE_TOKEN` (or `NEURALCORE_TOKEN_FILE`),
//! - `neuralcore.json` in the data folder: `{ "url": "https://…", "token": "…" }` (owner-only file).
//!
//! `http` is accepted only for this computer or your own network; elsewhere `https` is required.
//! The token is never put in the shared state, a log or an error message.

use std::path::Path;
use std::time::Duration;

use na_protocol::{CoreOp, ErrorCode};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::core::err;

#[derive(Clone, Deserialize)]
pub struct Config {
    url: String,
    token: String,
}

impl Config {
    /// The configuration, or `None` when no usable Core is set up.
    pub fn load(root: &Path) -> Option<Config> {
        Self::from_env(|k| std::env::var(k).ok(), root)
    }

    fn from_env(var: impl Fn(&str) -> Option<String>, root: &Path) -> Option<Config> {
        let clean = |s: String| Some(s.trim().to_string()).filter(|s| !s.is_empty());
        let token = var("NEURALCORE_TOKEN")
            .and_then(clean)
            .or_else(|| var("NEURALCORE_TOKEN_FILE").and_then(|f| std::fs::read_to_string(f).ok()).and_then(clean));
        let cfg = match (var("NEURALCORE_URL").and_then(clean), token) {
            (Some(url), Some(token)) => Config { url, token },
            _ => serde_json::from_str(&std::fs::read_to_string(root.join("neuralcore.json")).ok()?).ok()?,
        };
        cfg.valid()
    }

    /// Plain http only inside your own network (this computer, home LAN, VPN); anything on the
    /// internet needs https so the token does not travel in the clear.
    fn valid(mut self) -> Option<Config> {
        self.url = self.url.trim().trim_end_matches('/').to_string();
        self.token = self.token.trim().to_string();
        let u = url::Url::parse(&self.url).ok()?;
        let ok = match u.scheme() {
            "https" => true,
            "http" => match u.host()? {
                url::Host::Ipv4(ip) => {
                    ip.is_loopback()
                        || ip.is_private()
                        || ip.is_link_local()
                        || (ip.octets()[0] == 100 && (64..128).contains(&ip.octets()[1]))
                }
                url::Host::Ipv6(ip) => ip.is_loopback(),
                url::Host::Domain(d) => {
                    let d = d.to_ascii_lowercase();
                    !d.contains('.') || [".local", ".lan", ".internal", ".home.arpa"].iter().any(|x| d.ends_with(x))
                }
            },
            _ => false,
        };
        (ok && !self.token.is_empty()).then_some(self)
    }

    /// Ask the Core one thing. Errors are short sentences without the token.
    pub async fn query(&self, op: CoreOp) -> Result<Value, na_protocol::ApiError> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .build()
            .map_err(|_| err(ErrorCode::Internal, "could not start the request"))?;
        let u = |p: &str| format!("{}{p}", self.url);
        let req = match op {
            CoreOp::Search { query, sources, limit } => {
                let mut body = json!({ "query": query, "budget": limit.unwrap_or(8).clamp(1, 30) });
                if let Some(s) = sources.filter(|s| !s.is_empty()) {
                    body["filter"] = json!({ "quelle": s });
                }
                http.post(u("/v1/search")).json(&body)
            }
            CoreOp::Get { refs } => http.post(u("/v1/get")).json(&json!({ "refs": refs })),
            CoreOp::MailSearch { query, limit } => {
                http.get(u("/v1/mail/suche")).query(&[("q", query), ("limit", limit.unwrap_or(10).clamp(1, 50).to_string())])
            }
            CoreOp::MailGet { id } => {
                let enc: String = url::form_urlencoded::byte_serialize(id.as_bytes()).collect();
                http.get(u(&format!("/v1/mail/{enc}")))
            }
        };
        let res = req.bearer_auth(&self.token).send().await.map_err(|_| err(ErrorCode::Unavailable, "NeuralCore does not answer"))?;
        let status = res.status();
        let body: Value = res.json().await.unwrap_or(Value::Null);
        if status.is_success() {
            return Ok(body);
        }
        let said = body["fehler"].as_str().map(|s| s.chars().take(300).collect::<String>());
        Err(match status.as_u16() {
            401 => err(ErrorCode::Forbidden, "NeuralCore does not accept the token"),
            403 => err(ErrorCode::Forbidden, said.unwrap_or_else(|| "NeuralCore does not allow this".into())),
            404 => err(ErrorCode::NotFound, said.unwrap_or_else(|| "NeuralCore has nothing for this".into())),
            _ => err(ErrorCode::Unavailable, said.unwrap_or_else(|| format!("NeuralCore answered {}", status.as_u16()))),
        })
    }
}

/// The daemon's feature list: the fixed one plus "neuralcore" when a Core is configured.
pub fn features(root: &Path) -> Vec<String> {
    let mut f = na_protocol::daemon_features();
    if Config::load(root).is_some() {
        f.push("neuralcore".into());
    }
    f
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        Router,
        extract::Query,
        http::HeaderMap,
        routing::{get, post},
    };
    use std::collections::HashMap;

    struct Dir(std::path::PathBuf);
    impl Dir {
        fn new() -> Dir {
            let p = std::env::temp_dir().join(format!("na-core-test-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&p).unwrap();
            Dir(p)
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn no_env(_: &str) -> Option<String> {
        None
    }

    #[test]
    fn not_configured_means_off() {
        let dir = Dir::new();
        assert!(Config::from_env(no_env, &dir.0).is_none());
        assert!(features(&dir.0).iter().all(|f| f != "neuralcore"));
    }

    #[test]
    fn config_from_env_or_file_and_https_only() {
        let dir = Dir::new();
        let env = |k: &str| match k {
            "NEURALCORE_URL" => Some("https://core.example.org/".to_string()),
            "NEURALCORE_TOKEN" => Some(" tok ".to_string()),
            _ => None,
        };
        let c = Config::from_env(env, &dir.0).unwrap();
        assert_eq!((c.url.as_str(), c.token.as_str()), ("https://core.example.org", "tok"));
        std::fs::write(dir.0.join("neuralcore.json"), r#"{"url":"http://core.example.org","token":"t"}"#).unwrap();
        assert!(Config::from_env(no_env, &dir.0).is_none(), "plain http to a public host is refused");
        std::fs::write(dir.0.join("neuralcore.json"), r#"{"url":"http://192.168.1.10:18080","token":"t"}"#).unwrap();
        assert!(Config::from_env(no_env, &dir.0).is_some(), "home network is fine");
        std::fs::write(dir.0.join("neuralcore.json"), r#"{"url":"http://127.0.0.1:1","token":"t"}"#).unwrap();
        assert!(Config::from_env(no_env, &dir.0).is_some());
    }

    #[tokio::test]
    async fn queries_a_fake_core() {
        async fn search(h: HeaderMap, axum::Json(b): axum::Json<Value>) -> axum::Json<Value> {
            assert_eq!(h["authorization"], "Bearer tok");
            axum::Json(json!({ "treffer": [{ "ref": "brain:a.md", "titel": b["query"] }] }))
        }
        async fn mail(Query(q): Query<HashMap<String, String>>) -> axum::Json<Value> {
            axum::Json(json!({ "mails": [{ "id": "m1", "betreff": q["q"] }] }))
        }
        let app = Router::new().route("/v1/search", post(search)).route("/v1/mail/suche", get(mail));
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", l.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(l, app).await.ok() });
        let c = Config { url, token: "tok".into() }.valid().unwrap();
        let r = c.query(CoreOp::Search { query: "plan".into(), sources: None, limit: None }).await.unwrap();
        assert_eq!(r["treffer"][0]["ref"], "brain:a.md");
        let m = c.query(CoreOp::MailSearch { query: "rechnung".into(), limit: Some(3) }).await.unwrap();
        assert_eq!(m["mails"][0]["betreff"], "rechnung");
        let bad = Config { url: c.url.clone(), token: "tok".into() };
        let e = bad.query(CoreOp::MailGet { id: "x".into() }).await.unwrap_err();
        assert!(!format!("{e:?}").contains("tok\""));
    }
}
