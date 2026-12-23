// What a public repo must not carry, and must not promise (part of `pnpm check:docs`, runs in CI):
//   - private things: addresses in private networks, logins, mail addresses of people, names of
//     machines in a home network, home folders of people,
//   - shelved features (packages/app/src/lib/archive.ts) in texts people read,
//   - a workflow job that does not run on GitHub's own runners.
// Tests and examples use made-up values: example.com, 192.0.2.x, /home/me. The probes are in
// check-public.test.mjs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---- private things ------------------------------------------------------------------------
/** Hosts that belong to nobody or to everybody. */
const HOST_OK = /(^|\.)(example\.(com|org|net)|neuralhub\.dev|github\.com|server\.com|localhost)$|\.(example|invalid|test)$/i;
/** Made up, or a mail address of the project. */
const MAIL_OK = /^(agent@neuralhub\.dev|(noreply|git|me|you|user|name)@.*|owner@e2e.*)$|@server\.com$|@([\w-]+\.)*example\.(com|org|net)$|@[\w.-]+\.(example|invalid|test)$/i;
const MAIL = /(?<![\w.+/:-])[a-z0-9][\w.+-]*@(?:[a-z0-9-]+\.)+[a-z]{2,24}(?![\w-]|\.\w)/gi;
/** `icon@2x.png`, `pkg@1.2.tgz`: files, not mail. */
const FILE_END = /\.(png|jpe?g|webp|svg|gif|tgz|zip|js|mjs|ts|tsx|css|json|html|md)$/i;
const PRIVATE_IP = /(?<![\d.])(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d{1,3}\.\d{1,3}(?![\d.]*\d)/g;
/** Made-up private addresses in tests and in the hint of the SSH field, and the Android emulator's host. */
const IP_OK = new Set(["10.0.0.2", "10.0.2.2", "192.168.1.2", "192.168.1.10", "192.168.1.20"]);
const PRIVATE_IP6 = /(?<![\w:])f[cd][0-9a-f]{2}:(?:[0-9a-f]{0,4}:){1,6}[0-9a-f]{0,4}(?![\w:])/gi;
/** Accounts that administer a machine, wherever they are named; any account in an `ssh` command. */
const LOGIN = /(?<![\w@/.+-])(?:root|admin|administrator|ubuntu|debian|pi|deploy)@([a-z0-9][\w.-]*\w)/gi;
const SSH = /\b(?:ssh|scp|rsync)\s(?:[^\n"'`|;&]*\s)?["']?([a-z_][\w-]*)@([a-z0-9][\w.-]*\w)/gi;
const LOGIN_HOST_OK = /^(host|server|hostname|machine|box|v\d.*|\d+(\.\d+){0,2}|(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+)$/i;
/** Names that only a home or company network knows. */
const LOCAL_HOST = /(?<![\w.-])(?:[a-z0-9][\w-]*\.)+(?:fritz\.box|home\.arpa|lan|intranet)(?![\w-])|(?<=:\/\/|@)(?:[a-z0-9][\w-]*\.)+(?:local|internal|home|corp)(?![\w-])/gi;
const HOME = /(?<![\w.}])(?:\/Users\/|\/home\/|[A-Z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/))([\w.-]*\w)/g;
/** Invented people, system folders and the like. */
const HOME_OK = /^(me|you|user|username|name|someone|demo|test|dev|x|u|a|b|daemon\.json|ada|alex|ann|anna|bob|cy|jane|john|kim|max|runner|shared|public|linuxbrew|node|app)$/i;

export function privateThings(text) {
  const out = [];
  const each = (re, f) => {
    for (const m of text.matchAll(re)) f(m);
  };
  each(PRIVATE_IP, (m) => !IP_OK.has(m[0]) && !/^[/]\d/.test(text.slice(m.index + m[0].length)) && out.push(`private address ${m[0]}`));
  each(PRIVATE_IP6, (m) => out.push(`private address ${m[0]}`));
  each(LOGIN, (m) => !HOST_OK.test(m[1]) && !LOGIN_HOST_OK.test(m[1]) && out.push(`login ${m[0]}`));
  each(SSH, (m) => !HOST_OK.test(m[2]) && !LOGIN_HOST_OK.test(m[2]) && out.push(`login ${m[1]}@${m[2]}`));
  each(MAIL, (m) => !MAIL_OK.test(m[0]) && !FILE_END.test(m[0]) && out.push(`mail address ${m[0]}`));
  each(LOCAL_HOST, (m) => m[0] !== "host.docker.internal" && out.push(`name in a private network ${m[0]}`));
  each(HOME, (m) => !HOME_OK.test(m[1]) && out.push(`home folder ${m[0]}`));
  return [...new Set(out)];
}

// ---- shelved features ----------------------------------------------------------------------
export function shelvedNames(text) {
  const out = [];
  for (const m of text.matchAll(/\b(Hey Neural|Autopilot|Neural)\b(?! sign-in)/g)) out.push(`shelved feature "${m[1]}"`);
  return out;
}
/** Comments may explain what is shelved; what people read may not name it. */
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");

/** Lines of code with the name in a text (in quotes, or between tags). */
export function shelvedInCode(source) {
  return noComments(source)
    .split("\n")
    .filter((l) => /["'>`“][^"]*\bNeural\b(?! ?(?:sign|Agent\.app))/.test(l) || /\bHey Neural\b/.test(l))
    .map((l) => `shelved feature in a text: ${l.trim().slice(0, 100)}`);
}
/** The code of the shelved features themselves: it sleeps, nobody gets to see its texts. */
const ASLEEP = [
  /^packages\/app\/src\/components\/(CallScreen|NeuralPage|VoiceHud)\.tsx$/,
  /^packages\/app\/src\/components\/neural\//,
  // Shown only `!isArchived("neural")`; the audit log names who did something in the past.
  /^packages\/app\/src\/components\/settings\/(CallsPanel|NeuralPanel|PrivacyPanel|RemotePanel|VoicePanel)\.tsx$/,
  /^packages\/app\/src\/components\/settings\/searchIndex\.ts$/,
  /^packages\/app\/src\/lib\/(nav\.tsx|neural\.ts)$/,
  /^apps\/desktop\/src-tauri\/src\/(voice|duck)\.rs$/,
  // The quick settings tile is switched off in the manifest (`@bool/neural`).
  /^apps\/android\/android\/app\/src\/main\/(AndroidManifest\.xml|java\/.*\/(CallService|CallTile)\.java)$/,
  /^crates\/na-daemon\/src\/(neural\/.*|audit|call|orch)\.rs$/,
];
const isAppCode = (f) => /^(packages\/(app|ui)|apps\/(desktop|android)|crates\/na-daemon)\/.*\.(tsx?|rs|java|kt|xml|plist|json|html)$/.test(f) && !/\.test\./.test(f) && !ASLEEP.some((re) => re.test(f));

// ---- workflows -----------------------------------------------------------------------------
const HOSTED = /^(ubuntu|windows|macos)-[\w.-]+$/;
const plain = (v) => v.replace(/\s+#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2");

/** Every job has to say, on one line and in plain words, which of GitHub's runners it uses. */
export function ownRunners(yaml) {
  const out = [];
  const lines = yaml.split("\n").filter((l) => !/^\s*#/.test(l));
  const text = lines.join("\n");
  if (/self.{0,8}hosted/i.test(text)) out.push("names a runner of its own");
  const oses = [...text.matchAll(/(?:^|[\s{,-])os:\s*(\[[^\]]*\]|[^,}\n]*)/gm)].flatMap((m) => m[1].replace(/^\[|\]$/g, "").split(",")).map(plain).filter(Boolean);
  const ok = (v) => HOSTED.test(v) || (/^\$\{\{\s*matrix\.os\s*\}\}$/.test(v) && oses.length > 0 && oses.every((o) => HOSTED.test(o)));
  let job = null;
  const done = () => job && !job.runs && out.push(`job "${job.name}" does not say in plain words which GitHub runner it uses`);
  let inJobs = false;
  for (const l of lines) {
    if (/^\S/.test(l)) (done(), (job = null), (inJobs = /^["']?jobs["']?\s*:\s*$/.test(l)));
    const name = inJobs && /^ {2}(\S[^:]*):/.exec(l);
    if (name) (done(), (job = { name: name[1], runs: false }));
    const runs = /^ {4}runs-on:(.*)$/.exec(l);
    if (job && runs) {
      job.runs = true;
      if (!ok(plain(runs[1]))) out.push(`job "${job.name}" does not run on a GitHub runner: ${plain(runs[1]) || "(a list)"}`);
    }
  }
  done();
  if (!/^["']?jobs["']?\s*:\s*$/m.test(text)) out.push("has no readable list of jobs");
  return [...new Set(out)];
}

// ---- the whole repo ------------------------------------------------------------------------
export function check(root = ROOT) {
  const errors = [];
  const add = (f, found) => found.forEach((x) => errors.push(`${f}: ${x}`));
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  for (const f of files) {
    if (/(^|[-.\/])lock(\.(ya?ml|json))?$/i.test(f)) continue;
    let text;
    try {
      text = readFileSync(join(root, f), "utf8");
    } catch {
      continue; // deleted, not committed yet
    }
    if (text.includes("\0")) continue; // a picture, a font
    add(f, privateThings(text));
    if (f === "README.md" || (f.startsWith("apps/web/src/site/") && !/\.test\.|changelog/i.test(f))) add(f, shelvedNames(noComments(text)));
    if (isAppCode(f)) add(f, shelvedInCode(text));
    if (/^\.github\/workflows\//.test(f)) add(f, ownRunners(text));
  }
  return [...new Set(errors)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors = check();
  if (errors.length) {
    console.error(`check-public: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  ${e}`);
    process.exit(1);
  }
  console.log("check-public: nothing private, nothing shelved, every job on a GitHub runner");
}
