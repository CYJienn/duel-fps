import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

/** Unpacks a light picture away from the page, which it would otherwise freeze for half a second. */
export interface LightPicture { width: number; height: number; data: Uint16Array<ArrayBuffer>; format: THREE.PixelFormat; colorSpace: string }

const here = self as unknown as { onmessage: ((e: MessageEvent<ArrayBuffer>) => void) | null; postMessage(message: unknown, move?: Transferable[]): void };
const loader = new EXRLoader().setDataType(THREE.HalfFloatType);
here.onmessage = ({ data: file }) => {
  try {
    const { width, height, data, format, colorSpace } = loader.parse(file) as unknown as LightPicture;
    here.postMessage({ width, height, data, format, colorSpace }, [data.buffer]);
  } catch (e) {
    here.postMessage({ error: String(e) });
  }
};
