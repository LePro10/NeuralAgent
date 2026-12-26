/**
 * The transcript's system lines as the library's `TranscriptNotice`: compaction, hooks, errors,
 * notifications, messages from other agents. One small symbol, secondary words, at most one
 * link. A background task's report and the carried-over summary open in place.
 */
import type { CvBlock, CvMessage } from "@neuralagent/protocol";
import { AgentMessage, PersonIcon, TerminalOutput, ToolStep } from "fluid-goo";
import { TranscriptNotice } from "fluid-goo/claude-code";
import { memo, useState } from "react";
import { textOf } from "./entries";
import { Markdown, useExternalLinks, useLinked } from "./Markdown";
import { Output } from "./tools";
import { taskLine } from "./toolText";
import { noticeOf } from "./transcriptData";

export function BlockNote({ block }: { block: CvBlock }) {
  const line = noticeOf(block);
  if (line) {
    return (
      <TranscriptNotice kind={line.kind} tone={line.tone} detail={line.detail}>
        {line.text}
      </TranscriptNotice>
    );
  }
  switch (block.k) {
    case "task_note": {
      const bad = block.status === "failed" || block.status === "killed";
      return (
        <ToolStep tool={block.kind === "bash" ? "Bash" : "Task"} status={bad ? "error" : "done"} title={taskLine(block.summary) || "A background task finished"}>
          {block.result?.trim() ? <Markdown text={block.result} compact /> : undefined}
        </ToolStep>
      );
    }
    case "shell":
      return (
        <ToolStep tool="Bash" target={block.command} defaultOpen>
          <Output text={block.stdout ?? ""} stderr={block.stderr} />
        </ToolStep>
      );
    // `duration` is the turn's footer (transcriptData.turnFooter).
    default:
      return null;
  }
}

function Summary({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <TranscriptNotice kind="summarized" action={{ label: open ? "Hide summary" : "Show summary", onClick: () => setOpen(!open) }}>
        Summary of the earlier conversation
      </TranscriptNotice>
      {open && (
        <div className="cc-aside">
          <Markdown text={text} compact />
        </div>
      )}
    </>
  );
}

/** A notice entry: command output, the carried-over summary, notifications, other agents. */
export const SystemEntry = memo(function SystemEntry({ m }: { m: CvMessage }) {
  const onLink = useExternalLinks();
  const text = textOf(m);
  const linked = useLinked(text);
  const special = m.blocks.find((b) => b.k !== "text" && b.k !== "image");
  if (m.kind === "output") return text ? <TerminalOutput text={text} maxLines={12} wrap copyable={false} /> : null;
  if (m.kind === "summary") return <Summary text={text} />;
  if (m.kind === "peer") {
    return (
      <>
        <TranscriptNotice kind="info" icon={<PersonIcon size={13} />}>
          From {m.from_name || m.from || "another agent"}
        </TranscriptNotice>
        {text && (
          <div className="cc-aside">
            <AgentMessage onClickCapture={onLink}>{linked}</AgentMessage>
          </div>
        )}
      </>
    );
  }
  if (special) {
    return (
      <>
        {m.blocks.map((b, i) => (b.k === "text" ? null : <BlockNote key={i} block={b} />))}
        {m.kind === "compact" && special.k !== "compact" && text && <TranscriptNotice kind="compacted">{text}</TranscriptNotice>}
      </>
    );
  }
  return text ? <TranscriptNotice kind="info">{text}</TranscriptNotice> : null;
});
