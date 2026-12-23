import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { VIEWS, type Projection, type ViewId } from "../viewport/camera";
import { projectCubeFaces, type CameraBasis, type CubeFace } from "../viewport/orientation";

const faceLabels: Record<CubeFace, string> = { front:"Front",back:"Back",left:"Left",right:"Right",top:"Top",bottom:"Bottom" };
const viewLabel = (v: ViewId | null, p: Projection) => v === "iso" ? "Isometric" : v === "persp" ? "Perspective" : v ? faceLabels[v] : p === "perspective" ? "Perspective" : "Custom view";
interface Props {
  basis: CameraBasis;
  view: ViewId | null;
  projection: Projection;
  onView: (view: ViewId) => void;
}

/** Camera compass. Its face projection uses the model's actual camera, not a fixed icon.
 * All standard views stay available via the menu even when their face is out of sight. */
export function OrientationCube({basis, view, projection, onView}: Props) {
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const choose = (id: ViewId) => { onView(id); setOpen(false); };
  const controlKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  };
  return <div ref={root} className="scope-orientation" role="group" aria-label="Camera orientation" data-orientation-view={view ?? "custom"} onKeyDown={controlKey}>
    <svg viewBox="0 0 104 104" className="scope-orientation-cube" aria-label="Orientation cube">
      {projectCubeFaces(basis).map(face => <g key={face.id} data-cube-face={face.id} role="button" tabIndex={0}
        aria-label={`Orient to ${faceLabels[face.id]}`} aria-pressed={view === face.id}
        onClick={() => choose(face.id)}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); choose(face.id); } }}>
        <title>{faceLabels[face.id]} view</title>
        <polygon points={face.points.map(p=>p.map(x=>x.toFixed(3)).join(",")).join(" ")} data-tone={face.id === "top" || face.id === "bottom" ? "cap" : face.id === "left" || face.id === "right" ? "side" : "front"} />
        {face.facing > .26 ? <text x={face.centre[0]} y={face.centre[1]} textAnchor="middle" dominantBaseline="central"
          fontSize={face.facing > .60 ? 10 : 8}>{faceLabels[face.id]}</text> : null}
      </g>)}
    </svg>
    <button ref={trigger} type="button" className="scope-orientation-trigger" aria-label="Choose orientation view" aria-expanded={open} onClick={() => setOpen(v=>!v)}>
      {viewLabel(view,projection)} <span aria-hidden="true">▾</span>
    </button>
    {open ? <div className="scope-orientation-menu" role="group" aria-label="Standard camera views">
      {VIEWS.map(v => <button type="button" key={v.id} data-orient-view={v.id} aria-label={`Go to ${viewLabel(v.id,projection)} view`} aria-pressed={view===v.id}
        onClick={() => {choose(v.id); trigger.current?.focus();}}>{viewLabel(v.id,projection)}</button>)}
    </div> : null}
  </div>;
}
