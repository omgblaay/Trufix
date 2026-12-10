import * as THREE from 'three';
import { BoxHero } from './legacy/box_v01';
import { HeroRig as RigV03, type Pose as PoseV03 } from './legacy/hero_v03';
import { HeroRig as RigV04, type Pose as PoseV04, legDrop as legDropV04 } from './legacy/hero_v04';
import { sprintLeg as legV04, sprintHipOffset as hipV04 } from './legacy/gait_v04';
import { HeroRig, type Pose, legDrop, UPPER_LIFT } from '../hero';
import { sprintLeg, sprintHipOffset, gaitScale, CADENCE, RUN_SPEED } from '../gait';

/**
 * One animated hero per model era. Each driver replays the run cycle the way that era's
 * player.ts computed it (unarmed: weapon grips and swings are out of scope here).
 */
export interface HeroView {
  root: THREE.Group;
  /** speedMul scales ground speed (1 = the game's base run). */
  update(dt: number, time: number, moving: boolean, speedMul: number): void;
}

const skin = () => new THREE.MeshLambertMaterial({ color: 0xf4f4f6 });
const ease = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * Math.min(1, dt * rate);

/** v0.1 (12:58): box figure, legs ±0.35 rad of sine, nothing else moves. */
function v01(): HeroView {
  const root = new THREE.Group();
  const hero = new BoxHero(root);
  return { root, update: (dt, _t, moving, k) => hero.update(dt, moving, k) };
}

/** v0.3 (14:35–14:52): capsule rig + crown; sine stride, knees, sway and nod ("bendy blocks"). */
function v03(): HeroView {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const rig = new RigV03(body, skin(), { crown: true, shadows: true });
  const p: PoseV03 = { twist: 0, hunch: 0.06, sway: 0, nod: 0, stride: 0, spread: 0.12, knees: [0.1, 0.1], hands: [new THREE.Vector3(), new THREE.Vector3()] };
  let walkT = 0;
  return {
    root,
    update(dt, time, moving, k) {
      walkT += moving ? dt * 12 * k : 0;
      body.position.y = moving ? Math.abs(Math.cos(walkT)) * 0.05 : Math.sin(time * 2.2) * 0.008;
      p.stride = ease(p.stride, moving ? Math.sin(walkT) * 0.5 : 0, 20, dt);
      p.sway = ease(p.sway, moving ? Math.cos(walkT) * 0.06 : 0, 14, dt);
      p.nod = moving ? Math.abs(Math.sin(walkT)) * 0.1 : Math.sin(time * 2.2) * 0.02;
      const c = moving ? Math.cos(walkT) : 0;
      p.knees[0] = ease(p.knees[0], 0.1 + Math.max(0, -c) * 0.8, 20, dt);
      p.knees[1] = ease(p.knees[1], 0.1 + Math.max(0, c) * 0.8, 20, dt);
      for (let h = 0; h < 2; h++) {
        const sw = moving ? Math.sin(walkT) * (h === 0 ? 0.22 : -0.22) : Math.sin(time * 2.2) * 0.02;
        p.hands[h].set(h === 0 ? -0.24 : 0.24, 0.48, sw);
      }
      rig.apply(p);
      rig.pulse(time);
    },
  };
}

/**
 * v0.4 (15:06–15:18): longer legs, hips that turn under the torso, and the first key-pose
 * sprint (gait_v04) with a hop between steps. Still the wide 0.12 stance the 15:18 prompt
 * complained about ("legs far apart between L and R").
 */
