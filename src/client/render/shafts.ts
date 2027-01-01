import * as THREE from 'three';
import { SURFACE } from '../../shared/config.ts';
import type { GameMap } from '../../shared/map.ts';
import { LAMPS, type Lamp } from './lighting.ts';

/** The sun in the dusty air under a skylight, and single grains of dust in it. Only on maps with a roof. */
export class Shafts {
  readonly root = new THREE.Group();
  private readonly time = { value: 0 };

  show(map: GameMap): void {
    this.clear();
    for (const l of LAMPS[map.id]) if (l.beam) this.root.add(this.air(l), this.dust(l));
  }

  clear(): void {
    for (const o of [...this.root.children] as (THREE.Mesh | THREE.Points)[]) {
      o.removeFromParent();
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }

  tick(seconds: number): void {
    this.time.value = (this.time.value + seconds) % 3600;
  }

  /** Where a beam is, as the shaders need it: the middle and half the size of the pane, and how far it moves for each metre down. */
  private shared({ at, size, beam, colour }: Lamp): Record<string, THREE.IUniform> {
    const [x, y, z] = beam as [number, number, number];
    return {
      pane: { value: new THREE.Vector3(at[0], at[1], at[2]) }, halfSize: { value: new THREE.Vector2(size[0]! / 2, size[1]! / 2) }, lean: { value: new THREE.Vector2(x / -y, z / -y) },
      sun: { value: new THREE.Vector3(-x, -y, -z) }, colour: { value: new THREE.Color(...(colour as [number, number, number])) }, time: this.time,
    };
  }

  private air(l: Lamp): THREE.Mesh {
    const g = new THREE.BoxGeometry(2, 1, 2).translate(0, -0.5, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.shared(l), strength: { value: SURFACE.shaft } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      // The far sides, so that it can also be seen from within. Whatever stands in the light covers them.
      side: THREE.BackSide,
      vertexShader: `
uniform vec3 pane; uniform vec2 halfSize; uniform vec2 lean;
varying vec3 vAt;
void main() {
	float down = - position.y * ( pane.y - 0.012 );
	vAt = vec3( pane.x + position.x * halfSize.x + lean.x * down, pane.y - down, pane.z + position.z * halfSize.y + lean.y * down );
	gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 );
}`,
      fragmentShader: `
uniform vec3 pane; uniform vec2 halfSize; uniform vec2 lean; uniform vec3 sun; uniform vec3 colour; uniform float time; uniform float strength;
varying vec3 vAt;
// In the frame of the beam it is a plain box: -1 to 1 across, and 0 to 1 from the pane to the floor.
vec3 inside( vec3 p ) { float down = pane.y - p.y; return vec3( ( p.x - pane.x - lean.x * down ) / halfSize.x, down / pane.y, ( p.z - pane.z - lean.y * down ) / halfSize.y ); }
float hash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float noise( vec3 p ) {
	vec3 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( hash( i ), hash( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash( i + vec3( 0, 1, 0 ) ), hash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( hash( i + vec3( 0, 0, 1 ) ), hash( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash( i + vec3( 0, 1, 1 ) ), hash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
void main() {
	vec3 a = inside( cameraPosition ), b = inside( vAt ), d = b - a;
	vec3 t0 = ( vec3( - 1.0, 0.0, - 1.0 ) - a ) / d, t1 = ( vec3( 1.0 ) - a ) / d;
	vec3 lo = min( t0, t1 );
	float from = max( max( max( lo.x, lo.y ), lo.z ), 0.0 );
	float way = distance( cameraPosition, vAt ) * ( 1.0 - from );
	float sum = 0.0;
	for ( int i = 0; i < 5; i ++ ) {
		float t = mix( from, 1.0, ( float( i ) + hash( vec3( gl_FragCoord.xy, 1.0 ) ) ) / 5.0 );
		vec3 p = a + d * t, w = mix( cameraPosition, vAt, t );
		vec2 edge = 1.0 - smoothstep( vec2( 0.72 ), vec2( 1.0 ), abs( p.xz ) );
		// The bars of the pane cut the light into strips.
		vec3 bar = ( vec3( p.x ) - vec3( - 0.5, 0.0, 0.5 ) ) / 0.045;
		float cut = 1.0 - 0.7 * dot( exp( - bar * bar ), vec3( 1.0 ) ) * ( 1.0 - 0.7 * p.y );
		sum += edge.x * edge.y * cut * mix( 1.15, 0.55, p.y ) * ( 0.55 + 0.9 * noise( w * 1.3 + vec3( 0.05, - 0.03, 0.04 ) * time ) );
	}
	// Towards the sun dust is much brighter than away from it.
	float towards = max( dot( normalize( vAt - cameraPosition ), sun ), 0.0 );
	gl_FragColor = vec4( colour * strength * ( 1.0 - exp( - way * 0.30 ) ) * sum / 5.0 * ( 0.75 + 1.6 * towards * towards ), 1.0 );
}`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return mesh;
  }

  private dust(l: Lamp): THREE.Points {
    const n = SURFACE.grains;
    const at = new Float32Array(n * 3);
    for (let i = 0; i < at.length; i++) at[i] = Math.random();
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.shared(l) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
uniform vec3 pane; uniform vec2 halfSize; uniform vec2 lean; uniform float time;
varying float vLight;
void main() {
	// Each grain wanders slowly and comes back at the other side.
	vec3 p = fract( position + time * vec3( 0.011, 0.006, 0.009 ) * ( position.zxy - 0.35 ) );
	float down = p.y * pane.y * 0.97;
	vec2 across = ( p.xz * 2.0 - 1.0 ) * 0.9;
	vec3 at = vec3( pane.x + across.x * halfSize.x + lean.x * down, pane.y - down, pane.z + across.y * halfSize.y + lean.y * down );
	vec4 eye = viewMatrix * vec4( at, 1.0 );
	gl_Position = projectionMatrix * eye;
	gl_PointSize = clamp( 7.0 / - eye.z, 1.3, 4.0 );
	vec2 edge = min( p.xz, 1.0 - p.xz );
	vLight = smoothstep( 0.0, 0.1, min( edge.x, edge.y ) ) * ( 0.35 + 0.65 * abs( sin( time * ( 0.5 + position.x ) + position.y * 40.0 ) ) ) * smoothstep( 14.0, 5.0, - eye.z );
}`,
      fragmentShader: `
uniform vec3 colour;
varying float vLight;
void main() {
	float r = length( gl_PointCoord - 0.5 );
	gl_FragColor = vec4( colour * vLight * 1.1 * smoothstep( 0.5, 0.1, r ), 1.0 );
}`,
    });
    const points = new THREE.Points(g, m);
    points.frustumCulled = false;
    points.renderOrder = 6;
    return points;
  }
}
