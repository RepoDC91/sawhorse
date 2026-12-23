import { describe, expect, it } from "vitest";
import { VIEW_DIRS, norm, type Vec3, type ViewId } from "./camera";
import { projectCubeFaces, type CameraBasis, type CubeFace } from "./orientation";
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
