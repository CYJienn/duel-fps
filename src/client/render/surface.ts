import * as THREE from 'three';
import { SURFACE } from '../../shared/config.ts';
import type { MapId } from '../../shared/map.ts';
import { loadPicture } from './assets.ts';
import { mirrorUniforms } from './mirror.ts';

/** What something is made of, which decides how it gets old. */
type Stuff = 'floor' | 'paint' | 'wall' | 'render' | 'metal' | 'wood' | 'glass' | 'letters';

const EVERYWHERE: readonly [RegExp, Stuff][] = [[/^letters/, 'letters'], [/^(glass|curtain)$/, 'glass']];
const INDOORS: readonly [RegExp, Stuff][] = [...EVERYWHERE, [/^floor$/, 'floor'], [/^yellow$/, 'paint'], [/^(concrete|plaster|dark|teal|orange)$/, 'wall'], [/^(roof|box-|steel|galvanised|cabinet|door|rollershutter)/, 'metal'], [/^wood/, 'wood']];
const HARBOUR: readonly [RegExp, Stuff][] = [...EVERYWHERE, [/^(floor|flags)$/, 'floor'], [/^yellow$/, 'paint'], [/^concrete$/, 'wall'], [/^(wall-|box-|shutter-|hull|roof|crane|galvanised|steel|door|iron)/, 'metal'], [/^wood/, 'wood']];
const OLDTOWN: readonly [RegExp, Stuff][] = [...EVERYWHERE, [/^(floor|flags)$/, 'floor'], [/^yellow$/, 'paint'], [/^wall-/, 'render'], [/^(blocks|stone|white)$/, 'wall'], [/^(galvanised|steel|iron|zinc)$/, 'metal'], [/^(tile|tiles|clay)$/, 'wall'], [/^(wood|shutter-)/, 'wood']];
const MADE_OF: Readonly<Record<MapId, readonly [RegExp, Stuff][]>> = { depot: INDOORS, harbour: HARBOUR, oldtown: OLDTOWN };

const grey = new THREE.DataTexture(new Uint8Array([128, 20, 0, 255]), 1, 1);
grey.needsUpdate = true;
export const surfaceUniforms = {
  wearMap: { value: grey as THREE.Texture },
  /** 0 for weak chips: fewer looks into the picture of wear. */
  wearFine: { value: 1 },
  ...mirrorUniforms,
};

let asked: Promise<void> | null = null;
/** One picture for all maps. Until it is here everything simply looks new. */
function loadWear(gl: THREE.WebGLRenderer): Promise<void> {
  return (asked ??= loadPicture('/assets/wear.webp').then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 8;
    gl.initTexture(t);
    surfaceUniforms.wearMap.value = t;
  }).catch((e: unknown) => {
    asked = null;
    console.warn(e);
  }));
}

const PLACE = `
#include <project_vertex>
vPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`;

/** Everything is laid over the map by its place in the world, in metres: no two walls and no two containers get the same stains. */
const HEAD = `
varying vec3 vPlace;
uniform sampler2D wearMap;
uniform float wearFine;
uniform sampler2D mirrorMap;
uniform mat4 mirrorMatrix;
uniform float mirrorOn;
float mirrorHere = 0.0;
vec3 wear( vec2 at ) { return texture2D( wearMap, at ).rgb; }
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec3 mirrored( vec3 towards, float rough ) {
	vec4 p = mirrorMatrix * vec4( vPlace, 1.0 );
	vec2 uv = p.xy / p.w + towards.xz * ${SURFACE.ripple.toFixed(3)};
	float level = rough * ${SURFACE.mirrorBlur.toFixed(2)};
	float high = rough * ${SURFACE.mirrorStretch.toFixed(3)};
	// Rough ground pulls a reflection long, and hardly wide.
	vec3 sum = textureLod( mirrorMap, uv, level ).rgb * 0.34;
	sum += textureLod( mirrorMap, uv + vec2( 0.0, high ), level ).rgb * 0.22;
	sum += textureLod( mirrorMap, uv - vec2( 0.0, high ), level ).rgb * 0.22;
	sum += textureLod( mirrorMap, uv + vec2( 0.0, high * 2.3 ), level + 0.7 ).rgb * 0.11;
	sum += textureLod( mirrorMap, uv - vec2( 0.0, high * 2.3 ), level + 0.7 ).rgb * 0.11;
	return sum;
}
#include <common>`;

