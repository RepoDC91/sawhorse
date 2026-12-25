import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./glyphs";
import { editorName, isScopeBuild } from "../lib/scopeBuild";
import { isScopeWorkspace } from "../lib/scopeWorkspace";
import { BAR_VIEWS, type ViewId } from "../viewport/camera";

// "Plugins" (lane 11) sits after Tools: commands from enabled plugins, and managing them.
// Lane 67 (#97): a title is in the bar only while its menu has an entry, so no title does
// nothing on a click. Draw and Window have none in any build, so they are not shown.
const MENUS = ["File", "Edit", "View", "Draw", "Tools", "Plugins", "Window", "Help"];

/** One entry in a drop-down menu ("-" is a separator; `items` opens a submenu). */
export type MenuItem =
  | "-"
  | {
      label: string;
      /** Shortcut shown on the right (display only; the app owns the keys). */
      keys?: string;
      checked?: boolean;
      disabled?: boolean;
      /** Shown as a tooltip and to screen readers. */
      title?: string;
      onSelect: () => void;
    }
  | { label: string; items: MenuItem[]; disabled?: boolean };

export interface TopBarProps {
  /** The standard view the camera is on, or null after orbiting away. */
  view: ViewId | null;
  onView: (v: ViewId) => void;
  /** Credits on this device; null while the render service is not connected. */
  credits: number | null;
  /** Lane 15: the chip is shown only when renders are on (a service set and answering). */
  showCredits?: boolean;
  /** Connection state of the render service (data attribute and tooltip). */
  creditsState?: string;
  creditsTitle?: string;
  /** Click on the chip (opens the Render pane). */
  onCredits?: () => void;
  /** Drop-down contents by menu name; a menu without an entry is not in the bar (lane 67). */
  menus?: Partial<Record<string, MenuItem[]>>;
  workspaceLayout?: { compactTools: boolean; panelsOpen: boolean; toggleTools: () => void; togglePanels: () => void; canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void; fit: () => void };
}

function Entry({ item: it, sub, setSub, close }: { item: MenuItem; sub: string | null; setSub: (s: string | null) => void; close: () => void }) {
  if (it === "-") return <hr />;
  if ("items" in it) {
    const isOpen = sub === it.label;
    // Pointing opens the submenu and a click (or Enter) opens it too; a click never closes it.
    // It used to toggle, so the usual point-then-click shut the submenu the pointer had just
    // opened, and whether a fast click did depended on whether React had rendered the hover
    // yet (a red CI run, plugins-ui.spec). Esc, a click outside or another entry closes it.
    return (
      <span className="subwrap" onMouseEnter={() => !it.disabled && setSub(it.label)}>
        <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={isOpen} disabled={it.disabled} onClick={() => setSub(it.label)}>
          <span>{it.label}</span>
          <kbd aria-hidden="true">▸</kbd>
        </button>
        {isOpen ? (
          <div className="drop sub" role="menu" aria-label={it.label}>
            {it.items.map((x, k) => (
              <Entry key={k} item={x} sub={null} setSub={() => {}} close={close} />
            ))}
          </div>
        ) : null}
      </span>
    );
  }
  return (
    <button
      type="button"
      role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={it.checked}
      disabled={it.disabled}
      title={it.title}
      onMouseEnter={() => setSub(null)}
      onClick={() => {
        close();
        it.onSelect();
      }}
    >
      <span>
        {it.checked === undefined ? "" : it.checked ? "✓ " : "   "}
        {it.label}
      </span>
      {it.keys ? <kbd>{it.keys}</kbd> : null}
    </button>
  );
}

