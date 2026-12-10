import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from './config';

/**
 * Held weapon models. No textures: the surface detail is all geometry (bevelled blade edges,
 * wraps, bands, rivets, vents, grain lines a hair proud of the surface) and every part is
 * flat-shaded, so each facet takes the sun differently and casts/receives the hard pixel
 * shadows. Metals are Phong, so edges facing between the sun and the camera glint.
 *
 * At PIXEL_SCALE 2 and VIEW_HEIGHT 14 one game pixel is roughly 0.03 world units, so details
 * here are kept around that size or bigger; anything finer would just shimmer.
 *
 * Anchors the animation code relies on are unchanged: grips (player.ts GRIPS), stock points
 * (STOCK), muzzles (MUZZLE, and the pistol glow tip at gun-local (0, 0.09, 0.27)), heavy
 * grip-to-tip lengths (sword 1.12, axe 1.0, maul 1.27) and the bow's limb tips.
 *
 * Every part of one material inside one group is merged into a single mesh, so a detailed
 * weapon still costs only a handful of draw calls.
 */

type V3 = [number, number, number];
type Section = [number, number][];

const phong = (color: number, specular: number, shininess: number) =>
  new THREE.MeshPhongMaterial({ color, specular, shininess, flatShading: true });
const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });

/** Shared across rebuilds (a new hero is built every run). */
const MAT = {
  steel: phong(0xa3abbb, 0x80868f, 60),
  edge: phong(0xdde3ee, 0xffffff, 90),
  gunmetal: phong(0x3a3d48, 0x4c5059, 40),
  black: lambert(0x1d1e24),
  brass: phong(0xc9962f, 0x8a6a2a, 50),
  copper: phong(0xb5623a, 0x7a4a30, 45),
  white: phong(0xd6dbe4, 0x666a70, 30),
  wood: lambert(0x8a5a2b),
  woodDark: lambert(0x5e3a1b),
  leather: lambert(0x4a2c1a),
  leatherLight: lambert(0x6e4429),
  olive: lambert(0x4f5d3a),
  red: lambert(0xa8322c),
  string: new THREE.MeshBasicMaterial({ color: 0xe8e2d0 }),
};

// ─── Geometry ───────────────────────────────────────────────

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
/** Cylinder along +z; `front` is the radius at +z. Few sides on purpose: facets catch the light. */
const cylZ = (front: number, back: number, len: number, seg = 8) =>
  new THREE.CylinderGeometry(front, back, len, seg).rotateX(Math.PI / 2);
/** Cylinder along +y; `top` is the radius at +y. */
const cylY = (top: number, bottom: number, len: number, seg = 8) => new THREE.CylinderGeometry(top, bottom, len, seg);
/** Ring lying flat in the xz plane. */
const ringY = (r: number, tube: number, seg = 10) => new THREE.TorusGeometry(r, tube, 4, seg).rotateX(Math.PI / 2);
const gem = (r: number) => new THREE.IcosahedronGeometry(r, 0);

/** Flat-ground blade section: flat faces with a bevel of width e down each edge. Width on x, thickness on y. CCW. */
const flatGround = (w: number, t: number, e: number): Section => [
  [w / 2, 0], [w / 2 - e, t / 2], [-w / 2 + e, t / 2], [-w / 2, 0], [-w / 2 + e, -t / 2], [w / 2 - e, -t / 2],
];
/** Diamond section (central ridge). CCW. */
const diamond = (w: number, t: number): Section => [[w / 2, 0], [0, t / 2], [-w / 2, 0], [0, -t / 2]];
/** Rectangle with chamfered corners. CCW. */
const octagon = (w: number, h: number, c: number): Section => [
  [w / 2, -h / 2 + c], [w / 2, h / 2 - c], [w / 2 - c, h / 2], [-w / 2 + c, h / 2],
  [-w / 2, h / 2 - c], [-w / 2, -h / 2 + c], [-w / 2 + c, -h / 2], [w / 2 - c, -h / 2],
];
/** The same outline with x and y swapped (order reversed to stay CCW). */
const swapXY = (s: Section): Section => s.map(([x, y]) => [y, x] as [number, number]).reverse();

/**
 * Sweep `section` along +z through `stations` ([z, scaleX, scaleY]). A station scaled to 0 is
 * a point (a blade tip). Both ends are capped. Non-indexed, so normals come out flat.
 */
