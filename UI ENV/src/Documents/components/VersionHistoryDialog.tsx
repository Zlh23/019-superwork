"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { VersionHistoryDTO } from "@/shared/bridge/appBridge";

type Props = { history: VersionHistoryDTO; projectName: string; onClose: () => void };

export function VersionHistoryDialog({ history, projectName, onClose }: Props) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="version-history-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="version-history-dialog" role="dialog" aria-modal="true" aria-labelledby="version-history-title" tabIndex={-1}>
        <header className="version-history-dialog__header">
          <div>
            <h2 id="version-history-title">版本历史</h2>
            <p>{projectName}</p>
          </div>
          <button ref={closeButton} type="button" className="version-history-dialog__close" aria-label="关闭版本历史" onClick={onClose}>×</button>
        </header>
        <div className="version-history-dialog__content">
          {history.agentRules.length ? <section className="version-history-rules" aria-label="Agent 处理规则">
            <h3>Agent 处理规则</h3>
            <ul>{history.agentRules.map((rule, index) => <li key={`rule:${index}`}>{rule}</li>)}</ul>
          </section> : null}
          <div className="version-history-release-list">
            {history.entries.map((entry, index) => <article className="version-history-release" key={`${entry.version}:${entry.tag || index}`}>
              <header className="version-history-release__heading">
                <div><h3>{entry.version}</h3><span>{entry.title}</span></div>
                {entry.tag ? <code>{entry.tag}</code> : <span className="version-history-release__untagged">未标记</span>}
              </header>
              <section>
                <h4>版本变化</h4>
                <ul>{entry.changes.map((change, changeIndex) => <li key={`change:${changeIndex}`}>{change}</li>)}</ul>
              </section>
              {entry.agentGuidance.length ? <section>
                <h4>旧记录处理</h4>
                <ul>{entry.agentGuidance.map((guidance, guidanceIndex) => <li key={`guidance:${guidanceIndex}`}>{guidance}</li>)}</ul>
              </section> : null}
            </article>)}
            {!history.entries.length ? <p className="version-history-empty">尚未记录版本历史。</p> : null}
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
