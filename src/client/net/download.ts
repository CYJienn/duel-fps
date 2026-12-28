/** The big files wait for each other here, so that a click, the room and the match never wait behind them. */
const AT_ONCE = 2;
/** Pauses before trying again. Right after an update, a server far away may not have a new file yet. */
const AGAIN_MS = [600, 1500];

let running = 0;
const queue: (() => void)[] = [];

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    queue.shift()?.();
  }
}

async function once(url: string, onBytes: (now: number, total: number) => void): Promise<Blob> {
  const r = await fetch(url, { priority: 'low' });
  // The website answers unknown addresses with its start page, so the type matters as well.
  if (!r.ok || !r.body || r.headers.get('content-type')?.includes('text/html')) {
    void r.body?.cancel();
    throw new Error(`Cannot load ${url} (${r.status})`);
  }
  const total = Number(r.headers.get('content-length') ?? 0);
  const pieces: BlobPart[] = [];
  let now = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    pieces.push(value);
    now += value.length;
    onBytes(now, Math.max(total, now));
  }
  return new Blob(pieces);
}

/** Downloads one file when it is its turn, and reports every piece that arrives. */
export const download = (url: string, onBytes: (now: number, total: number) => void = () => undefined): Promise<Blob> => turn(async () => {
  for (let i = 0; ; i++) {
    try {
      return await once(url, onBytes);
    } catch (e) {
      if (i >= AGAIN_MS.length) throw e;
      await new Promise((r) => setTimeout(r, AGAIN_MS[i]));
    }
  }
});