function loft(section: Section, stations: V3[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const tri = (a: V3, b: V3, c: V3) => pos.push(...a, ...b, ...c);
  const ring = ([z, sx, sy]: V3) => section.map(([x, y]) => [x * sx, y * sy, z] as V3);
  const isPoint = (s: V3) => s[1] === 0 && s[2] === 0;
  const n = section.length;
  for (let i = 0; i < stations.length - 1; i++) {
    const A = ring(stations[i]), B = ring(stations[i + 1]);
    const pa = isPoint(stations[i]), pb = isPoint(stations[i + 1]);
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      if (!pa) tri(A[k], A[k1], B[k1]);
      if (!pb) tri(A[k], B[k1], B[k]);
    }
  }
  const first = stations[0], last = stations[stations.length - 1];
  if (!isPoint(first)) { const R = ring(first); for (let k = 1; k < n - 1; k++) tri(R[0], R[k + 1], R[k]); }
  if (!isPoint(last)) { const R = ring(last); for (let k = 1; k < n - 1; k++) tri(R[0], R[k], R[k + 1]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Four-pointed throwing star in the xz plane, edges bevelled so they flash as it turns. */
function star(outer: number, inner: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? inner : outer, a = (i * Math.PI) / 4;
    if (i === 0) s.moveTo(r * Math.cos(a), r * Math.sin(a));
    else s.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.012, bevelSegments: 1, curveSegments: 1 });
  return g.translate(0, 0, -0.004).rotateX(Math.PI / 2);
}

// ─── Kit: places parts, then merges them per material ─────────

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpD = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

class Kit {
  private readonly bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly base = new THREE.Matrix4();
  constructor(private readonly parent: THREE.Object3D) {}

  /** Add `geo` at `pos` with XYZ rotation `rot` and optional scale, inside the current frame. */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): this {
    tmpM.compose(tmpP.set(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), tmpS.set(...scale));
    return this.put(geo, mat, tmpM);
  }

  /** A square bar of thickness t from a to b. */
  rod(a: V3, b: V3, t: number, mat: THREE.Material): this {
    tmpD.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = tmpD.length();
    tmpQ.setFromUnitVectors(Z, tmpD.normalize());
    tmpM.compose(tmpP.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), tmpQ, tmpS.set(1, 1, 1));
    return this.put(box(t, t, len), mat, tmpM);
  }

  /** Run `fn` with everything it adds offset by `pos`/`rot` (frames nest). */
  frame(pos: V3, rot: V3, fn: () => void): this {
    const saved = this.base.clone();
    this.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
    fn();
    this.base.copy(saved);
    return this;
  }

  /** Merge each material's parts into one mesh under the parent. */
  done(): void {
    for (const [mat, parts] of this.bins) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
      const lit = !(mat instanceof THREE.MeshBasicMaterial);
      mesh.castShadow = mat !== MAT.string;
      mesh.receiveShadow = lit;
      this.parent.add(mesh);
      for (const g of parts) g.dispose();
    }
    this.bins.clear();
  }

  private put(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4): this {
    // Same attributes everywhere (position + flat normals) so the parts can be merged.
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(this.base, m));
    g.computeVertexNormals();
    let bin = this.bins.get(mat);
    if (!bin) this.bins.set(mat, (bin = []));
    bin.push(g);
    return this;
  }
}

// ─── Shared bits ─────────────────────────────────────────────

/** Leather-wrapped grip along z from z0 to z1, with raised wraps. */
function wrappedGrip(k: Kit, r: number, z0: number, z1: number, wraps: number, wrapMat: THREE.Material = MAT.leatherLight): void {
  k.add(cylZ(r, r, z1 - z0), MAT.leather, [0, 0, (z0 + z1) / 2]);
  for (let i = 0; i < wraps; i++) k.add(cylZ(r + 0.005, r + 0.005, 0.014), wrapMat, [0, 0, z0 + ((i + 0.5) * (z1 - z0)) / wraps]);
}

/** Pistol grip hanging down from (0, y, z), raked back, with grip ribs. */
function pistolGrip(k: Kit, y: number, z: number, h = 0.13): void {
  k.frame([0, y, z], [0.28, 0, 0], () => {
    k.add(box(0.05, h, 0.065), MAT.gunmetal, [0, 0, 0]);
    for (let i = 0; i < 3; i++) k.add(box(0.054, 0.012, 0.068), MAT.black, [0, -h / 2 + 0.03 + i * 0.035, 0]);
  });
}

/** Trigger guard and trigger, with the bottom of the receiver at y. */
function trigger(k: Kit, y: number, z: number): void {
  k.add(box(0.016, 0.01, 0.07), MAT.black, [0, y - 0.035, z]);
  k.add(box(0.016, 0.035, 0.01), MAT.black, [0, y - 0.018, z + 0.035]);
  k.add(box(0.01, 0.028, 0.01), MAT.steel, [0, y - 0.016, z - 0.005], [0.3, 0, 0]);
}

// ─── The weapons ─────────────────────────────────────────────

export interface WeaponParts {
  bowString?: [THREE.Mesh, THREE.Mesh];
  nockedArrow?: THREE.Object3D;
  knifeGroups?: [THREE.Group, THREE.Group];
}

