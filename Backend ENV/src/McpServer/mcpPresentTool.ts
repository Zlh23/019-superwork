import {
  askAndWaitPresent,
  type PresentQuestion,
} from "@backend/PresentStore/store";

type JsonRpcId = string | number | null;

function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

export const PRESENT_TOOL = {
  name: "present",
  description: "向工作台 UI 弹出选项问题并阻塞等待人答完。返回问答全文。每题末尾有自定义答案。",
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", description: "问题包标题" },
      questions: {
        type: "array",
        description: "问题列表；每题至少一个预设选项，UI 会自动追加自定义",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            prompt: { type: "string" },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: { id: { type: "string" }, label: { type: "string" } },
                required: ["id", "label"],
              },
            },
          },
          required: ["id", "prompt", "options"],
        },
      },
      timeoutMs: { type: "number", description: "最长等待毫秒，默认 30 分钟" },
    },
    required: ["questions"],
  },
};

export async function servePresent(
  id: JsonRpcId,
  args: { title?: string; questions?: PresentQuestion[]; timeoutMs?: number },
) {
  try {
    const view = await askAndWaitPresent(
      { title: args.title, questions: args.questions || [] },
      args.timeoutMs,
    );
    const text = view.resultText || "（空回答）";
    return rpcResult(id, {
      content: [{
        type: "text",
        text: JSON.stringify({ ok: true, body: text, resultText: text, replies: view.session?.replies || [] }),
      }],
      isError: false,
    });
  } catch (err) {
    return rpcResult(id, {
      content: [{ type: "text", text: JSON.stringify({ ok: false, reason: String((err as Error).message || err) }) }],
      isError: true,
    });
  }
}
