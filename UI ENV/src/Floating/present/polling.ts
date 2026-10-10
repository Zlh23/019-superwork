export const PRESENT_PENDING_POLL_MS = 800;
export const PRESENT_IDLE_BASE_MS = 5_000;
export const PRESENT_IDLE_MAX_MS = 30_000;

export type PresentPollState = {
  session: { status: "pending" | "done" } | null;
};

/** pending 要实时；idle/error 逐步退避，窗口 focus 会另行触发即时检查。 */
export function nextPresentPollDelay(
  answer: PresentPollState | null,
  idleRounds: number,
): number {
  if (answer?.session?.status === "pending") return PRESENT_PENDING_POLL_MS;
  const rounds = Math.max(0, Math.floor(idleRounds));
  return Math.min(PRESENT_IDLE_BASE_MS * 2 ** rounds, PRESENT_IDLE_MAX_MS);
}
