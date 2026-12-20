export type TestStatusBadgeValue = { state: "failed" | "untested"; count: number; failed: number; untested: number };

export type TestStatusIndicatorMaps = {
  features: Map<string, TestStatusBadgeValue>;
  domains: Map<string, TestStatusBadgeValue>;
  environments: Map<string, TestStatusBadgeValue>;
};
