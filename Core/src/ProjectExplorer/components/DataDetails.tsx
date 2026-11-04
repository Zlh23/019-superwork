"use client";

import { MarkdownView } from "@/ProjectExplorer/components/MarkdownView";
import type { SuperworkData } from "@/ProjectData/localWorkspaceContract";
import { compareEntityLists, type DocumentChange } from "@/ProjectExplorer/documentComparison";
import { DocumentChangeMarker } from "./DesignDescription";

function PreviousValue({ value }: { value: string }) {
  return <small className="document-previous-value" title="上一版本">原：{value || "（空）"}</small>;
}

export function DataDetails({ data, previousData, comparisonActive = false, change }: { data: SuperworkData; previousData?: SuperworkData; comparisonActive?: boolean; change?: DocumentChange }) {
  const comparedFields = comparisonActive
    ? compareEntityLists(
        (change === "removed" ? [] : data.fields).map(field => ({ ...field, id: field.name })),
        (previousData?.fields || []).map(field => ({ ...field, id: field.name })),
      )
    : data.fields.map(field => ({ entity: field, change: undefined }));
  return <section className="data-details" aria-label="Data 详情">
    <header className="data-details__header">
      <h2><DocumentChangeMarker change={change}/>{data.title}</h2>
      {data.subtitle ? <code>{data.subtitle}</code> : null}
    </header>
    <div className="data-details__fields" aria-label="字段定义">
      <h3>字段</h3>
      {comparedFields.length ? <div className="data-details__table-wrap"><table>
        <thead><tr><th scope="col">名称</th><th scope="col">类型</th><th scope="col">必填</th><th scope="col">说明</th></tr></thead>
        <tbody>{comparedFields.map(({entity:field,change:fieldChange}) => {
          const old=previousData?.fields.find(item=>item.name===field.name);
          return <tr key={field.name} className={fieldChange?`document-row-change is-${fieldChange}`:undefined}>
          <th scope="row"><DocumentChangeMarker change={fieldChange}/><code>{field.name}</code>{old&&old.name!==field.name?<PreviousValue value={old.name}/>:null}</th>
          <td><code>{field.type}</code>{old&&old.type!==field.type?<PreviousValue value={old.type}/>:null}</td>
          <td>{field.required ? "是" : "否"}{old&&old.required!==field.required?<PreviousValue value={old.required?"是":"否"}/>:null}</td>
          <td>{field.description}{old&&old.description!==field.description?<PreviousValue value={old.description}/>:null}</td>
        </tr>;})}</tbody>
      </table></div> : <p className="workbench-empty">尚未定义字段</p>}
    </div>
    <div className="data-details__description"><h3>描述</h3><MarkdownView markdown={data.descriptionMarkdown || "暂无描述"}/>{comparisonActive&&previousData&&previousData.descriptionMarkdown!==data.descriptionMarkdown?<details className="document-previous-content"><summary>上一版本描述</summary><MarkdownView markdown={previousData.descriptionMarkdown||"暂无描述"}/></details>:null}</div>
  </section>;
}
