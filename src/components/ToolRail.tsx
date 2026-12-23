import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { TOOL_GROUPS, type BuiltinToolId, type ToolDef, type ToolId } from "../lib/tools";
import { PLUGIN_GLYPH, TOOL_GLYPHS } from "./glyphs";

export interface ToolRailProps {
  active: ToolId;
  onSelect: (id: ToolId) => void;
  /** Tools added by plugins (lane 11): their own group at the end of the rail. */
  plugins?: ToolDef[];
  /** Only Scope's embedded model workspace uses the adaptive palette. */
  adaptive?: boolean;
  compact?: boolean;
}

function glyph(t: ToolDef) {
  if (t.plugin) return t.icon ? <path d={t.icon} /> : PLUGIN_GLYPH;
  return TOOL_GLYPHS[t.id as BuiltinToolId];
}

// Fit the actual available height and keep logical tool groups together.
type RailLayout = { columns: number; height: number };
function fitRail(height: number, sizes: number[], compact: boolean): RailLayout {
  const rows = (columns: number) => sizes.reduce((sum, size) => sum + Math.ceil(size / columns), 0);
  // Scope palette padding, 2px gaps, and group separators (scope-model.css).
  const overhead = (columns: number) => 12 + Math.max(0, sizes.length - 1) * 3 + sizes.length * 6 + Math.max(0, rows(columns) - sizes.length) * 2;
  const normal = compact ? 33 : 43;
  const candidates = [{ columns: 1, height: normal }, { columns: 2, height: normal }, { columns: 2, height: 33 }, { columns: 3, height: 33 }, { columns: 4, height: 33 }];
  for (const candidate of candidates) {
    if (rows(candidate.columns) * candidate.height + overhead(candidate.columns) <= height) return candidate;
  }
  return { columns: 4, height: Math.max(27, Math.floor((height - overhead(4)) / rows(4))) };
}
const toolNames: Partial<Record<BuiltinToolId, string>> = {
  rect: "Rectangle", pushpull: "Push / Pull", follow: "Follow Path", tape: "Tape Measure", dim: "Dimension", section: "Section Plane",
};

export function ToolRail({ active, onSelect, plugins = [], adaptive = false, compact = false }: ToolRailProps) {
  const groups = plugins.length ? [...TOOL_GROUPS, plugins] : TOOL_GROUPS;
  const groupSizes = groups.map(group => group.length).join(",");
  const railRef = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<RailLayout>({ columns: 2, height: 43 });
  useLayoutEffect(() => {
    if (!adaptive) return;
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      if (!rail.clientHeight || window.innerWidth <= 860) return;
      const next = fitRail(rail.clientHeight, groupSizes.split(",").map(Number), compact);
      setLayout(previous => previous.columns === next.columns && previous.height === next.height ? previous : next);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(rail);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [adaptive, compact, groupSizes]);
  const scopeStyle = adaptive ? { "--scope-columns": layout.columns, "--scope-tool-height": `${layout.height}px` } as CSSProperties : undefined;
  return (
    <aside ref={railRef} className={`rail${adaptive ? " scope-adaptive-rail" : ""}`} data-columns={adaptive ? layout.columns : undefined} data-dense={adaptive && layout.height < 40 ? "true" : undefined} style={scopeStyle} aria-label="Tools">
      {groups.map((group, gi) => (
        <div className="grp" key={gi} data-group={gi === TOOL_GROUPS.length ? "plugins" : undefined} aria-label={gi === TOOL_GROUPS.length ? "Plugin tools" : undefined}>
          {group.map((t) => (
            <button
              key={t.id}
              type="button"
              className="tool"
              data-tool={t.id}
              aria-pressed={active === t.id}
              aria-keyshortcuts={t.plugin ? undefined : t.key === " " ? "Space" : t.keyCap || undefined}
              aria-label={adaptive ? toolNames[t.id as BuiltinToolId] ?? t.label : undefined}
              title={t.plugin ? `${t.label} (${t.plugin})${t.keyCap ? ` ${t.keyCap}` : ""}` : t.key ? `${adaptive ? toolNames[t.id as BuiltinToolId] ?? t.label : t.label} (${t.key === " " ? "Space" : t.keyCap})` : adaptive ? toolNames[t.id as BuiltinToolId] ?? t.label : t.label}
              onClick={() => onSelect(t.id)}
            >
              {/* Lane 12's Section Plane has no key: no key cap. */}
              {t.plugin || t.keyCap ? <kbd>{t.plugin ? "" : t.keyCap}</kbd> : null}
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {glyph(t)}
              </svg>
              <small>{t.label}</small>
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}
