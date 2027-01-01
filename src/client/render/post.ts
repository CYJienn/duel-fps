import {
  BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import * as THREE from 'three';
import { GRADE, type Quality } from '../../shared/config.ts';

export interface PostScenes {
  world: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  gun: THREE.Scene;
  gunCamera: THREE.PerspectiveCamera;
}

/** AgX is made to be graded: on its own it looks as if there was mist. This is the hand of the photographer, and the grain hides steps in smooth surfaces. */
class Grade extends Effect {
  constructor() {
    super('Grade', `
uniform vec2 dice;
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
	vec3 c = pow( max( inputColor.rgb, 0.0 ), vec3( 1.0 / 2.2 ) );
	// A curve that never leaves 0 to 1, so nothing burns out.
	vec3 low = ${GRADE.middle.toFixed(3)} * pow( c / ${GRADE.middle.toFixed(3)}, vec3( ${GRADE.contrast.toFixed(3)} ) );
	vec3 high = 1.0 - ${(1 - GRADE.middle).toFixed(3)} * pow( max( 1.0 - c, 0.0 ) / ${(1 - GRADE.middle).toFixed(3)}, vec3( ${GRADE.contrast.toFixed(3)} ) );
	c = mix( low, high, step( ${GRADE.middle.toFixed(3)}, c ) );
	float grey = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( grey ), c, ${GRADE.saturation.toFixed(3)} );
	vec2 off = uv - 0.5;
	c *= 1.0 - ${GRADE.corners.toFixed(3)} * smoothstep( 0.18, 0.72, dot( off, off ) * 1.6 );
	float speck = fract( sin( dot( uv + dice, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
	c += speck * ${GRADE.grain.toFixed(4)} * ( 1.0 - 0.6 * grey );
	outputColor = vec4( pow( clamp( c, 0.0, 1.0 ), vec3( 2.2 ) ), inputColor.a );
}`, { uniforms: new Map([['dice', new THREE.Uniform(new THREE.Vector2())]]) });
  }

  override update(): void {
    (this.uniforms.get('dice')!.value as THREE.Vector2).set(Math.random(), Math.random());
  }
}

/** The order from docs/03: world, corner shading, gun, glow, AgX, grade, smooth edges. */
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
    new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new Grade()));
  composer.addPass(new EffectPass(s.camera, new SMAAEffect({ preset: quality === 'low' ? SMAAPreset.LOW : SMAAPreset.MEDIUM })));
  composer.setSize(w, h, false);
  return composer;
}