function v04(): HeroView {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const rig = new RigV04(body, skin(), { crown: true, shadows: true });
  const p: PoseV04 = { twist: 0, hunch: 0.06, sway: 0, nod: 0, stride: 0, spread: 0.12, knees: [0.1, 0.1], hip: [0, 0], hands: [new THREE.Vector3(), new THREE.Vector3()] };
  const rest = legDropV04(0, 0.1);
  let walkT = 0, run = 0;
  return {
    root,
    update(dt, time, moving, k) {
      walkT += moving ? dt * 12 * k : 0;
      run = ease(run, moving ? 1 : 0, 7, dt);
      const gt = walkT / (Math.PI * 2);
      body.position.y = run * hipV04(gt, rest, 0.04) + (1 - run) * Math.sin(time * 2.2) * 0.008;
      let g = legV04(gt);
      p.hip![0] = run * g.hip; p.knees[0] = 0.1 + run * g.knee;
      g = legV04(gt + 0.5);
      p.hip![1] = run * g.hip; p.knees[1] = 0.1 + run * g.knee;
      p.sway = ease(p.sway, Math.cos(walkT) * 0.06 * run, 14, dt);
      p.nod = run * Math.abs(Math.sin(walkT)) * 0.1 + (1 - run) * Math.sin(time * 2.2) * 0.02;
      p.hunch = 0.06 + run * 0.12;
      for (let h = 0; h < 2; h++) {
        const sw = Math.sin(walkT) * (h === 0 ? 0.3 : -0.3) * run;
        p.hands[h].set(h === 0 ? -0.24 : 0.24, 0.5, sw);
      }
      rig.apply(p);
      rig.pulse(time);
    },
  };
}

/** Today (after 16:28 / 22:02): connected tapered limbs, speed-scaled stance-locked gait, sprinter arms. */
function current(): HeroView {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const rig = new HeroRig(body, skin(), { crown: true, shadows: true });
  const p: Pose = { twist: 0, hunch: 0.06, sway: 0, nod: 0, stride: 0, spread: 0.12, knees: [0.1, 0.1], hip: [0, 0], legYaw: 0, legPitch: 0, chest: 0, hands: [new THREE.Vector3(), new THREE.Vector3()] };
  const REST = legDrop(0, 0.1);
  const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  let walkT = 0, run = 0;
  return {
    root,
    update(dt, time, moving, k) {
      const gs = gaitScale(moving ? RUN_SPEED * k : 0);
      walkT += moving ? dt * CADENCE * gs.cadence : 0;
      run = ease(run, moving ? Math.min(1, gs.stride / 0.6) : 0, 7, dt);
      const ph = walkT, gt = ph / (Math.PI * 2);
      body.position.y = run * sprintHipOffset(gt, REST) + (1 - run) * Math.sin(time * 2.2) * 0.008;
      p.sway = ease(p.sway, Math.cos(ph) * 0.085 * run, 10, dt);
      p.nod = run * (0.03 + Math.abs(Math.sin(ph - 0.3)) * 0.075) + (1 - run) * Math.sin(time * 2.2) * 0.02;
      p.spread = 0.12 + (-0.07 - 0.12) * run;
      p.twist = Math.sin(ph) * run * 0.38;
      p.hunch = 0.06 + run * (0.16 + 0.085 * Math.abs(Math.sin(ph - 0.25)));
      const crouch = 0.1 * (1 - 0.6 * run);
      let g = sprintLeg(gt, gs.stride);
      p.hip![0] = run * g.hip; p.knees[0] = crouch + run * g.knee;
      g = sprintLeg(gt + 0.5, gs.stride);
      p.hip![1] = run * g.hip; p.knees[1] = crouch + run * g.knee;
      for (let h = 0; h < 2; h++) {
        const a = Math.max(-1, Math.min(1, (p.hip![h] / Math.max(0.01, run) + 0.18) / 0.62));
        const sx = h === 0 ? -1 : 1;
        const lean = 0.32 * Math.sin(p.hunch);
        v.set(sx * (0.17 + Math.max(0, -a) * 0.05), 0.6 + UPPER_LIFT + Math.max(0, a) * 0.26 - Math.max(0, -a) * 0.04, lean + 0.04 + a * 0.3);
        p.hands[h].set(sx * 0.24, 0.5 + UPPER_LIFT, Math.sin(time * 2.2) * 0.02).lerp(v, run).applyAxisAngle(Y, p.twist);
      }
      rig.apply(p);
      rig.pulse(time);
    },
  };
}

export const HERO_BUILDERS: Record<string, () => HeroView> = { v01, v03, v04, current };
