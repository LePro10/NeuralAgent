# NeuralCore link (optional)

NeuralAgent works for anyone alone: no account, no server of ours, no NeuralCore. If you run your
own **NeuralCore**, you can connect it; the app then reads context (notes, mail) from there instead
of keeping connectors of its own. Without the setup below, nothing about it is visible. D103.

## Setup (daemon side)
The daemon turns the link on when it finds a URL and an app token, in this order:
1. environment `NEURALCORE_URL` plus `NEURALCORE_TOKEN` (or `NEURALCORE_TOKEN_FILE`, a file holding the token);
2. `neuralcore.json` in the data folder (`NEURALAGENT_HOME`): `{ "url": "https://core.example.org", "token": "…" }`, owner-only.

The URL must be `https`; plain `http` is accepted only for this computer or your own network (private addresses, `.local`, `.lan`, VPN). The token is an app token your Core
issued for the app id `neuralagent`; it needs the rights to read notes and, for mail, `mail: lesen`.
The token never goes into shared state, logs or error messages. Restart the daemon after changing it.

## What it does
- The daemon adds the feature `neuralcore` to `HelloOk.features` only when configured
  (`crates/na-daemon/src/neuralcore.rs`).
- Request `core_query { op }` with `op.kind` = `search` | `get` | `mail_search` | `mail_get` forwards to the
  Core's `/v1/search`, `/v1/get`, `/v1/mail/suche`, `/v1/mail/:id` and returns its JSON unchanged.
  Neural (the orchestrator) cannot use it; mail text is private.
- Desktop: command palette → "Ask NeuralCore…" (`components/CoreDialog.tsx`), shown only with the feature.
  Phones do not have the dialog yet.
- Tests: `cargo test -p na-daemon neuralcore` (fake Core in-process), without a config nothing is advertised.

## Continue with Neural (relay sign-in)
The relay offers "Continue with Neural" next to Google/GitHub only when it has an OpenID Connect issuer:
`NEURAL_OIDC_ISSUER` (https), `NEURAL_OIDC_CLIENT_ID`, `NEURAL_OIDC_CLIENT_SECRET`. The callback is
`<public url>/auth/neural/callback`. The sign-in options list (`/api/config`) says which providers exist;
web remote, admin and the desktop panel only draw the buttons that list names.
