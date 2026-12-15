import * as THREE from 'three';

/**
 * The hero's skin as ONE continuous surface instead of a pile of overlapping capsules.
 *
 * Overlapping meshes always leave a hard, pixel-ragged line wherever two of them cross
 * (hip into trunk, arm into shoulder, the two balls at a knee). So the body is described once
 * as a signed distance field: round cones for the limbs and trunk, smooth-min'd together so
 * every junction is a soft fillet. A surface-nets pass turns that field into a mesh at the
 * rest pose, and each vertex is weighted to the bones of the parts it lies near. The rig then
 * only moves bones; the skin bends smoothly at the knees, elbows, hips and shoulders.
 *
 * Built once per page (about 0.1 s) and shared by every rig: the rest pose is fixed.
 */

/** Bone slots in the skeleton, in this order. Arms and legs: index 0 is the −x side. */
export const BONE = {
  pelvis: 0,
  spine: 1,
  head: 2,
  thigh: [3, 6],
  shin: [4, 7],
  foot: [5, 8],
  upperArm: [9, 12],
  foreArm: [10, 13],
  hand: [11, 14],
} as const;
export const BONE_COUNT = 15;

/** Joint positions (rig-root frame) of the rest pose the skin is modelled in. */
export interface RestJoints {
  hipY: number;
  hip: THREE.Vector3[];
  knee: THREE.Vector3[];
  ankle: THREE.Vector3[];
  /** Root frame → each ankle's own frame, for the feet (which point along the ankle's +z). */
  ankleInv: THREE.Matrix4[];
  shoulder: THREE.Vector3[];
  elbow: THREE.Vector3[];
  hand: THREE.Vector3[];
}

/** Limb radii at the hip, knee, ankle, shoulder, elbow and wrist; the hand ball and foot. */
export const R = { hip: 0.074, knee: 0.054, ankle: 0.04, shoulder: 0.062, elbow: 0.044, wrist: 0.034, hand: 0.05, foot: 0.044 };

/** Grid spacing of the mesher (rig units; the hero is ~1.45 tall). Smaller = smoother and slower. */
const STEP = 0.0085;
/**
 * Width of the skinning blend (rig units). A vertex takes weight from every part whose surface
 * is within about this much of the nearest one, so junctions bend as a soft band, not a hinge.
 */
const BLEND = 0.02;

// ---------------------------------------------------------------- distance primitives

