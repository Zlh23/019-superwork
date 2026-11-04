import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import { DocumentChangeMarker } from "./DesignDescription";

export function DomainOverview({markdown,previousMarkdown,comparisonActive=false}:{markdown:string|null;previousMarkdown?:string|null;comparisonActive?:boolean}) {
  const current=markdown ?? "";
  const previous=previousMarkdown ?? "";
  const change=comparisonActive&&current!==previous?(current?previous?"modified":"added":"removed"):undefined;
  return <section className="domain-summary-content" aria-label="Domain 简介" data-document-change={change}>
    {change?<div className="document-change-heading"><DocumentChangeMarker change={change}/>简介</div>:null}
    {change!=="removed"?<MarkdownView markdown={current || "暂无简介"}/>:null}
    {change==="modified"||change==="removed"?<details className="document-previous-content"><summary>上一版本内容</summary><MarkdownView markdown={previous || "暂无简介"}/></details>:null}
  </section>;
}
