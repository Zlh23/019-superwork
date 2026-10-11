"use client";

import { useState, type CSSProperties } from "react";
import { TypeRichText } from "@/Documents/components/TypeHover";

export type TestStatus = "pending" | "pass" | "fail";

export type TestRow = {
  /** 大义（卡片标题） */
  title?: string;
  in: string;
  out: string;
  /** 说明 */
  note: string;
  /** @deprecated 用 status；true 仅表示 pass */
  pass?: boolean;
  /** pending=未测灰 · pass=成功绿 · fail=失败红 */
  status?: TestStatus;
};

/** @deprecated 用 TestRow */
export type AiTestRow = TestRow;

export type PhaseTests = {
  title: string;
  rows?: TestRow[];
  /** @deprecated 同 rows */
  aiRows?: TestRow[];
  human?: string[];
  /** 兼容旧 markdown 回退 */
  body?: string;
};

type Props = {
  phases: PhaseTests[];
  className?: string;
  /** Domain 色：卡片表面跟流程图 actor 同色 */
  accentColor?: string;
};

function resolveStatus(r: TestRow): TestStatus {
  if (r.status === "pass" || r.status === "fail" || r.status === "pending") {
    return r.status;
  }
  return r.pass ? "pass" : "pending";
}

function rowTitle(r: TestRow): string {
  const t = (r.title || "").trim();
  if (t) return t;
  const n = (r.note || "").trim();
  if (n) return n;
  const inn = (r.in || "").trim();
  if (inn && inn !== "None") return inn;
  return "未命名用例";
}

function statusLabel(s: TestStatus): string {
  if (s === "pass") return "成功";
  if (s === "fail") return "失败";
  return "未测试";
}

/** 可折叠卡片列表：标题=大义；展开=输入 / 输出 / 说明；灰绿红三态 */
export function PhaseTestsTable({
  phases,
  className = "",
  accentColor,
}: Props) {
  const rows = (phases || []).flatMap((p) => p.rows || p.aiRows || []);
  const [open, setOpen] = useState<Record<number, boolean>>({});

  if (!rows.length) {
    return (
      <p className={`text-xs text-zinc-500 ${className}`.trim()}>没有测试用例</p>
    );
  }

  return (
    <div
      className={`phase-tests ${className}`.trim()}
      style={
        accentColor
          ? ({ ["--phase-accent"]: accentColor } as CSSProperties)
          : undefined
      }
    >
      <ul className="phase-tests-list">
        {rows.map((r, i) => {
          const status = resolveStatus(r);
          const expanded = !!open[i];
          const title = rowTitle(r);
          return (
            <li
              key={`${title}-${r.in}-${r.out}-${i}`}
              className={`phase-test-card is-${status}${expanded ? " is-open" : ""}${accentColor ? " has-accent" : ""}`}
            >
              <button
                type="button"
                className="phase-test-card-head"
                aria-expanded={expanded}
                onClick={() =>
                  setOpen((prev) => ({ ...prev, [i]: !prev[i] }))
                }
              >
                <span className="phase-test-card-mark" aria-hidden />
                <span className="phase-test-card-title">{title}</span>
                <span className="phase-test-card-status">{statusLabel(status)}</span>
                <span className="phase-test-card-chevron" aria-hidden>
                  {expanded ? "▾" : "▸"}
                </span>
              </button>
              {expanded ? (
                <div className="phase-test-card-body">
                  <div className="phase-test-field">
                    <span className="phase-test-field-label">输入</span>
                    <code className="phase-test-field-value">
                      <TypeRichText text={r.in || "None"} />
                    </code>
                  </div>
                  <div className="phase-test-field">
                    <span className="phase-test-field-label">输出</span>
                    <code className="phase-test-field-value">
                      <TypeRichText text={r.out || "None"} />
                    </code>
                  </div>
                  <div className="phase-test-field">
                    <span className="phase-test-field-label">说明</span>
                    <span className="phase-test-field-value is-note">
                      {(r.note || "").trim() ? (
                        <TypeRichText text={r.note} />
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
