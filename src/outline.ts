import * as THREE from 'three';

/**
 * One-game-pixel outline around the hero and enemies.
 *
 * Every outlined mesh joins OUTLINE_LAYER and writes stencil 1 where it is
 * visible in the main pass. The outline pass then redraws only that layer
 * four times, shifted by one game pixel up/down/left/right, in a flat colour,
 * and only where the stencil is still 0, i.e. just outside the silhouette.
 * Depth testing stays on, so a wall in front of a foe also hides its outline.
 */
export const OUTLINE_LAYER = 4;

const OUTLINE_COLOR = 0x0b0a10;
/** Pulls the shifted copy toward the camera (world units) so the floor right under the feet doesn't hide it. */
const DEPTH_BIAS = 0.15;
const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** Thicker outlines also need the diagonals, or their corners show notches. */
const DIRS8: readonly [number, number][] = [...DIRS, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Marks a material so the outline pass skips pixels it covers. */
export function stencilMark(m: THREE.Material): void {
  m.stencilWrite = true;
  m.stencilRef = 1;
  m.stencilFunc = THREE.AlwaysStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
}

/** Adds every opaque mesh under `root` to the outline. Transparent or additive bits (glows, trails) stay out. */
export function enableOutline(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m: THREE.Material) => m.transparent)) return;
    o.layers.enable(OUTLINE_LAYER);
    for (const m of mats) stencilMark(m);
  });
}

/** Takes `root` out of (or back into) the outline, e.g. while it fades. */
export function setOutline(root: THREE.Object3D, on: boolean): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (on) o.layers.enable(OUTLINE_LAYER);
      else o.layers.disable(OUTLINE_LAYER);
    }
  });
}

export class OutlinePass {
  private readonly mat = new THREE.ShaderMaterial({
    uniforms: {
      uOffset: { value: new THREE.Vector2() },
      uBias: { value: DEPTH_BIAS },
      uColor: { value: new THREE.Color(OUTLINE_COLOR) },
    },
    vertexShader: /* glsl */ `
      uniform vec2 uOffset;
      uniform float uBias;
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        // Skinned meshes (the hero's body) must be posed here too, or the outline traces the bind pose.
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        mv.z += uBias;
        gl_Position = projectionMatrix * mv;
        gl_Position.xy += uOffset * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    depthWrite: false,
    stencilWrite: true, // three only enables the stencil test when this is set
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.KeepStencilOp,
    stencilZFail: THREE.KeepStencilOp,
    stencilZPass: THREE.KeepStencilOp,
  });
  private readonly size = new THREE.Vector2();

  /**
   * Draw after the main pass, into the same framebuffer (its depth and stencil are reused).
   * `px` is the outline width in drawing-buffer pixels: 1 in a run (one game pixel), more for
   * the full-resolution menu preview.
   */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, px = 1): void {
    r.getDrawingBufferSize(this.size);
    const off = this.mat.uniforms.uOffset.value as THREE.Vector2;
    const bg = scene.background;
    const prevMask = cam.layers.mask;
    r.autoClear = false;
    r.shadowMap.autoUpdate = false;
    scene.background = null;
    scene.overrideMaterial = this.mat;
    cam.layers.set(OUTLINE_LAYER);
    for (const [dx, dy] of px > 1 ? DIRS8 : DIRS) {
      // One pixel in NDC is 2 / size.
      off.set((dx * 2 * px) / this.size.x, (dy * 2 * px) / this.size.y);
      r.render(scene, cam);
    }
    cam.layers.mask = prevMask;
    scene.overrideMaterial = null;
    scene.background = bg;
    r.shadowMap.autoUpdate = true;
    r.autoClear = true;
  }
}
