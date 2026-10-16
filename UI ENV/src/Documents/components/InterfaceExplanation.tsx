"use client";
import {MarkdownView} from "./MarkdownView";
import type {DomainInterface} from "@/shared/bridge/appBridge";
/** Interface content stays textual in Alpha 1.1; no execution or diagram projection. */
export function InterfaceExplanation({iface}:{iface:DomainInterface}) {
  return <article className="interface-explanation" aria-label="接口内容">
    <h2 className="interface-signature">{iface.sig}</h2>
    {iface.desc ? <MarkdownView markdown={iface.desc}/> : null}
    {iface.pseudo ? <pre className="interface-text"><code>{iface.pseudo}</code></pre> : <p className="domain-empty">未提供伪代码</p>}
  </article>;
}
