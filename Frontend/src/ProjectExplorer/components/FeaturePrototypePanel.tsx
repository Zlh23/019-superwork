"use client";

import type { SuperworkFeature } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";

export function FeaturePrototypePanel({ feature, domainId, previousFeature, comparisonActive = false }: { feature: SuperworkFeature; domainId: string; previousFeature?: SuperworkFeature; comparisonActive?: boolean }) {
  if (!feature.prototype) return <p className="workbench-empty">此 Feature 没有原型实验</p>;
  const changed = comparisonActive && previousFeature?.prototype !== feature.prototype;
  return <article className="feature-prototype-panel" aria-label={`${feature.title}原型实验`}>
    <header className="feature-prototype-panel__header">
      <span className="feature-prototype-panel__icon" aria-hidden="true">★</span>
      <div><p>Feature 原型实验</p><h2>{feature.title}</h2></div>
    </header>
    <section className="feature-prototype-panel__location" aria-label="实验目录">
      <span className="feature-prototype-panel__location-icon" aria-hidden="true">⌘</span>
      <div><span>原型测试目录</span><code>{feature.prototypeDirectory || `Frontend/Test/prototypes/${domainId}/${feature.id}`}</code></div>
      <span className={`feature-prototype-panel__directory-state${feature.prototypeDirectoryExists ? " is-created" : ""}`}>
        {feature.prototypeDirectoryExists ? "已创建" : "尚未创建"}
      </span>
    </section>
    <section className="feature-prototype-panel__instructions" aria-label="原型制作说明">
      <h3>实验说明</h3>
      <MarkdownView markdown={feature.prototype}/>
    </section>
    {changed ? <details className="feature-prototype-panel__previous"><summary>上一版本说明</summary><MarkdownView markdown={previousFeature?.prototype || "此前没有原型说明"}/></details> : null}
  </article>;
}
