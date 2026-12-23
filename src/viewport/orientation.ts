// Project a small world-aligned cube with the actual camera's orthonormal basis.
// The calculation is independent of model position, zoom and perspective distance.
import { VIEW_DIRS, norm, type Vec3, type ViewId } from "./camera";

export type CubeFace = Exclude<ViewId, "iso" | "persp">;
export type CameraBasis = { right: Vec3; up: Vec3; back: Vec3 };
export type Point2 = [number, number];
export type ProjectedFace = { id: CubeFace; points: Point2[]; centre: Point2; facing: number };

const FACE_IDS: CubeFace[] = ["front", "back", "left", "right", "top", "bottom"];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

/** Cube faces lie within a fixed 104×104 viewport, regardless of camera angle.
 * Only front-facing surfaces are interactive; edge-on faces have no hit area. */
export function projectCubeFaces(basis: CameraBasis): ProjectedFace[] {
  const project = (p: Vec3): Point2 => [52 + 26 * dot(p, basis.right), 52 - 26 * dot(p, basis.up)];
  const faces: ProjectedFace[] = [];
  for (const id of FACE_IDS) {
    const { dir, up } = VIEW_DIRS[id];
    const facing = dot(dir, basis.back);
    if (facing <= 0.0001) continue;
    const side = cross(up, dir);
    const points = ([[-1,-1],[1,-1],[1,1],[-1,1]] as const).map(([x,y]) => project([
      dir[0] + x*side[0] + y*up[0],
      dir[1] + x*side[1] + y*up[1],
      dir[2] + x*side[2] + y*up[2],
    ]));
    faces.push({ id, points, centre: project(dir), facing });
  }
  return faces.sort((a,b) => a.facing-b.facing);
}

/** A bevelled cube has 26 true camera targets: 6 faces, 12 edges, 8 corners.
 * Each region is a facet of the same convex solid, so shared edges line up at every orbit angle. */
export type CubeRegion = { id: string; kind: "face" | "edge" | "corner"; label: string; direction: Vec3; face?: CubeFace; vertices: Vec3[] };
export type ProjectedRegion = CubeRegion & { points: Point2[]; centre: Point2; facing: number };

const INNER = 0.62;
const axisLabels = [
  ["left","right"], ["front","back"], ["bottom","top"],
] as const;
const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1);

export const CUBE_REGIONS: CubeRegion[] = [];
for (const x of [-1,0,1]) for (const y of [-1,0,1]) for (const z of [-1,0,1]) {
  const components: Vec3 = [x,y,z];
  const fixed = [0,1,2].filter(i=>components[i]!==0);
  const free = [0,1,2].filter(i=>components[i]===0);
  if (!fixed.length) continue;
  const names = [...fixed].reverse().map(i=>axisLabels[i][components[i]>0?1:0]);
  const kind = fixed.length===1?"face":fixed.length===2?"edge":"corner";
  const vertices: Vec3[] = [];
  // One fixed axis reaches the outer surface; the other axes are inset.
  // Enumerating free-axis signs gives a square, bevel quad or corner triangle.
  for (const outer of fixed) for (let mask=0;mask<(1<<free.length);mask++) {
    const p: Vec3 = [0,0,0];
    for (const i of fixed) p[i] = components[i]*(i===outer?1:INNER);
    free.forEach((i,j)=>p[i]=(mask&(1<<j)?1:-1)*INNER);
    vertices.push(p);
  }
  CUBE_REGIONS.push({id:names.join("-"),kind,label:names.map(titleCase).join(" "),direction: norm(components),face:kind==="face"?names[0]:undefined,vertices});
}

export function projectCubeRegions(basis: CameraBasis): ProjectedRegion[] {
  const project = (p: Vec3): Point2 => [52 + 30 * dot(p,basis.right), 52 - 30 * dot(p,basis.up)];
  return CUBE_REGIONS.flatMap(region=>{
    const facing = dot(region.direction,basis.back);
    if (facing<=0.0001) return [];
    const points = region.vertices.map(project);
    const centre: Point2 = [points.reduce((s,p)=>s+p[0],0)/points.length,points.reduce((s,p)=>s+p[1],0)/points.length];
    points.sort((a,b)=>Math.atan2(a[1]-centre[1],a[0]-centre[0])-Math.atan2(b[1]-centre[1],b[0]-centre[0]));
    return [{...region,points,centre,facing}];
  }).sort((a,b)=>a.facing-b.facing);
}

/** Convex outline of the projected facets. Remove coincident and collinear vertices. */
export function cubeOutline(regions: ProjectedRegion[]): Point2[] {
  const points = regions.flatMap(r=>r.points).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const unique = points.filter((p,i)=>i===0||Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1])>1e-6);
  const turn = (a:Point2,b:Point2,c:Point2)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const half = (pts:Point2[])=>{
    const hull: Point2[] = [];
    for (const p of pts) {
      while (hull.length>=2 && turn(hull[hull.length-2],hull[hull.length-1],p)<=1e-7) hull.pop();
      hull.push(p);
    }
    return hull.slice(0,-1);
  };
  return [...half(unique),...half([...unique].reverse())];
}

/** Round the projected silhouette without affecting individual facet hit testing. */
export function roundedCubePath(points: Point2[], radius=3): string {
  if (points.length<3) return "";
  const xy=(p:Point2)=>p.map(n=>n.toFixed(3)).join(" ");
  const towards=(a:Point2,b:Point2):Point2=>{
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const t=length?Math.min(radius/length,.42):0;
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  };
  return points.map((p,i)=>{
    const before=towards(p,points[(i+points.length-1)%points.length]);
    const after=towards(p,points[(i+1)%points.length]);
    return `${i===0?"M":"L"} ${xy(before)} Q ${xy(p)} ${xy(after)}`;
  }).join(" ")+" Z";
}

/** Exact snapped direction, not a nearest-view guess during free orbit. */
export function snappedCubeRegion(basis:CameraBasis):CubeRegion|undefined {
  return CUBE_REGIONS.find(r=>dot(r.direction,basis.back)>.9999);
}
