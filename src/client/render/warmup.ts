import type { EffectComposer } from 'postprocessing';
import * as THREE from 'three';

/**
 * Compiles every material and uploads every texture while the loading screen is still up.
 * Otherwise the first shot or the first look at the opponent would freeze the game for a moment.
 */
export async function warmUp(
  gl: THREE.WebGLRenderer, composer: EffectComposer, scenes: readonly (readonly [THREE.Scene, THREE.Camera])[], showAll: (on: boolean) => void,
): Promise<void> {
  showAll(true);
  const seen: THREE.Object3D[] = [];
  for (const [scene, camera] of scenes) {
    scene.traverse((o) => {
      // Things behind the camera must be drawn once as well.
      if (o.frustumCulled) {
        o.frustumCulled = false;
        seen.push(o);
      }
    });
    // Compiled for the target it will really be drawn into: the screen itself needs a different program.
    gl.setRenderTarget(composer.inputBuffer);
    await gl.compileAsync(scene, camera);
    gl.setRenderTarget(null);
  }
  for (let i = 0; i < 3; i++) {
    composer.render();
    await new Promise((r) => requestAnimationFrame(r));
  }
  for (const o of seen) o.frustumCulled = true;
  showAll(false);
  composer.render();
}
