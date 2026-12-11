import assert from "node:assert/strict";
import { test } from "node:test";
import { crashReason } from "./crashReason.ts";

const notice = (session_id: string, text: string) => ({ role: "notice", session_id, text });
const failed = { id: "a", status: "error" };

test("Neural's notice of the failure gives the reason, in plain words", () => {
  const n = [notice("a", "api — Claude stopped with an error: API Error: 529 overloaded")];
  assert.equal(crashReason(failed, n), "Claude is overloaded right now");
  assert.equal(crashReason(failed, [notice("a", "api — Claude stopped with an error: Rate limit reached. Try again in 4 minutes.")]), "Rate limit reached. Try again in 4 minutes.");
});

test("the terminal's last line is never the reason (the wrapped tail of a hook call)", () => {
  assert.equal(crashReason({ ...failed, last_line: "o/Documents/NeuralAgent/target/debug/neuralagentd h" }, []), null);
  assert.equal(crashReason({ ...failed, last_line: "Rate limit reached", prompt: "Fix the tests" }, []), null);
});

test("its own last words count, plumbing does not", () => {
  assert.equal(crashReason({ ...failed, last_message: "Error: 401 unauthorized" }, []), "Not signed in: log in to the agent again");
  assert.equal(crashReason({ ...failed, last_message: "echo '{\"error\":1}' | /x/neuralagentd hook StopFailure" }, []), null);
  assert.equal(crashReason({ ...failed, last_message: "" }, []), null);
});
