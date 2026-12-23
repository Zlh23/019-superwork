import type { ParsedInterfaceContract } from "./interfaceContract";

export type SuperworkDomainSourceFile = { path: string; lineCount: number };
export type ProjectWorkflowGuide = { id: string; title: string; descriptionMarkdown: string };
export type SuperworkDataField = { name: string; type: string; required: boolean; description: string };
export type SuperworkData = {
  id: string;
  title: string;
  subtitle: string;
  fields: SuperworkDataField[];
  descriptionMarkdown: string;
};
export type SuperworkFeature = {
  id: string;
  title: string;
  sections: Array<{ title: string; contentMarkdown: string }>;
  prototype?: string;
  prototypeDirectory?: string;
  prototypeDirectoryExists?: boolean;
};
export type TestCatalogTargetKind = "interface" | "domain" | "environment" | "project";
type TestCatalogEntryBase = {
  owner?: import("./acceptanceContract").TestOwner;
  id: string;
  title: string;
  targets: Array<{ kind: TestCatalogTargetKind; id: string }>;
  verification: string;
  expectedOutput: string;
};
export type TestCatalogEntry = TestCatalogEntryBase & { files: string[]; command: string[]; workingDirectory: string; judge: "exit-code" | "json"; prototype?: boolean };
export type TestCatalog = {
  features?: TestCatalogEntry[];
  interfaces: TestCatalogEntry[];
  domains: TestCatalogEntry[];
  environments: TestCatalogEntry[];
  project: TestCatalogEntry[];
};
export type SuperworkInterfaceOperation = {
  name: string;
  input: string;
  output: string;
  description: string;
  inputExample: string;
  outputExample: string;
};
export type SuperworkInterface = {
  id: string;
  title: string;
  subtitle: string;
  descriptionMarkdown: string;
  parsedContract: ParsedInterfaceContract;
  operations?: SuperworkInterfaceOperation[];
  /** Derived from the interface graph: true when any caller is outside this Environment. */
  scope: "internal" | "external";
};
export type SuperworkDomain = {
  id: string;
  environmentId: string;
  name: string;
  intro: string;
  sourceInventory: SuperworkDomainSourceFile[];
  data: SuperworkData[];
  features: SuperworkFeature[];
  interfaces: SuperworkInterface[];
};
export type ProjectGraphEnvironment = { id: string; name: string };
export type ProjectGraphExternalInterface = Omit<SuperworkInterface, "scope"> & {
  callers: Array<{ domainId: string }>;
  bidirectional?: boolean;
};
export type ProjectGraphExternalEnvironment = { id: string; name: string; interfaces: ProjectGraphExternalInterface[] };
export type ProjectGraphDomain = { id: string; environmentId: string; name: string; accent: string };
export type ProjectGraphInterfaceCaller = { domainId?: string; externalEnvironmentId?: string };
export type ProjectGraphInterface = {
  interfaceId: string;
  definitionDomainId?: string;
  callers: ProjectGraphInterfaceCaller[];
  /** Draw both arrowheads when the contract includes callbacks registered by its caller. */
  bidirectional?: boolean;
  /** Resolved from the Interface record in its definition Domain. */
  title: string;
  name: string;
};
export type ProjectGraphCommunication = {
  id: string;
  interfaceId: string;
  title: string;
  name: string;
  callerDomainId?: string;
  callerExternalEnvironmentId?: string;
  definitionDomainId?: string;
  interfaceOwnerExternalEnvironmentId?: string;
  bidirectional?: boolean;
};
export type ProjectGraphRelation = { fromDomainId: string; toDomainId: string; interfaceId: string; label: string };
/** Parent/child callback collaboration. These are intentionally Domain links, not Interface nodes. */
export type ProjectGraphCallbackRelation = { id: string; domainIds: [string, string]; callbacks: string[] };
export type ProjectGraph = {
  environments: ProjectGraphEnvironment[];
  externalEnvironments: ProjectGraphExternalEnvironment[];
  domains: ProjectGraphDomain[];
  interfaces: ProjectGraphInterface[];
  domainRelations: ProjectGraphRelation[];
  callbackRelations: ProjectGraphCallbackRelation[];
  /** Expanded graph links derived from the explicit Interface bindings above. */
  communications: ProjectGraphCommunication[];
};
export type SuperworkEnvironment = {
  id: string;
  name: string;
  file: string;
  introduction: string;
  deploymentConfigs: DeploymentConfig[];
  domains: SuperworkDomain[];
};
export type DeploymentConfig = {
  id: string;
  name: string;
  platform: string;
  architecture: string;
  runtimeRequirements: string[];
  setupMarkdown: string;
  launchMarkdown: string;
};
export type SuperworkProjectData = {
  project: { id: string; name: string; purposeMarkdown: string; startupInstructionsMarkdown: string; workflows: ProjectWorkflowGuide[]; projectGraph: ProjectGraph };
  environments: SuperworkEnvironment[];
  testCatalog?: TestCatalog;
  testCatalogError?: string;
  rootErrors: string[];
  rootWarnings: string[];
};

export type LocalProjectOption = { id: string; name: string };
