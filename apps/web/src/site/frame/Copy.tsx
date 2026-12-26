/** A command to take along. The button works on every page (client.ts). */
export function CommandLine({ command }: { command: string }) {
  return (
    <div className="copy">
      <code>{command}</code>
      <button type="button" className="pill" data-copy={command}>Copy</button>
    </div>
  );
}
