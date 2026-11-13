/**
 * AskUserQuestion in the fluid design (D94): Fluid Goo's `QuestionCard` (stacked option cards,
 * the accent drop travels between them, number keys pick). It mirrors the CLI like the neural
 * card: the drop sits on the CLI's highlighted option, a tap answers at once on the screen,
 * "Other…" opens Fluid Goo's own field and Submit sends its text. Multi-select ticks toggle on
 * the CLI; Submit goes to the next question / the review step.
 */
import { QuestionCard } from "fluid-goo";
import type { ReactNode } from "react";
import { FluidDock } from "./PromptCard.fluid";

export interface FluidQuestionOption {
  id: string;
  label: string;
  description?: string;
  selected?: boolean;
  checked?: boolean;
  free?: boolean;
}

export function FluidQuestion({ title, eyebrow, tabs, options, multi, last, phone, onPick, onOther, onNext, onTerminal, onDismiss }: {
  title: string;
  eyebrow: string;
  /** The question tabs (several questions), drawn above the card. */
  tabs?: ReactNode;
  options: FluidQuestionOption[];
  multi: boolean;
  last: boolean;
  phone: boolean;
  onPick: (id: string) => void;
  onOther: (id: string, text: string) => void;
  onNext: () => void;
  onTerminal: () => void;
  onDismiss: () => void;
}) {
  const free = options.find((o) => o.free);
  const shown = options.filter((o) => !o.free).map((o) => ({ id: o.id, label: o.label, description: o.description }));
  const common = {
    title,
    eyebrow,
    options: shown,
    allowText: free ? ("other" as const) : false,
    otherId: free?.id ?? "other",
    autoFocus: !phone,
    answered: false,
  };
  return (
    <FluidDock label="Claude's question" phone={phone} onTerminal={onTerminal} onDismiss={onDismiss}>
      {tabs}
      {multi ? (
        <QuestionCard
          {...common}
          selection="multiple"
          value={options.filter((o) => o.checked).map((o) => o.id)}
          onValueChange={(next) => {
            const was = options.filter((o) => o.checked).map((o) => o.id);
            const flip = next.find((id) => !was.includes(id)) ?? was.find((id) => !next.includes(id));
            if (flip && flip !== free?.id) onPick(flip);
          }}
          submitLabel={last ? "Review answers" : "Next question"}
          onSubmit={(a) => (free && a.text ? onOther(free.id, a.text) : onNext())}
        />
      ) : (
        <QuestionCard
          {...common}
          selection="single"
          value={options.find((o) => o.selected && !o.free)?.id ?? null}
          onValueChange={(id) => id && id !== free?.id && onPick(id)}
          onSubmit={(a) => {
            if (free && a.value === free.id && a.text) onOther(free.id, a.text);
            else if (a.value) onPick(a.value);
          }}
        />
      )}
    </FluidDock>
  );
}
