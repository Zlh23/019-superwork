"use client";
import {MarkdownView} from "./MarkdownView";
import type {DomainInterface} from "@/shared/bridge/appBridge";
/** Interface content stays textual in Alpha 1.1; no execution or diagram projection. */
export function InterfaceExplanation({iface}:{iface:DomainInterface}) {
  return <article className="interface-explanation" aria-label="接口内容">
    <MarkdownView markdown={iface.markdown}/>
  </article>;
}
