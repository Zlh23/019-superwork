import { appendFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

export { test };

/** Register stable Superwork identity and the expected outcome for a node:test case. */
export function superworkTest(metadata, fileUrl, title, fn, options) {
  if (!metadata?.testId || !Array.isArray(metadata.targetIds) || typeof metadata.requiresReview !== "boolean" || !metadata.expectedOutput?.trim()) {
    throw new TypeError("superworkTest requires testId, targetIds, requiresReview, and expectedOutput");
  }
  const file = fileURLToPath(fileUrl);
  if (process.env.SUPERWORK_TEST_REGISTRY) {
    appendFileSync(process.env.SUPERWORK_TEST_REGISTRY, `${JSON.stringify({ ...metadata, file, title })}\n`);
  }
  return test(title, options || {}, fn);
}
