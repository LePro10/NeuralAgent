// Files explorer: the git mark after a name, in words ("Modified", "New"; on a folder, what changed
// inside it). Symbols for files and folders are Fluid Goo's (`FileListItem`, `fileSymbolFor`).
import type { GitFileStatus } from "@neuralagent/protocol";
import { GIT_LABEL } from "./model";

/**
 * The word says it, the colour only echoes it (files.css). Words, not git's letters or a bare dot:
 * a mark nobody explains is a riddle on a phone.
 */
export function GitMark({ status, dir }: { status: GitFileStatus; dir?: boolean }) {
  const word = GIT_LABEL[status];
  return (
    <span className="na-git-mark" data-git={status} title={dir ? `${word} inside` : word}>
      {word}
      {dir && <span className="fg-visually-hidden"> inside</span>}
    </span>
  );
}
