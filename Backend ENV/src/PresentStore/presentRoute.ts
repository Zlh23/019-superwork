import { NextResponse } from "next/server";
import {
  answerPresent,
  askAndWaitPresent,
  askPresent,
  clearPresent,
  getPresentView,
  seedEnvPresent,
  type PresentQuestion,
} from "@backend/PresentStore/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** 本机 Present 可长时间等人答题 */
export const maxDuration = 1800;

export async function GET() {
  return NextResponse.json(getPresentView());
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      op?: string;
      title?: string;
      questions?: PresentQuestion[];
      questionId?: string;
      choiceId?: string;
      customText?: string;
      timeoutMs?: number;
    };
    const op = String(body.op || "").trim();

    if (op === "ask") {
      return NextResponse.json(
        askPresent({ title: body.title, questions: body.questions || [] }),
      );
    }
    // AI / MCP：出题后阻塞到人答完，返回 resultText
    if (op === "ask_wait") {
      const view = await askAndWaitPresent(
        { title: body.title, questions: body.questions || [] },
        body.timeoutMs,
      );
      return NextResponse.json({
        ok: true,
        body: view.resultText,
        resultText: view.resultText,
        replies: view.session?.replies || [],
        session: view.session,
      });
    }
    if (op === "answer") {
      return NextResponse.json(
        answerPresent({
          questionId: String(body.questionId || ""),
          choiceId: String(body.choiceId || ""),
          customText:
            body.customText != null ? String(body.customText) : undefined,
        }),
      );
    }
    if (op === "seed-env") {
      return NextResponse.json(seedEnvPresent());
    }
    if (op === "clear") {
      return NextResponse.json(clearPresent());
    }
    return NextResponse.json({ error: "未知 op" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: String((err as Error).message || err), ok: false },
      { status: 400 },
    );
  }
}
