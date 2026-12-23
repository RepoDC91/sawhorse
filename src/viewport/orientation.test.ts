import { describe, expect, it } from "vitest";
import { VIEW_DIRS, norm, type Vec3, type ViewId } from "./camera";
import { CUBE_REGIONS, cubeOutline, projectCubeFaces, projectCubeRegions, roundedCubePath, snappedCubeRegion, type CameraBasis, type CubeFace } from "./orientation";
function basis(view: ViewId): CameraBasis {
  const {dir, up} = VIEW_DIRS[view];
  const cross = (a: Vec3,b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const right = norm(cross(up,dir));
  return {right, up: norm(cross(dir,right)), back:dir};
}
describe("Scope orientation cube", () => {
  it.each(["front","back","left","right","top","bottom"] as CubeFace[])("only %s is visible square-on", id => {
    const faces = projectCubeFaces(basis(id));
    expect(faces.map(f=>f.id)).toEqual([id]);
    expect(faces[0].centre).toEqual([52,52]);
    expect(faces[0].facing).toBe(1);
  });
  it("shows the correct visible sides in the perspective and isometric presets", () => {
    for (const id of ["iso","persp"] as const) {
      const faces = projectCubeFaces(basis(id));
      expect(faces.map(f=>f.id).sort()).toEqual(["front","left","top"]);
      expect(faces.every(f => f.points.flat().every(n=>n>=0 && n<=104))).toBe(true);
    }
  });
  it("tracks an orbit to the opposite octant, not the former preset", () => {
    const back = norm([1,1,-1]);
    const right = norm([-1,1,0]);
    const up = norm([1,1,2]);
    const faces = projectCubeFaces({right,up,back});
    expect(faces.map(f=>f.id).sort()).toEqual(["back","bottom","right"]);
  });
});

describe("Scope rounded bevel navigator", () => {
  it("defines all 26 unique, normalised camera targets", () => {
    expect(CUBE_REGIONS.filter(r=>r.kind==="face")).toHaveLength(6);
    expect(CUBE_REGIONS.filter(r=>r.kind==="edge")).toHaveLength(12);
    expect(CUBE_REGIONS.filter(r=>r.kind==="corner")).toHaveLength(8);
    expect(new Set(CUBE_REGIONS.map(r=>r.id)).size).toBe(26);
    expect(new Set(CUBE_REGIONS.map(r=>r.direction.join(","))).size).toBe(26);
    for (const region of CUBE_REGIONS) {
      expect(Math.hypot(...region.direction)).toBeCloseTo(1);
      if(region.face) expect(region.direction).toEqual(VIEW_DIRS[region.face].dir);
      expect(region.vertices).toHaveLength(region.kind==="corner"?3:4);
    }
  });
  it("projects the selected region and rounded convex outline for every target", () => {
    for (const target of CUBE_REGIONS) {
      const back=target.direction;
      const right=target.face ? basis(target.face).right : norm([-back[1],back[0],0]);
      const up:Vec3=[back[1]*right[2]-back[2]*right[1],back[2]*right[0]-back[0]*right[2],back[0]*right[1]-back[1]*right[0]];
      const b={back,right,up};
      const regions=projectCubeRegions(b);
      expect(regions.find(r=>r.id===target.id)?.facing).toBeCloseTo(1);
      expect(snappedCubeRegion(b)?.id).toBe(target.id);
      for (const region of regions) {
        expect(region.points.flat().every(n=>n>=0&&n<=104)).toBe(true);
        const area=region.points.reduce((s,p,i)=>{const q=region.points[(i+1)%region.points.length];return s+p[0]*q[1]-p[1]*q[0]},0);
        expect(Math.abs(area)).toBeGreaterThan(.001);
      }
      const outline=cubeOutline(regions);
      expect(outline.length).toBeGreaterThanOrEqual(4);
      const path=roundedCubePath(outline);
      expect(path).toContain(" Q ");
      expect(path.endsWith(" Z")).toBe(true);
      expect(path).not.toContain("NaN");
    }
  });
  it("makes the surrounding edges and corners reachable from a square-on view", () => {
    const regions=projectCubeRegions(basis("front"));
    expect(regions.filter(r=>r.kind==="face").map(r=>r.id)).toEqual(["front"]);
    expect(regions.filter(r=>r.kind==="edge")).toHaveLength(4);
    expect(regions.filter(r=>r.kind==="corner")).toHaveLength(4);
  });
});
