// For click tests: states of the computer that a test cannot (or must not) really bring about: an account, an
// update, a report on its way. `window.__na` is the app's own `{ client, platform }`; what is put over it is gone
// with the next reload.
const FIND = `if (!window.__na) { const root = document.getElementById("root"); const todo = [root[Object.keys(root).find((k) => k.startsWith("__reactContainer"))]]; while (todo.length && !window.__na) { const f = todo.pop(); const v = f?.memoizedProps?.value; if (typeof v?.client?.req === "function" && v.platform) { const own = v.client.req.bind(v.client); window.__na = { client: v.client, platform: v.platform, asked: [], answers: {} }; v.client.req = (r) => { window.__na.asked.push(r); const a = window.__na.answers[r.m]; return a ? Promise.resolve().then(() => a(r.p)) : own(r); }; } if (f?.sibling) todo.push(f.sibling); if (f?.child) todo.push(f.child); } }`;

/** Runs `code` with `client`, `platform`, `answers` (request name → function that answers instead of the service) and `asked`. */
export const inside = (e, code) => e.js(`${FIND} const { client, platform, answers, asked } = window.__na; ${code}; return true;`);
/** The same, for a value. */
export const ask = (e, code) => e.js(`${FIND} const { client, platform, answers, asked } = window.__na; return ${code};`);
/** Part of the computer's state as if it had said so. */
export const say = (e, patch) => inside(e, `client.state = { ...client.state, ...${JSON.stringify(patch)} }; client.notify()`);
