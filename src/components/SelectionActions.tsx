import type { DocState, Entity } from "../kernel/types";
import type { UnitSystem } from "../lib/units";
import { formatLength, unitInfo } from "../lib/units";
import { graphOf, nodeById, objectEditable, sketchEditable } from "../lib/scope";
import { toolById, type BuiltinToolId } from "../lib/tools";
import { TOOL_GLYPHS } from "./glyphs";

const names: Partial<Record<BuiltinToolId, string>> = {
  pushpull: "Push / Pull", move: "Move", rotate: "Rotate", scale: "Scale",
  offset: "Offset", paint: "Paint",
};

const transforms: BuiltinToolId[] = ["move", "rotate", "scale"];
const kindNames: Record<Entity["kind"], string> = {
  face: "Face", region: "Sketch region", edge: "Edge", curve: "Curve", vertex: "Point",
  object: "Solid", node: "Group / component", guide: "Guide", dimension: "Dimension", section: "Section plane",
};

/** A conservative set of relevant tools; the existing tool and kernel still validate
 * every operation. Never convert a face or edge into a whole-solid selection implicitly. */
function editable(e: Entity, state: DocState): boolean {
  switch (e.kind) {
    case "face": case "object": return objectEditable(state, e.object);
    case "region": return sketchEditable(state, e.sketch);
    case "edge": case "curve": case "vertex":
      return e.owner.kind === "object" ? objectEditable(state, e.owner.id) :
        e.owner.kind === "sketch" ? sketchEditable(state, e.owner.id) : false;
    case "node": {
      const n = nodeById(graphOf(state), e.node);
      return !!n && !n.locked && n.parent === state.graph.context;
    }
    case "section": return state.graph.sections?.some(s => s.id === e.section && s.parent === state.graph.context) ?? false;
    default: return false;
  }
}

export function selectionTools(selection: Entity[], state: DocState): BuiltinToolId[] {
  if (!selection.length || !selection.every(e => editable(e, state))) return [];
  if (selection.length > 1) {
    // Transforming whole groups/solids together is supported; mixed partial geometry is
    // left to the existing rail, where the tools can explain topology restrictions.
    return selection.every(e => e.kind === "object" || e.kind === "node") ? transforms : [];
  }
  switch (selection[0].kind) {
    case "region": return ["pushpull", "offset", ...transforms];
    case "face": return ["pushpull", "offset", ...transforms, "paint"];
    case "edge": case "curve": return ["offset", ...transforms];
    case "object": case "node": return transforms;
    case "section": return ["move", "rotate"];
    default: return [];
  }
}

export interface SelectionActionsProps {
  selection: Entity[];
  state: DocState;
  units: UnitSystem;
  onTool: (tool: BuiltinToolId) => void;
  onEditGroup?: () => void;
  onClear: () => void;
}

/** Readout is descriptive, not an editable dimension or a new modelling command. */
export function SelectionActions({ selection, state, units, onTool, onEditGroup, onClear }: SelectionActionsProps) {
  if (!selection.length) return null;
  const e = selection.length === 1 ? selection[0] : null;
  const node = e?.kind === "node" ? nodeById(graphOf(state), e.node) : undefined;
  const title = e ? (node ? node.kind === "instance" ? "Component" : "Group" : kindNames[e.kind]) : `${selection.length} selected`;
  let detail = "";
  const fmt = (m: number) => formatLength(m, units);
  const unit = unitInfo(units).label;
  if (e?.kind === "edge") detail = `Length: ${fmt(Math.hypot(...e.b.map((v, i) => v - e.a[i])))} ${unit}`;
  if (e?.kind === "object") {
    const bounds = state.solids.find(s => s.id === e.object);
    if (bounds) detail = `XYZ: ${bounds.max.map((v, i) => fmt(v - bounds.min[i])).join(" × ")} ${unit}`;
  }
  if (node) detail = node.label + (node.locked ? " · Locked" : "");
  const tools = selectionTools(selection, state);
  return (
    <div className="scope-selection-actions" role="group" aria-label="Selection actions" data-selection-kind={e?.kind ?? "multiple"}>
      <div className="scope-selection-summary">
        <strong>{title}</strong>
        {detail ? <span title={detail}>{detail}</span> : null}
      </div>
      <div className="scope-selection-buttons">
        {tools.map(id => {
          const t = toolById(id);
          const name = names[id] ?? t.label;
          return <button key={id} type="button" data-context-tool={id} aria-label={`${name} selection`} title={`${name} (${t.keyCap}) — ${t.hint}`} onClick={() => onTool(id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{TOOL_GLYPHS[id]}</svg>
            <span>{name}</span>
          </button>;
        })}
        {node && onEditGroup ? <button type="button" onClick={onEditGroup} title="Edit inside this group or component">Edit inside</button> : null}
      </div>
      <button type="button" className="scope-selection-clear" aria-label="Clear selection" title="Clear selection (Esc)" onClick={onClear}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
  );
}
