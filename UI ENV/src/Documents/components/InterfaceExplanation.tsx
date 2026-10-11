"use client";

import { useEffect, useMemo } from "react";
import { MarkdownView } from "./MarkdownView";
import type { DomainInterface } from "@/Documents/components/EnvironmentPanel";

function isCallSyntaxText(text: string): boolean {
  const value = String(text || "").trim();
  if (!value || /^(?:switch|case|handle|return|exit)\b/i.test(value)) return false;
  return /^(?:App\.(?:out|in)\b|await\b|ask\b)/.test(value)
    || /[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+\s*\(/.test(value);
}

function PseudoStepText({ text }: { text: string }) {
  return isCallSyntaxText(text)
    ? <code className="interface-pseudo-step__call">{text}</code>
    : <MarkdownView className="interface-pseudo-step__text" markdown={text} />;
}

/** 完整投影一个 Interface 的原始步骤；分组只改变阅读界面，不裁剪语义。 */
export function InterfaceExplanation({
  iface,
  sourceFiles = [],
}: {
  iface: DomainInterface;
  sourceFiles?: string[];
}) {
  const steps = iface.steps || [];
  const segmentation = iface.segmentation;
  const groups = segmentation?.groups || [];
  const separators = segmentation?.separators || [];
  const sourceNumberByName = useMemo(() => new Map(
    sourceFiles.map((file, index) => [file.split("/").at(-1) || file, index + 1] as const),
  ), [sourceFiles]);
  const sourceBadge = (sourceFile?: string) => {
    if (!sourceFile) return null;
    const sourceNumber = sourceNumberByName.get(sourceFile.split("/").at(-1) || sourceFile);
    if (!sourceNumber) return null;
    return <span className="pseudo-source-index-badge" aria-label={`由源码 ${sourceFile} 实现，编号 ${sourceNumber}`} title={sourceFile}>{sourceNumber}</span>;
  };
  const displayItems = useMemo(() => [
    ...groups.map((group, groupIndex) => ({ kind: "group" as const, index: group.stepIndexes[0], group, groupIndex })),
    ...separators.map((separator) => ({ kind: "separator" as const, index: separator.stepIndex, stepIndex: separator.stepIndex })),
  ].sort((a, b) => a.index - b.index), [groups, separators]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
    return () => {
      window.dispatchEvent(new CustomEvent("pseudo-diagram-connectors"));
    };
  }, [iface.sig, groups.length]);

  return <div className="interface-explanation" aria-label="接口伪代码">
    {iface.desc ? <header className="interface-explanation__header"><MarkdownView className="interface-explanation__desc" markdown={iface.desc} /></header> : null}
    {!segmentation ? <p role="alert">服务端尚未提供说明分段</p> : segmentation.errors.length ? <p role="alert">{segmentation.errors.join("；")}</p> : null}
    {!steps.length ? <p className="domain-empty">该接口文件中没有伪代码步骤</p> : <div className="interface-pseudo-groups">
      {displayItems.map((item) => {
        if (item.kind === "separator") {
          const step = steps[item.stepIndex];
          if (!step) return null;
          return <div key={`separator-${item.stepIndex}`} className="interface-pseudo-separator" data-step-id={step.stepId || undefined} data-step-index={item.stepIndex} data-source-file={step.sourceFile || undefined} aria-label="流程连线分隔符">
            <PseudoStepText text={String(step.text || "")} />{sourceBadge(step.sourceFile)}
          </div>;
        }
        return <section key={`g-${item.groupIndex}`} className="interface-pseudo-group" data-group={item.groupIndex} data-interface={iface.sig} aria-label={`伪代码分段 ${item.groupIndex + 1}`}>
          <ul className="interface-pseudo-group__steps">{item.group.stepIndexes.map((stepIndex) => {
            const step = steps[stepIndex];
            if (!step) return null;
            const text = String(step.text || "");
            return <li key={`${stepIndex}-${step.kind}`} className={`interface-pseudo-step is-${step.kind}`} data-step-id={step.stepId || undefined} data-source-file={step.sourceFile || undefined}>
              {step.kind === "call" ? <PseudoStepText text={text} /> : <MarkdownView markdown={text} />}{sourceBadge(step.sourceFile)}
            </li>;
          })}</ul>
        </section>;
      })}
    </div>}
  </div>;
}
