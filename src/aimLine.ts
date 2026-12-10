import * as THREE from 'three';

/**
 * Faint dashed guide from the hero to the cursor. It lies on the same
 * chest-height plane the cursor ray hits, so under the orthographic camera its
 * far end sits exactly under the crosshair. Dashes are measured in world units
 * (they don't stretch with distance) and fade out toward the cursor, so the line
 * leaves the hero clearly but never clutters the crosshair.
 */
export class AimLine {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;

  /** Gap left at the hero's end and before the crosshair, in world units. */
  private static readonly START_GAP = 0.7;
  private static readonly END_GAP = 0.5; // ~20 px: stops just outside the cursor ring

  constructor(color = 0xfff1d6, width = 0.07, dash = 0.32, duty = 0.55, maxAlpha = 0.55) {
    // Unit ribbon along +x (0..1), width along z; scaled/rotated each frame.
    const geo = new THREE.PlaneGeometry(1, width).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false, // a guide, not geometry: never hidden behind cliffs
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uLength: { value: 1 },
        uDash: { value: dash },
        uDuty: { value: duty },
        uMaxAlpha: { value: maxAlpha },
      },
      vertexShader: /* glsl */ `
        varying float vT;
        void main() {
          vT = uv.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uLength, uDash, uDuty, uMaxAlpha;
        varying float vT;
        void main() {
          // Anchor dashes at the hero (the visible end) so they hold still as the cursor moves.
          float d = vT * uLength;
          if (fract(d / uDash) > uDuty) discard;
          float a = uMaxAlpha * pow(1.0 - vT, 1.5); // strongest at the hero, fading out at the cursor
          gl_FragColor = vec4(uColor, a);
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
  }

  /** from: hero chest point, to: aim point; both on the same horizontal plane. */
  update(from: THREE.Vector3, to: THREE.Vector3): void {
    const dx = to.x - from.x, dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    const len = dist - AimLine.START_GAP - AimLine.END_GAP;
    if (len < 0.2) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const ux = dx / dist, uz = dz / dist;
    this.mesh.position.set(from.x + ux * AimLine.START_GAP, to.y, from.z + uz * AimLine.START_GAP);
    this.mesh.rotation.set(0, Math.atan2(-uz, ux), 0);
    this.mesh.scale.set(len, 1, 1);
    this.mat.uniforms.uLength.value = len;
  }

  hide(): void { this.mesh.visible = false; }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
