import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { MapId } from '../../shared/map.ts';
import { download } from '../net/download.ts';
import type { LightPicture } from './exrWorker.ts';

/** What every map needs. */
export interface Assets {
  soldier: GLTF;
  /** She has the same skeleton and no clips of her own. */
  woman: GLTF;
  rifle: GLTF;
  pistol: GLTF;
  /** The knife and the red dot sight. */
  gear: GLTF;
  /** The sniper and the machine gun. */
  arms: GLTF;
  /** All hair styles. */
  hair: GLTF;
}
export interface MapAssets {
  model: GLTF;
  /** Baked light: one picture for walls and floors, one for trims and props. */
  light: { map: THREE.Texture; props: THREE.Texture };
  /** The sky all round, on outdoor maps. */
  sky: THREE.Texture | null;
}

/** Names and sizes in MB. The sizes only make the progress bar move evenly before every file has started. */
export const FILES = { rifle: ['rifle.glb', 3.8], soldier: ['soldier.glb', 4], woman: ['woman.glb', 2], pistol: ['pistol.glb', 1.6], gear: ['gear.glb', 1], arms: ['arms.glb', 1.5], hair: ['hair.glb', 2.6] } as const;
type MapFiles = Record<'model' | 'props' | 'map', readonly [string, number]> & { sky?: readonly [string, number] };
export const MAP_FILES: Readonly<Record<MapId, MapFiles>> = {
  depot: { model: ['maps/depot/map.glb', 11.3], props: ['maps/depot/props-light.exr', 4.4], map: ['maps/depot/map-light.exr', 3.6] },
  harbour: { model: ['maps/harbour/map.glb', 7.6], props: ['maps/harbour/props-light.exr', 3.5], map: ['maps/harbour/map-light.exr', 3.6], sky: ['maps/harbour/sky.jpg', 0.1] },
  oldtown: { model: ['maps/oldtown/map.glb', 11.3], props: ['maps/oldtown/props-light.exr', 4.5], map: ['maps/oldtown/map-light.exr', 3.6], sky: ['maps/oldtown/sky.jpg', 0.06] },
};

type OnShare = (share: number) => void;

function unpack(file: ArrayBuffer): Promise<LightPicture> {
  const worker = new Worker(new URL('./exrWorker.ts', import.meta.url), { type: 'module' });
  return new Promise<LightPicture>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<LightPicture | { error: string }>) => ('error' in data ? fail(new Error(data.error)) : done(data));
    worker.onerror = (e) => fail(new Error(`Cannot unpack the light: ${e.message}`));
    worker.postMessage(file, [file]);
  }).finally(() => worker.terminate());
}

/** Downloads some files and says what share of all their bytes has arrived, from 0 to 1. */
function downloads<K extends string>(files: Readonly<Record<K, readonly [string, number]>>, onProgress: OnShare): (name: K) => Promise<Blob> {
  const state = Object.fromEntries((Object.keys(files) as K[]).map((k) => [k, { now: 0, total: files[k][1] * 1e6 }])) as Record<K, { now: number; total: number }>;
  return (name) => download(`/assets/${files[name][0]}`, (now, total) => {
    state[name] = { now, total };
    const all = Object.values<{ now: number; total: number }>(state);
    onProgress(all.reduce((sum, f) => sum + f.now, 0) / all.reduce((sum, f) => sum + f.total, 0));
  });
}

/** Reads models with the unpacker for this graphics chip, and lets go of it afterwards. */
async function withLoader<T>(gl: THREE.WebGLRenderer, work: (read: (file: Promise<Blob>) => Promise<GLTF>) => Promise<T>): Promise<T> {
  const ktx = new KTX2Loader().detectSupport(gl);
  const gltf = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
  try {
    return await work(async (file) => {
      const url = URL.createObjectURL(await file);
      const g = await gltf.loadAsync(url);
      URL.revokeObjectURL(url);
      return g;
    });
  } finally {
    ktx.dispose();
  }
}

async function lightmap(file: Promise<Blob>): Promise<THREE.Texture> {
  const p = await unpack(await (await file).arrayBuffer());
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
}

async function skyPicture(file: Promise<Blob>): Promise<THREE.Texture> {
  const t = new THREE.Texture(await createImageBitmap(await file, { imageOrientation: 'flipY' }));
  // The picture has been turned over already.
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const loadAssets = (gl: THREE.WebGLRenderer, onProgress: OnShare): Promise<Assets> => withLoader(gl, async (read) => {
  const get = downloads(FILES, onProgress);
  const [rifle, soldier, woman, pistol, gear, arms, hair] = await Promise.all([read(get('rifle')), read(get('soldier')), read(get('woman')), read(get('pistol')), read(get('gear')), read(get('arms')), read(get('hair'))]);
  return { rifle, soldier, woman, pistol, gear, arms, hair };
});

export const loadMap = (gl: THREE.WebGLRenderer, id: MapId, onProgress: OnShare): Promise<MapAssets> => withLoader(gl, async (read) => {
  const files = MAP_FILES[id];
  const get = downloads(files as Required<MapFiles>, onProgress);
  // The biggest file first, so that nothing long is left at the end.
  const [model, props, map, sky] = await Promise.all([read(get('model')), lightmap(get('props')), lightmap(get('map')), files.sky ? skyPicture(get('sky')) : null]);
  return { model, light: { map, props }, sky };
});

/** A picture that is not part of a model, turned the way WebGL wants it. Its numbers stay as they are. */
export async function loadPicture(url: string): Promise<THREE.Texture> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Cannot load ${url} (${r.status})`);
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
