"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { WorkspaceSplit, WorkspaceSplitProvider, type SplitDefinition } from "../../shared/workspaceSplit";
import { buildDocumentDiagnostics, documentStructureRules, ruleForDiagnostic } from "../../ProjectTestView/documentStructureRules";
import styles from "./DocumentStructureWindow.module.css";

const DOCUMENT_COLUMNS: SplitDefinition = {
  id: "documentStructureColumns",
  axis: "horizontal",
  sizes: [0.24, 0.42, 0.34],
  minSizes: [205, 300, 270],
  cascade: true,
  labels: ["检查类型", "当前诊断", "检查说明"],
  children: [{ region: "rules" }, { region: "findings" }, { region: "detail" }],
};
const DOCUMENT_LAYOUT_KEY = "superwork:document-structure-layout:v1";

function readDocumentLayout(): { splits: Record<string, number[]> } | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(DOCUMENT_LAYOUT_KEY) || "null") as { splits?: Record<string, number[]> } | null;
    const sizes = saved?.splits?.[DOCUMENT_COLUMNS.id];
    if (!Array.isArray(sizes) || sizes.length !== DOCUMENT_COLUMNS.sizes.length || sizes.some(size => !Number.isFinite(size) || size <= 0)) return null;
    const total = sizes.reduce((sum, size) => sum + size, 0);
    return { splits: { [DOCUMENT_COLUMNS.id]: sizes.map(size => size / total) } };
  } catch { return null; }
}

function writeDocumentLayout(state: { splits: Record<string, number[]> }): void {
  try {
    const sizes = state.splits[DOCUMENT_COLUMNS.id];
    if (sizes?.length === DOCUMENT_COLUMNS.sizes.length) window.localStorage.setItem(DOCUMENT_LAYOUT_KEY, JSON.stringify({ splits: { [DOCUMENT_COLUMNS.id]: sizes } }));
  } catch { /* Layout persistence is optional. */ }
}

export function DocumentStructureWindow({ errors, warnings, onClose }: { errors: string[]; warnings: string[]; onClose: () => void }) {
  const diagnostics = useMemo(() => buildDocumentDiagnostics(errors, warnings), [errors, warnings]);
  const counts = useMemo(() => {
    const byRule = new Map(documentStructureRules.map(rule => [rule.id, [] as typeof diagnostics]));
    for (const diagnostic of diagnostics) byRule.get(ruleForDiagnostic(diagnostic.message).id)?.push(diagnostic);
    return byRule;
  }, [diagnostics]);
  const [activeRuleId, setActiveRuleId] = useState(documentStructureRules[0].id);
  const windowRef = useRef<HTMLElement>(null);
  const activeRule = documentStructureRules.find(rule => rule.id === activeRuleId) ?? documentStructureRules[0];
  const activeFindings = counts.get(activeRule.id) ?? [];

  useEffect(() => {
    windowRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const failedRules = [...counts.values()].filter(items => items.length > 0).length;
  const passedRules = documentStructureRules.length - failedRules;
  return createPortal(<div className={styles.backdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={windowRef} className={styles.window} role="dialog" aria-modal="true" aria-labelledby="document-structure-title" tabIndex={-1}>
      <header className={styles.header}>
        <div className={styles.heading}><h2 id="document-structure-title">文档结构</h2><span>文档测试 · Superwork 文档与关系检查</span></div>
        <button type="button" className={styles.close} onClick={onClose} aria-label="关闭文档结构" title="关闭">×</button>
      </header>
      <div className={styles.summary}>
        <span>检查项 <strong>{documentStructureRules.length}</strong></span>
        <span className={styles.summaryPassed}>通过 <strong>{passedRules}</strong></span>
        <span className={styles.summaryFailed}>失败 <strong>{failedRules}</strong></span>
        <span className={styles.summaryError}>错误 <strong>{errors.length}</strong></span>
        <span className={styles.summaryWarning}>警告 <strong>{warnings.length}</strong></span>
        <span className={failedRules ? styles.summaryFailed : styles.summaryPassed}>{failedRules ? `${failedRules} 项需处理` : "全部通过"}</span>
      </div>
      <WorkspaceSplitProvider definitions={DOCUMENT_COLUMNS} readPersistedLayout={readDocumentLayout} writePersistedLayout={writeDocumentLayout}>
        <WorkspaceSplit id={DOCUMENT_COLUMNS.id} className={styles.content} style={{ "--domain-accent": "#d1a748" } as CSSProperties}>
          <nav className={styles.rules} aria-label="文档结构检查类型">
          <header className={styles.panelHeader}><h3>检查类型</h3><span>{documentStructureRules.length}</span></header>
          {documentStructureRules.map(rule => {
            const items = counts.get(rule.id) ?? [];
            return <button key={rule.id} type="button" className={`${styles.ruleItem} ${activeRule.id === rule.id ? styles.ruleSelected : ""}`} onClick={() => setActiveRuleId(rule.id)} aria-current={activeRule.id === rule.id ? "true" : undefined}>
              <span className={styles.ruleTop}><strong>{rule.title}</strong><small className={items.length ? styles.failed : styles.passed}>{items.length ? `失败 ${items.length}` : "通过"}</small></span>
              <span className={styles.ruleSummary}>{rule.summary}</span>
            </button>;
          })}
        </nav>
        <section className={styles.findings} aria-label="当前诊断">
          <header className={styles.panelHeader}><h3>当前诊断</h3><span>{activeFindings.length}</span></header>
          <div className={styles.findingList}>
            {activeFindings.length ? activeFindings.map(item => <article key={item.id} className={styles.finding}>
              <span className={item.severity === "error" ? styles.errorBadge : styles.warningBadge}>{item.severity === "error" ? "错误" : "警告"}</span>
              <p>{item.message}</p>
            </article>) : <p className={styles.empty}>此项检查通过，当前没有发现问题。</p>}
          </div>
        </section>
        <aside className={styles.detail} aria-label="检查说明">
          <header className={styles.panelHeader}><h3>检查说明</h3><span>{activeFindings.length ? "需处理" : "通过"}</span></header>
          <div className={styles.detailBody}>
            <h4>{activeRule.title}</h4>
            <p>{activeRule.summary}</p>
            <section><h5>检查内容</h5><p>{activeRule.checks}</p></section>
            <section><h5>影响</h5><p>{activeRule.impact}</p></section>
            <section className={styles.detailResult}><h5>当前结果</h5><p>{activeFindings.length ? `发现 ${activeFindings.length} 条需要处理的诊断。` : "检查通过，没有发现相关问题。"}</p></section>
          </div>
          </aside>
        </WorkspaceSplit>
      </WorkspaceSplitProvider>
      <div className={styles.resizeHandle} aria-hidden="true" />
    </section>
  </div>, document.body);
}
