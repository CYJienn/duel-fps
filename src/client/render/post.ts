import {
  BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import * as THREE from 'three';
import type { Quality } from '../../shared/config.ts';

export interface PostScenes {
  world: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  gun: THREE.Scene;
  gunCamera: THREE.PerspectiveCamera;
}

/** The order from docs/03: world, corner shading, gun, glow, AgX, smooth edges. */
export function createPost(gl: THREE.WebGLRenderer, s: PostScenes, quality: Quality, phone: boolean): EffectComposer {
  const { x: w, y: h } = gl.getSize(new THREE.Vector2());
  const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  composer.addPass(new RenderPass(s.world, s.camera));
  // Corner shading costs a phone more than everything else together.
  if (quality !== 'low' && !phone) {
    const ao = new N8AOPostPass(s.world, s.camera, w, h);
    ao.setQualityMode('Low');
    // The bake already holds the wide soft shade. This adds the tight contact shade, also under players.
    Object.assign(ao.configuration, { halfRes: quality === 'medium', aoRadius: 0.45, distanceFalloff: 0.6, intensity: 1.6, gammaCorrection: false });
    composer.addPass(ao);
  }
  const gun = new RenderPass(s.gun, s.gunCamera);
  gun.clearPass.setClearFlags(false, true, false);
  gun.ignoreBackground = true;
  gun.skipShadowMapUpdate = true;
  composer.addPass(gun);
  composer.addPass(new EffectPass(s.camera,
    new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.5, luminanceSmoothing: 0.4, intensity: 0.55, radius: 0.6 }),
    new ToneMappingEffect({ mode: ToneMappingMode.AGX })));
  composer.addPass(new EffectPass(s.camera, new SMAAEffect({ preset: quality === 'low' ? SMAAPreset.LOW : SMAAPreset.MEDIUM })));
  composer.setSize(w, h, false);
  return composer;
}
