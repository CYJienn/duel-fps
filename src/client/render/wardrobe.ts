import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { LIGHT, TEAM, type Team } from '../../shared/config.ts';
import { BANDS, EYE_COLOURS, GUN_COLOURS, HAIR_COLOURS, HAIRS, SHIRTS, SHOES, SKINS, type BodyKind, type Look, type Paint } from '../../shared/look.ts';

/** The colour of each team, on armbands, helmets, names and the small map. */
export const TEAM_COLOURS = ['#35c4cf', '#ff9a3d'] as const satisfies readonly string[] & { length: typeof TEAM.names.length };

/**
 * Average colour of the faces in the pictures of the bodies, as linear light. A chosen skin is the picture
 * divided by this and multiplied by the tone, so pores, lips and shade stay where they are.
 */
const FACES: Readonly<Record<string, readonly [number, number, number]>> = {
  'soldier-head': [0.41, 0.153, 0.071], 'woman-head': [0.56, 0.255, 0.1],
};
/** How much of the team's colour each part takes: a little on the clothes, much on the helmet. The pattern stays. */
const DYE: Readonly<Record<string, number>> = { body: 0.16, equipment: 0.42, helmet: 0.7 };
/** How bright the pictures of the uniform and of the guns are on average, as linear light. */
const GREY = { cloth: 0.062, gun: 0.032 } as const;

/** The hair was made on the man's head. The skull of the woman is his, a little smaller: SKULL in tools/bake/build_woman.py. */
const HAIR_FIT: Readonly<Record<BodyKind, number>> = { male: 1, female: 0.935 };

type Standard = THREE.MeshStandardMaterial;
interface Style {
  geometry: THREE.BufferGeometry;
  position: THREE.Vector3;
  scale: THREE.Vector3;
  material: Standard;
}

/** Everybody wears the same few materials, so ten people cost no more pictures than one. */
export class Wardrobe {
  private readonly made = new Map<string, THREE.Material>();
  /** Which of the files' materials each of ours was made from. */
  private readonly origin = new Map<THREE.Material, Standard>();
  private readonly styles = new Map<string, Style>();
  private eyes: Readonly<Record<BodyKind, THREE.Vector3>> | null = null;

  /** eyes: the point between them on each body, before anybody has moved. */
  setHair(hair: GLTF, eyes: Readonly<Record<BodyKind, THREE.Vector3>>): void {
    this.eyes = eyes;
    hair.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      this.styles.set(o.name, { geometry: o.geometry, position: o.position.clone(), scale: o.scale.clone(), material: o.material as Standard });
    });
  }

  /** Puts the chosen hair on this mesh, which hangs on the head. Under a helmet only the ends of long hair are left. */
  comb(mesh: THREE.Mesh, look: Look, helmet: boolean): void {
    const style = this.styles.get(`hair-male-${HAIRS[look.hair]}${helmet ? '-low' : ''}`);
    mesh.visible = style !== undefined;
    if (!style) return;
    mesh.geometry = style.geometry;
    const fit = HAIR_FIT[look.body];
    mesh.position.copy(style.position).sub(this.eyes!.male).multiplyScalar(fit).add(this.eyes![look.body]);
    mesh.scale.copy(style.scale).multiplyScalar(fit);
    mesh.material = this.get(`${style.material.name} ${look.hairColour}`, style.material, (m) => paintHair(m, HAIR_COLOURS[look.hairColour]![1]!));
  }

  /** now: what the part wears at the moment. Works for the body and for guns. */
  material(now: THREE.Material, team: Team | null, look: Look): THREE.Material {
    const from = this.origin.get(now) ?? (now as Standard);
    const face = FACES[from.name];
    const kind = Object.keys(DYE).find((k) => from.name.endsWith(k));
    if (face) return this.get(`${from.uuid} ${look.skin} ${look.hair} ${look.hairColour} ${look.eyeColour}`, from, (m) => paintSkin(m, face, look, from.name.startsWith('woman')));
    if (kind === 'body') return this.get(`${from.uuid} ${team} ${look.shirt} ${look.shoes} ${look.bands}`, from, (m) => paintCloth(m, team, look));
    if (kind) return team === null ? from : this.get(`${from.uuid} ${team}`, from, (m) => paintTeam(m, team, kind));
    if (GUNS.has(from.name)) return this.get(`${from.uuid} ${look.gun}`, from, (m) => paintGun(m, GUN_COLOURS[look.gun]!));
    return from;
  }

  private get(key: string, from: Standard, paint: (m: Standard) => void): THREE.Material {
    let m = this.made.get(key);
    if (!m) {
      const made = from.clone();
      paint(made);
      this.made.set(key, (m = made));
      this.origin.set(made, from);
    }
    return m;
  }
}

