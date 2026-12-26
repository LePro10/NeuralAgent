// An agent CLI's real mark, drawn into the page's HTML when the site is built: the same shapes as in the app
// (packages/ui/ui/lib/agentMarks.ts). Decorative: the agent's name stands beside it.
import { agentMarkSvg, type MarkTone } from "@neuralagent/ui/lib/agentMarks.ts";

export function AgentMark({ id, size = 20, tone = "mono" }: { id: string; size?: number; tone?: MarkTone }) {
  return <span dangerouslySetInnerHTML={{ __html: agentMarkSvg(id, { size, tone }) }} />;
}
