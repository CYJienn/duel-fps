import * as THREE from 'three';
import type { GameMap, Zone, ZoneName } from '../../shared/map.ts';
import { navOf } from '../../shared/nav.ts';

/** Dots of a picture for each metre of floor. */
const DOTS = 96;
const LINE_M = 0.14;
/** How much brighter than bare concrete the paint is. Closed zones are painted over in dark red. */
const OPEN = new THREE.Color(2.5, 1.75, 0.35);
const CLOSED = new THREE.Color(1.15, 0.22, 0.16);

/** Border and letter of one zone. White is paint; the worn places are missing. */
function picture({ name, at: [west, north, east, south] }: Zone): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.round((east - west) * DOTS), Math.round((south - north) * DOTS)];
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = g.fillStyle = '#fff';
  const line = LINE_M * DOTS;
  g.lineWidth = line;
  g.strokeRect(line, line, c.width - 2 * line, c.height - 2 * line);
  const size = Math.min(c.width, c.height) * 0.55;
  g.font = `900 ${size}px "Arial Narrow", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, c.width / 2, c.height / 2 + size * 0.05);
  // The bridges of a stencil.
  g.fillStyle = '#000';
  g.fillRect(c.width / 2 - line * 0.3, c.height / 2 - size, line * 0.6, size * 2);
  // Boots and pallets have rubbed some of it off.
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < (c.width * c.height) / 900; i++) {
    const r = Math.random() ** 3 * 16 + 1;
    g.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.5})`;
    g.beginPath();
    g.ellipse(Math.random() * c.width, Math.random() * c.height, r * (0.5 + Math.random() * 2), r * 0.6, Math.random() * 3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/**
 * The plant zones, painted on the floor. The paint multiplies the light that already lies on the concrete,
 * so it gets the same baked lamps and shadows without a light picture of its own.
 */
export class Marking {
  readonly group = new THREE.Group();
  private readonly paints = new Map<ZoneName, THREE.ShaderMaterial>();
  private closed: ZoneName | null = null;

  paint(map: GameMap): void {
    for (const o of this.group.children as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[]) {
      o.geometry.dispose();
      (o.material.uniforms.mask!.value as THREE.Texture).dispose();
      o.material.dispose();
    }
    this.group.clear();
    this.paints.clear();
    this.closed = null;
    const nav = navOf(map);
    for (const zone of map.zones) {
      const [west, north, east, south] = zone.at;
      const [x, z] = [(west + east) / 2, (north + south) / 2];
      const material = new THREE.ShaderMaterial({
        uniforms: { mask: { value: picture(zone) }, colour: { value: OPEN.clone() } },
        vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: 'uniform sampler2D mask; uniform vec3 colour; varying vec2 at; void main() { gl_FragColor = vec4( mix( vec3( 1.0 ), colour, texture2D( mask, at ).r * 0.85 ), 1.0 ); }',
        blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(east - west, south - north), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, (nav.groundAt(west + 0.6, north + 0.6) ?? 0) + 0.004, z);
      this.group.add(mesh);
      this.paints.set(zone.name, material);
    }
  }

  /** closed: the zone where the bomb cannot be planted in this round. */
  show(closed: ZoneName | null): void {
    if (closed === this.closed) return;
    this.closed = closed;
    for (const [name, m] of this.paints) (m.uniforms.colour!.value as THREE.Color).copy(name === closed ? CLOSED : OPEN);
  }
}
