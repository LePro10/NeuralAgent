//! SQLite storage: accounts, provider identities, devices and anonymous stats.
//! One connection behind a mutex; the relay's write load is a few rows per sign-in.

use std::path::Path;

use anyhow::{Result, bail};
use parking_lot::Mutex;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;

use crate::util::{day, now};

/// Devices one account may have signed in at the same time.
pub const MAX_DEVICES: usize = 20;

const SCHEMA: &str = "
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, avatar TEXT,
  status TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0, remote INTEGER NOT NULL DEFAULT 1,
  message TEXT, provider TEXT NOT NULL, notified INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, decided_at INTEGER);
CREATE TABLE IF NOT EXISTS identities(
  provider TEXT NOT NULL, subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(provider, subject));
CREATE TABLE IF NOT EXISTS devices(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, platform TEXT NOT NULL, kind TEXT NOT NULL, pubkey TEXT,
  refresh_hash TEXT, prev_hash TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  revoked_at INTEGER, bytes INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS devices_user ON devices(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS devices_refresh ON devices(refresh_hash);
DROP TABLE IF EXISTS passkeys;
CREATE TABLE IF NOT EXISTS stats(day TEXT NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(day, key));
CREATE TABLE IF NOT EXISTS device_days(day TEXT NOT NULL, device_id TEXT NOT NULL, PRIMARY KEY(day, device_id));
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Pending,
    Approved,
    Denied,
    Blocked,
}

impl Status {
    fn parse(s: &str) -> Status {
        match s {
            "approved" => Status::Approved,
            "denied" => Status::Denied,
            "blocked" => Status::Blocked,
            _ => Status::Pending,
        }
    }
    pub fn as_str(&self) -> &'static str {
        match self {
            Status::Pending => "pending",
            Status::Approved => "approved",
            Status::Denied => "denied",
            Status::Blocked => "blocked",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct User {
    pub id: String,
    pub email: String,
    pub name: String,
    pub avatar: Option<String>,
    pub status: Status,
    pub is_admin: bool,
    /// Remote access switched on for this account (admin can turn it off without blocking).
    pub remote: bool,
    pub message: Option<String>,
    pub provider: String,
    pub created_at: i64,
    pub decided_at: Option<i64>,
}

impl User {
    /// May route messages between its devices.
    pub fn can_route(&self) -> bool {
        self.status == Status::Approved && self.remote
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Device {
    pub id: String,
    #[serde(skip)]
    pub user_id: String,
    pub name: String,
    pub platform: String,
    /// `host` (a desktop that runs agents) or `client` (phone, browser).
    pub kind: String,
    pub pubkey: Option<String>,
    pub created_at: i64,
    pub last_seen: i64,
    pub bytes: i64,
    /// App version, operating system and country of the last token refresh (for support).
    pub version: Option<String>,
    pub os: Option<String>,
    pub country: Option<String>,
}

pub struct Identity<'a> {
    pub provider: &'a str,
    pub subject: &'a str,
    pub email: &'a str,
    pub name: &'a str,
    pub avatar: Option<&'a str>,
}

pub enum Refresh {
    Ok(Device),
    /// An already rotated token came back: someone copied it. The device is signed out.
    Reused(Device),
    Unknown,
}

/// A device that just signed in.
pub struct Added {
    pub device: Device,
    /// Devices whose sign-in this one ended, itself included when it was signed in before.
    pub ended: Vec<String>,
}

pub struct Db(pub(crate) Mutex<Connection>);

const USER_COLS: &str = "id, email, name, avatar, status, is_admin, remote, message, provider, created_at, decided_at";
const DEVICE_COLS: &str = "id, user_id, name, platform, kind, pubkey, created_at, last_seen, bytes, version, os, country";

fn user_row(r: &Row) -> rusqlite::Result<User> {
    Ok(User {
        id: r.get(0)?,
        email: r.get(1)?,
        name: r.get(2)?,
        avatar: r.get(3)?,
        status: Status::parse(&r.get::<_, String>(4)?),
        is_admin: r.get(5)?,
        remote: r.get(6)?,
        message: r.get(7)?,
        provider: r.get(8)?,
        created_at: r.get(9)?,
        decided_at: r.get(10)?,
    })
}

fn device_row(r: &Row) -> rusqlite::Result<Device> {
    Ok(Device {
        id: r.get(0)?,
        user_id: r.get(1)?,
        name: r.get(2)?,
        platform: r.get(3)?,
        kind: r.get(4)?,
        pubkey: r.get(5)?,
        created_at: r.get(6)?,
        last_seen: r.get(7)?,
        bytes: r.get(8)?,
        version: r.get(9)?,
        os: r.get(10)?,
        country: r.get(11)?,
    })
}

fn revoke(c: &Connection, id: &str) -> rusqlite::Result<()> {
    c.execute("UPDATE devices SET revoked_at = ?2, refresh_hash = NULL, prev_hash = NULL, push = NULL WHERE id = ?1", params![id, now()])?;
    Ok(())
}

impl Db {
    pub fn open(path: &Path) -> Result<Db> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let c = Connection::open(path)?;
        c.pragma_update(None, "journal_mode", "WAL")?;
        Db::init(c)
    }

    pub fn memory() -> Result<Db> {
        Db::init(Connection::open_in_memory()?)
    }

    fn init(c: Connection) -> Result<Db> {
        c.execute_batch(SCHEMA)?;
        // Columns added after the first release (fails harmlessly when present).
        let _ = c.execute("ALTER TABLE devices ADD COLUMN push TEXT", []);
        // `notify`: which agents wake this device (push::Scope); NULL is the default, "mine".
        for col in ["version", "os", "country", "notify"] {
            let _ = c.execute(&format!("ALTER TABLE devices ADD COLUMN {col} TEXT"), []);
        }
        c.execute_batch(crate::insights::SCHEMA)?;
        c.execute_batch(crate::apikeys::SCHEMA)?;
        Ok(Db(Mutex::new(c)))
    }

    /// Signs in with a provider identity: the same identity, else an account with the same
    /// (verified) email, else a new pending account. Emails in `admins` are approved admins.
    /// Returns the account and whether it was created now.
    pub fn login(&self, id: &Identity, admins: &[String]) -> Result<(User, bool)> {
        let email = id.email.trim().to_lowercase();
        let admin = admins.iter().any(|a| a.eq_ignore_ascii_case(&email));
        let mut c = self.0.lock();
        let tx = c.transaction()?;
        let by_identity: Option<String> = tx
            .query_row("SELECT user_id FROM identities WHERE provider = ?1 AND subject = ?2", params![id.provider, id.subject], |r| {
                r.get(0)
            })
            .optional()?;
        let existing = match by_identity {
            Some(u) => Some(u),
            None => tx.query_row("SELECT id FROM users WHERE email = ?1", [&email], |r| r.get(0)).optional()?,
        };
        let created = existing.is_none();
        let user_id = match existing {
            Some(u) => {
                tx.execute("UPDATE users SET name = ?2, avatar = COALESCE(?3, avatar) WHERE id = ?1", params![u, id.name, id.avatar])?;
                u
            }
            None => {
                let u = uuid::Uuid::new_v4().to_string();
                let status = if admin { "approved" } else { "pending" };
                tx.execute(
                    "INSERT INTO users(id, email, name, avatar, status, provider, created_at, decided_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![u, email, id.name, id.avatar, status, id.provider, now(), admin.then(now)],
                )?;
                u
            }
        };
        if admin {
            tx.execute("UPDATE users SET is_admin = 1, status = 'approved' WHERE id = ?1", [&user_id])?;
        }
        tx.execute(
            "INSERT OR IGNORE INTO identities(provider, subject, user_id) VALUES (?1, ?2, ?3)",
            params![id.provider, id.subject, user_id],
        )?;
        let user = tx.query_row(&format!("SELECT {USER_COLS} FROM users WHERE id = ?1"), [&user_id], user_row)?;
        tx.commit()?;
        Ok((user, created))
    }

    pub fn user(&self, id: &str) -> Result<Option<User>> {
        Ok(self.0.lock().query_row(&format!("SELECT {USER_COLS} FROM users WHERE id = ?1"), [id], user_row).optional()?)
    }

    pub fn users(&self) -> Result<Vec<User>> {
        let c = self.0.lock();
        let mut st = c.prepare(&format!("SELECT {USER_COLS} FROM users ORDER BY created_at DESC"))?;
        Ok(st.query_map([], user_row)?.collect::<rusqlite::Result<_>>()?)
    }

    pub fn admins(&self) -> Result<Vec<User>> {
        Ok(self.users()?.into_iter().filter(|u| u.is_admin).collect())
    }

    pub fn set_status(&self, id: &str, status: Status) -> Result<Option<User>> {
        self.0.lock().execute("UPDATE users SET status = ?2, decided_at = ?3 WHERE id = ?1", params![id, status.as_str(), now()])?;
        self.user(id)
    }

    pub fn set_remote(&self, id: &str, on: bool) -> Result<Option<User>> {
        self.0.lock().execute("UPDATE users SET remote = ?2 WHERE id = ?1", params![id, on])?;
        self.user(id)
    }

    pub fn set_message(&self, id: &str, message: &str) -> Result<()> {
        self.0.lock().execute("UPDATE users SET message = ?2 WHERE id = ?1", params![id, message])?;
        Ok(())
    }

    /// True exactly once per account: the admins have to hear about this request.
    pub fn take_notify(&self, id: &str) -> Result<bool> {
        Ok(self.0.lock().execute("UPDATE users SET notified = 1 WHERE id = ?1 AND notified = 0 AND status = 'pending'", [id])? == 1)
    }

    pub fn delete_user(&self, id: &str) -> Result<()> {
        self.0.lock().execute("DELETE FROM users WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Signs a device in. One with a key is recognized by it: signing in or pairing again takes over its
    /// entry (with its push target and choices) instead of filling another of the account's places.
    pub fn add_device(
        &self,
        user_id: &str,
        name: &str,
        platform: &str,
        kind: &str,
        pubkey: Option<&str>,
        refresh_hash: &str,
    ) -> Result<Added> {
        let mut c = self.0.lock();
        let tx = c.transaction()?;
        let t = now();
        // Only this account's: a key is public, so it says nothing about who asks. The entry used last
        // stays; older ones with the same key are left over from before keys were compared.
        let ended: Vec<String> = tx
            .prepare(
                "SELECT id FROM devices WHERE user_id = ?1 AND pubkey = ?2 AND kind = ?3 AND revoked_at IS NULL ORDER BY last_seen DESC, rowid DESC",
            )?
            .query_map(params![user_id, pubkey, kind], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let id = match ended.split_first() {
            Some((id, rest)) => {
                for old in rest {
                    revoke(&tx, old)?;
                }
                // The former sign-in's tokens are gone, not "the one before": they open nothing.
                tx.execute(
                    "UPDATE devices SET name = ?2, platform = ?3, refresh_hash = ?4, prev_hash = NULL, last_seen = ?5 WHERE id = ?1",
                    params![id, name, platform, refresh_hash, t],
                )?;
                id.clone()
            }
            None => {
                let active: i64 =
                    tx.query_row("SELECT COUNT(*) FROM devices WHERE user_id = ?1 AND revoked_at IS NULL", [user_id], |r| r.get(0))?;
                if active as usize >= MAX_DEVICES {
                    bail!("too many devices: sign out an old one first");
                }
                let id = uuid::Uuid::new_v4().to_string();
                tx.execute(
                    "INSERT INTO devices(id, user_id, name, platform, kind, pubkey, refresh_hash, created_at, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
                    params![id, user_id, name, platform, kind, pubkey, refresh_hash, t],
                )?;
                id
            }
        };
        let device = tx.query_row(&format!("SELECT {DEVICE_COLS} FROM devices WHERE id = ?1"), [&id], device_row)?;
        tx.commit()?;
        Ok(Added { device, ended })
    }

    /// An active (not signed out) device.
    pub fn device(&self, id: &str) -> Result<Option<Device>> {
        Ok(self
            .0
            .lock()
            .query_row(&format!("SELECT {DEVICE_COLS} FROM devices WHERE id = ?1 AND revoked_at IS NULL"), [id], device_row)
            .optional()?)
    }

    pub fn devices(&self, user_id: &str) -> Result<Vec<Device>> {
        let c = self.0.lock();
        let mut st =
            c.prepare(&format!("SELECT {DEVICE_COLS} FROM devices WHERE user_id = ?1 AND revoked_at IS NULL ORDER BY created_at"))?;
        Ok(st.query_map([user_id], device_row)?.collect::<rusqlite::Result<_>>()?)
    }

    pub fn update_device(&self, id: &str, name: Option<&str>, pubkey: Option<&str>) -> Result<()> {
        self.0.lock().execute(
            "UPDATE devices SET name = COALESCE(?2, name), pubkey = COALESCE(?3, pubkey) WHERE id = ?1",
            params![id, name, pubkey],
        )?;
        Ok(())
    }

    /// What a device last said about itself (on token refresh); `None` keeps the old value.
    pub fn device_info(&self, id: &str, version: Option<&str>, os: Option<&str>, country: Option<&str>) -> Result<()> {
        self.0.lock().execute(
            "UPDATE devices SET version = COALESCE(?2, version), os = COALESCE(?3, os), country = COALESCE(?4, country) WHERE id = ?1",
            params![id, version, os, country],
        )?;
        Ok(())
    }

    /// Looks up a refresh token; the current one is valid, the one before it means theft.
    pub fn refresh(&self, hash: &str) -> Result<Refresh> {
        let c = self.0.lock();
        let q = |col: &str| {
            c.query_row(&format!("SELECT {DEVICE_COLS} FROM devices WHERE {col} = ?1 AND revoked_at IS NULL"), [hash], device_row)
                .optional()
        };
        if let Some(d) = q("refresh_hash")? {
            return Ok(Refresh::Ok(d));
        }
        if let Some(d) = q("prev_hash")? {
            return Ok(Refresh::Reused(d));
        }
        Ok(Refresh::Unknown)
    }

    pub fn rotate(&self, device_id: &str, new_hash: &str) -> Result<()> {
        self.0.lock().execute(
            "UPDATE devices SET prev_hash = refresh_hash, refresh_hash = ?2, last_seen = ?3 WHERE id = ?1",
            params![device_id, new_hash, now()],
        )?;
        Ok(())
    }

    pub fn revoke_device(&self, id: &str) -> Result<()> {
        Ok(revoke(&self.0.lock(), id)?)
    }

    /// What a device is woken with (FCM token or Web Push subscription); `None` clears it.
    pub fn set_push(&self, id: &str, target: Option<&crate::push::Target>) -> Result<()> {
        let v = target.map(serde_json::to_string).transpose()?;
        self.0.lock().execute("UPDATE devices SET push = ?2 WHERE id = ?1", params![id, v])?;
        Ok(())
    }

    /// Active client devices of an account that can be woken, with which agents they want.
    pub fn push_targets(&self, user_id: &str) -> Result<Vec<(String, crate::push::Target, crate::push::Scope)>> {
        let c = self.0.lock();
        let mut st = c.prepare(
            "SELECT id, push, notify FROM devices WHERE user_id = ?1 AND revoked_at IS NULL AND kind = 'client' AND push IS NOT NULL",
        )?;
        let rows = st.query_map([user_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?)))?;
        Ok(rows
            .filter_map(|r| r.ok())
            .filter_map(|(id, v, n)| Some((id, serde_json::from_str(&v).ok()?, crate::push::Scope::parse(n.as_deref()))))
            .collect())
    }

    /// Which agents wake this device (Settings → Notifications on the phone).
    pub fn notify_scope(&self, id: &str) -> Result<crate::push::Scope> {
        let v: Option<Option<String>> =
            self.0.lock().query_row("SELECT notify FROM devices WHERE id = ?1", [id], |r| r.get(0)).optional()?;
        Ok(crate::push::Scope::parse(v.flatten().as_deref()))
    }

    pub fn set_notify_scope(&self, id: &str, scope: crate::push::Scope) -> Result<()> {
        self.0.lock().execute("UPDATE devices SET notify = ?2 WHERE id = ?1", params![id, scope.as_str()])?;
        Ok(())
    }

    pub fn kv_get(&self, key: &str) -> Result<Option<String>> {
        Ok(self.0.lock().query_row("SELECT value FROM kv WHERE key = ?1", [key], |r| r.get(0)).optional()?)
    }

    pub fn kv_set(&self, key: &str, value: &str) -> Result<()> {
        self.0
            .lock()
            .execute("INSERT INTO kv(key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2", params![key, value])?;
        Ok(())
    }

    /// Signs out every device of an account; returns their ids.
    pub fn revoke_all(&self, user_id: &str) -> Result<Vec<String>> {
        let ids: Vec<String> = self.devices(user_id)?.into_iter().map(|d| d.id).collect();
        for id in &ids {
            self.revoke_device(id)?;
        }
        Ok(ids)
    }

    pub fn seen(&self, device_id: &str, bytes: i64) -> Result<()> {
        let c = self.0.lock();
        c.execute("UPDATE devices SET last_seen = ?2, bytes = bytes + ?3 WHERE id = ?1", params![device_id, now(), bytes])?;
        c.execute("INSERT OR IGNORE INTO device_days(day, device_id) VALUES (?1, ?2)", params![day(0), device_id])?;
        Ok(())
    }

    pub fn bump(&self, key: &str, n: i64) -> Result<()> {
        self.0.lock().execute(
            "INSERT INTO stats(day, key, value) VALUES (?1, ?2, ?3) ON CONFLICT(day, key) DO UPDATE SET value = value + ?3",
            params![day(0), key, n],
        )?;
        Ok(())
    }

    /// Anonymous numbers for the admin dashboard: totals plus one row per day.
    pub fn stats(&self, days: u32) -> Result<serde_json::Value> {
        let c = self.0.lock();
        let count = |sql: &str| c.query_row(sql, [], |r| r.get::<_, i64>(0));
        let since = day(days.saturating_sub(1));
        let mut per_day: std::collections::BTreeMap<String, serde_json::Map<String, serde_json::Value>> = Default::default();
        {
            let mut st = c.prepare("SELECT day, key, value FROM stats WHERE day >= ?1")?;
            for row in st.query_map([&since], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))? {
                let (d, k, v) = row?;
                per_day.entry(d).or_default().insert(k, v.into());
            }
            let mut st = c.prepare("SELECT day, COUNT(*) FROM device_days WHERE day >= ?1 GROUP BY day")?;
            for row in st.query_map([&since], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
                let (d, n) = row?;
                per_day.entry(d).or_default().insert("active_devices".into(), n.into());
            }
        }
        Ok(serde_json::json!({
            "users": count("SELECT COUNT(*) FROM users WHERE status = 'approved'")?,
            "pending": count("SELECT COUNT(*) FROM users WHERE status = 'pending'")?,
            "devices": count("SELECT COUNT(*) FROM devices WHERE revoked_at IS NULL")?,
            "days": per_day.into_iter().map(|(d, mut m)| { m.insert("day".into(), d.into()); m }).collect::<Vec<_>>(),
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id<'a>(provider: &'a str, subject: &'a str, email: &'a str) -> Identity<'a> {
        Identity { provider, subject, email, name: "Test", avatar: None }
    }

    #[test]
    fn login_links_providers_by_email_and_admins_are_approved() {
        let db = Db::memory().unwrap();
        let admins = vec!["boss@example.com".to_string()];
        let (a, created) = db.login(&id("github", "1", "Ann@Example.com"), &admins).unwrap();
        assert!(created);
        assert_eq!(a.status, Status::Pending);
        assert_eq!(a.email, "ann@example.com");
        let (b, created) = db.login(&id("google", "g-1", "ann@example.com"), &admins).unwrap();
        assert!(!created);
        assert_eq!(a.id, b.id);
        let (c, _) = db.login(&id("google", "g-1", "ann@example.com"), &admins).unwrap();
        assert_eq!(a.id, c.id);
        let (boss, _) = db.login(&id("github", "2", "boss@example.com"), &admins).unwrap();
        assert!(boss.is_admin);
        assert_eq!(boss.status, Status::Approved);
        assert!(db.take_notify(&a.id).unwrap());
        assert!(!db.take_notify(&a.id).unwrap());
        assert!(!db.take_notify(&boss.id).unwrap());
    }

    #[test]
    fn refresh_rotation_detects_reuse() {
        let db = Db::memory().unwrap();
        let (u, _) = db.login(&id("github", "1", "a@example.com"), &[]).unwrap();
        let d = db.add_device(&u.id, "Mac", "macos", "host", None, "h1").unwrap().device;
        assert!(matches!(db.refresh("h1").unwrap(), Refresh::Ok(_)));
        db.rotate(&d.id, "h2").unwrap();
        assert!(matches!(db.refresh("h2").unwrap(), Refresh::Ok(_)));
        assert!(matches!(db.refresh("h1").unwrap(), Refresh::Reused(_)));
        db.revoke_device(&d.id).unwrap();
        assert!(matches!(db.refresh("h2").unwrap(), Refresh::Unknown));
        assert!(db.device(&d.id).unwrap().is_none());
    }

    #[test]
    fn device_limit() {
        let db = Db::memory().unwrap();
        let (u, _) = db.login(&id("github", "1", "a@example.com"), &[]).unwrap();
        for i in 0..MAX_DEVICES {
            db.add_device(&u.id, "d", "web", "client", None, &format!("h{i}")).unwrap();
        }
        assert!(db.add_device(&u.id, "d", "web", "client", None, "hx").is_err());
    }

    #[test]
    fn a_device_with_the_same_key_takes_its_place_again() {
        let db = Db::memory().unwrap();
        let (u, _) = db.login(&id("github", "1", "a@example.com"), &[]).unwrap();
        let first = db.add_device(&u.id, "Phone", "web", "client", Some("k"), "h0").unwrap();
        assert!(first.ended.is_empty());
        db.rotate(&first.device.id, "h0b").unwrap();
        db.set_notify_scope(&first.device.id, crate::push::Scope::All).unwrap();
        for i in 1..=25 {
            let again = db.add_device(&u.id, "Phone 2", "android", "client", Some("k"), &format!("h{i}")).unwrap();
            assert_eq!(again.device.id, first.device.id);
            assert_eq!(again.ended, [first.device.id.as_str()]);
        }
        let list = db.devices(&u.id).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!((list[0].name.as_str(), list[0].platform.as_str()), ("Phone 2", "android"));
        assert_eq!(db.notify_scope(&first.device.id).unwrap().as_str(), "all", "its choices stay");
        for old in ["h0", "h0b", "h24"] {
            assert!(matches!(db.refresh(old).unwrap(), Refresh::Unknown), "{old} opens nothing");
        }
        assert!(matches!(db.refresh("h25").unwrap(), Refresh::Ok(_)));
        // Copied tokens of the new sign-in are caught as before.
        db.rotate(&first.device.id, "h26").unwrap();
        assert!(matches!(db.refresh("h25").unwrap(), Refresh::Reused(_)));
    }

    #[test]
    fn only_the_same_account_kind_and_key_is_the_same_device() {
        let db = Db::memory().unwrap();
        let (a, _) = db.login(&id("github", "1", "a@example.com"), &[]).unwrap();
        let (b, _) = db.login(&id("github", "2", "b@example.com"), &[]).unwrap();
        let add = |u: &User, kind: &str, key: Option<&str>, h: &str| db.add_device(&u.id, "d", "web", kind, key, h).unwrap().ended.len();
        assert_eq!(add(&a, "client", Some("k"), "h1"), 0);
        assert_eq!(add(&b, "client", Some("k"), "h2"), 0, "another account's device is not touched");
        assert_eq!(add(&a, "host", Some("k"), "h3"), 0);
        assert_eq!(add(&a, "client", Some("other"), "h4"), 0);
        assert_eq!(add(&a, "client", None, "h5"), 0);
        assert_eq!(add(&a, "client", None, "h6"), 0, "without a key nothing says it is the same device");
        assert_eq!((db.devices(&a.id).unwrap().len(), db.devices(&b.id).unwrap().len()), (5, 1));
        for h in ["h1", "h2", "h3", "h4", "h5", "h6"] {
            assert!(matches!(db.refresh(h).unwrap(), Refresh::Ok(_)), "{h}");
        }
        // Signed out is signed out: the same key starts over as a new device.
        let gone = db.devices(&b.id).unwrap().remove(0).id;
        db.revoke_device(&gone).unwrap();
        assert_ne!(db.add_device(&b.id, "d", "web", "client", Some("k"), "h7").unwrap().device.id, gone);
        assert!(db.device(&gone).unwrap().is_none());
    }

    /// Accounts already full of entries of one browser get their places back with the next sign-in.
    #[test]
    fn left_over_entries_of_the_same_device_go() {
        let db = Db::memory().unwrap();
        let (u, _) = db.login(&id("github", "1", "a@example.com"), &[]).unwrap();
        for i in 0..MAX_DEVICES {
            let d = db.add_device(&u.id, "d", "web", "client", None, &format!("h{i}")).unwrap().device;
            if i > 0 {
                db.update_device(&d.id, None, Some("k")).unwrap();
            }
        }
        let again = db.add_device(&u.id, "d", "web", "client", Some("k"), "hx").unwrap();
        assert_eq!(again.ended.len(), MAX_DEVICES - 1);
        assert_eq!(db.devices(&u.id).unwrap().len(), 2, "the one without a key and this one");
        assert!(db.add_device(&u.id, "d", "web", "client", Some("new"), "hy").is_ok());
    }
}
