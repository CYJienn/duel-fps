import * as THREE from 'three';

/** Inside radius of the red dot sight, from tools/bake/build_gear.py. */
export const GLASS_RADIUS = 0.0174;

/**
 * The glass of the red dot sight. A real one shows its dot on the line of the shot, wherever the eye is. That line is the
 * middle of the picture here, so the dot is drawn there and never moves with the gun: only the ring around it does.
 */
export function sightGlass(dot: boolean): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { radius: { value: GLASS_RADIUS }, size: { value: dot ? 0.0042 : 0 } },
    vertexShader: /* glsl */ `
      varying vec3 seen;
      varying vec2 local;
      void main() {
        local = position.xy;
        vec4 at = modelViewMatrix * vec4(position, 1.0);
        seen = at.xyz;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform float radius;
      uniform float size;
      varying vec3 seen;
      varying vec2 local;
      void main() {
        float rim = clamp(length(local) / radius, 0.0, 1.0);
        // A thin coating: clear in the middle, a little blue and darker at the edge.
        float cover = 0.05 + 0.30 * smoothstep(0.80, 1.0, rim);
        vec3 light = vec3(0.004, 0.007, 0.012) * (0.4 + rim);
        if (size > 0.0) {
          float off = length(seen.xy / -seen.z);
          float edge = max(fwidth(off), 1e-5);
          float dot_ = 1.0 - smoothstep(size - edge, size + edge, off);
          // Less than no green and blue: the tone curve would make a strong red pink.
          light = mix(light, vec3(1.5, -0.11, -0.10), dot_) + vec3(0.22, -0.012, -0.012) * (1.0 - dot_) * exp(-off * off / (size * size * 5.0));
          cover = max(cover, dot_);
        }
        gl_FragColor = vec4(light, cover);
      }`,
  });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(GLASS_RADIUS, 40), material);
  glass.name = 'glass';
  return glass;
}
