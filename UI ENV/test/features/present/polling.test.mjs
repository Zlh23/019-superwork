import test from "node:test";
import assert from "node:assert/strict";
import {
  nextPresentPollDelay,
  PRESENT_PENDING_POLL_MS,
  PRESENT_IDLE_BASE_MS,
  PRESENT_IDLE_MAX_MS,
} from "../../../src/Floating/present/polling.ts";

test("Present polling：pending 保持 800ms", () => {
  assert.equal(
    nextPresentPollDelay({ session: { status: "pending" } }, 9),
    PRESENT_PENDING_POLL_MS,
  );
});

test("Present polling：无会话指数退避并封顶", () => {
  assert.equal(nextPresentPollDelay({ session: null }, 0), PRESENT_IDLE_BASE_MS);
  assert.equal(nextPresentPollDelay({ session: null }, 1), 10_000);
  assert.equal(nextPresentPollDelay(null, 2), 20_000);
  assert.equal(nextPresentPollDelay(null, 8), PRESENT_IDLE_MAX_MS);
});
