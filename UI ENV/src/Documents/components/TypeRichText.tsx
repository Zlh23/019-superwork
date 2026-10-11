"use client";

import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { splitTypeRefs } from "../../shared/bridge/ProjectDocuments/typeRefs";
import { splitDomainInterfaceRefs } from "../../shared/bridge/ProjectDocuments/domainRefs";
import { markTypeRefsHtml } from "../../shared/bridge/ProjectDocuments/typeRefs";

import {useTypeCatalog} from "./TypeHover";

const DomainColorContext = createContext<Record<string, string>>({});

export function DomainColorProvider({
  colors,
  children,
}: {
  colors: Record<string, string>;
  children: ReactNode;
}) {
  const value = useMemo(() => colors || {}, [colors]);
  return (
    <DomainColorContext.Provider value={value}>
      {children}
    </DomainColorContext.Provider>
  );
}

export function useDomainColors(): Record<string, string> {
  return useContext(DomainColorContext);
}

type RichPart =
  | { kind: "text"; value: string }
  | { kind: "type"; name: string }
  | { kind: "domain-interface"; domain: string; interface: string; raw: string };

function splitRichText(
  text: string,
  domainNames: string[],
): RichPart[] {
  const out: RichPart[] = [];
  for (const part of splitTypeRefs(text)) {
    if (part.kind === "type") {
      out.push(part);
      continue;
    }
    for (const p of splitDomainInterfaceRefs(part.value, domainNames)) {
      out.push(p);
    }
  }
  return out;
}

/** 纯文本里的 {{Type}} → 可悬停芯片；Domain.interface → Domain 色 */
export function TypeRichText({ text }: { text: string }) {
  const catalog=useTypeCatalog();
  const domainColors = useDomainColors();
  const domainNames = useMemo(
    () => Object.keys(domainColors || {}),
    [domainColors],
  );
  const parts = useMemo(
    () => splitRichText(text, domainNames).flatMap(part=>{
      if(part.kind!=="text")return [part];
      const names=Object.keys(catalog);if(!names.length)return [part];
      const re=new RegExp("\\b("+names.join("|")+")\\b","g");
      const result:RichPart[]=[];let at=0;
      for(const match of part.value.matchAll(re)){const index=match.index!;if(index>at)result.push({kind:"text",value:part.value.slice(at,index)});result.push({kind:"type",name:match[0]});at=index+match[0].length;}
      if(at<part.value.length)result.push({kind:"text",value:part.value.slice(at)});return result;
    }),
    [text, domainNames,catalog],
  );
  return (
    <>
      {parts.map((p, i) => {
        if (p.kind === "type") {
          return (
            <span key={i} className="type-ref" role="link" tabIndex={0} data-type={p.name}>
              {p.name}
            </span>
          );
        }
        if (p.kind === "domain-interface") {
          const color = domainColors[p.domain];
          return (
            <span
              key={i}
              className="domain-interface-ref"
              data-domain={p.domain}
              data-interface={p.interface}
              style={color ? { color } : undefined}
              title={`${p.domain}.${p.interface}`}
            >
              {p.raw}
            </span>
          );
        }
        return <span key={i}>{p.value}</span>;
      })}
    </>
  );
}

/** 把一段纯文本直接变成带 Type 标记的 HTML（给需要 __html 的场景） */
export function typeMarkedHtml(text: string): string {
  return markTypeRefsHtml(text);
}
