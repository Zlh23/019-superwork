/**
 * DesignReview 源码批注纯语义规则。只校验 ProjectDocuments 已解析记录的业务枚举、
 * 正文/方案字段与 Human 方案选择合法性；不重复 marker/YAML/key/anchor 结构解析，
 * 不读写文件、不访问 sourceRevision、不编译 Flow、不校验投影 target、不读写 legacy Store。
 * 两个函数均为纯函数：不改动输入、不因畸形直接输入抛异常，畸形输入返回失败结果。
 */

/** Backend Types 权威形状：ProjectDocuments 内部解析结果（此处仅取语义校验所需字段）。 */
export type SourceAnnotationInput = {
  sourceFile: string;
  key: string;
  markerRange: { startByte: number; endByte: number };
  anchorRange: { startByte: number; endByte: number };
  anchorText: string;
  record: {
    title?: string;
    message: string;
    kind: string;
    severity: string;
    placement: string;
    solutions: Array<{ id: string; title: string; description?: string }>;
    selectedSolutionId: string | null;
  };
};

/** Backend Types 权威形状：DesignReview 局部批注/选择规则结果。 */
export type AnnotationRuleResult = {
  ok: boolean;
  diagnostics: string[];
};

const KINDS = new Set(["debug", "description"]);
const SEVERITIES = new Set(["note", "suggestion", "warning"]);
const PLACEMENTS = new Set(["auto", "top", "right", "bottom", "left"]);

const isObj = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 仅当值为字符串时返回 trim 后文本，否则 null（用于枚举/非空判定）。 */
const trimmed = (value: unknown): string | null =>
  typeof value === "string" ? value.trim() : null;

/** 诊断标签：每条诊断须可按 sourceFile 与 annotation key 定位。 */
const label = (sourceFile: unknown, key: unknown): string =>
  `${String(sourceFile)} [${String(key)}]`;

/** 逐记录累计语义诊断；畸形输入不抛异常，只产出诊断。 */
function validateRecord(input: unknown, diagnostics: string[]): void {
  const sourceFile = isObj(input) ? input.sourceFile : undefined;
  const key = isObj(input) ? input.key : undefined;
  const tag = label(sourceFile, key);
  const record = isObj(input) ? input.record : undefined;
  if (!isObj(record)) {
    diagnostics.push(`${tag}：record 必须是对象`);
    return;
  }

  const kind = trimmed(record.kind);
  if (kind === null || !KINDS.has(kind)) diagnostics.push(`${tag}：kind 必须为 debug 或 description`);

  const severity = trimmed(record.severity);
  if (severity === null || !SEVERITIES.has(severity)) diagnostics.push(`${tag}：severity 必须为 note、suggestion 或 warning`);

  const placement = trimmed(record.placement);
  if (placement === null || !PLACEMENTS.has(placement)) diagnostics.push(`${tag}：placement 必须为 auto、top、right、bottom 或 left`);

  const message = trimmed(record.message);
  if (message === null || message === "") diagnostics.push(`${tag}：message 必须为非空字符串`);

  if (record.title !== undefined) {
    const title = trimmed(record.title);
    if (title === null || title === "") diagnostics.push(`${tag}：可选 title 若提供则须非空`);
  }

  // solutions 必须是数组；畸形（非数组）产出诊断，不抛异常。
  const solutionIds = new Set<string>();
  if (!Array.isArray(record.solutions)) {
    diagnostics.push(`${tag}：solutions 必须是数组`);
  } else {
    record.solutions.forEach((solution, index) => {
      const solTag = `${tag} solutions[${index}]`;
      if (!isObj(solution)) {
        diagnostics.push(`${solTag} 必须是对象`);
        return;
      }
      const id = trimmed(solution.id);
      if (id === null || id === "") diagnostics.push(`${solTag} id 必须为非空字符串`);
      else if (solutionIds.has(id)) diagnostics.push(`${solTag} id 在该批注内重复：${id}`);
      else solutionIds.add(id);
      const solTitle = trimmed(solution.title);
      if (solTitle === null || solTitle === "") diagnostics.push(`${solTag} title 必须为非空字符串`);
      if (solution.description !== undefined) {
        const desc = trimmed(solution.description);
        if (desc === null || desc === "") diagnostics.push(`${solTag} 可选 description 若提供则须非空`);
      }
    });
  }

  if (kind === "description" && Array.isArray(record.solutions) && record.solutions.length) {
    diagnostics.push(`${tag}：description 批注不得包含 solutions`);
  }

  // selectedSolutionId 为 null 或引用该记录现有 solution id。
  const selected = record.selectedSolutionId;
  if (selected !== null) {
    const sel = trimmed(selected);
    if (sel === null || sel === "") diagnostics.push(`${tag}：selectedSolutionId 必须为 null 或字符串`);
    else if (!solutionIds.has(sel)) diagnostics.push(`${tag}：selectedSolutionId 引用不存在的 solution id：${sel}`);
  }
}

/**
 * 对每条 SourceAnnotationInput 累计语义诊断（枚举、正文、方案唯一性与选择引用），
 * 诊断带 sourceFile 与 annotation key。不抛异常、不改写输入。
 */
export function validateSourceAnnotations(records: SourceAnnotationInput[]): AnnotationRuleResult {
  const diagnostics: string[] = [];
  if (!Array.isArray(records)) {
    diagnostics.push("records 必须是数组");
    return { ok: false, diagnostics };
  }
  for (const input of records) validateRecord(input, diagnostics);
  return { ok: diagnostics.length === 0, diagnostics };
}

/**
 * 定位唯一源码 key，验证方案选择合法性：非 null 选择只允许 debug 批注且须匹配其 solution id；
 * null 表示清除，对唯一存在的任意 kind 均有效。不读写文件/Store、不保存状态。
 */
export function validateAnnotationSelection(
  records: SourceAnnotationInput[],
  annotationKey: string,
  solutionId: string | null,
): AnnotationRuleResult {
  const diagnostics: string[] = [];
  if (!Array.isArray(records)) {
    diagnostics.push("records 必须是数组");
    return { ok: false, diagnostics };
  }
  const matches = records.filter((input) => isObj(input) && input.key === annotationKey);
  if (matches.length !== 1) {
    diagnostics.push(`${String(annotationKey)}：批注 key 必须唯一存在，实际 ${matches.length} 个`);
    return { ok: false, diagnostics };
  }

  // null 表示清除选择，对唯一匹配的任意 kind 均有效。
  if (solutionId === null) return { ok: true, diagnostics };

  const record = isObj(matches[0].record) ? matches[0].record : undefined;
  const tag = label(matches[0].sourceFile, matches[0].key);
  if (!isObj(record)) {
    diagnostics.push(`${tag}：record 必须是对象`);
    return { ok: false, diagnostics };
  }
  const kind = trimmed(record.kind);
  if (kind !== "debug") diagnostics.push(`${tag}：非 null 方案选择只允许 debug 批注`);
  const solutionIds = new Set<string>();
  if (Array.isArray(record.solutions)) {
    for (const solution of record.solutions) {
      if (isObj(solution)) {
        const id = trimmed(solution.id);
        if (id) solutionIds.add(id);
      }
    }
  }
  const sel = trimmed(solutionId);
  if (sel === null || sel === "") diagnostics.push(`${tag}：solutionId 必须为非空字符串或 null`);
  else if (!solutionIds.has(sel)) diagnostics.push(`${tag}：solutionId 不属于该批注的 solution id：${sel}`);
  return { ok: diagnostics.length === 0, diagnostics };
}
