import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The hero's crown: a medieval crown with modern parts. A real gold wall with eight flared
 * points (tall and short alternating), a velvet cap with an orb and cross, a jewelled band,
 * a pearl string, a glowing LED strip, a hexagonal screen as the front jewel and a little
 * antenna with a blinking tip. Built at the head's scale (head radius 0.15), worn slightly askew.
 */

/** Inner radius of the band at its foot, and how fast the wall flares outward going up. */
const RB = 0.14;
const FLARE = 0.2;
const WALL = 0.012;
/** Height of the solid band, and of the tall / short points above it. */
const BAND = 0.055;
const TALL = 0.12;
const SHORT = 0.072;
const POINTS = 8;
const SEGS = POINTS * 24;

const radiusAt = (y: number) => RB + FLARE * y;
/** Top edge height at angle θ (0 = front): each point rises to a sharp tip with concave sides. */
function topAt(theta: number): number {
  const u = theta / ((Math.PI * 2) / POINTS);
  const idx = ((Math.round(u) % POINTS) + POINTS) % POINTS;
  const phi = 1 - 2 * Math.abs(u - Math.round(u)); // 1 at a tip, 0 in a valley
  return BAND + (idx % 2 ? SHORT : TALL) * phi ** 1.7;
}

/** A grid of vertices (rows × SEGS+1) stitched into quads; smooth normals per part. */
function sheet(rows: number, vert: (s: number, r: number) => [number, number, number], flip = false): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let r = 0; r < rows; r++) for (let s = 0; s <= SEGS; s++) pos.push(...vert(s, r));
  const idx: number[] = [];
  const W = SEGS + 1;
  for (let r = 0; r + 1 < rows; r++)
    for (let s = 0; s < SEGS; s++) {
      const a = r * W + s, b = a + 1, c = a + W, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The pointed gold wall: outer face, inner face, and the thin rims along its top and foot. */
function wallGeometry(): THREE.BufferGeometry {
  const ROWS = 10;
  const theta = (s: number) => (s / SEGS) * Math.PI * 2;
  const at = (s: number, y: number, out: number): [number, number, number] => {
    const r = radiusAt(y) + out;
    return [Math.sin(theta(s)) * r, y, Math.cos(theta(s)) * r];
  };
  const outer = sheet(ROWS, (s, r) => at(s, (topAt(theta(s)) * r) / (ROWS - 1), WALL));
  const inner = sheet(ROWS, (s, r) => at(s, (topAt(theta(s)) * r) / (ROWS - 1), 0), true);
  const top = sheet(2, (s, r) => at(s, topAt(theta(s)), r ? 0 : WALL));
  const foot = sheet(2, (s, r) => at(s, 0, r ? WALL : 0));
  return mergeGeometries([outer, inner, top, foot])!;
}

export interface Crown {
  group: THREE.Group;
  pulse(t: number): void;
}

export function buildCrown(shadows: boolean): Crown {
  const crown = new THREE.Group();
  crown.position.set(0, 0.055, 0);
  crown.rotation.set(-0.1, 0, 0.12);

  const gold = new THREE.MeshPhongMaterial({ color: 0xf0be2c, specular: 0xfff2b0, shininess: 70, emissive: 0x2c1a00 });
  const darkGold = new THREE.MeshPhongMaterial({ color: 0xb98416, specular: 0xffe08a, shininess: 50, emissive: 0x1a0e00 });
  const gem = (color: number, emissive: number) => new THREE.MeshPhongMaterial({ color, specular: 0xffffff, shininess: 110, emissive });
  const ruby = gem(0xd8183a, 0x3a0010);
  const sapphire = gem(0x2a62e8, 0x08143a);
  const emerald = gem(0x18b868, 0x053018);
  const pearl = new THREE.MeshPhongMaterial({ color: 0xf6f0e4, specular: 0xffffff, shininess: 90 });
  const velvet = new THREE.MeshLambertMaterial({ color: 0x8c1232, emissive: 0x1a0008 });
  const steel = new THREE.MeshPhongMaterial({ color: 0x3c414d, specular: 0x9aa4b8, shininess: 60 });
  const led = new THREE.MeshBasicMaterial({ color: 0x5ff2ff });

  const add = (g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = shadows;
    crown.add(m);
    return m;
  };
  /** Point on the band's outer face at angle θ and height y, pushed out by `out`. */
  const onBand = (theta: number, y: number, out = 0) => {
    const r = radiusAt(y) + WALL + out;
    return [Math.sin(theta) * r, y, Math.cos(theta) * r] as const;
  };

  add(wallGeometry(), gold);

  // Velvet cap filling the crown, rising just above the band between the points.
  const cap = add(new THREE.SphereGeometry(radiusAt(0.06) - 0.004, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), velvet, 0, 0.04);
  cap.scale.y = 0.95;
  // Orb and cross on the cap's crown.
  const capTop = 0.04 + (radiusAt(0.06) - 0.004) * 0.95;
  add(new THREE.SphereGeometry(0.024, 16, 12), gold, 0, capTop + 0.016);
  add(new THREE.TorusGeometry(0.024, 0.004, 6, 20), darkGold, 0, capTop + 0.016).rotation.y = Math.PI / 2;
  add(new THREE.BoxGeometry(0.01, 0.05, 0.01), gold, 0, capTop + 0.06);
  add(new THREE.BoxGeometry(0.034, 0.01, 0.01), gold, 0, capTop + 0.066);

  // Heavy rolled rim at the foot, and a rope of pearls where the band meets the points.
  const footRim = add(new THREE.TorusGeometry(radiusAt(0) + WALL * 0.6, 0.012, 8, 48), darkGold, 0, 0.004);
  footRim.rotation.x = Math.PI / 2;
  const pearlGeo = new THREE.SphereGeometry(0.0085, 8, 6);
  for (let i = 0; i < 40; i++) add(pearlGeo, pearl, ...onBand((i / 40) * Math.PI * 2, BAND - 0.002, 0.004));

  // LED strip just above the rim (the modern bit).
  add(new THREE.TorusGeometry(radiusAt(0.017) + WALL + 0.002, 0.0045, 6, 48), led, 0, 0.017).rotation.x = Math.PI / 2;

  // Jewels set in the band under every point; the front one is a hex screen instead.
  const jewelGeo = new THREE.OctahedronGeometry(0.017, 0);
  const settingGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.006, 12);
  const gems = [ruby, sapphire, emerald, sapphire];
  for (let i = 1; i < POINTS; i++) {
    const theta = (i / POINTS) * Math.PI * 2;
    const setting = add(settingGeo, darkGold, ...onBand(theta, 0.035, 0.001));
    setting.rotation.set(Math.PI / 2, 0, 0);
    setting.rotation.order = 'YXZ';
    setting.rotation.y = theta;
    const j = add(jewelGeo, gems[i % gems.length], ...onBand(theta, 0.035, 0.008));
    j.scale.set(1, 1.25, 0.55);
    j.rotation.y = theta;
  }
  // Tip ornaments: rubies on the tall points, gold beads on the short ones.
  const tipBig = new THREE.SphereGeometry(0.016, 12, 10);
  const tipSmall = new THREE.SphereGeometry(0.011, 10, 8);
  for (let i = 0; i < POINTS; i++) {
    const theta = (i / POINTS) * Math.PI * 2;
    const y = topAt(theta);
    const tall = i % 2 === 0;
    add(tall ? tipBig : tipSmall, tall ? ruby : gold, ...onBand(theta, y + (tall ? 0.012 : 0.008), -WALL * 0.5));
  }

  // Front jewel: a hexagonal screen in a steel bezel.
  const screenAt = onBand(0, 0.034, 0.004);
  const bezel = add(new THREE.CylinderGeometry(0.034, 0.034, 0.008, 6), steel, ...screenAt);
  bezel.rotation.set(Math.PI / 2 - FLARE, 0, 0);
  const screen = add(new THREE.CylinderGeometry(0.027, 0.027, 0.006, 6), led, screenAt[0], screenAt[1], screenAt[2] + 0.004);
  screen.rotation.set(Math.PI / 2 - FLARE, 0, 0);

  // Side antenna with a blinking tip, rising off the back-right of the band.
  const [ax, , az] = onBand(-2.3, 0.05, 0);
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 6), steel, ax, 0.13, az).rotation.z = 0.25;
  add(new THREE.SphereGeometry(0.009, 8, 6), steel, ax, 0.05, az);
  const tip = add(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4040 }), ax - 0.021, 0.215, az);

  return {
    group: crown,
    pulse(t: number) {
      led.color.setHSL(0.52, 1, 0.55 + Math.sin(t * 4) * 0.15);
      tip.visible = Math.sin(t * 6) > -0.2;
    },
  };
}
