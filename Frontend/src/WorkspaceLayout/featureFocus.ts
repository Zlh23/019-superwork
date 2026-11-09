export type FeatureFocus = string;

const parameter = "featureId";
const isStableFeatureId = (value: string) => value.length <= 200 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

export function readFeatureFocus(search: string): FeatureFocus[] {
  const params = new URLSearchParams(search);
  let lastValid: FeatureFocus | undefined;
  for (const value of params.getAll(parameter)) {
    if (isStableFeatureId(value)) lastValid = value;
  }
  return lastValid ? [lastValid] : [];
}

export function writeFeatureFocus(url: URL, features: FeatureFocus[]): void {
  url.searchParams.delete(parameter);
  const feature = features[features.length - 1];
  if (feature) url.searchParams.set(parameter, feature);
}
