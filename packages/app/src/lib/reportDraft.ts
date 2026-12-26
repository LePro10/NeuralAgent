// The problem report somebody is writing (Settings → Privacy and support): it stays until it is sent, whatever
// closes the page meanwhile. Only in memory: it is gone with the app.
import { create } from "zustand";

export interface ReportDraft {
  summary: string;
  details: string;
  /** null: not touched, the account's address stands in. */
  contact: string | null;
  logs: boolean;
  prompts: boolean;
}

export const EMPTY: ReportDraft = { summary: "", details: "", contact: null, logs: true, prompts: false };
export const useReportDraft = create<ReportDraft>(() => EMPTY);

/** Nothing, or something an answer can be sent to: the server drops the rest without a word. */
export const contactOk = (contact: string) => /^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim());

/** The report as it is sent (crates/na-daemon/src/telemetry.rs `send_report`): the person's words, then what the computer adds. */
export function wholeReport(d: Pick<ReportDraft, "summary" | "details"> & { contact: string }, diagnostics: string): string {
  let rest: unknown = diagnostics;
  try {
    rest = JSON.parse(diagnostics);
  } catch {
    /* shown as it came */
  }
  return JSON.stringify({ summary: d.summary, details: d.details, contact: d.contact.trim() || null, diagnostics: rest }, null, 2);
}
