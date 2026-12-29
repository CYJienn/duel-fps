import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { download } from '../net/download.ts';
import type { LightPicture } from './exrWorker.ts';

export interface Assets {
  map: GLTF;
  /** Baked light: one picture for walls and floors, one for trims and props. */
  light: { map: THREE.Texture; props: THREE.Texture };
  soldier: GLTF;
  rifle: GLTF;
  pistol: GLTF;
  /** The knife and the red dot sight. */
  gear: GLTF;
}

/** Names and sizes in MB. The sizes only make the progress bar move evenly before every file has started. */
export const FILES = {
  map: ['map.glb', 10], soldier: ['soldier.glb', 3], rifle: ['rifle.glb', 3.8], pistol: ['pistol.glb', 1.6], gear: ['gear.glb', 1], propsLight: ['props-light.exr', 2.4], mapLight: ['map-light.exr', 1.7],
} as const;

function unpack(file: ArrayBuffer): Promise<LightPicture> {
  const worker = new Worker(new URL('./exrWorker.ts', import.meta.url), { type: 'module' });
  return new Promise<LightPicture>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<LightPicture | { error: string }>) => ('error' in data ? fail(new Error(data.error)) : done(data));
    worker.onerror = (e) => fail(new Error(`Cannot unpack the light: ${e.message}`));
    worker.postMessage(file, [file]);
  }).finally(() => worker.terminate());
}

/** onProgress gets a share from 0 to 1. */
export async function loadAssets(gl: THREE.WebGLRenderer, onProgress: (share: number) => void): Promise<Assets> {
  const ktx = new KTX2Loader().detectSupport(gl);
  const gltf = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  const state = Object.fromEntries(Object.entries(FILES).map(([k, [, mb]]) => [k, { now: 0, total: mb * 1e6 }]));
  const get = (name: keyof typeof FILES): Promise<Blob> => download(`/assets/${FILES[name][0]}`, (now, total) => {
    state[name] = { now, total };
    const all = Object.values(state);
    onProgress(all.reduce((sum, f) => sum + f.now, 0) / all.reduce((sum, f) => sum + f.total, 0));
  });
  const model = async (name: 'map' | 'soldier' | 'rifle' | 'pistol' | 'gear'): Promise<GLTF> => {
    const url = URL.createObjectURL(await get(name));
    const g = await gltf.loadAsync(url);
    URL.revokeObjectURL(url);
    return g;
  };
  const lightmap = async (name: 'mapLight' | 'propsLight'): Promise<THREE.Texture> => {
    const p = await unpack(await (await get(name)).arrayBuffer());
    const t = new THREE.DataTexture(p.data, p.width, p.height, p.format, THREE.HalfFloatType);
    t.colorSpace = p.colorSpace as THREE.ColorSpace;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    t.channel = 1;
    // EXR rows start at the bottom, glTF counts from the top.
    t.repeat.set(1, -1);
    t.offset.set(0, 1);
    t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  try {
    // The biggest file first, so that nothing long is left at the end.
    const [map, soldier, rifle, pistol, gear, propsLight, mapLight] = await Promise.all([
      model('map'), model('soldier'), model('rifle'), model('pistol'), model('gear'), lightmap('propsLight'), lightmap('mapLight'),
    ]);
    return { map, light: { map: mapLight, props: propsLight }, soldier, rifle, pistol, gear };
  } finally {
    ktx.dispose();
  }
}