/** Polynomial smooth minimum: a fillet of width k where two surfaces meet. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Inigo Quilez's exact round cone: ball r1 at a, ball r2 at b, cone tangent to both. */
function roundCone(px: number, py: number, pz: number, a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number): number {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const qx = px - a.x, qy = py - a.y, qz = pz - a.z;
  const y = qx * bx + qy * by + qz * bz;
  const z = y - l2;
  const xx = qx * l2 - bx * y, xy = qy * l2 - by * y, xz = qz * l2 - bz * y;
  const x2 = xx * xx + xy * xy + xz * xz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

interface Prim {
  d: (x: number, y: number, z: number) => number;
  /** Bone this part follows; with `bone2`, blends to it by height from y0 to y1 (root frame). */
  bone: number;
  bone2?: number;
  y0?: number;
  y1?: number;
  /** Axis-aligned bounds, for sizing the grid. */
  lo: THREE.Vector3;
  hi: THREE.Vector3;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function capsuleBounds(a: THREE.Vector3, b: THREE.Vector3, r: number): [THREE.Vector3, THREE.Vector3] {
  return [a.clone().min(b).subScalar(r), a.clone().max(b).addScalar(r)];
}
function cone(a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, bone: number): Prim {
  const [lo, hi] = capsuleBounds(a, b, Math.max(r1, r2));
  return { d: (x, y, z) => roundCone(x, y, z, a, b, r1, r2), bone, lo, hi };
}

/** Trunk sections in the torso frame (y above the hips), lathed and squashed to an oval. */
const TRUNK: [number, number][] = [
  [-0.02, 0.1], // seat / crotch, wide enough to swallow both hip balls
  [0.08, 0.1], // belly
  [0.2, 0.122], // chest, the widest part of the lathe
  [0.28, 0.11], // collarbones, rounding over into the neck
];
const TRUNK_SX = 1.18;
const TRUNK_SZ = 0.76;

/** Everything the body is made of, in the rest pose. */
function buildPrims(j: RestJoints): { prims: Prim[]; f: (x: number, y: number, z: number, out?: Float64Array) => number } {
  const H = j.hipY;
  const prims: Prim[] = [];

  // Trunk: chained round cones in a squashed space (x / SX, z / SZ), from the seat to the collarbones.
  // The distance is scaled back by ~the mean of the squash so blends stay about the same width all round.
  const trunkSplit = { bone: BONE.pelvis, bone2: BONE.spine, y0: H - 0.03, y1: H + 0.15 };
  for (let i = 0; i + 1 < TRUNK.length; i++) {
    const [ya, ra] = TRUNK[i], [yb, rb] = TRUNK[i + 1];
    const a = v3(0, H + ya, 0), b = v3(0, H + yb, 0);
    const r = Math.max(ra, rb);
    prims.push({
      d: (x, y, z) => roundCone(x / TRUNK_SX, y, z / TRUNK_SZ, a, b, ra, rb) * 0.95,
      ...trunkSplit,
      lo: v3(-r * TRUNK_SX, a.y - r, -r * TRUNK_SZ),
      hi: v3(r * TRUNK_SX, b.y + r, r * TRUNK_SZ),
    });
  }
  const nTrunk = prims.length;
  // Shoulder yoke: a bar between the shoulders, so they round off broad instead of sloping.
  const iYoke = prims.push(cone(v3(-0.125, H + 0.3, -0.008), v3(0.125, H + 0.3, -0.008), 0.062, 0.062, BONE.spine)) - 1;
  const iNeck = prims.push({ ...cone(v3(0, H + 0.38, 0.0), v3(0, H + 0.5, 0.02), 0.056, 0.05, BONE.spine), bone2: BONE.head, y0: H + 0.43, y1: H + 0.5 }) - 1;
  const headC = v3(0, H + 0.6, 0.03);
  const iHead = prims.push({ d: (x, y, z) => Math.hypot(x - headC.x, y - headC.y, z - headC.z) - 0.15, bone: BONE.head, lo: headC.clone().subScalar(0.15), hi: headC.clone().addScalar(0.15) }) - 1;

  // Limbs: [thigh, shin, foot] and [upper arm, forearm, hand], each a chain.
  const limbs: { idx: number[]; k: number }[] = [];
  for (let s = 0; s < 2; s++) {
    const t = prims.push(cone(j.hip[s], j.knee[s], R.hip, R.knee, BONE.thigh[s])) - 1;
    const sh = prims.push(cone(j.knee[s], j.ankle[s], R.knee, R.ankle, BONE.shin[s])) - 1;
    // Foot: a capsule along the ankle's +z (heel just behind the ankle, toe well ahead), sole flattened.
    const inv = j.ankleInv[s];
    const fa = v3(0, -0.008, -0.01), fb = v3(0, -0.008, 0.1);
    const tmp = new THREE.Vector3();
    const ankleW = j.ankle[s];
    const ft = prims.push({
      d: (x, y, z) => {
        tmp.set(x, y, z).applyMatrix4(inv);
        tmp.y /= 0.78;
        return roundCone(tmp.x, tmp.y, tmp.z, fa, fb, R.foot, R.foot) * 0.85;
      },
      bone: BONE.foot[s],
      lo: ankleW.clone().add(v3(-0.08, -0.08, -0.08)),
      hi: ankleW.clone().add(v3(0.08, 0.06, 0.18)),
    }) - 1;
    limbs.push({ idx: [t, sh, ft], k: 0.035 });
  }
  for (let s = 0; s < 2; s++) {
    const u = prims.push(cone(j.shoulder[s], j.elbow[s], R.shoulder, R.elbow, BONE.upperArm[s])) - 1;
    const fo = prims.push(cone(j.elbow[s], j.hand[s], R.elbow, R.wrist, BONE.foreArm[s])) - 1;
    const hc = j.hand[s];
    const hd = prims.push({ d: (x, y, z) => Math.hypot(x - hc.x, y - hc.y, z - hc.z) - R.hand, bone: BONE.hand[s], lo: hc.clone().subScalar(R.hand), hi: hc.clone().addScalar(R.hand) }) - 1;
    limbs.push({ idx: [u, fo, hd], k: 0.03 });
  }

  const D = new Float64Array(prims.length);
  const f = (x: number, y: number, z: number, out: Float64Array = D): number => {
    for (let i = 0; i < prims.length; i++) out[i] = prims[i].d(x, y, z);
    let trunk = out[0];
    for (let i = 1; i < nTrunk; i++) trunk = smin(trunk, out[i], 0.05);
    let body = smin(trunk, out[iYoke], 0.07);
    body = smin(body, out[iNeck], 0.05);
    body = smin(body, out[iHead], 0.035);
    // Each limb fillets into the body on its own; limbs only ever meet each other hard,
    // so the thighs never web together and a hand by the hip doesn't melt into it.
    let res = Infinity;
    for (const { idx, k } of limbs) {
      const limb = smin(smin(out[idx[0]], out[idx[1]], 0.02), out[idx[2]], 0.03);
      res = Math.min(res, smin(body, limb, k));
    }
    return res;
  };
  return { prims, f };
}

// ---------------------------------------------------------------- mesher

/** Corner offsets of a grid cell and its 12 edges as corner pairs. */
const CORNER = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1]);
const EDGES: [number, number][] = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) EDGES.push([a, a | bit]);

