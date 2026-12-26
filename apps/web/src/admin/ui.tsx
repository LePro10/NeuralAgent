// Small shared pieces of the admin screens, all built from Fluid Goo parts.
import { inOrder } from "@neuralagent/ui";
import { Banner, Button, Dialog, EmptyState, Skeleton, Stat, toast, type DialogAction } from "fluid-goo";
import { useEffect, useState, type ReactNode } from "react";
import type { Count } from "./api";

export const fail = (e: unknown) => toast.danger((e as Error).message);

/** Runs a user action, reloads the list and reports errors as a toast. */
export function useAction(reload: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  return {
    busy,
    run: async (key: string, fn: () => Promise<unknown>, done?: string) => {
      setBusy(key);
      try {
        await fn();
        if (done) toast(done);
        await reload();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(null);
      }
    },
  };
}

interface Ask {
  title: string;
  message: string;
  label: string;
  run: () => Promise<unknown> | unknown;
}

/** Destructive steps ask first, in Fluid Goo's alert. Returns the opener and the node to render once. */
export function useConfirm(): [(a: Ask) => void, ReactNode] {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [last, setLast] = useState<Ask | null>(null); // the words stay while the alert closes
  const shown = ask ?? last;
  const node = (
    <Dialog
      open={!!ask}
      onOpenChange={(o) => !o && setAsk(null)}
      size="sm"
      title={shown?.title}
      description={shown?.message}
      actions={inOrder<DialogAction>(
        {
          label: shown?.label ?? "OK",
          variant: "destructive",
          onClick: async () => {
            try {
              await shown?.run();
            } catch (e) {
              fail(e);
            }
          },
        },
        { label: "Cancel" },
      )}
    />
  );
  return [(a) => (setLast(a), setAsk(a)), node];
}

/** Narrow window: tables switch to one combined column. */
export function useNarrow(px = 700) {
  const q = `(max-width: ${px}px)`;
  const [narrow, setNarrow] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return narrow;
}

export function ErrorBanner({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <Banner tone="danger" title={title} actions={onRetry && <Button size="sm" variant="glass" onClick={onRetry}>Retry</Button>}>
      {message}
    </Banner>
  );
}

/** Skeleton rows while a list loads. */
export function ListSkeleton({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div className="na-admin__skeleton" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={56} shape="block" />
      ))}
    </div>
  );
}

export function StatSkeletons({ n }: { n: number }) {
  return (
    <div className="na-admin__stats">
      {Array.from({ length: n }, (_, i) => (
        <Stat key={i} label="" state="loading" compact />
      ))}
    </div>
  );
}

export const NoData = ({ title = "No data yet", description = "Numbers show up here once the app or website reports in." }: { title?: string; description?: string }) => (
  <EmptyState size="sm" title={title} description={description} />
);

/** Totals whose key starts with `prefix`, sorted desc. */
export function prefixed(totals: Record<string, number>, prefix: string): Count[] {
  return Object.entries(totals)
    .filter(([k]) => k.startsWith(prefix))
    .map(([k, n]) => ({ key: k.slice(prefix.length), n }))
    .sort((a, b) => b.n - a.n);
}
