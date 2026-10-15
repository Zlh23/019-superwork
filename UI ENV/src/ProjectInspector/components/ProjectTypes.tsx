"use client";

import { useEffect, useRef } from "react";
import { TypeDefinitionContent, TypeHoverProvider, TypeHoverScope } from "@/Documents/components/TypeHover";
import type { FocusInput, WorkspaceFocus, WorkspaceProject } from "@/Context/model";

export type ProjectTypeTarget = { envName: string; name: string; revision: number };

/** Resolve a reveal request to canonical snapshot identities; ambiguous names are ignored. */
export function resolveProjectTypeTarget(
  project: WorkspaceProject | null,
  target: { envName?: unknown; name?: unknown },
): { envName: string; name: string } | null {
  const environments = project?.environments || [];
  const requestedName = typeof target.name === "string" ? target.name.trim() : "";
  if (!requestedName) return null;

  const requestedEnv = typeof target.envName === "string" ? target.envName.trim() : "";
  const env = requestedEnv
    ? environments.find((item) => item.name === requestedEnv)
      || (() => {
        const matches = environments.filter((item) => item.name.toLowerCase() === requestedEnv.toLowerCase());
        return matches.length === 1 ? matches[0] : undefined;
      })()
    : undefined;
  if (requestedEnv && !env) return null;

  const findTypeName = (catalog: NonNullable<(typeof environments)[number]["types"]>) => {
    if (Object.hasOwn(catalog, requestedName)) return requestedName;
    const matches = Object.keys(catalog).filter((name) => name.toLowerCase() === requestedName.toLowerCase());
    return matches.length === 1 ? matches[0] : null;
  };

  if (env) {
    const name = findTypeName(env.types || {});
    return name ? { envName: env.name, name } : null;
  }

  const matches = environments.flatMap((item) => {
    const name = findTypeName(item.types || {});
    return name ? [{ envName: item.name, name }] : [];
  });
  return matches.length === 1 ? matches[0] : null;
}

export function ProjectTypes({
  project,
  focus,
  onNavigate,
  target,
}: {
  project: WorkspaceProject | null;
  focus?: WorkspaceFocus | null;
  onNavigate: (focus: FocusInput) => void;
  target?: ProjectTypeTarget | null;
}) {
  const environments = project?.environments || [];
  const root = useRef<HTMLDivElement>(null);
  const selectedName = target?.envName || focus?.envName;
  const selected = environments.find((env) => env.name === selectedName) || environments[0];

  useEffect(() => {
    if (!target) return;
    const card = [...(root.current?.querySelectorAll<HTMLDetailsElement>("details[data-type-name]") || [])]
      .find((element) => element.dataset.typeName === target.name && element.dataset.typeEnv === target.envName);
    if (card) {
      card.open = true;
      card.scrollIntoView?.({ block: "nearest" });
    }
  }, [target, project]);

  if (!environments.length) return <p>暂无类型定义</p>;

  return <div ref={root} className="project-types">
    {environments.map((env) => <section key={env.name}>
      <button type="button" className="project-types-environment" aria-expanded={env === selected}
        onClick={() => onNavigate({ envName: env.name })}>
        {env === selected ? "▾" : "▸"} {env.name} <span>{Object.keys(env.types || {}).length} 类型</span>
      </button>
      {env === selected ? <TypeHoverProvider catalog={Object.assign({}, ...environments.map((item) => item.types || {}), env.types || {})} envName={env.name}>
        <TypeHoverScope><div className="project-types-definitions">
          {Object.entries(env.types || {}).map(([name, type]) => <details data-type-name={name} data-type-env={env.name}
            className="project-type" key={`${env.name}:${name}`}>
            <summary>{name}</summary><TypeDefinitionContent markdown={type.markdown} fallbackTitle={name} />
          </details>)}
          {!Object.keys(env.types || {}).length ? <p>此 Environment 未声明类型</p> : null}
        </div></TypeHoverScope>
      </TypeHoverProvider> : null}
    </section>)}
  </div>;
}
