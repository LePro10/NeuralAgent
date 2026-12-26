// "Ask NeuralCore": the optional link to the user's own NeuralCore (docs/notes/neuralcore.md).
// Nothing here is reachable unless the connected daemon advertises "neuralcore", which it only
// does when a Core URL and token are configured. Search notes or mail, open a hit to read it.
import { Banner, SearchField, SegmentedControl, SettingRow, SettingsGroup, Spinner } from "fluid-goo";
import { Dialog } from "./Dialog";
import { useState } from "react";
import { create } from "zustand";
import { useClient, useDaemon } from "../lib/store";

const useCoreDialog = create<{ open: boolean }>(() => ({ open: false }));
export const openCoreDialog = () => useCoreDialog.setState({ open: true });

/** True when this daemon has a Core connected (else the palette entry and the dialog do not exist). */
export const useCoreAvailable = () => useDaemon((c) => c.status === "open" && c.has("neuralcore"));

interface Hit {
  ref: string;
  id?: string;
  title: string;
  detail?: string;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** The Core's German field names, as one list of hits. */
export function hitsOf(kind: "notes" | "mail", res: unknown): Hit[] {
  const r = (res ?? {}) as Record<string, unknown>;
  const list = (kind === "mail" ? r.mails : r.treffer) as Record<string, unknown>[] | undefined;
  return (Array.isArray(list) ? list : []).map((h) =>
    kind === "mail"
      ? { ref: str(h.ref) ?? `mail:${str(h.id) ?? ""}`, id: str(h.id), title: str(h.betreff) ?? "(no subject)", detail: [str(h.von), str(h.auszug)].filter(Boolean).join(" · ") }
      : { ref: str(h.ref) ?? "", title: str(h.titel) ?? str(h.ref) ?? "", detail: str(h.l0) ?? str(h.abschnitt) },
  );
}

export function CoreDialog() {
  const open = useCoreDialog((s) => s.open);
  const client = useClient();
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"notes" | "mail">("notes");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [text, setText] = useState<{ ref: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (k: "notes" | "mail") => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError(undefined);
    setText(null);
    setKind(k);
    try {
      const op = k === "mail" ? { kind: "mail_search" as const, query: q.trim() } : { kind: "search" as const, query: q.trim() };
      setHits(hitsOf(k, await client.req({ m: "core_query", p: { op } })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "NeuralCore did not answer");
    } finally {
      setBusy(false);
    }
  };

  const read = async (h: Hit) => {
    setBusy(true);
    setError(undefined);
    try {
      const op = kind === "mail" && h.id ? { kind: "mail_get" as const, id: h.id } : { kind: "get" as const, refs: [h.ref] };
      const res = (await client.req({ m: "core_query", p: { op } })) as { text?: string; ergebnisse?: { text?: string }[] };
      setText({ ref: h.ref, body: res.text ?? res.ergebnisse?.[0]?.text ?? "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "NeuralCore did not answer");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => useCoreDialog.setState({ open: o })} size="md" title="Ask NeuralCore">
      <form
        className="na-core"
        onSubmit={(e) => {
          e.preventDefault();
          void run(kind);
        }}
      >
        <SearchField autoFocus aria-label="Search your NeuralCore" placeholder={kind === "notes" ? "Search your notes" : "Search your mail"} value={q} onChange={(e) => setQ(e.currentTarget.value)} onClear={() => (setQ(""), setHits(null), setText(null))} autoCorrect="off" spellCheck={false} />
        <SegmentedControl<"notes" | "mail">
          size="sm"
          aria-label="Search in"
          options={[
            { value: "notes", label: "Notes" },
            { value: "mail", label: "Mail" },
          ]}
          value={kind}
          onValueChange={(k) => (setKind(k), setHits(null), setText(null), void run(k))}
        />
        {busy && (
          <p className="na-core__status" role="status">
            <Spinner size="sm" aria-hidden /> Asking your NeuralCore…
          </p>
        )}
        {error && (
          <Banner tone="danger" size="sm">
            {error}
          </Banner>
        )}
        {hits && hits.length === 0 && !error && !busy && <p className="na-core__status">Nothing found. Try other words.</p>}
      </form>
      {hits && hits.length > 0 && (
        <SettingsGroup>
          {hits.map((h) => (
            <SettingRow key={h.ref + (h.id ?? "")} label={h.title} description={h.detail} onClick={() => void read(h)} />
          ))}
        </SettingsGroup>
      )}
      {text && <pre className="na-core__text">{text.body}</pre>}
    </Dialog>
  );
}
