// DEV ONLY: `/admin/?mock` answers the relay's JSON API with sample data so every screen can be looked at
// without a relay. main.tsx imports it behind `import.meta.env.DEV`, so it is not part of the build.
import type { ApiKey, AuditEntry, Device, Report, Stats, User } from "../api";

const now = Math.floor(Date.now() / 1000);
const H = 3600;
const D = 86400;

const users: User[] = [
  { id: "u1", email: "leandro@example.com", name: "Leandro Example", status: "approved", is_admin: true, remote: true, provider: "google", created_at: now - 90 * D, devices: 3, online: 2, bytes: 48_000_000, last_seen: now - 60, country: "DE", platforms: ["macos", "android"] },
  { id: "u2", email: "mia.berg@example.com", name: "Mia Berg", status: "approved", is_admin: false, remote: true, provider: "github", created_at: now - 40 * D, devices: 2, online: 0, bytes: 3_200_000, last_seen: now - 3 * D, country: "AT", platforms: ["windows", "ios"] },
  { id: "u3", email: "k.ito@example.com", name: "Kenji Ito", status: "pending", is_admin: false, remote: false, message: "Running six agents on a Linux box, would love the phone remote for approvals.", provider: "github", created_at: now - 5 * H, devices: 0, online: 0, bytes: 0, last_seen: null, country: "JP", platforms: [] },
  { id: "u4", email: "sam@example.com", name: "", status: "pending", is_admin: false, remote: false, provider: "google", created_at: now - 2 * D, devices: 0, online: 0, bytes: 0, last_seen: null, country: null, platforms: [] },
  { id: "u5", email: "blocked.person@example.com", name: "Blocked Person", status: "blocked", is_admin: false, remote: false, provider: "google", created_at: now - 70 * D, devices: 1, online: 0, bytes: 1_100, last_seen: now - 30 * D, country: "US", platforms: ["linux"] },
  { id: "u6", email: "nora@example.com", name: "Nora Vik", status: "denied", is_admin: false, remote: false, provider: "github", created_at: now - 12 * D, devices: 0, online: 0, bytes: 0, last_seen: null, country: "NO", platforms: [] },
];

const devices: Record<string, Device[]> = {
  u1: [
    { id: "d1", name: "MacBook Pro", platform: "macos", kind: "host", online: true, last_seen: now - 30, bytes: 30_000_000, version: "0.7.0", os: "macOS 26.1", country: "DE" },
    { id: "d2", name: "Galaxy S25", platform: "android", kind: "client", online: true, last_seen: now - 60, bytes: 15_000_000, version: "0.7.0", os: "Android 16", country: "DE" },
    { id: "d3", name: "Admin (Chrome)", platform: "web", kind: "client", online: false, last_seen: now - 2 * D, bytes: 120_000, os: "macOS", country: "DE" },
  ],
  u2: [
    { id: "d4", name: "Desktop", platform: "windows", kind: "host", online: false, last_seen: now - 3 * D, bytes: 2_000_000, version: "0.6.4", os: "Windows 11", country: "AT" },
    { id: "d5", name: "iPhone", platform: "ios", kind: "client", online: false, last_seen: now - 4 * D, bytes: 1_200_000, os: "iOS 19", country: "AT" },
  ],
  u5: [{ id: "d6", name: "devbox", platform: "linux", kind: "host", online: false, last_seen: now - 30 * D, bytes: 1_100, version: "0.5.0", os: "Ubuntu 24.04", country: "US" }],
};

