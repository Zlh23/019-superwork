"use client";

import { useEffect, useState } from "react";
import type { TestOwner } from "../../../../Backend/src/ProjectData/acceptanceContract";
import type { CurrentTestStatus } from "../../../../Backend/src/ProjectValidation/testRunContract";

const labels = { passed: "通过", failed: "失败", stale: "已过期", untested: "未运行" };
const methods = { human: "人工观察", agent: "Agent 操作", device: "设备实测" };

export function OwnedTests({ projectKey, owner, revision }: { projectKey: string; owner: TestOwner; revision: number }) {
  const [status, setStatus] = useState<CurrentTestStatus>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/test-runs/current?" + new URLSearchParams({ projectKey }), { signal: controller.signal });
        if (!response.ok) throw new Error("测试结果读取失败");
        const next: CurrentTestStatus = await response.json();
        if (!controller.signal.aborted) {
          setStatus(next);
          setError("");
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      }
    }
    void load();
    return () => controller.abort();
  }, [projectKey, revision]);
  if (error) return <p className="workbench-empty" role="status">{error}</p>;
  if (!status) return <p className="workbench-empty">正在读取测试…</p>;
  const entries = (status.ownedTests ?? []).filter(test =>
    test.owner.kind === owner.kind && test.owner.domainId === owner.domainId && test.owner.id === owner.id);
  if (!entries.length) return <p className="workbench-empty">此项尚未登记测试</p>;
  return <div className="feature-details" aria-label="当前文档的测试" key={owner.domainId + ":" + owner.kind + ":" + owner.id}>
    {entries.map(test => {
      const result = status.cases.find(item => item.testId === test.id);
      const manual = status.manualEntries?.find(item => item.id === test.id);
      const state = result?.freshness === "stale" ? "stale" : result?.state ?? manual?.state ?? "untested";
      const observation = manual?.history[0];
      const lastResult = result?.previousActualOutput ?? result?.actualOutput ?? observation?.actual;
      const timestamp = result?.finishedAt ?? observation?.recordedAt;
      return <details key={test.id} className="owned-test-card" data-state={state}>
        <summary className="owned-test-card__summary">
          <span className="owned-test-card__title">{test.title}</span>
          <span className="owned-test-card__method">{manual ? methods[manual.method] : "自动化"}</span>
          <span className="owned-test-card__state"><span aria-hidden="true" />{labels[state]}</span>
        </summary>
        <div className="owned-test-card__content">
          <div className="owned-test-card__guides">
            <section className="owned-test-card__section" aria-label="验证步骤">
              <h4>验证步骤</h4>
              <p>{test.verification}</p>
            </section>
            <section className="owned-test-card__section" aria-label="预期结果">
              <h4>预期结果</h4>
              <p>{test.expectedOutput}</p>
            </section>
          </div>
          <section className="owned-test-card__result" aria-label={state === "stale" ? "上次实际结果" : "最近实际结果"}>
            <h4>{state === "stale" ? "上次实际结果" : "最近实际结果"}</h4>
            <pre>{lastResult ?? "暂无运行记录"}</pre>
          </section>
          {timestamp || result?.latestRunId || observation ? <dl className="owned-test-card__evidence">
            {timestamp && <><dt>记录时间</dt><dd>{new Date(timestamp).toLocaleString()}</dd></>}
            {result?.latestRunId && <><dt>Run ID</dt><dd><code>{result.latestRunId}</code></dd></>}
            {observation && <><dt>验证环境</dt><dd>{observation.environment}</dd><dt>人工证据</dt><dd>{observation.evidence}</dd></>}
          </dl> : null}
        </div>
      </details>;
    })}
  </div>;
}
