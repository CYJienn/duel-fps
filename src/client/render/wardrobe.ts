import * as THREE from 'three';
import { TEAM, type Team } from '../../shared/config.ts';
import { SKINS, type Look } from '../../shared/look.ts';

/** The colour of each team, on armbands, helmets, names and the small map. */
export const TEAM_COLOURS = ['#35c4cf', '#ff9a3d'] as const satisfies readonly string[] & { length: typeof TEAM.names.length };

/**
 * Average colour of the faces in the pictures of the bodies, as linear light. A chosen skin is the picture
 * divided by this and multiplied by the tone, so pores, lips and shade stay where they are.
 */
const FACES: Readonly<Record<string, readonly [number, number, number]>> = {
  'soldier-head': [0.41, 0.153, 0.071], 'woman-head': [0.41, 0.153, 0.071],
};
/** How much of the team's colour each part takes: a little on the clothes, much on the helmet. The pattern stays. */
const DYE: Readonly<Record<string, number>> = { body: 0.16, equipment: 0.42, helmet: 0.7 };

type Standard = THREE.MeshStandardMaterial;

/** Everybody wears the same few materials, so ten people cost no more pictures than one. */
export class Wardrobe {
  private readonly made = new Map<string, THREE.Material>();
  /** Which of the files' materials each of ours was made from. */
  private readonly origin = new Map<THREE.Material, Standard>();

  /** now: what the part wears at the moment. */
  material(now: THREE.Material, team: Team | null, look: Look): THREE.Material {
    const from = this.origin.get(now) ?? (now as Standard);
    const face = FACES[from.name];
    const key = face ? `${from.uuid} skin ${look.skin}` : `${from.uuid} team ${team}`;
    let m = this.made.get(key);
    if (!m) {
      const made = from.clone();
      if (face) paintSkin(made, face, SKINS[look.skin]!);
      else if (team !== null) paintTeam(made, team, from.name);
      this.made.set(key, (m = made));
      this.origin.set(made, from);
    }
    return m;
  }
}

/** Only what has the colour of skin takes the tone: hair, eyes, straps and collars stay as they are. */
function paintSkin(m: Standard, face: readonly [number, number, number], tone: string): void {
  const to = new THREE.Color(tone);
  // Very light and very dark tones are pulled in a little: a real face is never plain white or black.
  const ratio = new THREE.Vector3(to.r / face[0], to.g / face[1], to.b / face[2]);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.skinRatio = { value: ratio };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 skinRatio;').replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 c = diffuseColor.rgb;
        float light = max( max( c.r, c.g ), c.b );
        float warm = ( c.r - c.b ) / max( light, 0.001 );
        float isSkin = smoothstep( 0.28, 0.5, warm ) * smoothstep( 0.03, 0.09, light );
        // The lower left corner of the picture holds the eyes and the inside of the mouth.
        isSkin *= 1.0 - max( step( 0.72, vMapUv.y ), step( 0.59, vMapUv.y ) * step( vMapUv.x, 0.17 ) );
        vec3 tone = min( c * skinRatio, vec3( 0.9 ) );
        // Short dark hair above the forehead, the temples and the neck. The ears stay free.
        vec2 at = vec2( abs( vMapUv.x - 0.5 ), vMapUv.y );
        float line = at.x < 0.155 ? 0.148 : at.x < 0.2 ? mix( 0.148, 0.31, ( at.x - 0.155 ) / 0.045 ) : mix( 0.33, 0.415, ( at.x - 0.2 ) / 0.3 );
        float hair = 1.0 - smoothstep( line - 0.02, line + 0.012, at.y );
        hair *= smoothstep( 0.85, 1.15, length( ( at - vec2( 0.252, 0.345 ) ) / vec2( 0.05, 0.062 ) ) );
        tone = mix( tone, vec3( 0.03, 0.022, 0.017 ) * ( 0.35 + 5.0 * light ), 0.86 * hair );
        // The lids shade the eyes, which the picture does not show.
        float eye = step( 0.83, vMapUv.y ) * step( 0.18, vMapUv.x );
        diffuseColor.rgb = mix( c * ( 1.0 - 0.45 * eye ), tone, max( isSkin, hair ) );
      }`);
  };
  m.customProgramCacheKey = () => 'skin';
}

/** The team shows on two bands round the upper arms, on the helmet, and a little on everything else. */
function paintTeam(m: Standard, team: Team, part: string): void {
  const kind = Object.keys(DYE).find((k) => part.endsWith(k));
  if (!kind) return;
  const colour = new THREE.Color(TEAM_COLOURS[team]);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { teamColour: { value: colour }, teamShare: { value: DYE[kind] } });
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 teamColour;\nuniform float teamShare;').replace('#include <map_fragment>', `#include <map_fragment>
      {
        float light = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        float share = teamShare;
        vec3 dyed = teamColour * light / dot( teamColour, vec3( 0.2126, 0.7152, 0.0722 ) );
        ${kind === 'helmet' ? 'dyed *= 1.7;' : ''}
        ${kind === 'body' ? `float band = step( 0.585, vMapUv.y ) * step( vMapUv.y, 0.645 ) * max( step( vMapUv.x, 0.29 ), step( 0.72, vMapUv.x ) );
        dyed = mix( dyed, teamColour * ( 0.3 + 2.2 * light ), band );
        share = mix( share, 0.95, band );` : ''}
        diffuseColor.rgb = mix( diffuseColor.rgb, min( dyed, vec3( 0.9 ) ), share );
      }`);
  };
  m.customProgramCacheKey = () => `team ${kind}`;
}
