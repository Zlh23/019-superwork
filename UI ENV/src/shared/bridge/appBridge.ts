/** App Bridge Alpha 1.5: project structure, interface Markdown and source files. */
export type AppBridgeVersion = "Alpha 1.5";
export type Feature = {summary: string; descriptionMarkdown: string};
export type DesignReading = {featureGroups: Array<{title: string; features: Feature[]}>};
export type ProjectCatalogDTO = {projects:string[];root:string};
export type DomainInterface = {sig:string;markdown:string};
export type DomainDocumentFile = {
  aspect:string;path:string;markdown:string;reading?:DesignReading;
  implementedInterfaces:string[];
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number}>;
};
export type EnvDomain = {
  name:string;intro:string;
  interfaces:DomainInterface[];documents?:DomainDocumentFile[];
};
export type EnvironmentOverview = {description:string;dependencies:string;communication:string;startup:string};
export type EnvironmentDoc = {
  name:string;scope:"main"|"demo";file:string;overview:EnvironmentOverview;error?:string;
  parts:{overview:EnvironmentOverview;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type ProjectSnapshotDTO = {
  version:AppBridgeVersion;projectVersionLabel:string;name:string;path:string;errors:string[];warnings:string[];
  projectDoc:ProjectDocView;demoDoc:ProjectDocView;environments:EnvironmentDoc[];
  sourceOwnership:Record<string,string[]>;
};
export type HistoricalProjectSnapshotDTO = ProjectSnapshotDTO & {tag:string};
export type ProjectTagCatalogDTO = {tags:string[]};
