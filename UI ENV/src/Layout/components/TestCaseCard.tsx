"use client";

import { useEffect, useState } from "react";
import type { TestCase } from "@/shared/bridge/appBridge";

type TestCaseCardProps = {
  project: string;
  target: "main" | "demo";
  aspect: string;
  path: string;
  test: TestCase & Required<Pick<TestCase, "scenario" | "input" | "expectedOutput" | "evidence">>;
  index: number;
};

type TestSourceResponse = { path: string; content: string; ranges: Array<[number, number]>; error?: string };

function formatRanges(ranges: Array<[number, number]>) {
  return ranges.map(([start, end]) => start === end ? `${start} 行` : `${start}–${end} 行`).join("、");
}

export function TestCaseCard({ project, target, aspect, path, test, index }: TestCaseCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [source, setSource] = useState<TestSourceResponse | null>(null);
  const [error, setError] = useState("");
  const testLine = test.ranges[0]?.[0] || 0;
  const cardTitle = test.scenario.trim();

  useEffect(() => {
    if (!expanded || source) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      name: project,
      aspect,
      path,
      target,
      testName: test.name,
      testLine: String(testLine),
    });
    void fetch(`/api/project/source?${params}`, { signal: controller.signal })
      .then(async response => {
        const body = await response.json() as TestSourceResponse;
        if (!response.ok) throw new Error(body.error || "读取测试源码失败");
        if (typeof body.content !== "string" || !body.content.trim() || !Array.isArray(body.ranges) || body.ranges.length === 0) {
          throw new Error("找不到该测试用例的实际测试代码");
        }
        setSource(body);
      })
      .catch(reason => {
        if (reason instanceof Error && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "读取测试源码失败");
      });
    return () => controller.abort();
  }, [aspect, expanded, path, project, source, target, test.name, testLine]);

  return <details className="workbench-reading-test" onToggle={event => {
    const open = event.currentTarget.open;
    setExpanded(open);
    if (open) setError("");
  }}>
    <summary className="workbench-reading-test__summary">
      <span className="workbench-reading-test__title">{cardTitle}</span>
      <span className="workbench-reading-test__index">用例 {index + 1}</span>
    </summary>
    <div className="workbench-reading-test__body">
      <section className="workbench-reading-test__field"><h4>示例输入</h4><pre>{test.input}</pre></section>
      <section className="workbench-reading-test__field"><h4>预期输出</h4><pre>{test.expectedOutput}</pre></section>
      <section className="workbench-reading-test__field">
        <h4>实际测试代码</h4>
        {expanded&&!source&&!error ? <p className="workbench-reading-test__muted">读取测试源码…</p> : error ? <p className="workbench-reading-test__error" role="alert">{error}</p> : source ? <pre className="workbench-reading-test__code"><code>{source.content}</code></pre> : null}
      </section>
      <section className="workbench-reading-test__evidence">
        <h4>验证依据</h4>
        <p>{test.evidence}</p>
        {source ? <p>对应测试正文：第 {formatRanges(source.ranges)}</p> : null}
      </section>
    </div>
  </details>;
}
