import * as THREE from 'three';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { trace } from '../../shared/collision.ts';
import { LIGHT, SURFACE } from '../../shared/config.ts';
import { HOME, type GameMap, type MapId, type Vec3 } from '../../shared/map.ts';
import depot from './lamps/depot.json' with { type: 'json' };
import harbour from './lamps/harbour.json' with { type: 'json' };
import oldtown from './lamps/oldtown.json' with { type: 'json' };

/** One lamp as it lit the bake. */
export interface Lamp {
  at: number[];
  size: number[];
  watts: number;
  colour: number[];
  /** Only the sun has this: the direction it stands in. Its light is the same everywhere, and watts is what arrives on a square metre. */
  sun?: number[];
  /** How bright the brightest place in the picture of the sky is. */
  sky?: number;
  /** The sun through a pane in the roof: where its light goes. at and size are the pane, and watts is what arrives on a square metre. */
  beam?: number[];
}
export const LAMPS: Readonly<Record<MapId, readonly Lamp[]>> = { depot, harbour, oldtown };
/** The sun of a map, if it is outdoors. */
export const sunOf = (map: GameMap): Lamp | null => LAMPS[map.id].find((l) => l.sun) ?? null;

/** The map whose lamps shine at the moment. */
let here: GameMap = HOME;
export const lightFrom = (map: GameMap): void => void (here = map);

/**
 * three.js adds environment and probe light on top of a lightmap, which would light baked walls twice,
 * and environment light on top of probes, which would light players and guns twice.
 * It would also light them with the lamp that only exists to shade the players. Baked surfaces take
 * their light from the lightmap alone, and that lamp only darkens them where a player blocks it.
 * Must run before the first material is compiled.
 */
export function patchShaders(): void {
  const C = THREE.ShaderChunk as Record<string, string>;
  const swap = (chunk: string, from: string, to: string): void => {
    const before = C[chunk]!;
    if (before.includes(to)) return;
    const after = before.replace(from, () => to);
    if (after === before) throw new Error(`three.js changed: cannot patch ${chunk}`);
    C[chunk] = after;
  };
  swap('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', '#if NUM_LIGHT_PROBE_GRIDS > 0 && ! defined( USE_LIGHTMAP )');
  swap('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );',
    '\n#if ! defined( USE_LIGHTMAP ) && NUM_LIGHT_PROBE_GRIDS == 0\niblIrradiance += getIBLIrradiance( geometryNormal );\n#endif\n');
  // One directional light exists, with one shadow. On baked surfaces only its shadow counts.
  swap('lights_fragment_begin', '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', `
#ifdef USE_LIGHTMAP
	float playerShadow = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		if ( receiveShadow && dot( geometryNormal, directionalLights[ 0 ].direction ) > 0.0 ) {
			playerShadow = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity,
				directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		}
	#endif
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && ! defined( USE_LIGHTMAP )`);
  // Outdoors a player only takes the sun away, and never makes the shade of a house darker than it is.
  swap('lights_fragment_maps', 'irradiance += lightMapIrradiance;', `
#if defined( SUN_SHADE ) && NUM_DIR_LIGHTS > 0
	vec3 sunLight = directionalLights[ 0 ].color;
	float sunPart = saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) ) * ( 1.0 - playerShadow );
	vec3 inShade = max( lightMapIrradiance - sunLight * sunPart, min( lightMapIrradiance, sunLight * SUN_SHADE ) );
	playerShadow = dot( inShade, vec3( 1.0 ) ) / max( dot( lightMapIrradiance, vec3( 1.0 ) ), 0.001 );
	irradiance += inShade;
#else
	irradiance += lightMapIrradiance * playerShadow;
#endif`);
  // The reflections were captured in one place. Here they are made as bright as the light that really arrives:
  // baked light divided by the light the captured picture gives to a surface that faces the same way.
  swap('lights_fragment_maps', 'radiance += iblRadiance;', `
#ifdef USE_LIGHTMAP
	vec3 brightness = vec3( 0.2126, 0.7152, 0.0722 );
	iblRadiance *= min( dot( lightMapIrradiance, brightness ) / max( dot( getIBLIrradiance( geometryNormal ), brightness ), 0.05 ), 4.0 ) * playerShadow;
#elif NUM_LIGHT_PROBE_GRIDS > 0
	iblRadiance *= min( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * ${(1 / LIGHT.reflectionBounce).toFixed(4)}, 1.6 );
#endif
#ifdef SURFACE
	// The floor shows what really stands on it, as bright as it is.
	if ( mirrorHere > 0.0 ) iblRadiance = mix( iblRadiance, mirrored( inverseTransformDirection( geometryNormal, viewMatrix ), material.roughness ) * ${SURFACE.mirrorStrength.toFixed(2)}, mirrorHere );
#endif
	radiance += iblRadiance;`);
}

/** Lets clicks, messages and the other player's news through between two long steps of loading. */
export const breathe = (): Promise<void> => new Promise((r) => setTimeout(r));

/** Blender's bake is irradiance divided by pi, and three.js expects plain irradiance. */
export const LIGHTMAP_SCALE = Math.PI;

export interface KeyLight {
  /** Unit vector towards the light. */
  dir: THREE.Vector3;
  colour: THREE.Color;
}

const to = new THREE.Vector3();

/**
 * Light that reaches a point straight from the lamps, as one lamp in the average direction. The same lamps
 * lit the bake, so players and guns are lit from the side the walls suggest, and get darker in the shade.
 */