/**
 * Naive surface nets: one vertex per grid cell the surface passes through (the average of where
 * it crosses the cell's edges), and a quad across every crossed grid edge. Then each vertex is
 * pulled onto the true surface and given the field's gradient as its normal, which is what
 * makes the shading perfectly smooth across every junction.
 */
function mesh(f: (x: number, y: number, z: number) => number, lo: THREE.Vector3, hi: THREE.Vector3) {
  const nx = Math.ceil((hi.x - lo.x) / STEP) + 1;
  const ny = Math.ceil((hi.y - lo.y) / STEP) + 1;
  const nz = Math.ceil((hi.z - lo.z) / STEP) + 1;
  const field = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) field[at(i, j, k)] = f(lo.x + i * STEP, lo.y + j * STEP, lo.z + k * STEP);

  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const cell = (i: number, j: number, k: number) => i + cx * (j + cy * k);
  const pos: number[] = [];
  const c = new Float64Array(8);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) {
        let mask = 0;
        for (let n = 0; n < 8; n++) {
          const [di, dj, dk] = CORNER[n];
          c[n] = field[at(i + di, j + dj, k + dk)];
          if (c[n] < 0) mask |= 1 << n;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [a, b] of EDGES) {
          if (c[a] < 0 === c[b] < 0) continue;
          const t = c[a] / (c[a] - c[b]);
          const A = CORNER[a], B = CORNER[b];
          sx += A[0] + (B[0] - A[0]) * t;
          sy += A[1] + (B[1] - A[1]) * t;
          sz += A[2] + (B[2] - A[2]) * t;
          cnt++;
        }
        cellVert[cell(i, j, k)] = pos.length / 3;
        pos.push(lo.x + (i + sx / cnt) * STEP, lo.y + (j + sy / cnt) * STEP, lo.z + (k + sz / cnt) * STEP);
      }

  const index: number[] = [];
  const quad = (a: number, b: number, c2: number, d: number) => {
    if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
    index.push(a, b, c2, a, c2, d);
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const inside = field[at(i, j, k)] < 0;
        // +x edge: the 4 cells around it differ in j and k.
        if (i < cx && j > 0 && k > 0 && j < cy && k < cz && inside !== field[at(i + 1, j, k)] < 0)
          quad(cellVert[cell(i, j - 1, k - 1)], cellVert[cell(i, j, k - 1)], cellVert[cell(i, j, k)], cellVert[cell(i, j - 1, k)]);
        if (j < cy && i > 0 && k > 0 && i < cx && k < cz && inside !== field[at(i, j + 1, k)] < 0)
          quad(cellVert[cell(i - 1, j, k - 1)], cellVert[cell(i, j, k - 1)], cellVert[cell(i, j, k)], cellVert[cell(i - 1, j, k)]);
        if (k < cz && i > 0 && j > 0 && i < cx && j < cy && inside !== field[at(i, j, k + 1)] < 0)
          quad(cellVert[cell(i - 1, j - 1, k)], cellVert[cell(i, j - 1, k)], cellVert[cell(i, j, k)], cellVert[cell(i - 1, j, k)]);
      }
  return { pos, index };
}

