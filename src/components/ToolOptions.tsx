import type { ToolId } from "../lib/tools";
import type { WorkspaceAction, WorkspaceGroup } from "../tools/tool";

const names: Partial<Record<ToolId, string>> = {
  rect: "Rectangle", pushpull: "Push / Pull", tape: "Tape measure", dim: "Dimension",
  section: "Section plane", follow: "Follow path",
};

interface Props {
  tool: ToolId;
  label: string;
  groups: WorkspaceGroup[];
  disabled: boolean;
  onAction: (action: WorkspaceAction) => void;
  valueSlot: (el: HTMLDivElement | null) => void;
}

/** A single stable dock for the existing Value Control Box. It stays mounted through
 * tool switches so quick keyboard entry never loses the real input's focus. */
export function ToolOptions({tool, label, groups, disabled, onAction, valueSlot}: Props) {
  const idle = tool === "select";
  function group(g: WorkspaceGroup, i: number) {
    return <div key={i} className="scope-tool-group" role={g.label ? "group" : undefined} aria-label={g.label}>
      {g.label ? <span className="scope-tool-group-label">{g.label}</span> : null}
      {g.actions.map(a => <button type="button" key={a.id} data-tool-option={a.id}
        aria-pressed={a.pressed} disabled={disabled || a.disabled}
        title={a.title ?? a.label} onKeyDown={e => {if (e.key === " " || e.key === "Enter") e.stopPropagation();}} onClick={e => {if (a.draft !== undefined) e.currentTarget.closest("details")?.removeAttribute("open"); onAction(a);}}>{a.label}</button>)}
    </div>;
  }
  const more = groups.filter(g => g.more);
  return <div className={`scope-tool-options${idle ? " scope-tool-idle" : ""}`} data-active-tool={tool} role="group" aria-label={idle ? "Model units" : "Tool options"}>
    {!idle ? <strong className="scope-tool-name">{names[tool] ?? label}</strong> : null}
    {!idle ? groups.filter(g => !g.more).map(group) : null}
    <div ref={valueSlot} className="scope-value-slot" />
    {!idle && more.length > 0 ? <details className="scope-tool-more" key={tool}>
      <summary title="Additional tool settings" onKeyDown={e => {if (e.key === " " || e.key === "Enter") e.stopPropagation();}}>More <span aria-hidden="true">▾</span></summary>
      <div className="scope-tool-more-panel">{more.map(group)}</div>
    </details> : null}
  </div>;
}
