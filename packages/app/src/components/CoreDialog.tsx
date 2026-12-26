// "Ask NeuralCore": the optional link to the user's own NeuralCore (docs/notes/neuralcore.md).
// Nothing here is reachable unless the connected daemon advertises "neuralcore", which it only
// does when a Core URL and token are configured. Search notes or mail, open a hit to read it.
import { Banner, Button, ChevronLeftIcon, SearchField, SegmentedControl, SettingRow, SettingsGroup, Spinner } from "fluid-goo";
import { Dialog } from "./Dialog";
import { useRef, useState } from "react";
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
  /** The hit that is open, in the list's place; its text once it has come. */
  const [text, setText] = useState<{ title: string; body: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // The last question counts: an answer to an older one is dropped.
  const asked = useRef(0);
  const ask = async (op: unknown, answer: (res: unknown) => void) => {
    const n = ++asked.current;
    setBusy(true);
    setError(undefined);
    try {
      const res = await client.req({ m: "core_query", p: { op } } as Parameters<typeof client.req>[0]);
      if (n === asked.current) answer(res);
    } catch (e) {
      if (n === asked.current) setError(e instanceof Error ? e.message : "NeuralCore did not answer");
    } finally {
      if (n === asked.current) setBusy(false);
    }
  };
  const drop = () => (asked.current++, setBusy(false), setError(undefined));

  const run = (k: "notes" | "mail") => {
    drop();
    setKind(k);
    setHits(null);
    setText(null);
    if (q.trim()) void ask({ kind: k === "mail" ? "mail_search" : "search", query: q.trim() }, (res) => setHits(hitsOf(k, res)));
  };
  const read = (h: Hit) => {
    setText({ title: h.title, body: null });
    void ask(kind === "mail" && h.id ? { kind: "mail_get", id: h.id } : { kind: "get", refs: [h.ref] }, (res) => {
      const r = res as { text?: string; ergebnisse?: { text?: string }[] };
      setText({ title: h.title, body: r.text ?? r.ergebnisse?.[0]?.text ?? "" });
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => useCoreDialog.setState({ open: o })} size="md" title={text ? text.title : "Ask NeuralCore"}>
      <div className="na-core">
        {!text && (
          <form
            className="na-core"
            onSubmit={(e) => {
              e.preventDefault();
              run(kind);
            }}
          >
            <SearchField autoFocus aria-label="Search your NeuralCore" placeholder={kind === "notes" ? "Search your notes" : "Search your mail"} value={q} onChange={(e) => setQ(e.currentTarget.value)} onClear={() => (drop(), setQ(""), setHits(null))} autoCorrect="off" spellCheck={false} />
            <SegmentedControl<"notes" | "mail">
              size="sm"
              className="na-core__in"
              aria-label="Search in"
              options={[
                { value: "notes", label: "Notes" },
                { value: "mail", label: "Mail" },
              ]}
              value={kind}
              onValueChange={run}
            />
          </form>
        )}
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
        {text ? (
          <>
            {text.body !== null && <pre className="na-core__text">{text.body}</pre>}
            <Button autoFocus variant="soft" size="sm" className="na-core__back" leadingIcon={<ChevronLeftIcon />} onClick={() => (drop(), setText(null))}>
              Back
            </Button>
          </>
        ) : hits && !busy && !hits.length && !error ? (
          <p className="na-core__status">Nothing found. Try other words.</p>
        ) : (
          hits &&
          hits.length > 0 && (
            <SettingsGroup>
              {hits.map((h) => (
                <SettingRow key={h.ref + (h.id ?? "")} label={h.title} description={h.detail} onClick={() => read(h)} />
              ))}
            </SettingsGroup>
          )
        )}
      </div>
    </Dialog>
  );
}
