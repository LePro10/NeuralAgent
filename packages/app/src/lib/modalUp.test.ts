/** An agent's question sits on the page: it must not keep a tour or the news from starting (tours.ts `isWindow`). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AgentAsk, PermissionPrompt } from "fluid-goo";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isWindow } from "./tours.ts";

/** The attributes of the element with this role, in the library's own markup. */
const byRole = (html: string, role: string) => {
  const tag = html.match(new RegExp(`<[a-z]+[^>]* role="${role}"[^>]*>`))?.[0];
  assert.ok(tag, `the library draws a ${role}`);
  return { getAttribute: (name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? null };
};
const el = (attrs: Record<string, string>) => ({ getAttribute: (name: string) => attrs[name] ?? null });

test("an open question in a chat or a card is no window", () => {
  const ask = { tool: "Bash", input: "pnpm test" };
  const gate = renderToStaticMarkup(h(AgentAsk, { ...ask, kind: "permission", presentation: "gate" }));
  assert.equal(isWindow(byRole(gate, "alertdialog")), false);
  assert.equal(isWindow(byRole(renderToStaticMarkup(h(PermissionPrompt, ask)), "alertdialog")), false);
});

test("a dialog, an alert, a menu are", () => {
  assert.equal(isWindow(el({ role: "dialog", "aria-modal": "true" })), true);
  assert.equal(isWindow(el({ role: "alertdialog" })), true);
  assert.equal(isWindow(el({ role: "alertdialog", "aria-modal": "true" })), true);
  assert.equal(isWindow(el({ role: "menu" })), true);
});
