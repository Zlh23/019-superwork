export function checkTestRunForTag(report, commit) {
  const problems = [];
  if (!report || report.schemaVersion !== 4) problems.push("报告格式无效");
  if (report?.commit !== commit) problems.push("报告 commit 与当前 HEAD 不一致");
  if (report?.scope?.kind !== "project") problems.push("Tag 发布必须使用完整项目测试运行，不能使用局部目标运行");
  if (report?.complete !== true || report?.exitCode !== 0 || report?.state !== "passed") problems.push("报告不完整或运行未通过");
  if (!Array.isArray(report?.cases) || report.cases.length === 0) problems.push("报告没有测试项");
  for (const item of report?.cases || []) {
    if (!Array.isArray(item.targetIds) || item.targetIds.length === 0) problems.push(`${item.testId}: 没有关联 Superwork 目标`);
    if (item.state !== "passed") problems.push(`${item.testId}: ${item.state}`);
    if (!item.expectedOutput?.trim()) problems.push(`${item.testId}: 缺少预期结果`);
    if (!item.actualOutput?.trim()) problems.push(`${item.testId}: 缺少实际输出证据`);
    if (item.requiresReview && item.review?.state !== "accepted") problems.push(`${item.testId}: 语义审查 ${item.review?.state || "缺失"}`);
  }
  return problems;
}
