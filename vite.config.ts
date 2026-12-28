import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

// The local server would otherwise record a trace of every WebSocket message (60 a second for each
// player), which slows it to seconds of delay after a few matches. The live site is not affected.
process.env.X_LOCAL_OBSERVABILITY ??= 'false';

export default defineConfig({
  // Local rooms only. Kept in the temp folder because Cloudflare's local database
  // cannot open files when the project folder's path is very long.
  plugins: [cloudflare({ persistState: { path: join(tmpdir(), 'duel-fps-local') } })],
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
