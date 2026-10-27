import type {EnvironmentDoc} from "../shared/bridge/appBridge";
import type {WorkspaceFocus} from "./model";

export type DocumentNavigation = {activeName:string;sectionId:string;ifaceSig:string;designTab:string};
export const interfaceSignature=(value:string)=>value.replace(/^(?:interface|method)\s+/i, "").trim();

/** Reading defaults are projections, never a second Focus owner. */
export function resolveDocumentNavigation(environments:EnvironmentDoc[],focus:WorkspaceFocus | null):DocumentNavigation {
 const env=environments.find(item=>item.name===focus?.envName) || environments[0];
 const domain=env?.parts.domains.find(item=>item.name===focus?.domain) || env?.parts.domains[0];
 const same=env?.name===focus?.envName && domain?.name===focus?.domain;
 const iface=same && focus?.interface ? domain?.documents?.find(item=>`__document__:${item.path}`===focus.internalFile)?.reading?.featureGroups.find(group=>group.title==="Interface")?.features.find(item=>interfaceSignature(item.summary)===interfaceSignature(focus.interface || "")) : null;
 const external=same&&focus?.interface?domain?.externalInterfaces?.find(item=>interfaceSignature(item.summary)===interfaceSignature(focus.interface||"")):null;
 return {activeName:env?.name || "",sectionId:domain?.name || "",ifaceSig:iface?.summary || external?.summary || "",designTab:same ? focus?.internalFile || "" : ""};
}
