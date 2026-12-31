// Writes public/licences.txt: everything that the licences of other people's work ask us to hand to players.
// The list comes from CREDITS.md, so change it there. Usage: node tools/licences.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = (f) => readFileSync(f, 'utf8').replace(/\r/g, '');
const line = '-'.repeat(78);
const block = (title, ...parts) => [line, title, line, '', ...parts.flatMap((p) => [p.trim(), ''])].join('\n');

/** The rows of the table behind this heading, without markup, by column name. */
function table(md, heading) {
  const rows = md.slice(md.indexOf(`\n${heading}\n`)).split('\n').filter((l, i, all) => l.startsWith('|') && all.slice(0, i).filter((x) => x.startsWith('#')).length <= 1);
  const cells = (l) => l.split('|').slice(1, -1).map((c) => c.trim());
  const names = cells(rows[0]);
  return rows.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [names[i], c])));
}
const plain = (t) => t.replace(/, `assets-src[^`]*`/g, '').replace(/, text in `assets-src[^`]*`/g, '').replace(/`/g, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)');
const entry = (r) => [`${plain(r.What)}`, `  By: ${plain(r.Author)}`, `  Source: ${plain(r.Source)}`, `  Licence: ${plain(r.Licence)}`, `  Used for: ${plain(r['Used for'])}`].join('\n');

/** The part of a source file between two marks, without the comment signs. */
const comment = (file, from, to) => {
  const all = read(file);
  const start = all.indexOf(from);
  return all.slice(start, all.indexOf(to, start) + to.length).replace(/^(\/\/ ?)+/gm, '').replace(/^\s*\*\/$/gm, '');
};

export function licences() {
  const md = read('CREDITS.md');
  const three = 'node_modules/three/';
  const mit = read(`${three}LICENSE`).trim().split('\n').slice(4).join('\n');
  const exr = `${three}examples/jsm/loaders/EXRLoader.js`;
  const software = md.slice(md.indexOf('## Software shipped to players')).split('\n').filter((l) => l.startsWith('- ')).map((l) => `* ${plain(l.slice(2))}`).join('\n');
  return [
    'DUEL: LICENCES',
    '',
    "(c) 2026 the maker of Duel. You may read, clone and fork the code on GitHub, and put your",
    'own copy of the game online for free, with these credits. Every other use of the game\'s',
    'own code, maps and artwork needs permission. The parts below were made by other people',
    'and keep their own licences. Their makers do not endorse this game.',
    '',
    block('MODELS, TEXTURES AND MOVEMENT',
      `${md.match(/\*\*Changes to the two guns:\*\*(.*)/)[0].replace(/\*\*/g, '').replace(/ \(`tools[^)]*\)/, '')}`,
      'All other pictures and models were reduced in size and recoloured to fit the maps.',
      ...table(md, '## Assets').map(entry)),
    block('SOUNDS', 'Short pieces of these recordings were cut out, filtered, layered, made louder or quieter and changed in pitch.', ...table(md, '### Sounds').map(entry),
      'Creative Commons Attribution 4.0 (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/\nCreative Commons Attribution 3.0 (CC BY 3.0): https://creativecommons.org/licenses/by/3.0/\nCC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/\nThe works are offered as they are, without any warranty.'),
    block('SOFTWARE', software),
    block('MIT LICENSE', [
      'Copyright (c) 2010-2026 three.js authors (three.js)', 'Copyright (c) 2020 Microsoft (Microsoft Rocketbox avatars)', 'Copyright (c) 2020 Don McCurdy (KTX-Parse, zstddec)',
      'Copyright (c) 2016-2026 Arseny Kapoulkine (meshoptimizer)', 'Copyright (c) Arjun Barrett (fflate)'].join('\n'), mit),
    block('ZLIB LICENSE (postprocessing)', read('node_modules/postprocessing/LICENSE.md')),
    block('BSD LICENSE (Zstandard, inside zstddec)', read('tools/licences/bsd-3-zstandard.txt')),
    block('BSD LICENSE (TinyEXR, inside the EXR loader of three.js)', comment(exr, 'Copyright (c) 2014 - 2017, Syoyo Fujita', 'POSSIBILITY OF SUCH DAMAGE.')),
    block('BSD LICENSE (OpenEXR, inside the EXR loader of three.js)', comment(exr, 'Copyright (c) 2002, Industrial Light', 'SUCH DAMAGE.')),
    block('NOTICE (Basis Universal transcoder)', read('tools/licences/basis-universal-notice.txt')),
    block('APACHE LICENSE 2.0', read('tools/licences/apache-2.0.txt')),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const text = licences();
  writeFileSync('public/licences.txt', text);
  console.log(`public/licences.txt: ${(text.length / 1024).toFixed(1)} KB`);
}
