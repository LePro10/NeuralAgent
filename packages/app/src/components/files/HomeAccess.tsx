// Files explorer (D67): the home folder on phones, once it is allowed on the computer. The switch
// itself is in Settings → Remote access (settings/RemotePanel.tsx); the daemon ignores that field
// when a phone sends it, so it can only be turned on at the computer.
import { Row } from "@neuralagent/ui";
import { FolderOpen } from "lucide-react";
import { phoneRouter } from "../../lib/phoneRoute";
import { useDaemon, usePlatform } from "../../lib/store";

/** Phones, Projects tab: the home folder, once it is allowed on the computer. */
export function HomeFolderRow() {
  const platform = usePlatform();
  const on = useDaemon((c) => c.has("files") && c.state?.settings.remote_files_home === true);
  if (!on || platform.kind === "desktop") return null;
  return <Row Icon={FolderOpen} title="Home folder" chevron onClick={() => phoneRouter().push({ k: "files", ws: "home", path: "~" })} />;
}
