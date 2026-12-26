// Writes into an agent's transcript on the stage, as the CLI would: words, steps, pictures, subagents.
//   const w = writer(e, "long"); w.say("Hello"); const id = w.call("Bash", { command: "ls" }); w.result(id, "a\nb");
// `e` is the window (attach() in ../eyes.mjs), the agent one of the stage's keys (stage.mjs) or an id.
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { sleep } from "../lib.mjs";

let n = Date.now() % 1e9;

export function writer(e, agent) {
  const sid = JSON.parse(readFileSync(join(e.home, "stage.json"), "utf8")).S[agent] ?? agent;
  const cli = `${e.home}-cli`;
  const line = (o) => appendFileSync(`${cli}/claude/projects/ask/${sid}.jsonl`, `${JSON.stringify({ timestamp: new Date().toISOString(), sessionId: sid, uuid: `talk-${++n}`, ...o })}\n`);
  const ctl = (o) => appendFileSync(`${cli}/ctl/${sid}.jsonl`, `${JSON.stringify(o)}\n`);
  const said = (content) => line({ type: "assistant", message: { id: `t${n}`, role: "assistant", model: "claude-opus-5-5", content, usage: { input_tokens: 1200, output_tokens: 300 } } });
  const w = {
    sid,
    line,
    ctl,
    user: (content, extra) => line({ type: "user", message: { role: "user", content }, ...extra }),
    say: (text) => said([{ type: "text", text }]),
    think: (text) => said([{ type: "thinking", thinking: text }]),
    call(name, input) {
      const id = `toolu_talk_${++n}`;
      said([{ type: "tool_use", id, name, input }]);
      return id;
    },
    result: (id, content, extra = {}) => {
      const { error, ...rest } = extra;
      line({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, ...(error ? { is_error: true } : {}) }] }, ...rest });
    },
    /** A call and its result. */
    ran: (command, out = "ok", extra) => w.result(w.call("Bash", { command, description: command }), out, extra),
    /** Claude looks at a picture. */
    picture: (path, png, extra) => w.result(w.call("Read", { file_path: path }), [{ type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } }], extra),
    /** The agent works, until `rest()`. */
    async busy() {
      ctl({ op: "busy" });
      await sleep(700);
    },
    async rest() {
      ctl({ op: "reset" });
      await sleep(600);
    },
  };
  return w;
}

/** A PNG of `w` × `h`; `at(x, y)` gives `[r, g, b, a]`. */
export function png(w, h, at = (x, y) => [40 + ((x * 180) / w) | 0, 90 + ((y * 120) / h) | 0, 170, 255]) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(at(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
