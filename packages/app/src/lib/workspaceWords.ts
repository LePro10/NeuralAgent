/** What removing a workspace does, before it is done: agents that run there end (the daemon closes their sessions). */
export function removalText(running: number): string {
  const stays = "The folder and its files stay on the computer.";
  if (!running) return stays;
  return `${running === 1 ? "Its running agent ends" : `Its ${running} running agents end`}. ${stays}`;
}