/** The materials of the guns that can be painted. Knife and sight stay as they are. */
const GUNS: ReadonlySet<string> = new Set(['rifle', 'pistol', 'pistol-2', 'arms']);

/** Light passes through skin and hair a little, so the shade does not begin at a sharp line. The shine on them stays as it is. */
const SHINE = 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;';
const soften = (fragment: string): string => fragment.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
  .replace(SHINE, `${SHINE}\n\tirradiance = saturate( ( dot( geometryNormal, directLight.direction ) + 0.4 ) / 1.4 ) * directLight.color;`));

/**
 * Walls are full of detail, and a grey uniform would get lost in front of them. So the outline of every body catches a little more
 * light than it really would, and more of it the further away somebody is. Everybody gets the same, on every quality.
 */
const EDGE = `
	float outline = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 2.5 );
	outgoingLight += vec3( 0.92, 0.97, 1.0 ) * outline * ${LIGHT.outline.toFixed(3)} * smoothstep( 2.0, 12.0, length( vViewPosition ) );`;

/** Adds uniforms and some lines right after the picture of the surface has been read. */
function edit(m: Standard, name: string, uniforms: Record<string, THREE.IUniform>, declare: string, code: string, vertex?: readonly [string, string], soft = false): void {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${declare}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{ float light = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );\n${code}\n}`)
      .replace('#include <opaque_fragment>', `${EDGE}\n#include <opaque_fragment>`);
    if (soft) shader.fragmentShader = soften(shader.fragmentShader);
    if (vertex) shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${vertex[0]}`).replace('#include <uv_vertex>', `#include <uv_vertex>\n${vertex[1]}`);
  };
  m.customProgramCacheKey = () => name;
}
/** A chosen colour, and how much of it is used: nothing for "as it is in the file". */
const paint = ([, hex]: Paint): THREE.Vector4 => {
  const c = new THREE.Color(hex ?? '#000000');
  return new THREE.Vector4(c.r, c.g, c.b, hex ? 1 : 0);
};

/** Only what has the colour of skin takes the tone: eyes, straps and collars stay as they are. */
function paintSkin(m: Standard, face: readonly [number, number, number], look: Look, woman: boolean): void {
  const to = new THREE.Color(SKINS[look.skin]!);
  const style = HAIRS[look.hair]!;
  // A shaved head keeps a shadow of its hair. Under longer hair the scalp is dark, so that no gap shows.
  const share = style === 'shaved' ? 0.12 : style === 'mohawk' ? 0.16 : 0.88;
  const painted = style === 'shaved' || style === 'buzz' || style === 'mohawk';
  const hair = new THREE.Color(HAIR_COLOURS[look.hairColour]![1]!).multiplyScalar(painted ? 1 : 0.6);
  edit(m, woman ? 'skin of a woman' : 'skin of a man', {
    skinTone: { value: to }, skinRatio: { value: new THREE.Vector3(to.r / face[0], to.g / face[1], to.b / face[2]) },
    hairPaint: { value: new THREE.Vector4(hair.r, hair.g, hair.b, share) },
    eyePaint: { value: paint(EYE_COLOURS[look.eyeColour]!) },
    // Under real hair the paint must not reach its edge.
    hairUnder: { value: painted ? 0 : 0.035 },
  }, 'uniform vec3 skinTone;\nuniform vec3 skinRatio;\nuniform vec4 hairPaint;\nuniform vec4 eyePaint;\nuniform float hairUnder;', `
        vec3 c = diffuseColor.rgb;
        light = max( max( c.r, c.g ), c.b );
        float warm = ( c.r - c.b ) / max( light, 0.001 );
        float isSkin = smoothstep( 0.28, 0.5, warm ) * smoothstep( 0.03, 0.09, light );
        // The lower left corner of the picture holds the eyes and the inside of the mouth.
        float inside = max( ${woman ? 'step( 0.85, vMapUv.y ) * step( vMapUv.x, 0.33 )' : 'step( 0.72, vMapUv.y )'}, step( 0.59, vMapUv.y ) * step( vMapUv.x, ${woman ? '0.21' : '0.17'} ) );
        isSkin *= 1.0 - inside;
        // Very light and very dark tones are pulled in a little: a real face is never plain white or black.
        ${woman ? WOMAN_HAIR : MAN_HAIR}
        // The ring of the eye takes the colour. Its black middle and the reflections in it stay.
        float iris = 1.0 - smoothstep( 0.0150, 0.0178, distance( vMapUv, vec2( 0.2633, 0.9322 ) ) );
        c = mix( c, eyePaint.rgb * min( light * 9.0, 1.5 ), iris * ( 1.0 - smoothstep( 0.35, 0.6, light ) ) );
        // The lids shade the eyes, which the picture does not show.
        float eye = step( 0.83, vMapUv.y ) * step( 0.18, vMapUv.x ) * step( vMapUv.x, 0.36 );
        diffuseColor.rgb = mix( c * ( 1.0 - ( 0.45 - 0.25 * iris ) * eye ), tone, max( isSkin, hair ) );`, undefined, true);
}

