# Fluid design (D94): a second design built on Fluid Goo

> **Superseded by D96** ([redesign.md](redesign.md), 2026-12-09): Fluid Goo is the only design and
> the twin pattern below is gone from the code (2026-12-23). Kept for history.

NeuralAgent has two designs. **neural** is the design the app always had (unchanged, the
default). **fluid** renders the same app with [Fluid Goo](https://fluid-goo.oopsiedoopsie.dev)
(npm `fluid-goo`, MIT, pinned exactly in `packages/ui/package.json`). The owner switches in
Settings → Appearance → Design; the choice is saved per device and the page reloads into it.

Goal of the fluid design: every element looks and moves like Fluid Goo, by rendering the
package's own components wherever one exists.

## How it is wired
- `packages/ui/ui/lib/design.ts`: `DESIGN` / `FLUID` (constant for the page), `byDesign(neural,
  fluid)`, `setDesign()` (save + reload), the Fluid look store (`useFluidPrefs`, `setFluidPrefs`:
  accent, background, translucency, glass) and what Fluid Goo expects on `<html>`
  (`data-fg-theme`, `.fg-root`, `--fg-accent`, `--fg-translucency`). `<html data-design>` is set
  before first paint (`launchFrame.ts`).
- Fluid Goo's stylesheet (`fluid-goo/styles.css`, all classes `fg-*`, all tokens `--fg-*`) is
  imported dynamically, only in the fluid design.
- `packages/ui/ui/fluid/DesignRoot.tsx`: wraps the app in `FluidProvider` (entries:
  `apps/desktop/src/main.tsx`, `dev-browser.tsx`, `apps/web/src/remote/main.tsx`).
- `packages/ui/ui/styles/fluid.css`: the token bridge. Under `html[data-design="fluid"]` our
  colour, radius, type and shadow tokens point at `--fg-*`, so app layout written with our
  Tailwind tokens takes Fluid Goo's colours without edits.
- Dev and screenshots: add `&design=fluid` to the dev URL hash
  (`node scripts/dev/shot.mjs pages --hash "&design=fluid"`); it sticks for the tab.

## The component pattern (stage 1)
Every component of `@neuralagent/ui` keeps its file, its name and its props. Its fluid twin
lives next to it in `X.fluid.tsx`; the file exports a pick:

```tsx
// Button.tsx
import { byDesign } from '../../lib/design';
import { FluidButton } from './Button.fluid';
function NeuralButton(props: ButtonProps) { … }          // the old body, untouched
export const Button = byDesign(NeuralButton, FluidButton);
```

```tsx
// Button.fluid.tsx
import { Button as GooButton } from 'fluid-goo';
import type { ButtonProps } from './Button';             // type-only: no import cycle at runtime
export function FluidButton(props: ButtonProps) { … }    // same props, Fluid Goo inside
```

`core/Button.tsx` + `core/Button.fluid.tsx` are the reference.

Rules:
1. **Never change the neural look or behaviour.** In `X.tsx` only rename the function to
   `NeuralX` and add the `byDesign` export. Props, types and other exports stay as they are.
2. **Same props, same behaviour contract** (callbacks, controlled state, focus, keyboard, aria,
   `className`, refs if the neural one forwards them). Callers never branch on the design.
3. **Use the package's component** when one matches (see the table in the package README and
   `node_modules/fluid-goo/dist/index.d.ts`; the JSDoc there is the documentation). Map our
   variants/sizes onto theirs and write the mapping in the file header.
4. **No counterpart?** Build it from Fluid Goo's parts: `Glass`, `GlassScope`, `Card`, `Badge`,
   `useSpring`, `springs`, `useLiquidEdges`, `squashFor`, `GooFilter`, the `fg-*` classes and
   `--fg-*` tokens (colours `--fg-label*`, `--fg-fill*`, `--fg-surface*`, `--fg-separator*`,
   `--fg-accent*`, `--fg-system-*`, radii `--fg-radius-*`, space `--fg-space-*`, type
   `--fg-text-*`, shadows `--fg-shadow-*`). It must look as if it shipped with Fluid Goo. Our
   own glass/shadow utility classes (`glass-lens`, `surface`, `shadow-lit`, …) are not used in
   fluid files. Tailwind layout utilities (flex, gap, size) are fine.