const AGE = `
#include <normal_fragment_maps>
{
	vec3 facing = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
	vec3 side = abs( facing );
	vec2 at = side.y > 0.6 ? vPlace.xz : side.x > side.z ? vPlace.zy + vec2( 31.7, 0.0 ) : vPlace.xy;
	vec3 colour = diffuseColor.rgb;
	float rough = roughnessFactor;
#if STUFF == 0 || STUFF == 1
	vec3 near = wear( at / 6.7 );
	vec3 broad = wear( vec2( at.y, - at.x ) / 21.0 + 0.31 );
	vec3 fine = wearFine > 0.5 ? wear( vec2( 0.8 * at.x - 0.6 * at.y, 0.6 * at.x + 0.8 * at.y ) / 2.3 + 0.17 ) : vec3( 0.5, 0.1, 0.0 );
	float stain = 0.5 * near.r + 0.5 * broad.r;
#if STUFF == 1
	// Paint on the floor is walked and driven off.
	float gone = smoothstep( 0.50, 0.74, 0.55 * near.r + 0.45 * fine.r + 0.55 * fine.g + 0.5 * near.g );
	colour = mix( colour, vec3( 0.17, 0.165, 0.155 ), gone * 0.85 );
	rough = mix( 0.45, 0.8, gone );
#endif
	colour *= mix( WEAR_DARK, WEAR_LIGHT, smoothstep( 0.30, 0.68, stain ) );
	colour *= mix( 0.90, 1.07, fine.r );
	colour *= 1.0 - 0.42 * near.g * smoothstep( 0.35, 0.6, broad.r ) - 0.16 * fine.g;
	colour *= 1.0 - 0.62 * near.b - 0.35 * fine.b;
	// Where people walk it is polished, where dust lies it is dull.
	rough = clamp( mix( FLOOR_POLISHED, FLOOR_DULL, smoothstep( 0.28, 0.72, 0.6 * stain + 0.4 * fine.r ) ) + 0.28 * ( rough - 0.6 ) + 0.25 * fine.g, 0.06, 1.0 );
	rough = mix( rough, 0.95, max( near.b, fine.b ) );
	// Water stands in the hollows, and the ground round it is damp.
	float hollow = 0.72 * broad.r + 0.28 * near.r - ( 1.0 - side.y ) * 9.0;
	float damp = smoothstep( PUDDLE + 0.10, PUDDLE, hollow );
	float water = smoothstep( PUDDLE + 0.012, PUDDLE - 0.02, hollow + 0.05 * ( fine.r - 0.5 ) );
	colour *= mix( 1.0, 0.56, damp );
	rough = mix( rough, mix( 0.34, 0.045, water ), damp );
	normal = normalize( mix( normal, nonPerturbedNormal, max( water, 0.35 * damp ) ) );
	mirrorHere = mirrorOn * step( 0.9, side.y ) * step( abs( vPlace.y ), 0.02 );
	// The one reflection for the whole map has the wrong things in the wrong places, so it stays blurred.
	rough = mix( max( rough, 0.22 ), rough, mirrorHere );
#elif STUFF == 2 || STUFF == 3
	vec3 near = wear( at / 5.3 );
	float run = wear( vec2( at.x / 3.1, at.y / 27.0 ) ).r;
	vec3 fine = wearFine > 0.5 ? wear( at.yx / 1.9 + 0.43 ) : vec3( 0.5, 0.1, 0.0 );
	float foot = exp( - max( vPlace.y, 0.0 ) / 0.42 ) * smoothstep( 0.2, 0.75, near.r + 0.25 * fine.g );
#if STUFF == 3
	// Old render falls off, and the bricks behind it show.
	float loose = 0.52 * near.r + 0.55 * wear( at / 19.0 + 0.63 ).r + 0.15 * ( fine.r - 0.5 ) + 0.16 * foot + 0.05 * smoothstep( 1.4, 0.0, vPlace.y );
	float off = smoothstep( PEEL, PEEL + 0.012, loose );
	float rim = smoothstep( PEEL - 0.035, PEEL, loose ) - off;
	if ( off > 0.0 ) {
		vec2 b = at / vec2( 0.25, 0.075 );
		b.x += 0.5 * mod( floor( b.y ), 2.0 );
		vec2 f = fract( b );
		float w = hash( floor( b ) );
		vec2 edge = min( f, 1.0 - f ) * vec2( 0.25, 0.075 );
		float joint = 1.0 - smoothstep( 0.004, 0.009, min( edge.x, edge.y ) + 0.004 * ( fine.r - 0.5 ) );
		vec3 brick = mix( vec3( 0.30, 0.115, 0.062 ), vec3( 0.42, 0.20, 0.115 ), w ) * mix( 0.7, 1.15, fine.r );
		brick = mix( brick, vec3( 0.33, 0.29, 0.235 ) * mix( 0.8, 1.1, fine.r ), joint );
		// The render is two centimetres thick and throws a narrow shade.
		brick *= mix( 0.45, 1.0, smoothstep( PEEL, PEEL + 0.05, loose ) );
		colour = mix( colour, brick, off );
		rough = mix( rough, 0.95, off );
	}
	colour = mix( colour, vec3( 0.50, 0.46, 0.40 ), rim * 0.55 );
#endif
	colour *= mix( WEAR_DARK, WEAR_LIGHT, smoothstep( 0.30, 0.66, near.r ) );
	colour *= mix( RUN_DARK, 1.05, smoothstep( 0.34, 0.56, run ) );
	colour *= mix( 0.93, 1.05, fine.r ) * ( 1.0 - 0.22 * fine.g );
	colour *= 1.0 - 0.55 * near.b - 0.30 * fine.b;
	colour = mix( colour, colour * vec3( 0.56, 0.50, 0.43 ), 0.85 * foot );
	rough = clamp( rough + 0.22 * ( near.r - 0.5 ) + 0.2 * foot, 0.1, 1.0 );
#elif STUFF == 4
	vec3 near = wear( at / 3.9 + 0.23 );
	float run = wear( vec2( at.x / 1.7, at.y / 15.0 ) + 0.57 ).r;
	vec3 fine = wearFine > 0.5 ? wear( at.yx / 1.3 ) : vec3( 0.5, 0.1, 0.0 );
	// Rust starts at chips and runs down.
	float old = 0.34 * near.r + 0.50 * run + 0.30 * wear( at / 13.0 + 0.19 ).r + 0.22 * fine.r + 0.20 * fine.g + 0.55 * near.b;
	float rust = smoothstep( RUST, RUST + 0.09, old );
	colour *= mix( 0.78, 1.08, smoothstep( 0.3, 0.68, near.r ) ) * mix( 0.84, 1.03, smoothstep( 0.34, 0.56, run ) );
	colour = mix( colour, max( colour * 1.35, vec3( 0.16 ) ), 0.30 * fine.g );
	// The water that ran over it has coloured the paint around.
	colour *= mix( vec3( 1.0 ), vec3( 0.66, 0.50, 0.38 ), 0.75 * smoothstep( RUST - 0.13, RUST + 0.02, old ) );
	colour = mix( colour, mix( vec3( 0.032, 0.013, 0.007 ), vec3( 0.125, 0.042, 0.013 ), fine.r ), 0.88 * rust );
	rough = clamp( mix( rough + 0.25 * ( fine.r - 0.5 ), 0.92, rust ), 0.1, 1.0 );
	metalnessFactor *= 1.0 - rust;
#elif STUFF == 6
	// Old panes are never quite flat, and rain leaves its dust on them.
	vec3 near = wear( at / 1.7 + 0.37 );
	vec3 fine = wear( at.yx / 0.6 );
	normal = normalize( normal + ( viewMatrix * vec4( vec3( near.r - 0.5, fine.r - 0.5, near.r - fine.r ) * 0.05, 0.0 ) ).xyz );
	colour = mix( colour, vec3( 0.16, 0.15, 0.13 ), 0.22 * smoothstep( 0.35, 0.8, near.r ) + 0.25 * fine.g );
	rough = clamp( 0.05 + 0.35 * smoothstep( 0.45, 0.85, near.r ) + 0.3 * fine.g, 0.04, 1.0 );
#elif STUFF == 7
	// Painted letters come off where the wall works: flakes, and whole patches.
	vec3 near = wear( at / 2.1 + 0.71 );
	vec3 fine = wear( at.yx / 0.7 + 0.13 );
	if ( 0.55 * near.r + 0.45 * fine.r + 0.5 * fine.g > 0.72 ) discard;
	colour *= mix( 0.62, 1.05, smoothstep( 0.3, 0.7, near.r ) );
#else
	vec3 near = wear( at / 2.7 + 0.11 );
	vec3 fine = wearFine > 0.5 ? wear( at.yx / 0.9 ) : vec3( 0.5, 0.1, 0.0 );
	colour *= mix( 0.66, 1.14, smoothstep( 0.28, 0.70, near.r ) ) * mix( 0.88, 1.08, fine.r ) * ( 1.0 - 0.30 * fine.g );
	rough = clamp( rough + 0.2 * ( near.r - 0.5 ), 0.2, 1.0 );
#endif
	diffuseColor.rgb = colour;
	roughnessFactor = rough;
}`;

const NUMBER: Readonly<Record<Stuff, number>> = { floor: 0, paint: 1, wall: 2, render: 3, metal: 4, wood: 5, glass: 6, letters: 7 };
const f = (x: number): string => x.toFixed(3);

/** Gives one material of a baked map its age. Must be called before it is drawn for the first time. */
export function age(gl: THREE.WebGLRenderer, map: MapId, m: THREE.MeshStandardMaterial): void {
  const stuff = MADE_OF[map].find(([name]) => name.test(m.name))?.[1];
  if (!stuff) return;
  void loadWear(gl);
  const own = SURFACE.maps[map];
  m.defines = {
    ...m.defines, STUFF: NUMBER[stuff], SURFACE: '', WEAR_DARK: f(own.dark), WEAR_LIGHT: f(own.light), RUN_DARK: f(own.run), FLOOR_POLISHED: f(own.polished), FLOOR_DULL: f(own.dull),
    PUDDLE: f(own.puddle), PEEL: f(own.peel), RUST: f(own.rust),
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaceUniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', 'varying vec3 vPlace;\n#include <common>').replace('#include <project_vertex>', PLACE);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', HEAD).replace('#include <normal_fragment_maps>', AGE);
  };
  m.customProgramCacheKey = () => 'surface';
}
