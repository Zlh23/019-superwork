"use client";

import type { FocusInput, WorkspaceFocus } from "@/Context/model";
import type { TestDirectory } from "@/shared/bridge/appBridge";

function matches(target: FocusInput | null, focus?: WorkspaceFocus | null) {
  return !target || Boolean(focus && target.envName === focus.envName
    && (!target.domain || target.domain === focus.domain)
    && (!target.interface || target.interface === focus.interface));
}

export function TestsTree({ node, focus, onNavigate }: {
  node?: TestDirectory;
  focus?: WorkspaceFocus | null;
  onNavigate: (focus: FocusInput) => void;
}) {
  if (!node) return <p>暂无测试记录</p>;
  const selected = matches(node.focus, focus);
  const exact = selected && (!node.focus || (node.focus.domain || "") === (focus?.domain || ""))
    && (!node.focus || (node.focus.interface || "") === (focus?.interface || ""));
  const navigate = (testId?: string) => { if (node.focus) onNavigate({ ...node.focus, testId }); };

  return <details className="review-test-directory" open={selected}>
    <summary onClick={(event) => {
      if (!node.focus) return;
      event.preventDefault();
      if (selected) {
        const parent = node.focus.interface ? { ...node.focus, interface: "", testId: "" }
          : node.focus.domain ? { envName: node.focus.envName } : { envName: "" };
        onNavigate(parent);
      } else navigate();
    }}>{node.title} <span>{node.passed}/{node.total}</span></summary>
    <div className="review-test-children">
      {node.tests.map((item, index) => {
        const id = JSON.stringify([node.source, node.focus, item.title, item.input, item.expected]);
        const open = exact && (focus?.testId === id || (focus?.testId === undefined && index === 0));
        return <details key={id} open={open} className="review-test-case">
          <summary className="review-test-case-title" onClick={(event) => {
            if (!node.focus) return;
            event.preventDefault();
            navigate(open ? "" : id);
          }}><span className={`review-test-dot is-${item.status}`} aria-label={item.status === "pass" ? "通过" : item.status === "fail" ? "失败" : "未验证"} />{item.title}</summary>
          <dl><dt>输入</dt><dd>{item.input || "未声明"}</dd><dt>预期</dt><dd>{item.expected || "未声明"}</dd><dt>记录</dt><dd>{item.note || "无记录"}</dd></dl>
          {node.focus ? <button type="button" onClick={() => navigate(id)}>查看来源：{node.source}</button> : <small>{node.source}</small>}
        </details>;
      })}
      {node.children.map((child, index) => <TestsTree key={`${child.source}:${index}`} node={child} focus={focus} onNavigate={onNavigate} />)}
      {!node.total && !node.children.length ? <p>暂无测试记录</p> : null}
    </div>
  </details>;
}
