// Project a small world-aligned cube with the actual camera's orthonormal basis.
// The calculation is independent of model position, zoom and perspective distance.
import { VIEW_DIRS, type Vec3, type ViewId } from "./camera";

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