5. Helper functions, constants and hooks exported next to a component (`toast()`, `menuKeys`,
   `fuzzyMatch`, `useStack`, …) keep working in both designs; pick with `byDesign` only where the
   fluid design needs another implementation (e.g. `toast` → Fluid Goo's `toast`).
6. Icons passed in by callers are lucide components; keep them (stroke 1.75). Icons a fluid file
   draws itself (chevrons, checks, close) come from Fluid Goo's symbols.
7. Phones matter as much as desktop: touch targets ≥ 44 px, safe-area insets, the on-screen
   keyboard and the layer stack (`lib/layers.ts`, `lib/surface.tsx`) behave as in the neural twin.
8. `packages/ui` is exempt from `pnpm lint:tokens`; app code (`packages/app`, `apps/*`) is not:
   no raw colours or arbitrary Tailwind values there, also not for the fluid design.

## Stage 2: screens
Where Fluid Goo ships a whole part of a screen (chat thread, agent transcript, tool steps,
settings groups, file browser, terminal chrome, command palette, notification centre, charts),
the app's screen picks a fluid composition the same way (`Screen.fluid.tsx` next to it, or a
`FLUID` branch for small differences), fed by the same data and callbacks.

## Checks
`pnpm typecheck && pnpm test && pnpm lint:tokens`, then screenshots in both designs:
`node scripts/dev/shot.mjs pages --montage` and the same with `--hash "&design=fluid" --tag fluid`.
The neural screenshots must not change.

## State after the first session (2026-11-13)
Stage 1 (all `@neuralagent/ui` components) and a first pass of stage 2 are in. Screens done in
stage 2: Claude view (transcript, steps, permission/question cards, markdown, composer shell),
Neural page, Agents dashboard and phone inbox, Autopilot start, phone agent screen, workspace bar
and pane chrome, terminal colours, Usage, files breadcrumbs and code colours, Changes sheet,
browser pane, Settings → Appearance.

Open for the fluid design:
- Not rebuilt yet (they only follow the token bridge and the library twins): Autopilot inbox,
  SuggestionCard, ConnectorDetail, LiveConnector, BrowserPair, FieldInput; CallScreen, VoiceHud,
  AddWorkspace, AccountRow, History's play button; MCP page, FolderBrowser, update screens,
  ReleaseNotes, ProfileEditor, RemotePage, HostSettings; the web remote's sign-in and pairing;
  Claude view sheets, pickers, subagent cards, work strip, image viewer; `LogoIntro` (unused).
- Neural chat still scrolls with our own logic, not `ChatThread`. The Claude composer keeps our
  logic inside Fluid Goo's glass (their `AgentComposer` would replace commands, mentions, queue).
- Never seen with live data: a streaming turn, a running step, Neural/Autopilot chats with
  messages, "agent stopped/gone", the inbox reply field, phone terminal with the key bar.
- Not tried on a real phone: sheets with the keyboard and detents, toast position under the
  Island, action-sheet safe area. Permission-prompt buttons are 36 px on phones (target 44).
- Known differences from neural behaviour: toasts stack as in Fluid Goo (no "at most three", no
  `channel`); CommandPalette and ConfirmSheet portal to `body`; Slider has no value bubble or step
  dots; single-choice QuestionCard needs "Next"; code blocks have no wrap toggle; settings rows
  have grey icon tiles; purple/indigo tiles become pink/blue.
- Bundle: `fluid-goo` is imported statically by the twins, so the neural design ships that code
  too (only the stylesheet is lazy). Split it if the web remote's size matters.
Agents' detailed notes: `research-local/fluid/*.md` (git-ignored).