export function buildWeaponModel(id: WeaponId, color: number, pivot: THREE.Group, pistol: { x: number; cant: number }): WeaponParts {
  const glow = new THREE.MeshBasicMaterial({ color });
  const out: WeaponParts = {};
  const k = new Kit(pivot);

  switch (id) {
    case 'pistols':
      for (const s of [-1, 1]) {
        // Built around the hand (grip at the group origin), then the whole gun is rolled sideways.
        const gun = new THREE.Group();
        gun.position.set(s * pistol.x, 0, 0);
        gun.rotation.z = s * pistol.cant;
        pivot.add(gun);
        const g = new Kit(gun);
        g.add(box(0.075, 0.06, 0.29), MAT.gunmetal, [0, 0.1, 0.105]); // slide
        for (let i = 0; i < 4; i++) g.add(box(0.079, 0.042, 0.01), MAT.black, [0, 0.1, -0.028 + i * 0.02]); // rear serrations
        for (const x of [-0.038, 0.038]) g.add(box(0.006, 0.024, 0.06), MAT.black, [x, 0.108, 0.13]); // ejection port
        g.add(box(0.07, 0.045, 0.24), MAT.black, [0, 0.05, 0.1]); // frame
        g.add(cylZ(0.024, 0.024, 0.025), MAT.steel, [0, 0.09, 0.262]); // muzzle ring
        g.add(box(0.032, 0.032, 0.014), glow, [0, 0.09, 0.274]); // bore glow (the muzzle() tip)
        g.add(box(0.045, 0.018, 0.014), MAT.black, [0, 0.138, -0.025]); // rear sight
        g.add(box(0.012, 0.02, 0.014), glow, [0, 0.138, 0.235]); // front sight dot
        g.add(box(0.022, 0.03, 0.022), MAT.steel, [0, 0.115, -0.055], [-0.4, 0, 0]); // hammer
        g.add(box(0.03, 0.014, 0.03), MAT.steel, [0, 0.13, -0.072], [-0.6, 0, 0]); // hammer spur
        g.add(box(0.084, 0.07, 0.05), MAT.gunmetal, [0, 0.1, 0.235]); // compensator block
        for (const x of [-0.043, 0.043]) {
          g.add(box(0.004, 0.03, 0.012), MAT.black, [x, 0.112, 0.225]); // compensator ports
          g.add(box(0.004, 0.01, 0.17), glow, [x, 0.082, 0.1]); // accent line down each side of the slide
        }
        g.add(box(0.05, 0.02, 0.09), MAT.black, [0, 0.018, 0.19]); // accessory rail
        for (let i = 0; i < 3; i++) g.add(box(0.054, 0.008, 0.012), MAT.gunmetal, [0, 0.006, 0.16 + i * 0.03]);
        trigger(g, 0.035, 0.07);
        g.frame([0, 0, -0.01], [-0.25, 0, 0], () => {
          g.add(box(0.058, 0.16, 0.075), MAT.gunmetal, [0, -0.005, 0]);
          for (const x of [-0.033, 0.033]) {
            g.add(box(0.012, 0.12, 0.06), MAT.wood, [x, -0.01, 0]); // grip panels
            for (let i = 0; i < 4; i++) g.add(box(0.014, 0.008, 0.062), MAT.woodDark, [x, -0.055 + i * 0.03, 0]);
            g.add(box(0.016, 0.016, 0.016), MAT.brass, [x * 1.18, -0.01, 0]); // grip screw
          }
          g.add(box(0.066, 0.018, 0.085), MAT.steel, [0, -0.09, 0.005]); // magazine base
        });
        g.done();
      }
      break;

    case 'sword':
      // Greatsword: grip at x 0.32, tip at z 1.12.
      k.frame([0.32, 0, 0], [0, 0, 0], () => {
        // Two-tone blade: the full outline in bright edge steel, a slightly proud darker core over
        // the flats, so a light bevel shows down both edges.
        const blade: V3[] = [[0.15, 1, 1], [0.32, 0.96, 1], [0.84, 0.86, 0.92], [1.0, 0.66, 0.8], [1.12, 0, 0]];
        k.add(loft(flatGround(0.15, 0.04, 0.034), blade), MAT.edge, [0, 0, 0]);
        k.add(loft(octagon(0.09, 0.046, 0.008), blade.slice(0, 4).map(([z, sx, sy]) => [z, sx, sy] as V3).concat([[1.07, 0, 0]])), MAT.steel, [0, 0, 0]);
        k.add(box(0.026, 0.052, 0.56), MAT.gunmetal, [0, 0, 0.5]); // fuller
        for (const z of [0.3, 0.42, 0.54]) k.add(box(0.016, 0.056, 0.05), glow, [0, 0, z]); // runes down the fuller
        k.add(box(0.13, 0.05, 0.06), MAT.gunmetal, [0, 0, 0.18]); // ricasso
        for (const y of [-0.028, 0.028]) k.add(box(0.05, 0.012, 0.09), MAT.brass, [0, y, 0.15]); // langets over the blade root
        k.add(box(0.1, 0.08, 0.07), MAT.gunmetal, [0, 0, 0.11]); // guard block
        for (const s of [-1, 1]) {
          // Quillons swept up toward the blade, ending in brass finials.
          k.rod([s * 0.03, 0, 0.11], [s * 0.15, 0, 0.13], 0.045, MAT.steel);
          k.rod([s * 0.15, 0, 0.13], [s * 0.21, 0, 0.19], 0.036, MAT.steel);
          k.add(gem(0.03), MAT.brass, [s * 0.215, 0, 0.2]);
        }
        for (const y of [-0.044, 0.044]) k.add(box(0.032, 0.012, 0.032), glow, [0, y, 0.11], [0, 0, Math.PI / 4]); // guard gems
        wrappedGrip(k, 0.03, -0.11, 0.09, 5);
        k.add(cylZ(0.025, 0.036, 0.03), MAT.steel, [0, 0, -0.125]);
        k.add(gem(0.05), MAT.brass, [0, 0, -0.16]); // pommel
        k.add(box(0.022, 0.022, 0.022), glow, [0, 0, -0.205], [Math.PI / 4, Math.PI / 4, 0]); // pommel cap stone
      });
      break;

    case 'pole':
      // Winged spear with a long leaf head and pennant ribbons; grips at z 0.4 and −0.05 on x 0.28.
      k.frame([0.28, 0, 0], [0, 0, 0], () => {
        k.add(cylZ(0.03, 0.03, 2.1), MAT.wood, [0, 0, 0.48]); // shaft
        for (const z of [-0.3, 0.75, 1.1]) k.add(cylZ(0.033, 0.033, 0.12), MAT.woodDark, [0, 0, z]); // grain bands
        for (const z of [0.2, 0.95]) k.add(cylZ(0.035, 0.035, 0.03), MAT.brass, [0, 0, z]); // ferrules
        for (const c of [0.4, -0.05]) {
          k.add(cylZ(0.036, 0.036, 0.16), MAT.leather, [0, 0, c]);
          for (let i = 0; i < 3; i++) k.add(cylZ(0.039, 0.039, 0.014), MAT.leatherLight, [0, 0, c - 0.05 + i * 0.05]);
          for (const d of [-0.08, 0.08]) k.add(cylZ(0.04, 0.04, 0.02), MAT.brass, [0, 0, c + d]);
        }
        k.add(cylZ(0.04, 0.036, 0.05), MAT.gunmetal, [0, 0, -0.585]); // butt cap
        k.add(cylZ(0.035, 0, 0.09, 4), MAT.steel, [0, 0, -0.655]); // butt spike
        // Pennant: three weapon-coloured ribbons hanging from a binding under the socket.
        k.add(cylZ(0.036, 0.036, 0.04), MAT.leather, [0, 0, 1.43]);
        for (let i = -1; i <= 1; i++) k.add(box(0.014, 0.3 - Math.abs(i) * 0.07, 0.05), glow, [i * 0.018, -0.15 + Math.abs(i) * 0.035, 1.42 - i * 0.03], [0.3 + i * 0.15, 0, 0]);
        k.add(cylZ(0.045, 0.045, 0.02), MAT.steel, [0, 0, 1.47]);
        k.add(cylZ(0.026, 0.044, 0.14), MAT.gunmetal, [0, 0, 1.54]); // socket
        for (const z of [1.5, 1.58]) k.add(cylZ(0.046, 0.046, 0.012), MAT.brass, [0, 0, z]);
        // Wings: swept-back lugs that stop a thrust going too deep.
        for (const s of [-1, 1]) {
          k.rod([0, 0, 1.6], [s * 0.16, 0, 1.58], 0.036, MAT.steel);
          k.rod([s * 0.16, 0, 1.58], [s * 0.19, 0, 1.47], 0.03, MAT.steel);
          k.add(box(0.032, 0.032, 0.032), MAT.brass, [s * 0.16, 0, 1.58], [0, 0, Math.PI / 4]);
        }
        const head: V3[] = [[1.6, 0.3, 0.8], [1.72, 1, 1], [1.92, 0.75, 0.9], [2.12, 0, 0]];
        k.add(loft(flatGround(0.24, 0.04, 0.045), head), MAT.edge, [0, 0, 0]);
        k.add(loft(diamond(0.1, 0.056), [[1.61, 0.6, 0.8], [1.72, 1, 1], [2.04, 0, 0]]), MAT.steel, [0, 0, 0]); // raised mid-ridge
        for (const z of [1.7, 1.8]) k.add(box(0.018, 0.062, 0.05), glow, [0, 0, z]); // runes up the ridge
      });
      break;

    case 'knives': {
      // Each group's origin is the grip (animated per hand by the swing keyframes).
      const pair: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
      for (const grp of pair) {
        grp.rotation.order = 'YXZ';
        pivot.add(grp);
        const g = new Kit(grp);
        g.add(box(0.042, 0.048, 0.11), MAT.leather, [0, 0, -0.01]);
        for (const z of [-0.04, -0.01, 0.02]) g.add(box(0.046, 0.052, 0.012), MAT.leatherLight, [0, 0, z]);
        g.add(box(0.05, 0.054, 0.022), MAT.steel, [0, 0, -0.072]); // pommel
        // Finger ring behind the pommel (hole runs along x), with a glow stone on top.
        g.add(new THREE.TorusGeometry(0.034, 0.01, 4, 10).rotateY(Math.PI / 2), MAT.steel, [0, 0, -0.112]);
        g.add(box(0.018, 0.018, 0.018), glow, [0, 0.03, -0.072], [Math.PI / 4, 0, Math.PI / 4]);
        // Guard: a centre block with quillons bent forward like little hooks.
        g.add(box(0.05, 0.036, 0.028), MAT.gunmetal, [0, 0, 0.055]);
        for (const s of [-1, 1]) {
          g.rod([s * 0.02, 0, 0.055], [s * 0.06, 0, 0.06], 0.024, MAT.gunmetal);
          g.rod([s * 0.06, 0, 0.06], [s * 0.075, 0, 0.09], 0.02, MAT.brass);
        }
        // Clip-point blade: bright full outline, darker core, a spine that drops toward the point.
        g.add(loft(flatGround(0.065, 0.02, 0.018), [[0.068, 1, 1], [0.3, 0.92, 1], [0.37, 0.6, 0.8], [0.43, 0, 0]]), MAT.edge, [0, 0, 0]);
        g.add(loft(octagon(0.034, 0.024, 0.005), [[0.07, 1, 1], [0.3, 0.9, 1], [0.38, 0, 0]]), MAT.steel, [0, 0, 0]);
        g.add(box(0.012, 0.026, 0.17), MAT.gunmetal, [-0.026, 0, 0.17]); // spine
        g.add(box(0.008, 0.028, 0.03), glow, [0.004, 0, 0.12]); // rune near the guard
        g.done();
      }
      out.knifeGroups = pair;
      break;
    }

    case 'bow': {
      // Limb arc standing upright, riser at the pivot origin, tips at (0, ±0.407, −0.209).
      const arc = (r: number, tube: number, sides: number) => {
        const g = new THREE.TorusGeometry(r, tube, sides, 18, 1.9);
        g.rotateZ(-0.95);
        g.rotateY(-Math.PI / 2);
        return g.translate(0, 0, -0.5);
      };
      k.add(arc(0.5, 0.028, 4), MAT.wood, [0, 0, 0]);
      k.add(arc(0.522, 0.01, 4), MAT.woodDark, [0, 0, 0]); // laminate stripe down the back
      for (const s of [-1, 1]) {
        k.rod([0, s * 0.4, -0.215], [0, s * 0.45, -0.18], 0.028, MAT.woodDark); // recurved tip
        k.add(box(0.036, 0.024, 0.036), MAT.brass, [0, s * 0.407, -0.209]); // string nock
      }
      k.add(box(0.06, 0.32, 0.08), MAT.woodDark, [0, 0, 0.01]); // riser
      k.add(box(0.066, 0.14, 0.086), MAT.leather, [0, 0, 0.012]); // grip wrap
      for (const y of [-0.05, 0, 0.05]) k.add(box(0.07, 0.01, 0.09), MAT.leatherLight, [0, y, 0.012]);
      k.add(box(0.02, 0.04, 0.02), glow, [0, 0.12, 0.055]); // riser gem
      k.add(box(0.03, 0.014, 0.03), MAT.brass, [0.03, 0.075, 0.03]); // arrow rest
      for (const s of [-1, 1]) {
        // Points on the limb arc (centre (0, 0, −0.5), r 0.5): a leather wrap mid-limb and a rune further out.
        const at = (t: number): V3 => [0, s * 0.5 * Math.sin(t), -0.5 + 0.5 * Math.cos(t)];
        k.add(box(0.07, 0.05, 0.07), MAT.leather, at(0.45), [-s * 0.45, 0, 0]);
        k.add(box(0.074, 0.012, 0.074), MAT.leatherLight, at(0.45), [-s * 0.45, 0, 0]);
        k.add(box(0.024, 0.07, 0.016), glow, at(0.72).map((v, i) => (i === 2 ? v + 0.028 : v)) as V3, [-s * 0.72, 0, 0]);
        k.add(box(0.04, 0.03, 0.04), MAT.steel, [0, s * 0.18, 0.015]); // riser caps
      }
      k.add(box(0.012, 0.012, 0.06), MAT.brass, [0.035, 0.11, 0.04]); // sight pin
      const seg = () => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 1), MAT.string);
        pivot.add(m);
        return m;
      };
      out.bowString = [seg(), seg()];
      const arrow = new THREE.Group();
      const a = new Kit(arrow);
      a.add(cylZ(0.008, 0.008, 0.6, 5), MAT.wood, [0, 0, 0.3]);
      a.add(cylZ(0, 0.025, 0.07, 4), glow, [0, 0, 0.62]); // head
      for (let i = 0; i < 3; i++) {
        const t = (i * 2 * Math.PI) / 3;
        a.add(box(0.004, 0.03, 0.09), glow, [Math.sin(t) * 0.015, Math.cos(t) * 0.015, 0.06], [0, 0, -t]); // fletching
      }
      a.add(box(0.016, 0.016, 0.012), MAT.brass, [0, 0, 0.005]); // nock
      a.done();
      pivot.add(arrow);
      out.nockedArrow = arrow;
      break;
    }

    case 'shotgun':
      // Side-by-side scattergun. Stock butt at z −0.18, bores at z 0.79.
      k.frame([0.28, 0, 0], [0, 0, 0], () => {
        k.add(box(0.075, 0.13, 0.025), MAT.black, [0, -0.04, -0.188]); // butt pad
        k.add(box(0.07, 0.12, 0.2), MAT.wood, [0, -0.04, -0.075]); // stock
        for (const y of [-0.015, -0.075]) k.add(box(0.072, 0.008, 0.18), MAT.woodDark, [0, y, -0.075]); // grain
        k.add(box(0.074, 0.05, 0.09), MAT.leather, [0, -0.035, -0.08]); // shell holder
        for (const z of [-0.105, -0.08, -0.055]) {
          k.add(box(0.078, 0.034, 0.014), MAT.red, [0, -0.03, z]); // shells
          k.add(box(0.08, 0.012, 0.016), MAT.brass, [0, -0.052, z]);
        }
        k.add(box(0.055, 0.07, 0.06), MAT.wood, [0, -0.035, 0.04]); // wrist
        k.add(box(0.085, 0.1, 0.16), MAT.gunmetal, [0, 0, 0.12]); // receiver
        k.add(box(0.09, 0.05, 0.1), MAT.steel, [0, 0, 0.12]); // engraved side plates
        trigger(k, -0.05, 0.1);
        for (const x of [-0.026, 0.026]) {
          k.add(box(0.016, 0.05, 0.018), MAT.steel, [x, 0.06, 0.05], [-0.55, 0, 0]); // hammers
          k.add(box(0.02, 0.014, 0.026), MAT.steel, [x, 0.085, 0.035], [-0.9, 0, 0]); // hammer spurs
        }
        for (const x of [-0.046, 0.046]) {
          k.add(box(0.004, 0.034, 0.08), MAT.brass, [x, 0, 0.13]); // inlay plates
          k.add(box(0.005, 0.014, 0.03), glow, [x, 0, 0.13]); // maker's mark
        }
        k.add(new THREE.TorusGeometry(0.022, 0.006, 4, 8).rotateY(Math.PI / 2), MAT.steel, [0, -0.115, -0.12]); // rear sling swivel
        k.add(new THREE.TorusGeometry(0.02, 0.006, 4, 8).rotateY(Math.PI / 2), MAT.steel, [0, -0.02, 0.6]); // front sling swivel
        for (const x of [-0.03, 0.03]) {
          k.add(cylZ(0.028, 0.028, 0.58), MAT.gunmetal, [x, 0.02, 0.49]); // barrels
          k.add(cylZ(0.031, 0.031, 0.02), MAT.steel, [x, 0.02, 0.77]);
          k.add(cylZ(0.019, 0.019, 0.012), glow, [x, 0.02, 0.785]); // bores
        }
        k.add(box(0.016, 0.012, 0.58), MAT.steel, [0, 0.05, 0.49]); // rib
        k.add(box(0.01, 0.012, 0.01), MAT.brass, [0, 0.062, 0.77]); // bead
        k.add(box(0.13, 0.07, 0.025), MAT.steel, [0, 0.02, 0.6]); // barrel band
        k.add(box(0.085, 0.05, 0.22), MAT.wood, [0, -0.03, 0.31]); // fore-end
        for (const z of [0.25, 0.31, 0.37]) k.add(box(0.088, 0.054, 0.008), MAT.woodDark, [0, -0.03, z]); // checkering
      });
      break;

    case 'axe':
      // Double-bitted whirl axe. Hands at z 0 and 0.12; top spike at z 1.0.
      k.frame([0.32, 0, 0], [0, 0, 0], () => {
        k.add(cylZ(0.03, 0.034, 1.0), MAT.wood, [0, 0, 0.45]); // haft
        for (const z of [0.35, 0.5]) k.add(cylZ(0.033, 0.035, 0.03), MAT.woodDark, [0, 0, z]);
        wrappedGrip(k, 0.037, -0.04, 0.18, 4);
        k.add(cylZ(0.04, 0.045, 0.04), MAT.steel, [0, 0, -0.06]);
        k.add(gem(0.035), MAT.brass, [0, 0, -0.09]); // pommel
        for (const x of [-0.034, 0.034]) {
          k.add(box(0.012, 0.04, 0.16), MAT.steel, [x, 0, 0.72]); // langets
          for (const z of [0.68, 0.76]) k.add(box(0.016, 0.016, 0.016), MAT.brass, [x * 1.2, 0, z]);
        }
        k.add(box(0.075, 0.1, 0.13), MAT.gunmetal, [0, 0, 0.86]); // eye
        // Each bit lofts outward from the eye: thickness on x, width along the haft.
        const bit = loft(swapXY(flatGround(1, 1, 0.2)), [[0.04, 0.06, 0.1], [0.12, 0.035, 0.2], [0.19, 0.012, 0.3], [0.215, 0.004, 0.3]]);
        for (const s of [-1, 1]) {
          k.add(bit.clone(), MAT.steel, [0, 0, 0.86], [-s * Math.PI / 2, 0, 0]);
          k.add(box(0.014, 0.03, 0.3), MAT.edge, [0, s * 0.2, 0.86]); // honed edge
          k.add(box(0.04, 0.035, 0.035), glow, [0, s * 0.11, 0.86], [0, 0, Math.PI / 4]); // rune
        }
        bit.dispose();
        k.add(cylZ(0, 0.03, 0.08, 4), MAT.steel, [0, 0, 0.96]); // top spike
        k.add(cylZ(0.034, 0.034, 0.03), MAT.brass, [0, 0, 0.935]); // spike collar
        k.add(cylZ(0, 0.028, 0.12, 4), MAT.edge, [0, 0, 1.0]); // spike point
        for (const s of [-1, 1]) {
          for (const x of [-0.019, 0.019]) k.add(box(0.006, 0.02, 0.17), glow, [x, s * 0.13, 0.86]); // rune line on each face
          k.rod([0, s * 0.19, 0.72], [0, s * 0.15, 0.64], 0.022, MAT.steel); // beard spike under each bit
        }
        k.add(cylZ(0.037, 0.037, 0.05), MAT.leather, [0, 0, 0.6]); // binding below the head
        for (const z of [0.585, 0.615]) k.add(cylZ(0.04, 0.04, 0.008), MAT.brass, [0, 0, z]);
        k.add(cylZ(0, 0.03, 0.06, 4), MAT.steel, [0, 0, -0.135]); // pommel spike
      });
      break;

    case 'hammer':
      // Thunder maul: chamfered block head along the haft, z 0.81–1.27.
      k.frame([0.3, 0, 0], [0, 0, 0], () => {
        k.add(cylZ(0.035, 0.038, 1.0), MAT.wood, [0, 0, 0.4]); // haft
        wrappedGrip(k, 0.043, -0.07, 0.29, 6);
        k.add(cylZ(0.05, 0.045, 0.06), MAT.gunmetal, [0, 0, -0.12]);
        k.add(gem(0.04), MAT.brass, [0, 0, -0.16]); // pommel
        for (const x of [-0.04, 0.04]) {
          k.add(box(0.014, 0.05, 0.22), MAT.steel, [x, 0, 0.72]); // langets
          for (const z of [0.66, 0.78]) k.add(box(0.018, 0.018, 0.018), MAT.brass, [x * 1.2, 0, z]);
        }
        k.add(loft(octagon(0.3, 0.3, 0.06), [[0.83, 1, 1], [1.25, 1, 1]]), MAT.gunmetal, [0, 0, 0]); // head
        for (const [z0, z1] of [[0.86, 0.9], [1.18, 1.22]]) k.add(loft(octagon(0.32, 0.32, 0.065), [[z0, 1, 1], [z1, 1, 1]]), MAT.steel, [0, 0, 0]); // bands
        k.add(loft(octagon(0.24, 0.24, 0.05), [[1.25, 1, 1], [1.27, 1, 1]]), MAT.edge, [0, 0, 0]); // striking face
        k.add(loft(octagon(0.24, 0.24, 0.05), [[0.81, 1, 1], [0.83, 1, 1]]), MAT.steel, [0, 0, 0]); // back face
        for (const y of [-0.152, 0.152]) {
          k.add(box(0.2, 0.01, 0.04), glow, [0, y, 1.04]); // cross runes, top and bottom
          k.add(box(0.04, 0.01, 0.2), glow, [0, y, 1.04]);
        }
        for (const x of [-0.152, 0.152]) {
          k.add(box(0.01, 0.12, 0.03), glow, [x, 0, 1.04]);
          for (const y of [-0.09, 0.09]) for (const z of [0.97, 1.11]) k.add(box(0.03, 0.03, 0.03), MAT.brass, [x, y, z]); // studs
        }
        // Lightning bolt inlaid on both faces of the head (zig-zag of glow bars).
        for (const x of [-0.153, 0.153]) {
          const zig: V3[] = [[x, 0.11, 0.95], [x, 0.03, 1.02], [x, 0.0, 0.99], [x, -0.1, 1.1]];
          for (let i = 0; i < zig.length - 1; i++) k.rod(zig[i], zig[i + 1], 0.022, glow);
        }
        k.add(cylY(0, 0.06, 0.12, 4), MAT.steel, [0, 0.21, 1.04]); // crown spike on top of the head
        k.add(cylY(0.07, 0.07, 0.02, 4), MAT.brass, [0, 0.155, 1.04], [0, Math.PI / 4, 0]);
        for (const y of [-0.04, 0.04]) k.add(box(0.05, 0.012, 0.36), MAT.steel, [0, y, 0.62]); // straps up the haft
        for (const z of [0.48, 0.58, 0.68]) k.add(cylZ(0.042, 0.042, 0.02), MAT.brass, [0, 0, z]); // strap bands
      });
      break;

    case 'crossbow':
      // Stock at z 0.02; bolt tip at (0, 0.06, 0.71).
      k.frame([0.28, 0, 0], [0, 0, 0], () => {
        k.add(box(0.07, 0.12, 0.025), MAT.black, [0, -0.03, 0.03]); // butt pad
        k.add(box(0.065, 0.11, 0.14), MAT.wood, [0, -0.03, 0.11]); // butt
        for (const y of [0, -0.06]) k.add(box(0.067, 0.006, 0.13), MAT.woodDark, [0, y, 0.11]);
        k.add(box(0.06, 0.06, 0.5), MAT.wood, [0, 0, 0.43]); // tiller
        k.add(box(0.02, 0.006, 0.32), MAT.black, [0, 0.032, 0.5]); // flight groove
        for (const z of [0.25, 0.66]) k.add(box(0.066, 0.066, 0.015), MAT.steel, [0, 0, z]); // bands
        k.add(box(0.075, 0.05, 0.07), MAT.brass, [0, 0.02, 0.35]); // lock
        k.add(box(0.014, 0.08, 0.014), MAT.steel, [0, -0.07, 0.3], [0.3, 0, 0]); // trigger lever
        k.add(box(0.1, 0.05, 0.07), MAT.gunmetal, [0, 0.02, 0.6]); // prod block
        for (const s of [-1, 1]) {
          k.rod([s * 0.04, 0.02, 0.6], [s * 0.34, 0.02, 0.5], 0.035, MAT.steel); // prod arms
          k.add(box(0.03, 0.04, 0.03), MAT.brass, [s * 0.34, 0.02, 0.5]);
          k.rod([s * 0.34, 0.03, 0.5], [0, 0.045, 0.37], 0.008, MAT.string); // string
        }
        k.add(new THREE.TorusGeometry(0.045, 0.008, 4, 8), MAT.steel, [0, -0.02, 0.69]); // stirrup
        k.add(box(0.02, 0.02, 0.3), glow, [0, 0.055, 0.51]); // bolt
        k.add(cylZ(0, 0.022, 0.05, 4), MAT.steel, [0, 0.055, 0.685]);
        for (const s of [-1, 1]) k.rod([s * 0.34, 0.02, 0.5], [s * 0.39, 0.02, 0.56], 0.028, MAT.steel); // recurved prod tips
        k.add(box(0.012, 0.05, 0.012), MAT.steel, [0, 0.06, 0.24]); // rear sight post
        k.add(box(0.04, 0.012, 0.012), MAT.steel, [0, 0.085, 0.24]);
        k.add(box(0.018, 0.018, 0.018), glow, [0, 0.07, 0.58]); // front sight bead
        // Side quiver: three spare bolts strapped along the tiller, glowing tips forward.
        k.add(box(0.03, 0.06, 0.2), MAT.leather, [0.05, -0.005, 0.43]);
        for (let i = 0; i < 3; i++) {
          k.add(box(0.01, 0.01, 0.26), MAT.wood, [0.055, -0.025 + i * 0.022, 0.45]);
          k.add(box(0.016, 0.016, 0.03), glow, [0.055, -0.025 + i * 0.022, 0.59]);
        }
        for (const z of [0.37, 0.49]) k.add(box(0.034, 0.066, 0.012), MAT.leatherLight, [0.05, -0.005, z]); // quiver straps
        k.add(box(0.04, 0.09, 0.05), MAT.wood, [0, -0.07, 0.5], [0.25, 0, 0]); // foregrip
      });
      break;

    case 'tesla':
      // Hand-held coil, built up along y from the hand at (0.3, 0, 0.15); orb at y 0.34.
      k.frame([0.3, 0, 0.15], [0, 0, 0], () => {
        k.add(cylY(0.03, 0.03, 0.14), MAT.leather, [0, -0.02, 0]); // handle
        for (const y of [-0.06, -0.02, 0.02]) k.add(cylY(0.034, 0.034, 0.012), MAT.leatherLight, [0, y, 0]);
        k.add(cylY(0.04, 0.035, 0.03), MAT.gunmetal, [0, -0.105, 0]); // pommel
        k.add(cylY(0.085, 0.085, 0.025, 10), MAT.gunmetal, [0, 0.06, 0]); // base plate
        k.add(cylY(0.04, 0.045, 0.2), MAT.gunmetal, [0, 0.17, 0]); // core
        for (let i = 0; i < 4; i++) k.add(ringY(0.05, 0.011), MAT.copper, [0, 0.09 + i * 0.03, 0]); // windings
        k.add(cylY(0.07, 0.07, 0.02, 10), MAT.steel, [0, 0.215, 0]); // upper disc
        for (let i = 0; i < 3; i++) {
          const a = (i * 2 * Math.PI) / 3;
          k.rod([Math.cos(a) * 0.075, 0.07, Math.sin(a) * 0.075], [Math.cos(a) * 0.06, 0.27, Math.sin(a) * 0.06], 0.012, MAT.brass); // struts
        }
        k.add(ringY(0.065, 0.024, 12), MAT.steel, [0, 0.285, 0]); // top toroid
        k.add(gem(0.05), glow, [0, 0.34, 0]); // orb
        for (const s of [-1, 1]) {
          k.add(cylY(0.022, 0.022, 0.1), MAT.white, [s * 0.1, 0.1, 0]); // capacitors on the base plate
          k.add(cylY(0.025, 0.025, 0.015), MAT.copper, [s * 0.1, 0.06, 0]);
          k.add(cylY(0.016, 0.016, 0.018), glow, [s * 0.1, 0.158, 0]);
          k.rod([s * 0.1, 0.16, 0], [s * 0.045, 0.2, 0], 0.01, MAT.copper); // feed cables into the core
        }
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          k.add(box(0.016, 0.016, 0.016), glow, [Math.cos(a) * 0.09, 0.285, Math.sin(a) * 0.09]); // spark points
        }
      });
      break;

    case 'fireball':
      // Ember wand: short dark haft with a brass-caged fire orb near the tip (z ≈ 0.48).
      k.frame([0.32, 0, 0], [0, 0, 0], () => {
        k.add(cylZ(0.026, 0.034, 0.54), MAT.woodDark, [0, 0, 0.16]); // haft
        k.add(cylZ(0.036, 0.036, 0.2), MAT.leather, [0, 0, 0.02]); // grip wrap
        for (let i = 0; i < 4; i++) k.add(cylZ(0.039, 0.039, 0.012), MAT.leatherLight, [0, 0, -0.08 + i * 0.05]);
        for (const z of [-0.1, 0.12, 0.3]) k.add(cylZ(0.034, 0.034, 0.04), MAT.brass, [0, 0, z]); // bands
        k.add(cylZ(0.045, 0.038, 0.06), MAT.brass, [0, 0, -0.13]); // butt cap
        k.add(cylZ(0.02, 0, 0.07, 4), MAT.steel, [0, 0, -0.18]); // butt spike
        k.add(cylZ(0.05, 0.038, 0.06), MAT.brass, [0, 0, 0.4]); // orb socket
        for (let i = 0; i < 3; i++) {
          const a = (i * 2 * Math.PI) / 3;
          k.rod([Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.42], [Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.52], 0.01, MAT.brass); // cage prongs
        }
        k.add(ringY(0.05, 0.012, 10), MAT.brass, [0, 0, 0.43]); // lower cage ring
        k.add(ringY(0.034, 0.009, 10), MAT.brass, [0, 0, 0.53]); // upper cage ring
        k.add(gem(0.06), glow, [0, 0, 0.48]); // fire orb (weapon-coloured glow)
        for (let i = 0; i < 3; i++) {
          // Flame petals curling up between the cage prongs.
          const a = (i * 2 * Math.PI) / 3 + Math.PI / 3;
          const c = Math.cos(a), sn = Math.sin(a);
          k.rod([c * 0.05, sn * 0.05, 0.41], [c * 0.085, sn * 0.085, 0.47], 0.016, MAT.copper);
          k.rod([c * 0.085, sn * 0.085, 0.47], [c * 0.05, sn * 0.05, 0.56], 0.012, MAT.copper);
        }
        for (let i = 0; i < 6; i++) {
          // Brass wire spiralling up the haft.
          const a0 = i * 1.4, a1 = a0 + 1.4, z0 = 0.13 + i * 0.028;
          k.rod([Math.cos(a0) * 0.032, Math.sin(a0) * 0.032, z0], [Math.cos(a1) * 0.032, Math.sin(a1) * 0.032, z0 + 0.028], 0.008, MAT.brass);
        }
        k.rod([0, -0.034, 0.3], [0, -0.1, 0.27], 0.006, MAT.brass); // charm cord
        k.add(gem(0.022), glow, [0, -0.115, 0.265]); // hanging ember charm
      });
      break;
  }
  k.done();
  return out;
}
