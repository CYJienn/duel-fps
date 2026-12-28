// Adds delay to everything between a browser and the server, including WebSocket messages.
// Chrome's own throttling does not delay WebSocket messages, so tests go through this instead.
//
//   node tools/delay-proxy.mjs --target 5173 --port 5180 --rtt 150 --jitter 10
import net from 'node:net';
import { pathToFileURL } from 'node:url';

/** kbps limits everything the browser receives, all connections together. 0 is no limit. */
export function createDelayProxy({ target, port, rtt = 0, jitter = 0, kbps = 0 }) {
  let frozenUntil = 0;
  let lineFree = 0;
  const sockets = new Set();

  const pipe = (from, to, slow) => {
    // Chunks leave strictly in order, like TCP: a late one holds back everything behind it.
    const waiting = [];
    let timer = null;
    const pump = () => {
      timer = null;
      while (waiting.length > 0) {
        const wait = Math.max(waiting[0].due, frozenUntil) - Date.now();
        if (wait > 0) {
          timer = setTimeout(pump, wait);
          return;
        }
        const { chunk } = waiting.shift();
        if (waiting.length < 2) from.resume();
        if (to.destroyed) continue;
        if (chunk) to.write(chunk);
        else to.end();
      }
    };
    const add = (chunk) => {
      let due = Date.now() + rtt / 2 + Math.random() * jitter;
      if (slow && chunk) {
        // A slow line is shared: each piece leaves when the pieces before it, of any connection, are through.
        due = Math.max(due, lineFree);
        lineFree = due + (chunk.length * 8) / kbps;
        // Two pieces of up to 64 KB for each connection: two downloads then queue about a third of a second at 6 Mbit/s, like a home router.
        if (waiting.length > 0) from.pause();
      }
      waiting.push({ chunk, due });
      if (timer === null) pump();
    };
    from.on('data', add);
    from.on('end', () => add(null));
    from.on('error', () => to.destroy());
    from.on('close', () => { if (from.errored) to.destroy(); });
  };

  const server = net.createServer((client) => {
    const upstream = net.connect({ port: target, host: 'localhost' });
    for (const s of [client, upstream]) {
      s.setNoDelay(true);
      sockets.add(s);
      s.on('close', () => sockets.delete(s));
    }
    pipe(client, upstream, false);
    pipe(upstream, client, kbps > 0);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({
      port: server.address().port,
      /** Hold back all traffic for this long, then release it at once. */
      freeze: (ms) => { frozenUntil = Date.now() + ms; },
      /** Cut every connection, as when Wi-Fi drops. */
      cut: () => { for (const s of sockets) s.destroy(); },
      close: () => { for (const s of sockets) s.destroy(); server.close(); },
    }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : Number(process.argv[i + 1]);
  };
  const options = { target: arg('target', 5173), port: arg('port', 5180), rtt: arg('rtt', 150), jitter: arg('jitter', 0), kbps: arg('kbps', 0) };
  await createDelayProxy(options);
  console.log(`http://localhost:${options.port} -> ${options.target}, +${options.rtt} ms round trip`);
}
