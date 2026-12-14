"use client";

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { MarkdownView } from "./MarkdownView";
import type { SuperworkData } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { compareEntityLists, type DocumentChange } from "../documentComparison";
import { DocumentChangeMarker } from "./DesignDescription";

type ColumnWidths = [number, number, number, number];
type ActiveColumnResize = { index: number; pointerId: number; startX: number; tableWidth: number; startWidths: ColumnWidths };

const FIELD_COLUMN_LABELS = ["名称", "类型", "必填", "说明"] as const;
const FIELD_COLUMN_MINIMUMS = [20, 20, 8, 25] as const;

function initialFieldColumnWidths(fields: SuperworkData["fields"]): ColumnWidths {
  if (!fields.length) return [24, 24, 9, 43];
  const lengths = [
    Math.max("名称".length, ...fields.map(field => field.name.length)),
    Math.max("类型".length, ...fields.map(field => field.type.length)),
    Math.max("必填".length, ...fields.map(field => (field.required ? "是" : "否").length)),
    Math.max("说明".length, ...fields.map(field => field.description.length)),
  ];
  const weights = lengths.map(length => Math.sqrt(Math.max(1, length)));
  const remaining = 100 - FIELD_COLUMN_MINIMUMS.reduce((sum, width) => sum + width, 0);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  return FIELD_COLUMN_MINIMUMS.map((minimum, index) => minimum + remaining * weights[index]! / totalWeight) as ColumnWidths;
}

function resizeColumnPair(widths: ColumnWidths, index: number, changePercent: number, minimumPercent: number): ColumnWidths {
  const pairWidth = widths[index]! + widths[index + 1]!;
  const leftWidth = Math.max(minimumPercent, Math.min(pairWidth - minimumPercent, widths[index]! + changePercent));
  const next = [...widths] as ColumnWidths;
  next[index] = leftWidth;
  next[index + 1] = pairWidth - leftWidth;
  return next;
}

function PreviousValue({ value }: { value: string }) {
  return <small className="document-previous-value" title="上一版本">原：{value || "（空）"}</small>;
}

export function DataDetails({ data, previousData, comparisonActive = false, change }: { data: SuperworkData; previousData?: SuperworkData; comparisonActive?: boolean; change?: DocumentChange }) {
  const [columnWidths, setColumnWidths] = useState<ColumnWidths>(() => initialFieldColumnWidths(data.fields));
  const tableRef = useRef<HTMLTableElement>(null);
  const activeResizeRef = useRef<ActiveColumnResize | null>(null);
  const comparedFields = comparisonActive
    ? compareEntityLists(
        (change === "removed" ? [] : data.fields).map(field => ({ ...field, id: field.name })),
        (previousData?.fields || []).map(field => ({ ...field, id: field.name })),
      )
    : data.fields.map(field => ({ entity: field, change: undefined }));

  const beginColumnResize = (index: number, event: ReactPointerEvent<HTMLSpanElement>) => {
    const table = tableRef.current;
    if (!table) return;
    event.preventDefault();
    activeResizeRef.current = {
      index,
      pointerId: event.pointerId,
      startX: event.clientX,
      tableWidth: table.getBoundingClientRect().width,
      startWidths: [...columnWidths],
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveColumnResize = (index: number, event: ReactPointerEvent<HTMLSpanElement>) => {
    const active = activeResizeRef.current;
    if (!active || active.index !== index || active.pointerId !== event.pointerId || active.tableWidth <= 0) return;
    const minimumPercent = Math.min(48 / active.tableWidth * 100, (active.startWidths[index]! + active.startWidths[index + 1]!) / 2);
    const changePercent = (event.clientX - active.startX) / active.tableWidth * 100;
    setColumnWidths(resizeColumnPair(active.startWidths, index, changePercent, minimumPercent));
  };

  const endColumnResize = (index: number, event: ReactPointerEvent<HTMLSpanElement>) => {
    if (activeResizeRef.current?.index !== index || activeResizeRef.current.pointerId !== event.pointerId) return;
    activeResizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const nudgeColumnResize = (index: number, event: ReactKeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const tableWidth = tableRef.current?.getBoundingClientRect().width || 0;
    const minimumPercent = tableWidth > 0 ? Math.min(48 / tableWidth * 100, (columnWidths[index]! + columnWidths[index + 1]!) / 2) : 3;
    const changePercent = event.key === "ArrowLeft" ? -1 : 1;
    setColumnWidths(current => resizeColumnPair(current, index, changePercent, minimumPercent));
  };

  return <section className="data-details" aria-label="Data 详情">
    <div className="data-details__description" aria-label="描述">
      <MarkdownView markdown={data.descriptionMarkdown || "暂无描述"}/>
      {comparisonActive&&previousData&&previousData.descriptionMarkdown!==data.descriptionMarkdown?<details className="document-previous-content"><summary>上一版本描述</summary><MarkdownView markdown={previousData.descriptionMarkdown||"暂无描述"}/></details>:null}
    </div>
    <div className="data-details__fields" aria-label="字段定义">
      {comparedFields.length ? <div className="data-details__table-wrap"><table ref={tableRef}>
        <colgroup>{columnWidths.map((width, index) => <col key={FIELD_COLUMN_LABELS[index]} style={{ width: `${width}%` }}/>)}</colgroup>
        <thead><tr>{FIELD_COLUMN_LABELS.map((label, index) => <th key={label} scope="col">{label}{index < FIELD_COLUMN_LABELS.length - 1 ? <span
          className="data-details__column-resizer"
          role="separator"
          aria-label={`调整${label}列宽`}
          aria-orientation="vertical"
          aria-valuenow={Math.round(columnWidths[index]!)}
          tabIndex={0}
          onPointerDown={event => beginColumnResize(index, event)}
          onPointerMove={event => moveColumnResize(index, event)}
          onPointerUp={event => endColumnResize(index, event)}
          onPointerCancel={event => endColumnResize(index, event)}
          onKeyDown={event => nudgeColumnResize(index, event)}
        /> : null}</th>)}</tr></thead>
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
  </section>;
}
