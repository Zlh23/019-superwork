import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";

export function DomainOverview({markdown}:{markdown:string|null}) {
  return <section className="domain-summary-content" aria-label="Domain 简介"><MarkdownView markdown={markdown || "暂无简介"}/></section>;
}
