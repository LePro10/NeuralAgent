// Files explorer: the git mark after a name ("M", "A", …; a dot on a folder with changes inside).
// Symbols for files and folders are Fluid Goo's (`FileListItem`, `fileSymbolFor`).
import type { GitFileStatus } from "@neuralagent/protocol";
import { GIT_LABEL, GIT_LETTER } from "./model";

/** The letter says it, the colour only echoes it (files.css). */
export function GitMark({ status, dir }: { status: GitFileStatus; dir?: boolean }) {
  const label = dir ? `${GIT_LABEL[status]} inside` : GIT_LABEL[status];
  return (
    <span className="na-git-mark" data-git={status} title={label} aria-label={label} role="img">
      {dir ? "●" : GIT_LETTER[status]}
    </span>
  );
}
