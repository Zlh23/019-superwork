import type {EnvironmentDoc} from "@/Documents/components/EnvironmentPanel";
import type {WorkspaceFocus} from "./model";

export type DocumentNavigation = {activeName:string;sectionId:string;ifaceSig:string;designTab:string};
const interfaceName=(value:string)=>value.replace(/^(?:interface|method)\s+/i, "").split("(")[0].trim();

/** Reading defaults are projections, never a second Focus owner. */
export function resolveDocumentNavigation(environments:EnvironmentDoc[],focus:WorkspaceFocus | null):DocumentNavigation {
 const env=environments.find(item=>item.name===focus?.envName) || environments[0];
 const domain=env?.parts.domains.find(item=>item.name===focus?.domain) || env?.parts.domains[0];
 const same=env?.name===focus?.envName && domain?.name===focus?.domain;
 const iface=same && focus?.interface ? domain?.interfaces.find(item=>interfaceName(item.sig)===interfaceName(focus.interface || "")) : null;
 return {activeName:env?.name || "",sectionId:domain?.name || "",ifaceSig:iface?.sig || "",designTab:same ? focus?.internalFile || "" : ""};
}
