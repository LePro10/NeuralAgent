// Something outside the workspace asks it to do something (the palette: "New Codex", "Split right"; a chat: a link to a file):
// the workspace on screen takes the request and runs it with its own operations, so there is one way
// an agent starts or a pane splits. A request for a workspace that is not mounted yet waits for it,
// but not for long: an agent that starts minutes later, when the computer is back, is a surprise.
import { create } from "zustand";
import type { Profile } from "@neuralagent/protocol";

export type WorkspaceAction = { start: Profile } | { act: "files"; path?: string; file?: string } | { act: "split-right" | "split-down" | "zoom" };

/** How long a request waits for its workspace. */
export const REQUEST_MS = 10_000;

export const useWorkspaceRequest = create<{ request: { workspaceId: string; at: number; action: WorkspaceAction } | null }>(() => ({ request: null }));

export const requestInWorkspace = (workspaceId: string, action: WorkspaceAction, at = Date.now()) => useWorkspaceRequest.setState({ request: { workspaceId, at, action } });

/** What was asked of this workspace, taken (it runs once). */
export function takeRequest(workspaceId: string, now = Date.now()): WorkspaceAction | null {
  const { request } = useWorkspaceRequest.getState();
  if (request?.workspaceId !== workspaceId) return null;
  useWorkspaceRequest.setState({ request: null });
  return now - request.at < REQUEST_MS ? request.action : null;
}
