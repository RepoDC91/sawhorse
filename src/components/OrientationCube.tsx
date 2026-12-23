import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { VIEWS, type Projection, type Vec3, type ViewId } from "../viewport/camera";
import { cubeOutline, projectCubeRegions, roundedCubePath, snappedCubeRegion, type CameraBasis, type CubeFace, type ProjectedRegion } from "../viewport/orientation";

const faceLabels: Record<CubeFace, string> = { front:"Front",back:"Back",left:"Left",right:"Right",top:"Top",bottom:"Bottom" };
const viewLabel = (v: ViewId | null, p: Projection) => v === "iso" ? "Isometric" : v === "persp" ? "Perspective" : v ? faceLabels[v] : p === "perspective" ? "Perspective" : "Custom view";
interface Props {
  basis: CameraBasis;
  view: ViewId | null;
  projection: Projection;
  onView: (view: ViewId) => void;
  onDiagonal: (direction: Vec3) => void;
}

/** Camera compass. Its face projection uses the model's actual camera, not a fixed icon.
 * All standard views stay available via the menu even when their face is out of sight. */
export function OrientationCube({basis, view, projection, onView, onDiagonal}: Props) {
  const [open,setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const clipId = useId();
  const regions = projectCubeRegions(basis);
  const outline = roundedCubePath(cubeOutline(regions));
  const snapped = snappedCubeRegion(basis);
  const diagonal = !view && projection === "parallel" && snapped?.kind !== "face" ? snapped : undefined;
  const currentLabel = diagonal ? (diagonal.kind === "corner" ? "Corner view" : "Edge view") : viewLabel(view,projection);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const choose = (id: ViewId) => { onView(id); setOpen(false); };
  const chooseRegion = (region: ProjectedRegion) => {
    if (region.face) choose(region.face);
    else if (region.id === "top-front-left") choose("iso");
    else { onDiagonal(region.direction); setOpen(false); }
  };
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
      <defs><clipPath id={clipId}><path d={outline}/></clipPath></defs>
      <path className="scope-cube-silhouette" d={outline}/>
      <g clipPath={`url(#${clipId})`} className="scope-cube-facets">
        {regions.map(region => <g key={region.id} data-cube-region={region.id} data-cube-kind={region.kind} data-cube-face={region.face}
          role="button" tabIndex={0} aria-label={`Orient to ${region.label} view`}
          aria-pressed={projection === "parallel" && region.id === snapped?.id}
          onClick={()=>chooseRegion(region)}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); chooseRegion(region); trigger.current?.focus(); } }}>
          <title>{region.label} view</title>
          <polygon points={region.points.map(p=>p.map(x=>x.toFixed(3)).join(",")).join(" ")}
            data-tone={region.kind !== "face" ? region.kind : region.face === "top" || region.face === "bottom" ? "cap" : region.face === "left" || region.face === "right" ? "side" : "front"} />
          {region.face && region.facing > .36 ? <text x={region.centre[0]} y={region.centre[1]} textAnchor="middle" dominantBaseline="central"
            fontSize={region.facing > .60 ? 10.1 : 8.5}>{faceLabels[region.face]}</text> : null}
        </g>)}
      </g>
      <path className="scope-cube-outline" d={outline}/>
    </svg>
    </div>
    <button ref={trigger} type="button" className="scope-orientation-trigger" aria-label="Choose orientation view" title={diagonal?.label ?? currentLabel} aria-expanded={open} aria-controls={open ? "scope-camera-views" : undefined} onClick={() => setOpen(v=>!v)}>
      <span>{currentLabel}</span>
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
