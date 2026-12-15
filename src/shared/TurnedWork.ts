import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Curve3 } from "@babylonjs/core/Maths/math.path";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";

/** A point of a turned profile: radius, height, and how far up the picture it is (0–1). */
export type Turn = readonly [r: number, y: number, v?: number];

export interface LatheLay {
  segments?: number;
  /** A tiling map: one repeat covers this much (m), its u round the piece. */
  metres?: number;
  /** A picture wrapped round the piece this many times; the profile's third number is its v. */
  repeats?: number;
  /** Laid flat instead, seen from above: one picture this wide (m), its middle on the axis. */
  flat?: number;
  /** Pushes the surface in or out (m) at a turn (0–1) and a height: dents, runs of wax. */
  swell?: (round: number, y: number) => number;
  /** How dark grime makes the hollows (0: not at all). */
  grime?: number;
}

/** A bend sharper than this is an edge; a softer one is a curve (cosine). */
const EDGE = Math.cos(0.75);

/**
 * Small round things made by hand — vases, bowls, candles, fruit — gathered into one mesh per
 * material. A lathe gets true smooth curves and crisp edges from one profile, and dirt where
 * cloths don't reach.
 */
export class TurnedWork {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  /** `plain`: no vertex colours (they keep a mesh out of the batches that have none). */
  constructor(private readonly plain = false) {}

  vertex(at: Vector3, normal: Vector3, u: number, v: number, shade = 1): number {
    const index = this.positions.length / 3;
    this.positions.push(at.x, at.y, at.z);
    this.normals.push(normal.x, normal.y, normal.z);
    this.uvs.push(u, v);
    this.colors.push(shade, shade, shade, 1);
    return index;
  }

