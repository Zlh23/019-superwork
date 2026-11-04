"use client";

import { useRef, useState, type PointerEvent } from "react";
import {MarkdownView} from "./MarkdownView";
import type { SuperworkInterface } from "@/ProjectData/localWorkspaceContract";
import { parseInterfaceContractMarkdown } from "@/shared/interfaceContract";
import { ResizeDivider } from "@/shared/ResizeDivider";
import { compareEntityLists, type DocumentChange } from "@/ProjectExplorer/documentComparison";
import { DocumentChangeMarker } from "./DesignDescription";

type ColumnWidths = [number, number, number];
type ColumnBoundary = 1 | 2;
const INITIAL_COLUMN_WIDTHS: ColumnWidths = [0.5, 0.25, 0.25];
const MIN_COLUMN_WIDTHS: ColumnWidths = [0.2, 0.14, 0.14];

function resizeColumnPair(widths: ColumnWidths, boundary: ColumnBoundary, position: number): ColumnWidths {
  const firstIndex = boundary - 1;
  const secondIndex = boundary;
  const precedingWidth = widths.slice(0, firstIndex).reduce((total, width) => total + width, 0);
  const pairWidth = widths[firstIndex] + widths[secondIndex];
  const minFirst = MIN_COLUMN_WIDTHS[firstIndex];
  const minSecond = MIN_COLUMN_WIDTHS[secondIndex];
  const firstWidth = Math.min(pairWidth - minSecond, Math.max(minFirst, position - precedingWidth));
  const next: ColumnWidths = [...widths];
  next[firstIndex] = firstWidth;
  next[secondIndex] = pairWidth - firstWidth;
  return next;
}