const reports: Report[] = [
  { id: "R-7F3K2A", created_at: now - 3 * H, updated_at: now - 3 * H, status: "open", user_id: "u1", email: "leandro@example.com", app: "desktop", version: "0.7.0", os: "macOS 26.1", country: "DE", summary: "Pane stays orange after answering from the phone", details: "I answered Allow on the phone, the push went away, but the pane edge keeps breathing until I click it.\n\nHappens about every third time." },
  { id: "R-9Q1MXB", created_at: now - 2 * D, updated_at: now - 1 * D, status: "seen", user_id: "u2", email: "mia.berg@example.com", app: "desktop", version: "0.6.4", os: "Windows 11", country: "AT", summary: "Update check fails behind a proxy", details: "Settings > About says 'could not check'.", note: "Proxy env not read by the daemon. Check updater." },
  { id: "R-2D8LPE", created_at: now - 20 * D, updated_at: now - 18 * D, status: "solved", user_id: null, email: null, app: "android", version: "0.6.1", os: "Android 15", country: "US", summary: "Keyboard covers the composer" },
  { id: "R-4TT0WC", created_at: now - 1 * H, updated_at: now - 1 * H, status: "open", user_id: null, email: null, app: "web", version: "0.7.0", os: "Android 16", country: null, summary: "", details: null },
];

const keys: ApiKey[] = [
  { id: "k1", name: "Admin connector", hint: "nak_8f3a", scopes: ["reports:read", "reports:reply"], created_at: now - 30 * D, created_by: "leandro@example.com", last_used: now - 2 * H },
  { id: "k2", name: "Stats dashboard", hint: "nak_1c9e", scopes: ["stats:read"], created_at: now - 10 * D, created_by: "leandro@example.com", last_used: null },
];

const audit: AuditEntry[] = [
  { at: now - 1 * H, actor: "leandro@example.com", action: "approve", target: "mia.berg@example.com" },
  { at: now - 5 * H, actor: "leandro@example.com", action: "report.seen", target: "R-9Q1MXB" },
  { at: now - 1 * D, actor: "leandro@example.com", action: "key.create", target: "Admin connector", detail: "reports:read, reports:reply" },
  { at: now - 9 * D, actor: "leandro@example.com", action: "block", target: "blocked.person@example.com", detail: "spam" },
];

function stats(days: number): Stats {
  const rows = Array.from({ length: days }, (_, i) => {
    const t = new Date((now - (days - 1 - i) * D) * 1000);
    const wave = 1 + Math.sin(i / 3) * 0.4;
    return { day: t.toISOString().slice(0, 10), "dl:mac": Math.round(14 * wave), "dl:win": Math.round(8 * wave), "dl:linux": Math.round(3 * wave), "page:/": Math.round(120 * wave), "page:/download/": Math.round(40 * wave), signins: Math.round(5 * wave) };
  });
  const c = (...r: [string, number][]) => r.map(([key, n]) => ({ key, n }));
  return {
    users: 3, pending: 2, devices: 7, online: 2, open_reports: 2, geoip: true, days: rows,
    totals: { "dl:mac": 410, "dl:win": 240, "dl:linux": 90, "dl_v:0.7.0": 520, "dl_v:0.6.4": 220, "dl_cc:DE": 300, "dl_cc:US": 210, "dl_cc:JP": 60, "dlclick:mac": 600, "dlclick:win": 350, "page:/": 3400, "page:/download/": 1100, "page:/features/": 620, "visit_cc:DE": 1800, "visit_cc:US": 900, "ref:news.ycombinator.com": 400, "ref:github.com": 220, "update_check:mac": 900, "update_check:win": 500, "update_dl:mac": 300, "use:agents_started": 1800, "use:neural_turns": 0, "use:remote_sessions": 90, "use:agent.claude": 1200, "use:agent.codex": 400, "use:agent.gemini": 160, "update_from:0.7.0": 120, "update_from:0.6.4": 80 },
    installs: {
      total: 1240, active: { d1: 210, d7: 480, d30: 760 }, new: 130,
      daily: rows.map((r, i) => ({ day: r.day, n: Math.round(190 + Math.sin(i / 4) * 40 + i) })),
      by_app: c(["desktop", 700], ["android", 60]), by_os: c(["macOS", 420], ["Windows", 250], ["Linux", 90]), by_os_version: c(["macOS 26", 300], ["macOS 15", 120], ["Windows 11", 240]),
      by_version: c(["0.7.0", 520], ["0.6.4", 180], ["0.6.1", 60]), by_country: c(["DE", 300], ["US", 210], ["JP", 60], ["--", 5]), by_arch: c(["arm64", 450], ["x64", 310]), by_language: c(["en", 400], ["de", 280], ["ja", 50]),
    },
  };
}

