// Files explorer (D67), phones: each folder and each file is its own page in the router
// (lib/phoneRoute.ts), so Android back and browser back walk up the way you came. Both sit in the
// phone's page frame (its NavigationBar); the folder's path is the crumbs under the bar.
import type { FileListing } from "@neuralagent/protocol";
import { EmptyState } from "fluid-goo";
import { useCallback, useState } from "react";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { useDaemon } from "../../lib/store";
import { PhonePageFrame } from "../phone/PhonePageFrame";
import { useFileActions } from "./actions";
import { FileViewer } from "./FileViewer";
import { Crumbs, crumbsFor } from "./Crumbs";
import { FolderView } from "./FolderView";
import { baseName } from "./model";
import { useFilesSupported } from "./support";

/** A folder further up: back to its page when it is already under this one, else a new page. */
function goUp(ws: string, root: string, path: string) {
  const { tab, stack } = usePhoneNav.getState();
  const i = stack.findIndex((r) => r.k === "files" && r.ws === ws && (r.path ?? root) === path);
  if (i >= 0) phoneRouter().go({ tab, stack: stack.slice(0, i + 1) });
  else phoneRouter().push({ k: "files", ws, path });
}

function Gone({ title, description }: { title: string; description: string }) {
  return (
    <PhonePageFrame title="Files">
      <div className="na-phone__center">
        <EmptyState illustration="files" title={title} description={description} />
      </div>
    </PhonePageFrame>
  );
}

const Unsupported = () => <Gone title="Update NeuralAgent on the computer" description="Files need the newest NeuralAgent on the computer this device controls." />;

export function FilesFolderPage({ ws, path }: { ws: string; path?: string }) {
  const w = useDaemon((c) => c.state?.workspaces.find((x) => x.id === ws));
  const supported = useFilesSupported();
  const actions = useFileActions({ workspaceId: ws, phone: true, onSent: (sid) => phoneRouter().openAgent(sid) });
  const [listing, setListing] = useState<FileListing | null>(null);
  const onListing = useCallback((l: FileListing | null) => setListing(l), []);
  if (supported === false) return <Unsupported />;
  const at = path ?? w?.path;
  if (!at) return <Gone title="This project is gone" description="It was removed on the computer." />;
  const root = listing?.root ?? w?.path ?? at;
  const crumbs = crumbsFor(listing, at, root, w?.name ?? listing?.root_name ?? "Files");
  const here = listing?.path ?? at;
  const atRoot = here === root || (!listing && !path);
  const title = atRoot ? (w?.name ?? listing?.root_name ?? baseName(at)) : baseName(here);
  return (
    <>
      <PhonePageFrame title={title} eyebrow={atRoot ? "Files" : undefined} header={crumbs.length > 1 ? <Crumbs crumbs={crumbs} onGo={(p) => goUp(ws, root, p)} /> : undefined}>
        <FolderView
          path={at}
          workspaceId={ws}
          phone
          actions={actions}
          onListing={onListing}
          onOpenFolder={(p) => phoneRouter().push({ k: "files", ws, path: p })}
          onOpenFile={(e) => phoneRouter().push({ k: "file", ws, path: e.path })}
        />
      </PhonePageFrame>
      {actions.sheet}
    </>
  );
}

export function FilePage({ ws, path }: { ws: string; path: string }) {
  const supported = useFilesSupported();
  const actions = useFileActions({ workspaceId: ws, phone: true, onSent: (sid) => phoneRouter().openAgent(sid) });
  if (supported === false) return <Unsupported />;
  return (
    <FileViewer
      path={path}
      workspaceId={ws}
      phone
      actions={actions}
      onOpenFile={(p) => phoneRouter().push({ k: "file", ws, path: p })}
      chrome={({ title, eyebrow, note, tools, body, editing }) => (
        <PhonePageFrame title={title} eyebrow={[eyebrow, note?.toLowerCase()].filter(Boolean).join(" · ")} actions={tools} className={editing ? "na-file-page na-file-page--editing" : "na-file-page"}>
          {body}
        </PhonePageFrame>
      )}
    />
  );
}
