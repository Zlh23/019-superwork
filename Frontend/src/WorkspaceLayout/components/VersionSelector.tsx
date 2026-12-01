"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { LaunchPlan } from "../../../../Backend/src/ProjectData/roadmapContract";

export type GitHubVersion = { tag: string; commit: string; url: string; summary: string; overview?: string };

export function VersionSelector({ selected, currentPlan, versions, versionsLoading, versionsError, hasEarlierVersions, earlierVersionsLoading, earlierVersionsError, onLoadEarlier, onSelect }: {
  selected: string;
  currentPlan?: LaunchPlan;
  versions: GitHubVersion[];
  versionsLoading: boolean;
  versionsError: string;
  hasEarlierVersions: boolean;
  earlierVersionsLoading: boolean;
  earlierVersionsError: string;
  onLoadEarlier: () => void;
  onSelect: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedTag = selected.startsWith("tag:") ? selected.slice(4) : "";
  const options = [
    { value: "current", version: currentPlan?.tag || "未命名", summary: currentPlan?.summary || "", overview: currentPlan?.overview || "", isNew: true },
    ...versions.map(version => ({ value: `tag:${version.tag}`, version: version.tag, summary: version.summary, overview: version.overview || "", isNew: false })),
  ];
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === selected));
  const triggerLabel = selected === "current" ? currentPlan?.tag || "未命名" : selectedTag;

  useEffect(() => {
    if (!isOpen) return;
    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(420, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setMenuPosition({ top: rect.bottom + 4, left, width });
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setIsOpen(false);
    };
    updateMenuPosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen, selectedIndex]);

  useEffect(() => {
    if (isOpen && menuPosition) optionRefs.current[selectedIndex]?.focus();
  }, [isOpen, menuPosition, selectedIndex]);

  const openMenu = () => setIsOpen(true);
  const toggleMenu = () => setIsOpen(open => !open);
  const choose = (value: string) => {
    onSelect(value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };
  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu();
    }
  };
  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const currentIndex = optionRefs.current.findIndex(option => option === document.activeElement);
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? options.length - 1
          : (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      optionRefs.current[nextIndex]?.focus();
    } else if (event.key === "Enter" || event.key === " ") {
      const currentIndex = optionRefs.current.findIndex(option => option === document.activeElement);
      const option = options[currentIndex];
      if (option) {
        event.preventDefault();
        choose(option.value);
      }
    }
  };

  return <div className="project-plan-version-select" ref={rootRef} onBlur={event => {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && !event.currentTarget.contains(nextTarget) && !menuRef.current?.contains(nextTarget)) setIsOpen(false);
  }}>
    <button type="button" className="project-plan-version-select__trigger" ref={triggerRef} aria-label={`选择版本，当前为 ${triggerLabel}`} aria-haspopup="listbox" aria-expanded={isOpen} onClick={toggleMenu} onKeyDown={handleTriggerKeyDown}>
      <span>{triggerLabel}</span><span aria-hidden="true">⌄</span>
    </button>
    {isOpen && menuPosition ? createPortal(<div ref={menuRef} className="project-plan-version-select__menu" style={menuPosition} role="dialog" aria-label="选择版本" onKeyDown={handleMenuKeyDown}>
      <div role="listbox" aria-label="版本">
        {options.map((option, index) => <button key={option.value} type="button" role="option" aria-selected={selected === option.value} tabIndex={-1} className="project-plan-version-select__option" ref={node => { optionRefs.current[index] = node; }} onClick={() => choose(option.value)} data-hover-window={[option.summary, option.overview].filter(Boolean).join("\n\n")}>
          <span className="project-plan-version-select__option-heading"><strong>{option.version}</strong>{option.isNew ? <small>New</small> : null}</span>
          <span className="project-plan-version-select__option-summary">{option.summary}</span>
        </button>)}
      </div>
      {versionsLoading ? <p className="project-plan-version-select__message">正在读取上一版本…</p>
        : versionsError ? <p className="project-plan-version-select__message" role="status">上一版本读取失败</p>
          : versions.length === 0 ? <p className="project-plan-version-select__message">尚无已推送的 GitHub Tag</p> : null}
      {hasEarlierVersions && !versionsLoading ? <button type="button" className="project-plan-version-select__more" onClick={onLoadEarlier} disabled={earlierVersionsLoading}>
        {earlierVersionsLoading ? "正在读取更早版本…" : "显示更早版本"}
      </button> : null}
      {earlierVersionsError ? <p className="project-plan-version-select__message" role="status">更早版本读取失败</p> : null}
    </div>, document.body) : null}
  </div>;
}
