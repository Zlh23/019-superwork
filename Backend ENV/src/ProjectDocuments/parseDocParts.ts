/** Static document contracts. Runtime parsing lives in loadWorkspaceDocs.cjs. */

export type DocPhase = {
  title: string;
  body: string;
};

export type DomainInterface = {
  sig: string;
  declarationKind?: "interface" | "stage-behavior";
  desc: string;
  pseudo: string;
  phases: DocPhase[];
};

export type EnvDomain = {
  name: string;
  intro: string;
  desc?: string;
  state?: string;
  interfaces: DomainInterface[];
};

export type EnvDocParts = {
  /** 无标题简介（去掉 # 标题 / ## 简介） */
  intro: string;
  composition: string;
  preTests: string;
  phases: DocPhase[];
  domains: EnvDomain[];
};

export type LinkedEnvironment = {
  name: string;
  file: string;
  markdown: string;
  parts: EnvDocParts;
};

export type ProjectDocPayload = {
  path: string;
  markdown: string;
  headText: string;
  phases: DocPhase[];
};

export type Feature = { title: string; markdown: string; children: Feature[] };

/** The selected Aspect document projects only its Feature cards. */
export type DesignReading = { features: Feature[] };
