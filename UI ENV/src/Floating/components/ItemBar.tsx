"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { nextPresentPollDelay } from "@/Floating/present/polling";

const CUSTOM_OPTION_ID = "__custom__";

type Option = { id: string; label: string };
type Item = {
  id: string;
  prompt: string;
  options: Option[];
};
type Turn = {
  questionId: string;
  question: string;
  answer: string;
};
type Answer = {
  session: {
    id: string;
    title: string;
    status: "pending" | "done";
    replies: Turn[];
  } | null;
  current: Item | null;
  progress: { at: number; total: number } | null;
  resultText?: string;
  error?: string;
};

async function fetchPresent(): Promise<Answer> {
  const res = await fetch("/api/present", { cache: "no-store" });
  return (await res.json()) as Answer;
}

/** Floating 浮层：MCP Present → 屏幕正中浮动选项窗；末选项为自定义答案 */
export function ItemBar() {
  const activeController = useRef(false);
  const [view, setView] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [mounted, setMounted] = useState(false);
  const [dismissedDone, setDismissedDone] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState("");

  useEffect(() => {
    activeController.current = true;
    setMounted(true);
    let cancelled = false;
    let inFlight = false;
    let timer: number | null = null;
    let idleRounds = 0;

    const schedule = (answer: Answer | null) => {
      if (cancelled) return;
      const pending = answer?.session?.status === "pending";
      const delay = nextPresentPollDelay(answer, idleRounds);
      idleRounds = pending ? 0 : idleRounds + 1;
      timer = window.setTimeout(() => void poll(), delay);
    };

    const poll = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const next = await fetchPresent();
        if (cancelled) return;
        setView(next);
        setErr("");
        if (next.session?.status === "pending") setDismissedDone(false);
        schedule(next);
      } catch (e) {
        if (cancelled) return;
        setErr(String((e as Error).message || e));
        schedule(null);
      } finally {
        inFlight = false;
      }
    };

    const checkNow = () => {
      if (cancelled || inFlight) return;
      if (timer != null) window.clearTimeout(timer);
      timer = null;
      idleRounds = 0;
      void poll();
    };

    void poll();
    window.addEventListener("focus", checkNow);
    return () => {
      activeController.current = false;
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
      window.removeEventListener("focus", checkNow);
    };
  }, []);

  // 换题时收起自定义输入
  useEffect(() => {
    setCustomOpen(false);
    setCustomText("");
    setErr("");
  }, [view?.current?.id]);

  const submitAnswer = async (choiceId: string, text?: string) => {
    if (!view?.current || busy) return;
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/present", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "answer",
          questionId: view.current.id,
          choiceId,
          customText: text,
        }),
      });
      const next = (await res.json()) as Answer & { error?: string };
      if (!activeController.current) return;
      if (!res.ok) throw new Error(next.error || "回答失败");
      setView(next);
      setCustomOpen(false);
      setCustomText("");
    } catch (e) {
      if (activeController.current) setErr(String((e as Error).message || e));
    } finally {
      if (activeController.current) setBusy(false);
    }
  };

  const onPick = (choiceId: string) => {
    if (choiceId === CUSTOM_OPTION_ID) {
      setCustomOpen(true);
      setErr("");
      return;
    }
    void submitAnswer(choiceId);
  };

  const onSubmitCustom = () => {
    const text = customText.trim();
    if (!text) {
      setErr("请填写自定义答案");
      return;
    }
    void submitAnswer(CUSTOM_OPTION_ID, text);
  };

  const onReseed = async () => {
    setBusy(true);
    setDismissedDone(false);
    try {
      const res = await fetch("/api/present", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "seed-env" }),
      });
      const next = (await res.json()) as Answer;
      if (activeController.current) setView(next);
    } finally {
      if (activeController.current) setBusy(false);
    }
  };

  const onClear = async () => {
    setBusy(true);
    try {
      await fetch("/api/present", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "clear" }),
      });
      if (!activeController.current) return;
      setView({ session: null, current: null, progress: null, resultText: "" });
      setDismissedDone(true);
    } finally {
      if (activeController.current) setBusy(false);
    }
  };

  if (!mounted || !view?.session) return null;

  const showDone = view.session.status === "done" && !dismissedDone;
  const showAsk = view.session.status === "pending" && !!view.current;
  if (!showDone && !showAsk) return null;

  const panel = showAsk ? (
    <div
      className="present-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Present 提问"
    >
      <div className="present-bar-head">
        <strong>{view.session.title}</strong>
        {view.progress ? (
          <span className="present-bar-meta">
            {view.progress.at}/{view.progress.total}
          </span>
        ) : null}
      </div>
      <p className="present-bar-prompt">{view.current!.prompt}</p>
      <div className="present-bar-options">
        {view.current!.options.map((o) =>
          o.id === CUSTOM_OPTION_ID ? (
            <div key={o.id} className="present-custom-block">
              <button
                type="button"
                className={`present-option-btn present-option-custom${customOpen ? " is-open" : ""}`}
                disabled={busy}
                onClick={() => onPick(o.id)}
              >
                {o.label}
              </button>
              {customOpen ? (
                <div className="present-custom-form">
                  <textarea
                    className="present-custom-input"
                    rows={3}
                    placeholder="写出你的答案…"
                    value={customText}
                    disabled={busy}
                    autoFocus
                    onChange={(e) => setCustomText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        onSubmitCustom();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="present-custom-submit"
                    disabled={busy}
                    onClick={onSubmitCustom}
                  >
                    提交自定义答案
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <button
              key={o.id}
              type="button"
              className="present-option-btn"
              disabled={busy}
              onClick={() => onPick(o.id)}
            >
              {o.label}
            </button>
          ),
        )}
      </div>
      {err ? <p className="present-bar-error">{err}</p> : null}
    </div>
  ) : (
    <div className="present-modal present-modal-done" role="status">
      <div className="present-bar-head">
        <strong>{view.session.title}</strong>
        <span className="present-bar-meta">已答完</span>
      </div>
      <div className="present-result-text">
        {(view.resultText || "")
          .split(/\n\n+/)
          .filter(Boolean)
          .map((block, i) => (
            <p key={i} className="present-result-block">
              {block.split("\n").map((line, j) => (
                <span key={j}>
                  {j > 0 ? <br /> : null}
                  {line}
                </span>
              ))}
            </p>
          ))}
      </div>
      <div className="present-modal-actions">
        <button
          type="button"
          className="present-bar-ghost"
          onClick={() => void onReseed()}
          disabled={busy}
        >
          再问一轮
        </button>
        <button
          type="button"
          className="present-bar-ghost"
          onClick={() => void onClear()}
          disabled={busy}
        >
          关闭
        </button>
      </div>
    </div>
  );

  return createPortal(
    <div className="present-overlay">{panel}</div>,
    document.body,
  );
}
