import { loadProject } from "@backend/Workspace/loadProject";
import { listProjectTags, loadCurrentSource, loadProjectAtTag, loadSourceDiff } from "@backend/Workspace/projectHistory";

type Result<T> = { status: number; body: T };

function json(result: Result<unknown>) {
  return Response.json(result.body, { status: result.status });
}

export async function serveProject(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const view = params.get("view");
  const environmentName = params.get("environment") || "";
  if (view === "environment" && !environmentName) return Response.json({ error: "缺少 environment 参数" }, { status: 400 });
  const result = view === "catalog"
    ? loadProject(name, { scope: "catalog" })
    : view === "environment"
      ? loadProject(name, { scope: "environment", environment: environmentName })
      : loadProject(name);
  if (result.status !== 200) return json(result);
  if (view === "diagnostics") return Response.json({ errors: (result.body as any).errors || [], warnings: (result.body as any).warnings || [] });
  if (view !== "catalog" && view !== "environment") return json(result);

  const body = result.body as Record<string, any>;
  if (view === "catalog") {
    const environments = (body.environments || []).map((environment: any) => ({
      ...environment,
      parts: {
        ...environment.parts,
        domains: (environment.parts?.domains || []).map((domain: any) => ({
          ...domain,
          documents: (domain.documents || []).map((document: any) => ({
            ...document,
            reading: { featureGroups: (document.reading?.featureGroups || []).map((group: any) => ({
              title: group.title,
              features: (group.features || []).map((feature: any) => ({ ...feature })),
            })) },
          })),
          externalInterfaces: (domain.externalInterfaces || []).map((feature: any) => ({ ...feature })),
        })),
      },
    }));
    return Response.json({ ...body, errors: [], warnings: [], environments, testOwnership: {}, loadedEnvironments: [] });
  }

  const environment = (body.environments || []).find((item: any) => item.name === environmentName);
  if (!environment) return Response.json({ error: "Environment 不存在" }, { status: 404 });
  const belongsToEnvironment = (record: any) => (record?.claims || []).some((claim: any) =>
    claim?.owner?.kind === "feature" && typeof claim.owner.aspect === "string" && claim.owner.aspect.startsWith(`${environmentName}.`));
  const sourceOwnership = Object.fromEntries(Object.entries(body.sourceOwnership || {}).filter(([, record]) => belongsToEnvironment(record)));
  const testOwnership = Object.fromEntries(Object.entries(body.testOwnership || {}).filter(([, record]) => belongsToEnvironment(record)));
  return Response.json({ ...body, errors: [], warnings: [], environments: [environment], sourceOwnership, testOwnership, loadedEnvironments: [environmentName] });
}

export async function serveProjectTags(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const result = listProjectTags(name);
  return json(result);
}

export async function serveProjectCompare(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  if (!tag) {
    return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  }
  const result = loadProjectAtTag(name, tag);
  return json(result);
}

export async function serveProjectSourceDiff(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const tag = params.get("tag") || "";
  const aspect = params.get("aspect") || "";
  if (!tag) return Response.json({ error: "缺少 tag 参数" }, { status: 400 });
  if (!aspect) return Response.json({ error: "缺少 aspect 参数" }, { status: 400 });
  const result = loadSourceDiff(name, tag, aspect);
  return json(result);
}

export async function serveProjectSource(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get("name") || "";
  const aspect = params.get("aspect") || "";
  const sourcePath = params.get("path") || "";
  const testName = params.get("testName");
  const testLineValue = params.get("testLine");
  if (!aspect) return Response.json({ error: "缺少 aspect 参数" }, { status: 400 });
  if (!sourcePath) return Response.json({ error: "缺少 path 参数" }, { status: 400 });
  const testLine = testLineValue === null ? undefined : Number(testLineValue);
  if (testLineValue !== null && (!Number.isSafeInteger(testLine) || Number(testLine) < 1)) return Response.json({ error: "testLine 必须是正整数" }, { status: 400 });
  const result = loadCurrentSource(name, aspect, sourcePath, { testName: testName ?? undefined, testLine });
  return json(result);
}

export { serveProject as GET };
