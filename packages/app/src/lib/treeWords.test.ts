import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorktreeLeft, WorktreeLoss, WorktreeWork } from "@neuralagent/protocol";
import { discardText, empties, hasWork, isFinished, leftWords, lossWords, mergeWords, nothingLost, sizeWords, stateWords } from "./treeWords.ts";

const loss = (o: Partial<WorktreeLoss> = {}): WorktreeLoss => ({ commits: 0, files: 0, ignored: [], inside: [], ...o });
const work = (o: Partial<WorktreeWork> = {}): WorktreeWork => ({ branch: "neuralagent/x", into: "main", files: 0, additions: 0, deletions: 0, commits: 0, uncommitted: 0, only_here: loss(), gone: false, mark: "1", ...o });
const left = (w?: WorktreeWork): WorktreeLeft => ({ workspace_id: "w", path: "/p", used_at: 0, work: w });

test("the row comes when the turn is over and there is something in the folder", () => {
  assert.equal(isFinished("working", true), false);
  assert.equal(isFinished("waiting", true), false);
  assert.equal(isFinished("done", true), true);
  assert.equal(isFinished("error", false), true);
  assert.equal(hasWork(work()), false);
  assert.equal(hasWork(work({ commits: 1 })), true);
});

test("what is committed and what is not", () => {
  assert.equal(stateWords(work({ files: 2, uncommitted: 2 })), "not committed");
  assert.equal(stateWords(work({ files: 3, commits: 2, uncommitted: 1 })), "2 commits, 1 file not committed");
  assert.equal(stateWords(work({ files: 3, commits: 1 })), "1 commit");
});

test("Discard names exactly what goes", () => {
  assert.equal(lossWords(loss({ commits: 1, files: 2, ignored: [".env"] })), "1 commit, 2 changed files and .env");
  assert.equal(lossWords(loss({ ignored: ["a", "b", "c", "d", "e"] })), "a, b, c and 2 more");
  assert.equal(discardText(loss({ files: 1 }), true), "1 changed file is nowhere else and cannot be brought back. The agent closes.");
  assert.equal(discardText(loss({ files: 1, ignored: [".env"] }), false), "1 changed file and .env are nowhere else and cannot be brought back.");
});

test("a folder git cannot read is never one of the empty ones", () => {
  assert.equal(nothingLost(loss({ inside: ["lib"] })), false);
  const all = [left(), left(work()), left(work({ only_here: loss({ ignored: [".env"] }) })), left(work({ commits: 2 }))];
  assert.deepEqual(empties(all), [all[1], all[3]]);
  assert.deepEqual(all.map(leftWords), ["Git cannot read it", "Nothing that is only here", "Only here: .env", "2 commits, also on another branch"]);
});

test("short words", () => {
  assert.equal(mergeWords(work()), "Merge into main");
  assert.equal(mergeWords(work({ into: "feature/a-very-long-branch-name" })), "Merge");
  assert.deepEqual([sizeWords({ bytes: 1_240_000_000, more: false }), sizeWords({ bytes: 340_000_000, more: true }), sizeWords({ bytes: 0, more: false })], ["1.2 GB", "over 340 MB", "1 KB"]);
});
