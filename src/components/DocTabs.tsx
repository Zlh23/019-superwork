"use client";

type TabItem = {
  id: string;
  label: string;
};

type Props = {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  /** 空列表时的占位文案 */
  emptyLabel?: string;
  className?: string;
};

/** 底边贴合的文档标签栏（选中片与下方内容连成一体） */
export function DocTabs({
  items,
  activeId,
  onChange,
  emptyLabel,
  className = "",
}: Props) {
  if (!items.length) {
    return emptyLabel ? (
      <div className={`doc-tabs ${className}`.trim()}>
        <span className="doc-tabs-empty">{emptyLabel}</span>
      </div>
    ) : null;
  }

  return (
    <div
      className={`doc-tabs ${className}`.trim()}
      role="tablist"
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={selected ? "doc-tab is-active" : "doc-tab"}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