const tokens = (user: User) => ({ access: "mock-access", refresh: "mock-refresh", expires_in: 3600, device_id: "mock-device", user });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const params = new URLSearchParams(location.search);
const real = window.fetch.bind(window);

if (!params.has("signedout")) localStorage.setItem("na-admin", JSON.stringify({ refresh: "mock-refresh", device_id: "mock-device" }));

window.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  const p = url.pathname;
  const method = (init?.method ?? "GET").toUpperCase();
  if (!p.startsWith("/api/")) return real(input, init);
  await new Promise((r) => setTimeout(r, params.has("slow") ? 1500 : 120));
  if (params.has("fail") && p.startsWith("/api/admin/") && p !== "/api/admin/session") return json({ error: "Mock: the relay is not answering" }, 500);
  if (params.has("empty")) {
    if (p === "/api/admin/users") return json({ users: [users[0]] });
    if (p === "/api/admin/reports") return json({ reports: [] });
    if (p === "/api/admin/keys") return json({ keys: [] });
    if (p === "/api/admin/audit") return json({ audit: [] });
  }
  if (p === "/api/auth/refresh") return json(tokens(users[0]!));
  if (p === "/api/auth/refresh" && params.has("signedout")) return json({ error: "no" }, 401);
  if (p === "/api/config") return json({ providers: ["google", "github", "test"] });
  if (p === "/api/admin/session") return json({ user: users[0] });
  if (p === "/api/admin/users") return json({ users });
  let m = p.match(/^\/api\/admin\/users\/([^/]+)\/(\w+)$/);
  if (m && method === "POST") {
    const u = users.find((x) => x.id === m![1])!;
    const a = m[2]!;
    if (a === "approve") u.status = "approved";
    if (a === "deny") u.status = "denied";
    if (a === "block") u.status = "blocked";
    if (a === "unblock") u.status = "approved";
    if (a === "remote_on") u.remote = true;
    if (a === "remote_off") u.remote = false;
    return json({ user: u });
  }
  m = p.match(/^\/api\/admin\/users\/([^/]+)\/devices$/);
  if (m) return json({ devices: devices[m[1]!] ?? [] });
  if (p === "/api/admin/stats") return json(stats(Number(url.searchParams.get("days") ?? 30)));
  if (p === "/api/admin/reports") return json({ reports });
  m = p.match(/^\/api\/admin\/reports\/([^/]+)(\/reply)?$/);
  if (m) {
    const r = reports.find((x) => x.id === m![1])!;
    if (method === "GET") return json({ report: { ...r, diagnostics: { app: { version: r.version, os: r.os }, daemon: { uptime_s: 86400, agents: [{ id: "a1", engine: "claude", state: "needs_you" }] }, log_tail: ["12:00:01 hook permission_request", "12:00:04 push sent", "12:00:09 remote answered allow"] } }, account: r.user_id ? { user: users.find((x) => x.id === r.user_id)!, devices: devices[r.user_id] ?? [] } : null, answers: r.status === "solved" ? [] : [{ at: now - H, text: "Thanks, we are looking at it.", author: "leandro@example.com" }] });
    if (m[2]) return json({ answers: [{ at: now, text: "(sent)", author: "you" }] });
    if (method === "POST") return json({ report: Object.assign(r, JSON.parse(String(init?.body ?? "{}"))) });
    return json({});
  }
  if (p === "/api/admin/keys") return method === "POST" ? json({ id: "k3", key: "nak_mock_0123456789abcdef0123456789abcdef" }) : json({ keys });
  if (p === "/api/admin/audit") return json({ audit });
  return json({});
};
