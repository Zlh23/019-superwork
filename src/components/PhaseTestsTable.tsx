"use client";

import { TypeRichText } from "@/components/TypeHover";

export type TestRow = {
  in: string;
  out: string;
  note: string;
  /** 是否成功：来自 docs/test/ 文件里的 [x]/[ ]，前端只读 */
  pass?: boolean;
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
};

/** 一张表：成功 | 输入 | 输出 | 说明（成功勾选只读，由 docs/test/ 文件写入） */
export function PhaseTestsTable({ phases, className = "" }: Props) {
  const rows = (phases || []).flatMap((p) => p.rows || p.aiRows || []);
  if (!rows.length) {
    return (
      <p className={`text-xs text-zinc-500 ${className}`.trim()}>没有测试用例</p>
    );
  }

  return (
    <div className={`phase-tests ${className}`.trim()}>
      <div className="phase-tests-scroll overflow-x-auto">
        <table className="phase-tests-table">
          <thead>
            <tr>
              <th className="pass-col">成功</th>
              <th>输入</th>
              <th>输出</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.in}-${r.out}-${i}`}>
                <td className="pass-col">
                  <input
                    type="checkbox"
                    checked={!!r.pass}
                    readOnly
                    tabIndex={-1}
                    aria-label={r.pass ? "已成功" : "未成功"}
                  />
                </td>
                <td>
                  <code>
                    <TypeRichText text={r.in || "None"} />
                  </code>
                </td>
                <td>
                  <code>
                    <TypeRichText text={r.out || "None"} />
                  </code>
                </td>
                <td className="note-col">
                  <TypeRichText text={r.note || ""} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
