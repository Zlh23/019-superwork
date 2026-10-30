"use client";

import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import type { SuperworkData } from "@/ProjectData/localWorkspaceContract";

export function DataDetails({ data }: { data: SuperworkData }) {
  return <section className="data-details" aria-label="Data 详情">
    <header className="data-details__header">
      <h2>{data.title}</h2>
      {data.subtitle ? <code>{data.subtitle}</code> : null}
    </header>
    <div className="data-details__fields" aria-label="字段定义">
      <h3>字段</h3>
      {data.fields?.length ? <div className="data-details__table-wrap"><table>
        <thead><tr><th scope="col">名称</th><th scope="col">类型</th><th scope="col">必填</th><th scope="col">说明</th></tr></thead>
        <tbody>{data.fields.map(field => <tr key={field.name}>
          <th scope="row"><code>{field.name}</code></th>
          <td><code>{field.type}</code></td>
          <td>{field.required ? "是" : "否"}</td>
          <td>{field.description}</td>
        </tr>)}</tbody>
      </table></div> : <p className="workbench-empty">尚未定义字段</p>}
    </div>
    <div className="data-details__description"><h3>描述</h3><MarkdownView markdown={data.descriptionMarkdown || "暂无描述"}/></div>
  </section>;
}