  /** A face, wound to be seen from the side its normals point to. */
  face(a: number, b: number, c: number): void {
    if (a === b || b === c || a === c) return;
    const p = this.positions;
    const n = this.normals;
    const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
    const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az];
    const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az];
    const nx = n[a * 3] + n[b * 3] + n[c * 3];
    const ny = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1];
    const nz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
    const facing = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    // Babylon's front faces turn the other way from their cross product.
    if (facing > 0) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }

  private strip(rings: readonly (readonly number[])[]): void {
    for (let i = 1; i < rings.length; i++)
      for (let k = 1; k < rings[i].length; k++) {
        const [a, b] = [rings[i - 1][k - 1], rings[i - 1][k]];
        const [c, d] = [rings[i][k - 1], rings[i][k]];
        this.face(a, b, c);
        this.face(b, d, c);
      }
  }

  /** Turns a profile round the upright through `at`, from its foot, up, over and down inside. */
  lathe(profile: readonly Turn[], at: Vector3, lay: LatheLay = {}): this {
    const { segments = 48, metres = 0.12, repeats, flat, swell, grime = 0 } = lay;
    const steps = profile.slice(1).map(([r, y], i) => {
      const [r0, y0] = profile[i];
      const l = Math.hypot(r - r0, y - y0) || 1e-9;
      return { r: (r - r0) / l, y: (y - y0) / l, l };
    });
    const girth = Math.max(...profile.map(([r]) => r)) * Math.PI * 2;
    const round = repeats ?? Math.max(1, Math.round(girth / metres));
    let up = 0;
    let last: number[] | null = null;
    profile.forEach(([r, y, v], i) => {
      const before = steps[i - 1];
      const after = steps[i];
      if (before) up += before.l;
      // Turning left as the profile climbs is a hollow, right is a ridge.
      const turn = before && after ? before.r * after.y - before.y * after.r : 0;
      const shade = 1 - grime * Math.max(0, Math.min(1, -turn * 1.6));
      const sharp = before && after && before.r * after.r + before.y * after.y < EDGE;
      const ways =
        sharp || !before || !after
          ? [before ?? after, after ?? before]
          : [{ r: before.r + after.r, y: before.y + after.y }];
      ways.forEach((way, w) => {
        const l = Math.hypot(way.r, way.y) || 1;
        const ring: number[] = [];
        for (let k = 0; k <= segments; k++) {
          // One point on the axis, and no seam in a flat picture: nothing there to outline.
          if (k > 0 && (r < 1e-6 || (flat && k === segments))) {
            ring.push(ring[0]);
            continue;
          }
          const t = k / segments;
          const a = t * Math.PI * 2;
          const out = r > 1e-6 && swell ? r + swell(t % 1, y) : r;
          ring.push(
            this.vertex(
              new Vector3(at.x + Math.cos(a) * out, at.y + y, at.z + Math.sin(a) * out),
              new Vector3((Math.cos(a) * way.y) / l, -way.r / l, (Math.sin(a) * way.y) / l),
              flat ? 0.5 + (Math.cos(a) * out) / flat : t * round,
              flat ? 0.5 + (Math.sin(a) * out) / flat : (v ?? up / metres),
              shade,
            ),
          );
        }
        if (last && (w === 0 || !sharp)) this.strip([last, ring]);
        last = ring;
      });
    });
    return this;
  }

  /** A rod drawn smoothly through `points`; `radius` may change along it (0–1). */
  rod(
    points: readonly Vector3[],
    radius: number | ((along: number) => number),
    metres = 0.05,
    sides = 10,
  ): this {
    const path = Curve3.CreateCatmullRomSpline([...points], 6, false).getPoints();
    const normal = new Vector3(0.31, 0.2, 0.93);
    const rings: number[][] = [];
    let along = 0;
    path.forEach((p, i) => {
      const way = path[Math.min(i + 1, path.length - 1)].subtract(path[Math.max(i - 1, 0)]);
      way.normalize();
      normal.subtractInPlace(way.scale(Vector3.Dot(normal, way))).normalize();
      const side = Vector3.Cross(way, normal);
      if (i) along += Vector3.Distance(p, path[i - 1]);
      const ring: number[] = [];
      const r = typeof radius === "number" ? radius : radius(i / (path.length - 1));
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const out = normal.scale(Math.cos(a)).addInPlace(side.scale(Math.sin(a)));
        ring.push(this.vertex(p.add(out.scale(r)), out, k / sides, along / metres));
      }
      rings.push(ring);
    });
    this.strip(rings);
    return this;
  }

  /**
   * A flat bar swept through `points`: `wide` across (it may change along the bar, 0–1), `thick`
   * along `face`, the way its broad side looks. The picture runs down it.
   */
  bar(
    points: readonly Vector3[],
    wide: number | ((along: number) => number),
    thick: number,
    face: Vector3,
    metres = 0.2,
    own = 0,
  ): this {
    const path =
      points.length > 2
        ? Curve3.CreateCatmullRomSpline([...points], 5, false).getPoints()
        : [...points];
    const look = face.normalizeToNew();
    const sides: number[][][] = [[], [], [], []];
    const ends: number[][] = [];
    let along = 0;
    path.forEach((p, i) => {
      const way = path[Math.min(i + 1, path.length - 1)].subtract(path[Math.max(i - 1, 0)]);
      way.normalize();
      const across = Vector3.Cross(way, look).normalize();
      if (i) along += Vector3.Distance(p, path[i - 1]);
      const half = (typeof wide === "number" ? wide : wide(i / (path.length - 1))) / 2;
      const corner = (a: number, b: number): Vector3 =>
        p.add(across.scale(a * half)).addInPlace(look.scale((b * thick) / 2));
      const corners = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
      const outs = [look, across, look.scale(-1), across.scale(-1)];
      outs.forEach((out, n) => {
        const size = n % 2 ? thick : half * 2;
        const v = own * 0.37 + n * 0.23;
        sides[n].push([
          this.vertex(corners[n], out, along / metres + own, v),
          this.vertex(corners[(n + 1) % 4], out, along / metres + own, v + size / metres),
        ]);
      });
      if (i === 0 || i === path.length - 1) {
        const out = way.scale(i ? 1 : -1);
        ends.push(
          corners.map((c, n) =>
            this.vertex(c, out, (n === 1 || n === 2 ? half * 2 : 0) / metres, n > 1 ? 0.05 : 0),
          ),
        );
      }
    });
    for (const side of sides) this.strip(side);
    for (const [a, b, c, d] of ends) {
      this.face(a, b, c);
      this.face(a, c, d);
    }
    return this;
  }

  /**
   * A ball, its poles where the picture's top and bottom are, leaning `lean` from the upright.
   * `form` gives its radius (of 1) from the turn and the latitude (0 at the top).
   */
  ball(
    at: Vector3,
    size: Vector3,
    lean: Vector3,
    rows = 20,
    columns = 28,
    form: (round: number, down: number) => number = () => 1,
    uv?: readonly [u: number, v: number, w: number, h: number],
  ): this {
    const top = lean.normalizeToNew();
    const east = Vector3.Cross(top, Math.abs(top.x) < 0.9 ? Vector3.Right() : Vector3.Forward());
    east.normalize();
    const north = Vector3.Cross(east, top);
    const point = (round: number, down: number): Vector3 => {
      const a = round * Math.PI * 2;
      const b = down * Math.PI;
      const r = form(((round % 1) + 1) % 1, Math.min(1, Math.max(0, down)));
      return east
        .scale(Math.sin(b) * Math.cos(a) * r * size.x)
        .addInPlace(top.scale(Math.cos(b) * r * size.y))
        .addInPlace(north.scale(Math.sin(b) * Math.sin(a) * r * size.z));
    };
    const [u0, v0, w, h] = uv ?? [0, 0, 1, 1];
    const rings: number[][] = [];
    for (let i = 0; i <= rows; i++) {
      const down = i / rows;
      const ring: number[] = [];
      for (let k = 0; k <= columns; k++) {
        const round = k / columns;
        const p = point(round, down);
        let normal = top.scale(down < 0.5 ? 1 : -1);
        if (i > 0 && i < rows) {
          const e = 0.004;
          normal = Vector3.Cross(
            point(round, down + e).subtract(point(round, down - e)),
            point(round + e, down).subtract(point(round - e, down)),
          ).normalize();
          if (Vector3.Dot(normal, p) < 0) normal.scaleInPlace(-1);
        }
        ring.push(this.vertex(p.add(at), normal, u0 + round * w, v0 + (1 - down) * h));
      }
      rings.push(ring);
    }
    this.strip(rings);
    return this;
  }

  /**
   * A thin thing laid over a grid, its picture corner to corner unless `uv` says. Its
   * light side is up, or the side `facing` gives for a point of it.
   */
  sheet(
    columns: number,
    rows: number,
    point: (u: number, v: number) => Vector3,
    uv: (u: number, v: number) => readonly [number, number] = (u, v) => [u, v],
    facing: (at: Vector3) => Vector3 = () => Vector3.UpReadOnly,
  ): this {
    const e = 0.004;
    const points: { at: Vector3; normal: Vector3; uv: readonly [number, number] }[][] = [];
    // The whole sheet is turned one way or the other, whatever a single fold of it does.
    let light = 0;
    for (let i = 0; i <= rows; i++) {
      const row: (typeof points)[number] = [];
      for (let k = 0; k <= columns; k++) {
        const [u, v] = [k / columns, i / rows];
        const normal = Vector3.Cross(
          point(u + e, v).subtract(point(u - e, v)),
          point(u, v + e).subtract(point(u, v - e)),
        ).normalize();
        const at = point(u, v);
        light += Vector3.Dot(normal, facing(at).normalizeToNew());
        row.push({ at, normal, uv: uv(u, v) });
      }
      points.push(row);
    }
    const side = light < 0 ? -1 : 1;
    const rings = points.map((row) =>
      row.map(({ at, normal, uv: [u, v] }) => {
        // Where the sheet is gathered to a point it faces the way it is meant to.
        if (normal.lengthSquared() < 0.5) normal.copyFrom(facing(at)).normalize();
        else normal.scaleInPlace(side);
        return this.vertex(at, normal, u, v);
      }),
    );
    this.strip(rings);
    return this;
  }

  /** A picture lying flat: `cell` is its part of the sheet (u, v, width, height). */
  decal(
    at: Vector3,
    width: number,
    depth: number,
    turn: number,
    cell: readonly [u: number, v: number, w: number, h: number],
  ): this {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const corners = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ].map(([x, z]) =>
      this.vertex(
        new Vector3(
          at.x + x * width * c - z * depth * s,
          at.y,
          at.z + x * width * s + z * depth * c,
        ),
        Vector3.Up(),
        cell[0] + (x + 0.5) * cell[2],
        cell[1] + (z + 0.5) * cell[3],
      ),
    );
    this.face(corners[0], corners[1], corners[2]);
    this.face(corners[0], corners[2], corners[3]);
    return this;
  }

  /**
   * Moves every point made so far with `point`, and turns every normal with `normal` (a turn
   * alone, no stretch: the faces keep their winding).
   */
  reshape(point: (at: Vector3) => Vector3, normal: (n: Vector3) => Vector3 = (n) => n): this {
    for (let i = 0; i < this.positions.length; i += 3) {
      point(Vector3.FromArray(this.positions, i)).toArray(this.positions, i);
      normal(Vector3.FromArray(this.normals, i)).normalize().toArray(this.normals, i);
    }
    return this;
  }

  /** Takes in all of another piece of work. */
  append(other: TurnedWork): this {
    const from = this.positions.length / 3;
    const take = (to: number[], list: readonly number[], shift = 0): void => {
      for (const n of list) to.push(n + shift);
    };
    take(this.positions, other.positions);
    take(this.normals, other.normals);
    take(this.uvs, other.uvs);
    take(this.colors, other.colors);
    take(this.indices, other.indices, from);
    return this;
  }

  build(name: string, scene: Scene): Mesh {
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.uvs = this.uvs;
    data.indices = this.indices;
    if (!this.plain) data.colors = this.colors;
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.computeWorldMatrix(true);
    return mesh;
  }
}
