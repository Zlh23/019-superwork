/**
 * Present 会话：Backend 问人 → UI 出选项按钮 → HumanReply。
 * 进程内单例（本机单人工作台够用）。
 * 每题末尾固定追加「自定义」；人选自定义时答案存自由文本。
 */

export const CUSTOM_OPTION_ID = "__custom__";
export const CUSTOM_OPTION_LABEL = "自定义答案…";

export type PresentOption = { id: string; label: string };

export type PresentQuestion = {
  id: string;
  prompt: string;
  options: PresentOption[];
};

export type PresentReply = {
  questionId: string;
  question: string;
  answer: string;
};

export type PresentSession = {
  id: string;
  title: string;
  questions: PresentQuestion[];
  index: number;
  /** 按答题顺序：问题全文 + 答案全文（标签或自定义文本，不是选项 id） */
  replies: PresentReply[];
  status: "pending" | "done";
  updatedAt: number;
};

export type PresentView = {
  session: PresentSession | null;
  current: PresentQuestion | null;
  progress: { at: number; total: number } | null;
  /** 给人/Agent 读的「问：… / 答：…」列表 */
  resultText: string;
};

let session: PresentSession | null = null;

type Waiter = {
  sessionId: string;
  resolve: (view: PresentView) => void;
  reject: (err: Error) => void;
};

const waiters: Waiter[] = [];

const DEFAULT_WAIT_MS = 30 * 60 * 1000;

function rejectWaiters(sessionId: string | null, err: Error) {
  for (let i = waiters.length - 1; i >= 0; i--) {
    if (sessionId && waiters[i].sessionId !== sessionId) continue;
    waiters[i].reject(err);
    waiters.splice(i, 1);
  }
}

function resolveWaiters(sessionId: string, view: PresentView) {
  for (let i = waiters.length - 1; i >= 0; i--) {
    if (waiters[i].sessionId !== sessionId) continue;
    waiters[i].resolve(view);
    waiters.splice(i, 1);
  }
}

function now() {
  return Date.now();
}

/** 预设选项后固定挂上自定义（若已有同 id 则挪到末尾） */
function withCustomTail(options: PresentOption[]): PresentOption[] {
  const presets = options.filter((o) => o.id !== CUSTOM_OPTION_ID);
  return [
    ...presets,
    { id: CUSTOM_OPTION_ID, label: CUSTOM_OPTION_LABEL },
  ];
}

function formatResultText(replies: PresentReply[]): string {
  if (!replies.length) return "";
  return replies
    .map(
      (r, i) =>
        `${i + 1}. 问：${r.question}\n   答：${r.answer}`,
    )
    .join("\n\n");
}

export function getPresentView(): PresentView {
  if (!session) {
    return { session: null, current: null, progress: null, resultText: "" };
  }
  const total = session.questions.length;
  const current =
    session.status === "pending" && session.index < total
      ? session.questions[session.index]
      : null;
  return {
    session,
    current,
    progress: total ? { at: Math.min(session.index + 1, total), total } : null,
    resultText: formatResultText(session.replies),
  };
}

export function askPresent(input: {
  title?: string;
  questions: PresentQuestion[];
}): PresentView {
  const questions = (input.questions || [])
    .map((q) => ({
      id: String(q.id || "").trim(),
      prompt: String(q.prompt || "").trim(),
      options: withCustomTail(
        (q.options || [])
          .map((o) => ({
            id: String(o.id || "").trim(),
            label: String(o.label || "").trim(),
          }))
          .filter((o) => o.id && o.label && o.id !== CUSTOM_OPTION_ID),
      ),
    }))
    // 至少 1 个预设 + 自动追加的自定义
    .filter((q) => q.id && q.prompt && q.options.length >= 2);

  if (!questions.length) {
    throw new Error("Present 至少需要一题、每题至少一个预设选项");
  }

  if (session?.status === "pending") {
    rejectWaiters(session.id, new Error("Present 被新一轮提问替换"));
  }

  session = {
    id: "present-" + now(),
    title: String(input.title || "请选择").trim() || "请选择",
    questions,
    index: 0,
    replies: [],
    status: "pending",
    updatedAt: now(),
  };
  return getPresentView();
}

