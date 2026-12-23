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
  const option = (id: ViewId) => {
    const label = viewLabel(id,projection);
    const selected = view === id;
    return <button type="button" key={id} data-orient-view={id} aria-label={`Go to ${label} view`} aria-pressed={selected}
      onClick={e => { choose(id); if (e.detail === 0) trigger.current?.focus(); }}>
      <span>{label}</span>
      {selected ? <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 2.8 2.8 6.2-6.2"/></svg> : null}
    </button>;
  };
  const controlKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); trigger.current?.focus(); }
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  };
  return <div ref={root} className="scope-orientation" role="group" aria-label="Camera orientation" data-orientation-view={view ?? "custom"} onKeyDown={controlKey}>
    <div className="scope-orientation-preview">
    <svg viewBox="0 0 104 104" className="scope-orientation-cube" aria-label="Orientation cube">
      {projectCubeFaces(basis).map(face => <g key={face.id} data-cube-face={face.id} role="button" tabIndex={0}
        aria-label={`Orient to ${faceLabels[face.id]}`} aria-pressed={view === face.id}
        onClick={() => choose(face.id)}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); choose(face.id); } }}>
        <title>{faceLabels[face.id]} view</title>
        <polygon points={face.points.map(p=>p.map(x=>x.toFixed(3)).join(",")).join(" ")} data-tone={face.id === "top" || face.id === "bottom" ? "cap" : face.id === "left" || face.id === "right" ? "side" : "front"} />
        {face.facing > .34 ? <text x={face.centre[0]} y={face.centre[1]} textAnchor="middle" dominantBaseline="central"
          fontSize={face.facing > .60 ? 10.5 : 9}>{faceLabels[face.id]}</text> : null}
      </g>)}
    </svg>
    </div>
    <button ref={trigger} type="button" className="scope-orientation-trigger" aria-label="Choose orientation view" aria-expanded={open} aria-controls={open ? "scope-camera-views" : undefined} onClick={() => setOpen(v=>!v)}>
      <span>{viewLabel(view,projection)}</span>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
    </button>
    {open ? <div id="scope-camera-views" className="scope-orientation-menu" role="group" aria-label="Standard camera views">
      <div className="scope-orientation-menu-group" role="group" aria-label="3D views">
        <span className="scope-orientation-menu-label">3D views</span>
        {(["persp","iso"] as const).map(option)}
      </div>
      <div className="scope-orientation-menu-group" role="group" aria-label="Orthographic views">
        <span className="scope-orientation-menu-label">Orthographic</span>
        {VIEWS.filter(v=>v.id!=="iso" && v.id!=="persp").map(v=>option(v.id))}
      </div>
    </div> : null}
  </div>;
}