export function lampLight(x: number, y: number, z: number, out: KeyLight): KeyLight {
  out.dir.set(0, 0, 0);
  out.colour.setRGB(0, 0, 0);
  let total = 0;
  for (const l of LAMPS[here.id]) {
    if (l.sun) {
      const [dx, dy, dz] = l.sun as [number, number, number];
      if (trace(here.solids, [x, y, z], [dx, dy, dz], LIGHT.sunReachM)) continue;
      total += l.watts;
      out.dir.addScaledVector(to.set(dx, dy, dz), l.watts);
      out.colour.r += l.watts * l.colour[0]!;
      out.colour.g += l.watts * l.colour[1]!;
      out.colour.b += l.watts * l.colour[2]!;
      continue;
    }
    const [lx, ly, lz] = l.at as [number, number, number];
    if (l.beam) {
      const [dx, dy, dz] = l.beam as [number, number, number];
      // Back along the light to the height of the pane.
      const far = (ly - y) / -dy;
      if (far <= 0 || Math.abs(x - dx * far - lx) > l.size[0]! / 2 || Math.abs(z - dz * far - lz) > l.size[1]! / 2) continue;
      if (trace(here.solids, [x, y, z], [-dx, -dy, -dz], far - 0.05)) continue;
      total += l.watts;
      out.dir.addScaledVector(to.set(-dx, -dy, -dz), l.watts);
      out.colour.r += l.watts * l.colour[0]!;
      out.colour.g += l.watts * l.colour[1]!;
      out.colour.b += l.watts * l.colour[2]!;
      continue;
    }
    to.set(lx - x, ly - y, lz - z);
    const r2 = to.lengthSq();
    if (r2 > LIGHT.lampRangeM ** 2 || to.y <= 0.05) continue;
    const r = Math.sqrt(r2);
    if (trace(here.solids, [x, y, z], [to.x / r, to.y / r, to.z / r], r)) continue;
    // Large lamps do not get infinitely bright up close.
    const area = l.size[0]! * l.size[1]!;
    const e = (l.watts * (to.y / r)) / (Math.PI * r2 + area);
    total += e;
    out.dir.addScaledVector(to, e / r);
    out.colour.r += e * l.colour[0]!;
    out.colour.g += e * l.colour[1]!;
    out.colour.b += e * l.colour[2]!;
  }
  if (total > 0) {
    // Lamps on opposite sides cancel: what stays is the part that clearly comes from one side.
    const share = out.dir.length() / total;
    out.colour.multiplyScalar(0.35 + 0.65 * share);
    out.dir.normalize();
  } else out.dir.set(0, 1, 0);
  return out;
}

export const newKeyLight = (): KeyLight => ({ dir: new THREE.Vector3(0, 1, 0), colour: new THREE.Color(0, 0, 0) });

/** Moves a key light smoothly, so walking under a lamp never makes the gun flicker. */
export function easeKeyLight(light: KeyLight, target: KeyLight, seconds: number): void {
  const k = 1 - Math.exp(-seconds / LIGHT.adaptSeconds);
  light.dir.lerp(target.dir, k).normalize();
  light.colour.lerp(target.colour, k);
}

/** Samples about LIGHT.probeM apart, all over the map. On a large map they are further apart, because each one takes time. */
function gridOver({ bounds: [west, north, east, south], height: top }: GameMap): LightProbeGridWebGL {
  const height = Math.min(top, LIGHT.probeTopM);
  const apart = Math.max(LIGHT.probeM, Math.sqrt(((east - west) * (south - north) * LIGHT.probeLayers) / LIGHT.probesMost));
  const count = (metres: number): number => Math.max(2, Math.round(metres / apart));
  const grid = new LightProbeGridWebGL(east - west, height, south - north, count(east - west), LIGHT.probeLayers, count(south - north));
  grid.position.set((west + east) / 2, height / 2, (north + south) / 2);
  // Phones cannot smooth between dots of the most exact kind of picture. The next one is good enough and smaller.
  const own = grid as unknown as { _ensureTextures(): void; _renderTarget: THREE.WebGLRenderTarget | null };
  const make = own._ensureTextures;
  own._ensureTextures = function ensure(): void {
    const had = this._renderTarget;
    make.call(this);
    if (this._renderTarget && this._renderTarget !== had) this._renderTarget.texture.type = THREE.HalfFloatType;
  };
  return grid;
}

/** Light that bounced off walls and floor, sampled all over the map. Lamps are hidden while it is captured: the key light stands for them. */
export async function captureProbes(gl: THREE.WebGLRenderer, scene: THREE.Scene, map: GameMap, lampMeshes: readonly THREE.Object3D[]): Promise<LightProbeGridWebGL> {
  const grid = gridOver(map);
  scene.add(grid);
  grid.updateMatrixWorld(true);
  // In portions, so that a click or a message never waits for all of them.
  const { x: nx, y: ny, z: nz } = grid.resolution;
  const [all, portion] = [nx * ny * nz, 54];
  for (let start = 0; start < all; start += portion) {
    for (const m of lampMeshes) m.visible = false;
    grid.bake(gl, scene, { cubemapSize: 8, near: 0.03, far: 40, start, count: Math.min(portion, all - start) });
    for (const m of lampMeshes) m.visible = true;
    await breathe();
  }
  return grid;
}

/** A second scene can use the same samples. */
export function shareProbes(grid: LightProbeGridWebGL, map: GameMap): LightProbeGridWebGL {
  const copy = gridOver(map);
  copy.texture = grid.texture;
  copy.boundingBox.copy(grid.boundingBox);
  return copy;
}

/** What polished surfaces reflect: the finished map, seen from one place. */
export function captureReflections(gl: THREE.WebGLRenderer, scene: THREE.Scene, [x, y, z]: Vec3): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(gl);
  const target = pmrem.fromScene(scene, 0, 0.05, 60, { position: new THREE.Vector3(x, y, z), size: 256 });
  pmrem.dispose();
  return target.texture;
}
