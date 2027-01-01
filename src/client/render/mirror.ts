import * as THREE from 'three';
import { SURFACE } from '../../shared/config.ts';

const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const NOTHING = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
NOTHING.needsUpdate = true;

/** What baked surfaces read to show a reflection. All of them share these. */
export const mirrorUniforms = {
  mirrorMap: { value: NOTHING as THREE.Texture },
  mirrorMatrix: { value: new THREE.Matrix4() },
  /** 0 without a reflection, 1 with. */
  mirrorOn: { value: 0 },
};

/**
 * The world as the floor sees it, drawn smaller than the picture and then read more or less blurred. The floor is flat and at
 * height 0 on every map, so one picture is enough. The eye is laid under the floor, and the near end of what it sees is laid
 * along the floor, as in three.js' own Reflector.
 */
export class Mirror {
  private readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly at = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly turn = new THREE.Matrix4();
  private readonly plane = new THREE.Plane();
  private readonly up = new THREE.Vector3();
  private readonly clip = new THREE.Vector4();
  private readonly q = new THREE.Vector4();
  private readonly size = new THREE.Vector2();
  /** Size of this picture compared with the one on screen. 0 switches it off. */
  share = 0;
  /** Small things that nobody would miss in a blurred reflection: leaves, letters, tiles. They are most of the triangles of a map. */
  skip: THREE.Object3D[] = [];

  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { eye, at, look, target } = this;
    mirrorUniforms.mirrorOn.value = 0;
    if (!this.share) return;
    camera.updateMatrixWorld();
    at.setFromMatrixPosition(camera.matrixWorld);
    if (at.y < 0.05) return;
    gl.getDrawingBufferSize(this.size).multiplyScalar(this.share).floor().max(new THREE.Vector2(4, 4));
    if (target.width !== this.size.x || target.height !== this.size.y) target.setSize(this.size.x, this.size.y);

    this.turn.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(this.turn).add(at);
    eye.up.set(0, 1, 0).applyMatrix4(this.turn);
    eye.up.y *= -1;
    eye.position.set(at.x, -at.y, at.z);
    eye.lookAt(look.x, -look.y, look.z);
    // Never closer than the floor: what lies under it must not cover the picture.
    eye.near = camera.near;
    eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    mirrorUniforms.mirrorMatrix.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);

    const plane = this.plane.set(this.up.set(0, 1, 0), 0).applyMatrix4(eye.matrixWorldInverse);
    const c = this.clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = eye.projectionMatrix.elements;
    const q = this.q.set((Math.sign(c.x) + p[8]!) / p[0]!, (Math.sign(c.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!);
    c.multiplyScalar(2 / c.dot(q));
    [p[2], p[6], p[10], p[14]] = [c.x, c.y, c.z + 1 - SURFACE.mirrorNearM, c.w];
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

    const [shadows, clear, before] = [gl.shadowMap.autoUpdate, gl.autoClear, gl.getRenderTarget()];
    // A picture can never be read while it is drawn. The shadows of the last frame are good enough here.
    mirrorUniforms.mirrorMap.value = NOTHING;
    gl.shadowMap.autoUpdate = false;
    gl.autoClear = true;
    gl.setRenderTarget(target);
    for (const o of this.skip) o.visible = false;
    gl.render(scene, eye);
    for (const o of this.skip) o.visible = true;
    gl.setRenderTarget(before);
    gl.shadowMap.autoUpdate = shadows;
    gl.autoClear = clear;
    mirrorUniforms.mirrorMap.value = target.texture;
    mirrorUniforms.mirrorOn.value = 1;
  }
}
