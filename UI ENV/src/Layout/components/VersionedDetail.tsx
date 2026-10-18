import type { ReactNode } from "react";

export function VersionedDetail({ currentLabel, previousLabel, current, previous, changed = true }: {
  currentLabel: string;
  previousLabel: string;
  current: ReactNode;
  previous: ReactNode;
  changed?: boolean;
}) {
  if (!changed) return <>{current ?? previous ?? null}</>;

  return <div className="versioned-detail">
    <section className="versioned-detail__side" aria-label={`当前版本 ${currentLabel}`}>
      <header>{currentLabel}<span>当前</span></header>
      <div className="versioned-detail__content">{current || <p className="version-comparison-empty">此版本没有此内容</p>}</div>
    </section>
    <section className="versioned-detail__side" aria-label={`历史版本 ${previousLabel}`}>
      <header>{previousLabel}<span>历史</span></header>
      <div className="versioned-detail__content">{previous || <p className="version-comparison-empty">此版本没有此内容</p>}</div>
    </section>
  </div>;
}
