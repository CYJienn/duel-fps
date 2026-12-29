import { ART, CODE, SOUNDS } from './creditsData.ts';
import { h } from './dom.ts';

const MIT = 'MIT licence: Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

const list = (rows: typeof ART): HTMLElement => h('ul', {}, ...rows.map(([what, by, licence, page]) =>
  h('li', {}, h('a', { href: page, target: '_blank', rel: 'noreferrer' }, what), ` by ${by}. ${licence}.`)));

export const creditsList = (): HTMLElement => h('div', { cls: 'credits' },
  h('p', {}, 'The map, the knife, the red dot sight, the glove fabric, all effects and the signal tones are our own work. These people made the rest:'),
  list(ART), h('h3', {}, 'Sounds'), list(SOUNDS),
  h('p', {}, 'Licences: ', ...[['CC BY 4.0', 'by/4.0/'], ['CC BY 3.0', 'by/3.0/']].flatMap(([name, path]) => [
    h('a', { href: `https://creativecommons.org/licenses/${path}`, target: '_blank', rel: 'noreferrer' }, name!), ' ']), 'The authors do not endorse this game.'),
  h('h3', {}, 'Software'), list(CODE), h('p', {}, MIT));
