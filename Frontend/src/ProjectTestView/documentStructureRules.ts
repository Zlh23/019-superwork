export type DocumentDiagnosticSeverity = "error" | "warning";

export type DocumentDiagnostic = {
  id: string;
  severity: DocumentDiagnosticSeverity;
  message: string;
};

export type DocumentStructureRule = {
  id: string;
  title: string;
  summary: string;
  checks: string;
  impact: string;
  matches: (message: string) => boolean;
};

export const documentStructureRules: DocumentStructureRule[] = [
  {
    id: "root-layout",
    title: "项目目录与 Environment",
    summary: "核对项目根目录与已登记 Environment 是否一一对应。",
    checks: "Environment 同名目录、Ref 参考资料目录、根目录中的额外项目项，以及 Agent Markdown 是否存在。",
    impact: "目录与文档不一致时，项目边界和 Agent 的项目约定无法被可靠识别。",
    matches: message => /项目根目录|Environment 文件夹|Environment「.*」对应的根目录项|缺少与 Environment/.test(message),
  },
  {
    id: "source-map",
    title: "Domain 源码归属",
    summary: "核对 Domain 的源码目录及行为说明是否齐全。",
    checks: "Domain 是否有正确且可读的源码目录、目录是否为空，以及有源码时是否记录 Feature。",
    impact: "源码无法归属或缺少 Feature 说明时，Agent 难以从项目文档理解代码行为。",
    matches: message => /源码|Feature 文档/.test(message),
  },
  {
    id: "interface-binding",
    title: "Interface 定义与项目图绑定",
    summary: "核对 Domain 中的 Interface 与项目图声明是否连接。",
    checks: "定义 Domain、Interface ID、调用方和外部 Environment 引用是否存在且唯一。",
    impact: "绑定缺失或指向错误会让关系图与实际接口契约脱节。",
    matches: message => /项目图 Interface|Domain「.*」的 Interface/.test(message),
  },
  {
    id: "domain-relations",
    title: "Domain 与 Environment 关系",
    summary: "核对图中的 Domain、外部 Environment 和回调关系。",
    checks: "关系目标是否存在、回调是否在同一 Environment，以及重复或自引用是否合理。",
    impact: "错误关系会使图展示不存在的调用路径或遗漏真正的边界。",
    matches: message => /项目图回调关系|项目图中 Domain|项目图外部 Environment|外部 Environment/.test(message),
  },
  {
    id: "test-catalog",
    title: "项目测试目录引用",
    summary: "校验独立 Test JSON 中的项目测试条目和引用。",
    checks: "四组条目的目标必须指向有效稳定 ID；自动化文件位于 Environment 根大小写精确的 Test/，workingDirectory 指向所属 Environment 根。",
    impact: "无效引用会让测试目录无法定位实际验证对象或执行文件。",
    matches: message => /Project 测试条目/.test(message),
  },
  {
    id: "document-contract",
    title: "Superwork 文档字段与接口契约",
    summary: "核对文档格式、必填字段及 Interface 操作描述。",
    checks: "JSON 文档结构、必填字段、Interface 描述、输入输出与示例是否完整。",
    impact: "文档无法解析或契约不完整时，工作台和 Agent 无法准确读取接口定义。",
    matches: message => /\.Superwork\/|Interface「.*缺少|Interface「.*操作/.test(message),
  },
];

export function buildDocumentDiagnostics(errors: string[], warnings: string[]): DocumentDiagnostic[] {
  return [
    ...errors.map((message, index) => ({ id: `error:${index}:${message}`, severity: "error" as const, message })),
    ...warnings.map((message, index) => ({ id: `warning:${index}:${message}`, severity: "warning" as const, message })),
  ];
}

export function ruleForDiagnostic(message: string): DocumentStructureRule {
  return documentStructureRules.find(rule => rule.matches(message)) ?? documentStructureRules[documentStructureRules.length - 1];
}
