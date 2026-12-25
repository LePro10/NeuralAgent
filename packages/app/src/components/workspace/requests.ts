// Something outside the workspace asks it to do something (the palette: "New Codex", "Split right"):
// the workspace on screen takes the request and runs it with its own operations, so there is one way
// an agent starts or a pane splits. A request for a workspace that is not mounted yet waits for it.
import { create } from "zustand";
import type { Profile } from "@neuralagent/protocol";

export interface WorkspaceRequest {
  workspaceId: string;
  start: Profile;
}

export const useWorkspaceRequest = create<{ request: WorkspaceRequest | null }>(() => ({ request: null }));

export const requestAgent = (workspaceId: string, start: Profile) => useWorkspaceRequest.setState({ request: { workspaceId, start } });

/** The request for this workspace, taken (it runs once). */
export function takeRequest(workspaceId: string): WorkspaceRequest | null {
  const { request } = useWorkspaceRequest.getState();
  if (request?.workspaceId !== workspaceId) return null;
  useWorkspaceRequest.setState({ request: null });
  return request;
}
