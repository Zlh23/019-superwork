/** App Bridge Alpha 1.1: project structure, interface Markdown and source files. */
export type AppBridgeVersion = "Alpha 1.1";
export type Feature = {title:string;markdown:string;children:Feature[]};
export type DesignReading = {features:Feature[]};
export type ProjectCatalogDTO = {projects:string[];root:string};
export type DomainInterface = {sig:string;markdown:string};
export type DomainDocumentFile = {
  id:string;title:string;path:string;markdown:string;reading?:DesignReading;
  implementedInterfaces:string[];
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number}>;
};
export type EnvDomain = {
  name:string;intro:string;
  interfaces:DomainInterface[];documents?:DomainDocumentFile[];
};
export type EnvironmentDoc = {
  name:string;file:string;markdown:string;error?:string;
  parts:{intro:string;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type ProjectSnapshotDTO = {
  version:"Alpha 1.1";name:string;path:string;errors:string[];warnings:string[];
  projectDoc:ProjectDocView;environments:EnvironmentDoc[];
};
