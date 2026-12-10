import assert from "node:assert/strict";
import { test } from "node:test";
import { advisorValue, modelAlias, modelName } from "./models.ts";

test("model names drop a gateway's or a cloud's prefix", () => {
  assert.equal(modelName("claude-haiku-5-5"), "Haiku 5.5");
  assert.equal(modelName("cc/claude-haiku-5-5"), "Haiku 5.5");
  assert.equal(modelName("us.anthropic.claude-sonnet-4-5-20250929-v1:0"), "Sonnet 4.5");
  assert.equal(modelName("claude-3-5-sonnet-20241022"), "Sonnet 3.5");
  assert.equal(modelAlias("cc/claude-haiku-5-5"), "haiku");
});

test("the advisor's alias from the transcript or the CLI's words", () => {
  assert.equal(advisorValue("cc/claude-fable-5-2"), "fable");
  assert.equal(advisorValue("Opus 5.5"), "opus");
  assert.equal(advisorValue(""), null);
  assert.equal(advisorValue(undefined), null);
});
