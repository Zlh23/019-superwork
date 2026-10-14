// W-01：Workspace 结果归一纯函数（见 _docs/_Backend-ENV/Workspace/diagnostic-outcome.md）。
// 只归一 Workspace 已得到的最终状态与诊断数组；不解析诊断文本、不决定底层诊断等级、
// 不做协议包装。调用时机与传入内容由 project-workflows 编排决定。

type NormalizedValidationOutcome = { ok: boolean; errors: string[]; warnings: string[] };

/**
 * 稳定去重 errors/warnings（保留首次出现及顺序），同一文本同时出现在 errors 时只保留
 * error；按当前规则计算 ok（status 为 200 且归一后的 errors 为空）。纯函数，不修改输入。
 */
export function normalizeValidationOutcome(
  status: number,
  errors: string[],
  warnings: string[],
): NormalizedValidationOutcome {
  const normalizedErrors: string[] = [];
  const seenErrors = new Set<string>();
  for (const text of errors) {
    if (seenErrors.has(text)) continue;
    seenErrors.add(text);
    normalizedErrors.push(text);
  }

  const normalizedWarnings: string[] = [];
  const seenWarnings = new Set<string>();
  for (const text of warnings) {
    if (seenErrors.has(text)) continue;
    if (seenWarnings.has(text)) continue;
    seenWarnings.add(text);
    normalizedWarnings.push(text);
  }

  return {
    ok: status === 200 && normalizedErrors.length === 0,
    errors: normalizedErrors,
    warnings: normalizedWarnings,
  };
}