export function TopBar({ view, onView, credits, showCredits = true, creditsState, creditsTitle, onCredits, menus, workspaceLayout }: TopBarProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  // Scope host authorises the native File menu entries; standalone Sawhorse and
  // preview remain local-only. The protocol contains no identity or file bytes.
  const [projectMenu, setProjectMenu] = useState<{ enabled: boolean; saveEnabled: boolean; openEnabled: boolean; projectSaveCommands: boolean } | null>(null);
  const projectMenuChannel = "scope.model.project-menu.v1";
  const projectParent = "https://model.scope.cloud";
  useEffect(() => {
    if (!isScopeWorkspace()) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== projectParent ||
          event.data?.type !== projectMenuChannel || event.data?.action !== "state" ||
          typeof event.data?.enabled !== "boolean") return;
      setProjectMenu({ enabled: event.data.enabled, saveEnabled: typeof event.data.saveEnabled === "boolean" ? event.data.saveEnabled : event.data.enabled, openEnabled: typeof event.data.openEnabled === "boolean" ? event.data.openEnabled : event.data.enabled, projectSaveCommands: event.data.projectSaveCommands === true });
      window.parent.postMessage({ type: projectMenuChannel, action: "ready", browse: true }, projectParent);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
  // Intercept the normal save shortcuts only when the real Scope host advertises the
  // project commands. The local download remains an explicit, separate action.
  useEffect(() => {
    if (!projectMenu?.projectSaveCommands || !isScopeWorkspace()) return;
    const keydown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat || !projectMenu.saveEnabled || document.querySelector('[aria-modal="true"]')) return;
      window.parent.postMessage({type:projectMenuChannel,action:e.shiftKey ? "saveAs" : "save"},projectParent);
    };
    window.addEventListener("keydown",keydown,true);
    return () => window.removeEventListener("keydown",keydown,true);
  }, [projectMenu]);
  const projectEntries: MenuItem[] = projectMenu ? [
    "-",
    ...([
      {label:"Open from project…",action:"open"},
      ...(projectMenu.projectSaveCommands ? [
        {label:"Save",action:"save",keys:"Ctrl+S"},
        {label:"Save As…",action:"saveAs",keys:"Ctrl+Shift+S"},
      ] : [{label:"Save to project…",action:"save"}]),
      {label:"Project recovery…",action:"recovery"},
    ]).map(({label,action,...shortcut}) => {
      const enabled = action === "open" ? projectMenu.openEnabled : action === "recovery" ? projectMenu.enabled : projectMenu.saveEnabled;
      return {
        label, ...shortcut, disabled: !enabled,
        title: enabled ? label : action === "recovery" ? "Select an authorised project and wait for the editor to connect." : "Wait for the signed-in Scope workspace to connect.",
        onSelect: () => {
          if (enabled && isScopeWorkspace()) window.parent.postMessage({ type: projectMenuChannel, action }, projectParent);
        },
      };
    }),
  ] : [];

  useEffect(() => setSub(null), [open]);

  // The open menu's title left the bar (its last entry went): nothing is left open.
  const shown = MENUS.filter((m) => !!menus?.[m]?.length);
  const openShown = open !== null && shown.includes(open);
  useEffect(() => {
    if (open !== null && !openShown) setOpen(null);
  }, [open, openShown]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof PointerEvent && navRef.current?.contains(e.target as Node)) return;
      setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      setOpen(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  return (
    <header className="top">
      {!isScopeWorkspace() && (
        <div className="brand" title={isScopeBuild() ? "Scope Model — powered by the Sawhorse engine" : "Sawhorse"}>
          {!isScopeBuild() && <BrandMark />}
          {editorName()}
        </div>
      )}
      <nav className="menu" aria-label="Menu" ref={navRef}>
        {shown.map((m) => {
          const baseItems = menus![m]!;
          // Keep local Open and Download separate from the Scope project commands.
          const firstSeparator = baseItems.indexOf("-");
          const items = m === "File" && projectEntries.length
            ? firstSeparator < 0 ? [...baseItems, ...projectEntries] : [...baseItems.slice(0, firstSeparator), ...projectEntries, ...baseItems.slice(firstSeparator)]
            : baseItems;
          return (
            <span key={m} style={{ position: "relative" }}>
              <button type="button" aria-haspopup="menu" aria-expanded={open === m} onClick={() => setOpen(open === m ? null : m)}>
                {m}
              </button>
              {open === m ? (
                <div className="drop" role="menu" aria-label={m}>
                  {items.map((it, i) => (
                    <Entry key={i} item={it} sub={sub} setSub={setSub} close={() => setOpen(null)} />
                  ))}
                </div>
              ) : null}
            </span>
          );
        })}
      </nav>
      {workspaceLayout && (
        <div className="scope-quick-actions" role="group" aria-label="Model history">
          <button type="button" aria-label="Undo" title="Undo (Ctrl/⌘+Z)" disabled={!workspaceLayout.canUndo} onClick={workspaceLayout.undo}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h9a6 6 0 0 1 0 12h-2"/></svg>
          </button>
          <button type="button" aria-label="Redo" title="Redo" disabled={!workspaceLayout.canRedo} onClick={workspaceLayout.redo}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 14 5-5-5-5m5 5h-9a6 6 0 0 0 0 12h2"/></svg>
          </button>
        </div>
      )}
      <div className="spacer"></div>
      <div className="views" role="group" aria-label="Views">
        {BAR_VIEWS.map((v) => (
          <button key={v.id} type="button" title={v.title} aria-pressed={view === v.id} onClick={() => onView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      {workspaceLayout && (
        <div className="scope-layout-controls" role="group" aria-label="Workspace layout">
          <button type="button" aria-label="Fit model to view" title="Fit model to view (Shift+Z)" onClick={workspaceLayout.fit}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><rect x="8" y="8" width="8" height="8" rx="1"/></svg>
          </button>
          <button type="button" aria-label={workspaceLayout.compactTools ? "Expand modelling toolbar" : "Compact modelling toolbar"} title={workspaceLayout.compactTools ? "Expand modelling toolbar" : "Compact modelling toolbar"} aria-pressed={workspaceLayout.compactTools} onClick={workspaceLayout.toggleTools}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>
          </button>
          <button type="button" aria-label={workspaceLayout.panelsOpen ? "Hide properties panels" : "Show properties panels"} title={workspaceLayout.panelsOpen ? "Hide properties panels" : "Show properties panels"} aria-pressed={workspaceLayout.panelsOpen} onClick={workspaceLayout.togglePanels}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>
          </button>
        </div>
      )}
      {showCredits ? (
      <button type="button" className="chip" title={creditsTitle ?? "Render credits on this device"} data-state={creditsState} onClick={onCredits}>
        Credits <b id="credits">{credits ?? "—"}</b>
      </button>
      ) : null}
    </header>
  );
}
