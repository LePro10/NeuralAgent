/**
 * QuestionCard in the fluid design (D94): Fluid Goo's `QuestionCard`, one per question.
 *
 *  ours                          Fluid Goo
 *  questions[] (wizard)       →  one card per step (keyed, so each step pours in fresh); its Submit
 *                                reads "Next" until the last step, which sends all answers
 *  short / title + step dots  →  eyebrow ("Time · 2 of 3"), with a back button from step 2 on
 *  multiple                   →  selection="multiple" (checkbox cards); otherwise single (radio
 *                                cards with the travelling accent drop)
 *  free (default true)        →  allowText="other": an "Other…" option that opens a field
 *  onSkip                     →  Skip on the first step
 */
import { ChevronLeftIcon, QuestionCard as GooQuestionCard, type QuestionAnswer } from 'fluid-goo';
import { useState } from 'react';
import { haptic } from '../../lib/haptics';
import type { Answer, QuestionCardProps } from './QuestionCard';

const OTHER = '__other';

export function FluidQuestionCard({ questions, onSubmit, onSkip, title = 'Needs your answer', className }: QuestionCardProps) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>(() => questions.map(() => ({ picked: [] })));
  const q = questions[step];
  const last = step === questions.length - 1;

  const done = (a: QuestionAnswer<string | string[] | null>) => {
    const picked = (Array.isArray(a.value) ? a.value : a.value ? [a.value] : []).filter((v) => v !== OTHER);
    const next = answers.map((x, i) => (i === step ? { picked, text: a.text.trim() || undefined } : x));
    setAnswers(next);
    if (last) { haptic('heavy'); onSubmit(next); } else { haptic('select'); setStep(step + 1); }
  };

  const eyebrow = (
    <span className="inline-flex items-center gap-1.5">
      {step > 0 && (
        <button type="button" aria-label="Previous question" onClick={() => setStep(step - 1)}
          className="relative -ml-1 grid h-5 w-5 place-items-center rounded-full after:absolute after:-inset-3 after:content-['']" style={{ color: 'var(--fg-accent)' }}>
          <ChevronLeftIcon size={12} weight="semibold" />
        </button>
      )}
      {q.short ?? title}
      {questions.length > 1 && <span style={{ color: 'var(--fg-label-tertiary)' }}>· {step + 1} of {questions.length}</span>}
    </span>
  );
  const options = q.options.map((o) => ({ id: o, label: o }));
  const prev = answers[step];
  const common = {
    title: q.question, eyebrow, options, className,
    allowText: q.free === false ? false : ('other' as const), otherId: OTHER, defaultText: prev.text ?? '',
    submitLabel: last ? 'Send' : 'Next', answered: false,
    onSkip: step === 0 && onSkip ? () => { onSkip(); } : undefined,
  };
  return q.multiple
    ? <GooQuestionCard key={step} {...common} selection="multiple" context="Pick any" defaultValue={prev.picked} onSubmit={done} />
    : <GooQuestionCard key={step} {...common} selection="single" defaultValue={prev.picked[0] ?? null} onSubmit={done} />;
}
