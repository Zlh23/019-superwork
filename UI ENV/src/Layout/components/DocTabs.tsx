"use client";

import type { CSSProperties } from "react";
import { cssEnvLabelText } from "@/Diagram/envLabelStyle";

export type TabStatus = "pending" | "pass" | "fail";

type TabItem = {
  id: string;
  label: string;
  /** Domain / actor 色（文字/下划线）；不改状态点 */
  color?: string;
  /** Environment 标签文字：按 Domain 色序渐变（1 色则纯色） */
  gradientColors?: string[];
  /** 底下测试汇总：灰未测 / 绿成功 / 红失败 */
  status?: TabStatus;
  envName?: string;
  domain?: string;
  internalFile?: string;
  interface?: string;
};

type Props = {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  /** 空列表时的占位文案 */
  emptyLabel?: string;
  className?: string;
  /** top=顶栏横排（默认）；side=侧边竖排 */
  orientation?: "top" | "side";
};

/** 浏览器式文档标签：栏无底色，选中页与内容面同色相连 */
export function DocTabs({
  items,
  activeId,
  onChange,
  emptyLabel,
  className = "",
  orientation = "top",
}: Props) {
  const orientClass = orientation === "side" ? "is-side" : "is-top";
  if (!items.length) {
    return emptyLabel ? (
      <div className={`doc-tabs ${orientClass} ${className}`.trim()}>
        <span className="doc-tabs-empty">{emptyLabel}</span>
      </div>
    ) : null;
  }

  return (
    <div
      className={`doc-tabs ${orientClass} ${className}`.trim()}
      role="tablist"
      aria-orientation={orientation === "side" ? "vertical" : "horizontal"}
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        const color = item.color || undefined;
        const status = item.status;
        const textStyle = cssEnvLabelText(item.gradientColors || []);
        const classes = [
          "doc-tab",
          selected ? "is-active" : "",
          color ? "has-color" : "",
          textStyle
            ? textStyle.kind === "gradient"
              ? "has-env-text is-gradient"
              : "has-env-text is-solid"
            : "",
          status ? `has-status is-${status}` : "",
        ]
          .filter(Boolean)
          .join(" ");
        const style: CSSProperties & Record<`--${string}`, string> = {};
        if (color) style["--tab-accent"] = color;
        if (textStyle?.kind === "solid") {
          style["--env-label-text"] = textStyle.value;
        } else if (textStyle?.kind === "gradient") {
          style["--env-label-text"] = textStyle.value;
        }
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={classes}
            style={Object.keys(style).length ? style : undefined}
            onClick={() => onChange(item.id)}
            data-env={item.envName}
            data-domain={item.domain}
            data-internal-file={item.internalFile}
            data-interface={item.interface}
          >
            {status ? (
              <span className="doc-tab-status" aria-hidden />
            ) : null}
            <span className="doc-tab-label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
