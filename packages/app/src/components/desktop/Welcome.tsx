// Before there is a project: one step, the same on the first screen and on the Agents page (nothing jumps between them).
import { Button, EmptyState, FolderBadgePlusIcon } from "fluid-goo";
import { usePlatform, useUi } from "../../lib/store";
import { useAddWorkspace } from "./Sidebar";

export function Welcome({ offline }: { /** Out of reach, adding cannot work (the banner says why). */ offline: boolean }) {
  const platform = usePlatform();
  const add = useAddWorkspace();
  const setWorkspace = useUi((u) => u.setWorkspace);
  return (
    <div className="na-board__empty na-welcome">
      <EmptyState
        illustration="agents"
        title="Start with a project"
        description={
          offline
            ? `You can add one once ${platform.kind === "desktop" ? "NeuralAgent's background service" : "your computer"} answers again.`
            : "Choose its folder. Agents you start there run side by side, and keep running when you close the window."
        }
        actions={
          !offline && (
            <Button leadingIcon={<FolderBadgePlusIcon />} onClick={() => void add().then((id) => id && setWorkspace(id))}>
              Choose a folder…
            </Button>
          )
        }
      />
    </div>
  );
}
