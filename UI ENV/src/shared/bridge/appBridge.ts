/** App Bridge Alpha 1.22.000: project structure, feature groups, execution status, and document rendering. */
export type AppBridgeVersion = "Alpha 1.22.000";
export type Feature = {summary: string; descriptionMarkdown: string; isFuture?: boolean; title?: string; implementation?: {path:string;line:number}|null};
export type DesignReading = {featureGroups: Array<{title: string; features: Feature[]}>};
export type ProjectCatalogDTO = {projects:string[];root:string};
export type SourceOwner = {kind:"feature";aspect:string;groupTitle:string;featureSummary:string};
export type SourcePseudocodeSegment = {range:[number,number];pseudocode:string};
export type SourceClaim = {owner:SourceOwner;ranges:Array<[number,number]>;pseudocodeSegments?:SourcePseudocodeSegment[]};
export type TestOwner = {kind:"feature";aspect:string;groupTitle:string;featureSummary:string};
export type TestCase = {name:string;ranges:Array<[number,number]>;title?:string;scenario?:string;input?:string;expectedOutput?:string;evidence?:string};
export type TestOwnershipClaim = {owner:TestOwner;tests:TestCase[]};
export type TestOwnershipRecord = {sha256:string;claims:TestOwnershipClaim[]};
export type DomainDocumentFile = {
  aspect:string;path:string;markdown:string;reading?:DesignReading;
  resolvedImplementationFiles?:string[];
  resolvedImplementationFileStats?:Array<{path:string;lineCount:number;fileLineCount:number;ranges:Array<[number,number]>;sha256?:string;currentSha256?:string;hashMatches?:boolean;changedRanges?:Array<[number,number]>;segmentHashesKnown?:boolean;segmentHashMatches?:boolean[]}>;
};
export type EnvDomain = {
  name:string;intro:string;
  documents?:DomainDocumentFile[];
  externalInterfaces?:Feature[];
};
export type EnvironmentOverview = {description:string;dependencies:string;communication:string;startup:string};
export type EnvironmentScript = {script:string;scriptHash?:string;timeoutMs?:number;readinessUrl?:string};
export type EnvironmentExecution = {build?:EnvironmentScript;install?:EnvironmentScript;start?:EnvironmentScript;versionCheck?:EnvironmentScript;devStart?:EnvironmentScript;installDirectory?:string};
export type EnvironmentDoc = {
  name:string;file:string;overview:EnvironmentOverview;execution?:EnvironmentExecution;error?:string;
  parts:{overview:EnvironmentOverview;domains:EnvDomain[]};
};
export type ProjectDocView = {path:string;markdown:string;headText:string};
export type VersionHistoryEntry = {version:string;tag?:string;title:string;changes:string[];agentGuidance:string[]};
export type VersionHistoryDTO = {agentRules:string[];entries:VersionHistoryEntry[]};
export type ProjectSnapshotDTO = {
  version:AppBridgeVersion;projectVersionLabel:string;name:string;path:string;errors:string[];warnings:string[];
  /** @deprecated Backend may still emit this; UI Context validates only top-level errors/warnings. */
  projectDoc:ProjectDocView;environments:EnvironmentDoc[];
  versionHistory:VersionHistoryDTO;
  sourceOwnership:Record<string,{sha256:string;claims:Array<SourceClaim>}>;
  testOwnership:Record<string,TestOwnershipRecord>;
  /** Environments whose full documents and ownership have been fetched on demand. */
  loadedEnvironments?:string[];
};
export type HistoricalProjectSnapshotDTO = ProjectSnapshotDTO & {tag:string};
export type ProjectTagCatalogDTO = {tags:string[]};