function withoutSignatureHeading(markdown:string,signature:string){
  if(!signature.trim())return markdown;
  return markdown.split(/\r?\n/u).filter(line=>{
    const heading=line.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/u)?.[1]?.replace(/`/gu,"").trim();
    return heading!==signature.trim();
  }).join("\n").trim();
}

function exampleTooltip(markdown:string){
  const match=markdown.trim().match(/^```[^\n]*\n([\s\S]*?)\n```$/u);
  return match?.[1].trim()||markdown.trim()||"暂无示例";
}

export function InterfaceFeatureDetails({feature,previousFeature,comparisonActive=false,change}:{feature:SuperworkInterface;previousFeature?:SuperworkInterface;comparisonActive?:boolean;change?:DocumentChange}){
  const visibleSignature=feature.subtitle||"";
  const contract=parseInterfaceContractMarkdown(feature.descriptionMarkdown);
  const description=withoutSignatureHeading(contract.description,visibleSignature);
  const operations=feature.operations?.length?feature.operations:[{
    name:visibleSignature||"调用",
    input:contract.input||"未定义",
    output:contract.output||"未定义",
    description:contract.description||"暂无描述",
    inputExample:contract.inputExample,
    outputExample:contract.outputExample,
  }];
  const previousContract=previousFeature?parseInterfaceContractMarkdown(previousFeature.descriptionMarkdown):null;
  const previousOperations=previousFeature?.operations?.length?previousFeature.operations:previousFeature?[{
    name:previousFeature.subtitle||"调用",
    input:previousContract?.input||"未定义",
    output:previousContract?.output||"未定义",
    description:previousContract?.description||"暂无描述",
    inputExample:previousContract?.inputExample,
    outputExample:previousContract?.outputExample,
  }]:[];
  const comparedOperations=comparisonActive
    ? compareEntityLists(
        (change==="removed"?[]:operations).map((operation,index)=>({...operation,id:`${operation.name}:${index}`})),
        previousOperations.map((operation,index)=>({...operation,id:`${operation.name}:${index}`})),
      )
    : operations.map((operation,index)=>({entity:{...operation,id:`${operation.name}:${index}`},change:undefined}));
  const [columnWidths,setColumnWidths]=useState<ColumnWidths>(INITIAL_COLUMN_WIDTHS);
  const tableWrapRef=useRef<HTMLDivElement>(null);
  const draggingBoundary=useRef<ColumnBoundary|null>(null);
  const resizeBoundary=(boundary:ColumnBoundary,position:number)=>setColumnWidths(widths=>resizeColumnPair(widths,boundary,position));
  const moveBoundary=(boundary:ColumnBoundary,event:PointerEvent<HTMLDivElement>)=>{
    if(draggingBoundary.current!==boundary)return;
    const bounds=tableWrapRef.current?.getBoundingClientRect();
    if(!bounds?.width)return;
    resizeBoundary(boundary,(event.clientX-bounds.left)/bounds.width);
  };
  const boundaryPosition=(boundary:ColumnBoundary)=>columnWidths.slice(0,boundary).reduce((total,width)=>total+width,0);
  const boundaryBounds=(boundary:ColumnBoundary)=>{
    const firstIndex=boundary-1;
    const precedingWidth=columnWidths.slice(0,firstIndex).reduce((total,width)=>total+width,0);
    const pairWidth=columnWidths[firstIndex]+columnWidths[boundary];
    return {min:precedingWidth+MIN_COLUMN_WIDTHS[firstIndex],max:precedingWidth+pairWidth-MIN_COLUMN_WIDTHS[boundary]};
  };
  return <section className="interface-feature-details" aria-label="Interface 信息">
    <div className="interface-feature-details__content">
      <header className="document-detail-heading"><DocumentChangeMarker change={change}/><h2>{feature.title}</h2>{feature.subtitle?<code>{feature.subtitle}</code>:null}</header>
      <div className="interface-feature-details__description">
        <MarkdownView markdown={description||"暂无描述"}/>
        {comparisonActive&&previousFeature&&previousFeature.descriptionMarkdown!==feature.descriptionMarkdown?<details className="document-previous-content"><summary>上一版本详情</summary><MarkdownView markdown={withoutSignatureHeading(previousContract?.description||"",previousFeature.subtitle)||"暂无描述"}/></details>:null}
      </div>
      <div className="interface-feature-details__table-wrap" ref={tableWrapRef}>
        <table className="interface-feature-details__table">
          <colgroup>{columnWidths.map((width,index)=><col key={index} style={{width:`${width*100}%`}}/>)}</colgroup>
          <thead><tr><th scope="col">名称</th><th scope="col">输入</th><th scope="col">输出</th></tr></thead>
          <tbody>{comparedOperations.map(({entity:operation,change:operationChange})=><tr key={operation.id} className={operationChange?`document-row-change is-${operationChange}`:undefined}>
            <td>
              <DocumentChangeMarker change={operationChange}/><strong className="interface-feature-details__operation-name" tabIndex={0} title={operation.description}>{operation.name}</strong>
            </td>
            <td><span className="interface-feature-details__pseudocode" tabIndex={0} title={exampleTooltip(operation.inputExample||"")}>{operation.input}</span>{operationChange==="modified"?<small className="document-previous-value">原：{previousOperations.find(item=>item.name===operation.name)?.input||"（空）"}</small>:null}</td>
            <td><span className="interface-feature-details__pseudocode" tabIndex={0} title={exampleTooltip(operation.outputExample||"")}>{operation.output}</span>{operationChange==="modified"?<small className="document-previous-value">原：{previousOperations.find(item=>item.name===operation.name)?.output||"（空）"}</small>:null}</td>
          </tr>)}</tbody>
        </table>
        {[1,2].map(value=>{
          const boundary=value as ColumnBoundary;
          const {min,max}=boundaryBounds(boundary);
          return <div key={boundary} className="interface-feature-details__resize-handle" style={{left:`${boundaryPosition(boundary)*100}%`}}>
            <ResizeDivider
              orientation="vertical"
              label={`调整${boundary===1?"名称和输入":"输入和输出"}列宽`}
              min={min}
              max={max}
              value={boundaryPosition(boundary)}
              onValueChange={position=>resizeBoundary(boundary,position)}
              onPointerDown={()=>{draggingBoundary.current=boundary;}}
              onPointerMove={event=>moveBoundary(boundary,event)}
              onPointerUp={()=>{draggingBoundary.current=null;}}
              onPointerCancel={()=>{draggingBoundary.current=null;}}
            />
          </div>;
        })}
      </div>
    </div>
  </section>;
}