const MAN_HAIR = `
        // The beard in the picture is meant for darker skin. On light skin its shadow would look like dirt.
        float beard = smoothstep( 0.29, 0.35, vMapUv.y ) * ( 1.0 - smoothstep( 0.56, 0.62, vMapUv.y ) );
        vec3 tone = min( c * skinRatio * mix( 1.0, pow( clamp( light / 0.41, 0.12, 1.0 ), -0.42 ), beard ), vec3( 0.9 ) );
        // Short hair above the forehead, the temples and the neck. The ears stay free.
        vec2 at = vec2( abs( vMapUv.x - 0.5 ), vMapUv.y );
        at.y += hairUnder;
        float line = at.x < 0.155 ? 0.148 : at.x < 0.2 ? mix( 0.148, 0.31, ( at.x - 0.155 ) / 0.045 ) : mix( 0.33, 0.415, ( at.x - 0.2 ) / 0.3 );
        float hair = 1.0 - smoothstep( line - 0.02, line + 0.012, at.y );
        hair *= smoothstep( 0.85, 1.15, length( ( vec2( at.x, vMapUv.y ) - vec2( 0.252, 0.345 ) ) / vec2( 0.05, 0.062 ) ) );
        tone = mix( tone, hairPaint.rgb * ( 0.45 + 4.5 * light ), hairPaint.a * hair );`;
/** Her picture shows long dark hair. Its fine edge at the forehead stays, and below it is a scalp in the colour of the skin. */
const WOMAN_HAIR = `
        vec3 tone = min( c * skinRatio, vec3( 0.9 ) );
        vec2 at = vec2( abs( vMapUv.x - 0.5 ), vMapUv.y );
        float hair = 1.0 - smoothstep( 0.045, 0.15, light );
        // Not the eyes, the nostrils and the mouth, nor the shade in the ears.
        hair *= smoothstep( 0.92, 1.06, length( ( at - vec2( 0.0, 0.30 ) ) / vec2( 0.20, 0.17 ) ) );
        hair *= smoothstep( 0.80, 1.05, length( ( at - vec2( 0.252, 0.350 ) ) / vec2( 0.047, 0.068 ) ) );
        hair *= 1.0 - inside;
        vec3 scalp = mix( skinTone * 0.8, hairPaint.rgb * ( 0.4 + 24.0 * light ), hairPaint.a );
        tone = mix( tone, scalp, hair );`;

const TEAM_CODE = (kind: string): string => `
        light = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        float share = teamShare;
        vec3 dyed = teamColour * light / dot( teamColour, vec3( 0.2126, 0.7152, 0.0722 ) );
        ${kind === 'helmet' ? 'dyed *= 1.7;' : ''}
        ${kind === 'body' ? `float band = step( 0.585, vMapUv.y ) * step( vMapUv.y, 0.645 ) * max( step( vMapUv.x, 0.29 ), step( 0.72, vMapUv.x ) );
        dyed = mix( dyed, teamColour * ( 0.3 + 2.2 * was ), band );
        share = share > 0.0 ? mix( share, 0.95, band ) : 0.0;` : ''}
        diffuseColor.rgb = mix( diffuseColor.rgb, min( dyed, vec3( 0.9 ) ), share );`;
const teamUniforms = (team: Team | null, kind: string) => ({ teamColour: { value: new THREE.Color(TEAM_COLOURS[team ?? 0]) }, teamShare: { value: team === null ? 0 : DYE[kind]! } });

/** The team shows on the helmet, and a little on the vest. */
function paintTeam(m: Standard, team: Team, kind: string): void {
  edit(m, `team ${kind}`, teamUniforms(team, kind), 'uniform vec3 teamColour;\nuniform float teamShare;', TEAM_CODE(kind));
}