/**
 * 出题并阻塞直到人答完整包（或超时 / 被 clear）。
 * MCP Present 用这条，AI 才能拿到回答。
 */
export function askAndWaitPresent(
  input: {
    title?: string;
    questions: PresentQuestion[];
  },
  timeoutMs = DEFAULT_WAIT_MS,
): Promise<PresentView> {
  const view = askPresent(input);
  const sessionId = session!.id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = waiters.findIndex((w) => w.sessionId === sessionId);
      if (idx >= 0) waiters.splice(idx, 1);
      reject(new Error("Present 等待超时（人未答完）"));
    }, Math.max(1000, timeoutMs));

    waiters.push({
      sessionId,
      resolve: (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });

    // 若 ask 后已是 done（不应发生），立刻放行
    if (view.session?.status === "done") {
      resolveWaiters(sessionId, view);
    }
  });
}

export function answerPresent(input: {
  questionId: string;
  choiceId: string;
  customText?: string;
}): PresentView {
  if (!session || session.status !== "pending") {
    throw new Error("当前没有待答 Present");
  }
  const q = session.questions[session.index];
  if (!q || q.id !== input.questionId) {
    throw new Error("题目已切换，请刷新后再答");
  }
  const hit = q.options.find((o) => o.id === input.choiceId);
  if (!hit) throw new Error("无效选项");

  let answer: string;
  if (input.choiceId === CUSTOM_OPTION_ID) {
    const text = String(input.customText || "").trim();
    if (!text) throw new Error("请填写自定义答案");
    answer = text;
  } else {
    // 存选项文案，不存选项 id
    answer = hit.label;
  }

  session.replies.push({
    questionId: q.id,
    question: q.prompt,
    answer,
  });
  session.index += 1;
  session.updatedAt = now();
  if (session.index >= session.questions.length) {
    session.status = "done";
    const view = getPresentView();
    resolveWaiters(session.id, view);
    return view;
  }
  return getPresentView();
}

export function clearPresent(): PresentView {
  if (session) {
    rejectWaiters(session.id, new Error("Present 已取消"));
  }
  session = null;
  return getPresentView();
}

/** Environment 取舍问题包（工作台 Present 试用） */
export function seedEnvPresent(): PresentView {
  return askPresent({
    title: "三个 Environment 怎么定",
    questions: [
      {
        id: "impl-stage-boards",
        prompt:
          "实现 stage 只有 Agent↔Builder/Tester，图上还要不要画空的 UI / Backend 台板？",
        options: [
          {
            id: "always-three",
            label: "始终画三侧台板（与需求/文档同构图）",
          },
          {
            id: "hide-empty",
            label: "本 stage 无跨 ENV 消息时，不画空的 UI/Backend",
          },
          {
            id: "default-collapsed",
            label: "画出 UI/Backend，但默认折成 stub",
          },
        ],
      },
      {
        id: "collapse-entry-env",
        prompt:
          "折叠「拥有入口 event 的 ENV」（如文档 stage 的 Agent）时怎么处理？",
        options: [
          {
            id: "allow-stub",
            label: "允许：入口挂到 stub，阶段 Note 改写到 stub",
          },
          { id: "forbid", label: "禁止折叠当前 stage 的入口 ENV" },
          {
            id: "boundary-view",
            label: "可折，但自动切到只看边界 hop 的精简视图",
          },
        ],
      },
      {
        id: "builder-scope",
        prompt: "「Builder 每 ENV 一个」指哪一层？",
        options: [
          {
            id: "workspace-envs",
            label: "工作台自身的 UI/Backend/Agent 三侧",
          },
          {
            id: "target-project-envs",
            label: "被开发目标项目里声明的各 Environment",
          },
          {
            id: "one-for-now",
            label: "首版一个 Builder 打全部；每 ENV 一个只是长期备注",
          },
        ],
      },
      {
        id: "multi-collapse",
        prompt: "多个 ENV 同时折叠的成功标准？",
        options: [
          {
            id: "any-combo",
            label: "任意组合可折；有 hop 就须可读、无空 rect",
          },
          { id: "one-at-a-time", label: "同时最多折一个 ENV" },
          {
            id: "non-entry-only",
            label: "同时最多折非入口 ENV；入口按上一题",
          },
        ],
      },
    ],
  });
}