/** Central-difference gradient of f at p. */
function grad(f: (x: number, y: number, z: number) => number, x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.001;
  return out.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).divideScalar(2 * e);
}

// ---------------------------------------------------------------- public

/** Builds the skinned body geometry (position, normal, skinIndex, skinWeight) for this rest pose. */
export function buildBodyGeometry(j: RestJoints): THREE.BufferGeometry {
  const { prims, f } = buildPrims(j);
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of prims) {
    lo.min(p.lo);
    hi.max(p.hi);
  }
  lo.subScalar(0.03);
  hi.addScalar(0.03);
  const { pos, index } = mesh(f, lo, hi);

  const n = pos.length / 3;
  const normals = new Float32Array(n * 3);
  const g = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    // Two Newton steps onto the surface: the nets vertex is only an average of edge crossings.
    for (let it = 0; it < 2; it++) {
      const d = f(x, y, z);
      grad(f, x, y, z, g);
      const l2 = g.lengthSq() || 1;
      x -= (d * g.x) / l2;
      y -= (d * g.y) / l2;
      z -= (d * g.z) / l2;
    }
    pos[v * 3] = x;
    pos[v * 3 + 1] = y;
    pos[v * 3 + 2] = z;
    grad(f, x, y, z, g).normalize();
    normals.set([g.x, g.y, g.z], v * 3);
  }

  // Wind every triangle to face along the field's gradient (outward).
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const [i0, i1, i2] = [index[t], index[t + 1], index[t + 2]];
    a.fromArray(pos, i0 * 3);
    b.fromArray(pos, i1 * 3).sub(a);
    c.fromArray(pos, i2 * 3).sub(a);
    b.cross(c);
    if (b.x * normals[i0 * 3] + b.y * normals[i0 * 3 + 1] + b.z * normals[i0 * 3 + 2] < 0) {
      index[t + 1] = i2;
      index[t + 2] = i1;
    }
  }

  // Skin weights: each part pulls on its bone in proportion to how close its surface is,
  // relative to the nearest part's: exp(−(dᵢ − dmin) / BLEND).
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const D = new Float64Array(prims.length);
  const w = new Float64Array(BONE_COUNT);
  const order = Array.from({ length: BONE_COUNT }, (_, i) => i);
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    f(x, y, z, D);
    let dmin = Infinity;
    for (let i = 0; i < prims.length; i++) dmin = Math.min(dmin, D[i]);
    w.fill(0);
    for (let i = 0; i < prims.length; i++) {
      const p = prims[i];
      const wi = Math.exp(-(D[i] - dmin) / BLEND);
      if (p.bone2 === undefined) w[p.bone] += wi;
      else {
        const t = THREE.MathUtils.smoothstep(y, p.y0!, p.y1!);
        w[p.bone] += wi * (1 - t);
        w[p.bone2] += wi * t;
      }
    }
    order.sort((p, q) => w[q] - w[p]);
    let sum = 0;
    for (let s = 0; s < 4; s++) sum += w[order[s]];
    for (let s = 0; s < 4; s++) {
      skinIndex[v * 4 + s] = order[s];
      skinWeight[v * 4 + s] = w[order[s]] / sum;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}