/** Shirt, shoes and wristbands in the chosen colours. The bands round the upper arms always show the team. */
function paintCloth(m: Standard, team: Team | null, look: Look): void {
  edit(m, 'cloth', {
    ...teamUniforms(team, 'body'), shirt: { value: paint(SHIRTS[look.shirt]!) }, shoes: { value: paint(SHOES[look.shoes]!) }, wrist: { value: paint(BANDS[look.bands]!) },
  }, 'uniform vec3 teamColour;\nuniform float teamShare;\nuniform vec4 shirt;\nuniform vec4 shoes;\nuniform vec4 wrist;\nvarying vec2 vWear;', `
        float was = light;
        // Folds and pattern stay: the colour is darker and lighter where the grey picture is.
        float fold = clamp( light / ${GREY.cloth.toFixed(3)}, 0.0, 2.2 );
        float isShirt = step( abs( vWear.x - 1.0 ), 0.5 );
        diffuseColor.rgb = mix( diffuseColor.rgb, shirt.rgb * ( 0.35 + 0.65 * fold ), 0.92 * shirt.a * isShirt );
        diffuseColor.rgb = mix( diffuseColor.rgb, shoes.rgb * ( 0.3 + 0.7 * fold ), 0.94 * shoes.a * step( abs( vWear.x - 2.0 ), 0.5 ) );
        // The threads of the cloth, as long as one of them is wider than a dot on screen.
        vec2 threads = vMapUv * 820.0;
        float fine = 1.0 - smoothstep( 0.22, 0.55, max( fwidth( threads.x ), fwidth( threads.y ) ) );
        diffuseColor.rgb *= 1.0 + 0.26 * fine * ( sin( threads.x * 6.2832 ) * sin( threads.y * 6.2832 ) + 0.35 * sin( ( threads.x + threads.y ) * 3.1416 ) );
        // A knitted band over the sleeve, with a darker edge. The cuff of the glove begins behind it.
        float ring = ( vWear.y - 0.715 ) / 0.055;
        float knit = 0.78 + 0.22 * sin( vWear.y * 260.0 );
        vec3 band_ = wrist.rgb * knit * ( 0.75 + 0.25 * fold ) * ( 1.0 - 0.55 * smoothstep( 0.8, 1.0, abs( ring ) ) );
        float isBand = wrist.a * isShirt * step( abs( ring ), 1.0 );
        ${TEAM_CODE('body')}
        diffuseColor.rgb = mix( diffuseColor.rgb, band_, isBand );`,
  ['attribute vec2 wear;\nvarying vec2 vWear;', 'vWear = wear;']);
}

/** Paint on the plastic and the painted metal. Bare steel, like the bolt, keeps most of its own colour. */
function paintGun(m: Standard, colour: Paint): void {
  edit(m, 'gun', { gunPaint: { value: paint(colour) } }, 'uniform vec4 gunPaint;', `
        float steel = 0.0;
        #ifdef USE_METALNESSMAP
          steel = texture2D( metalnessMap, vMetalnessMapUv ).b;
        #endif
        diffuseColor.rgb = mix( diffuseColor.rgb, gunPaint.rgb * clamp( 0.35 + 0.65 * light / ${GREY.gun.toFixed(3)}, 0.2, 1.5 ), gunPaint.a * mix( 0.9, 0.35, smoothstep( 0.4, 0.9, steel ) ) );`);
}

/** How much lighter than the chosen colour a strand can be: BRIGHT in tools/bake/build_hair.py. */
const BRIGHT = 2.6;
function paintHair(m: Standard, hex: string): void {
  // A little less, because the lamps are brighter than the page on which the colour is chosen.
  m.color.set(hex).multiplyScalar(BRIGHT * 0.72);
  // Light strands lie higher than the dark ones between them.
  m.bumpMap = m.map;
  m.bumpScale = 1.4;
  m.onBeforeCompile = (shader) => {
    // Both sides of a strip are lit like the outside of the head.
    shader.fragmentShader = soften(shader.fragmentShader).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // Hair shines much less than plastic, or black hair looks grey under the lamps.
      // Only the light strands do it at all, and nothing between them.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat gloss = 0.55 * sampledDiffuseColor.r;\nmaterial.specularColor *= gloss;\nmaterial.specularColorBlended *= gloss;\nmaterial.specularF90 *= gloss;');
  };
  m.customProgramCacheKey = () => 'hair';
}
