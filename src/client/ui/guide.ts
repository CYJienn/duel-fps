import { MATCH } from '../../shared/config.ts';
import { keyName, type Keys } from '../input/keys.ts';
import { DEMO_SECONDS, demoText, loadDemo } from './demo.ts';
import { h } from './dom.ts';
import { keysLine } from './keysControl.ts';

/** When the video does not arrive or stands still, the guide ends by itself this much later than it should. */
const PATIENCE_MS = 6000;

const list = (title: string, ...lines: string[]): HTMLElement =>
  h('div', {}, h('h3', {}, title), h('ul', {}, ...lines.map((l) => h('li', {}, l))));

/** The demo video with its text, how to win and how to play. onEnd is called once, after the video has played through. */
export function guideParts(keys: Keys, onEnd: (() => void) | null): HTMLElement[] {
  const caption = h('p', { cls: 'caption' }, demoText(0, keys));
  const video = h('video', { muted: true, autoplay: true, playsInline: true, loop: !onEnd, ariaLabel: 'Demo of a round, without sound' });
  video.disablePictureInPicture = true;
  video.ontimeupdate = () => {
    const text = demoText(video.currentTime, keys);
    if (caption.textContent !== text) caption.textContent = text;
  };
  let late = 0;
  // A video that was taken off the screen goes on playing. It must not decide anything any more.
  const end = (): void => {
    clearTimeout(late);
    if (caption.isConnected) onEnd?.();
  };
  const wait = (): void => {
    clearTimeout(late);
    if (onEnd) late = window.setTimeout(end, DEMO_SECONDS * 1000 + PATIENCE_MS);
  };
  wait();
  video.onended = end;
  const failed = (): void => video.replaceWith(h('p', { cls: 'novideo' }, 'The video could not be loaded.'));
  video.onerror = failed;
  loadDemo().then((url) => {
    video.src = url;
    wait();
  }, failed);
  const k = (a: keyof Keys): string => keyName(keys[a]);
  return [
    h('div', { cls: 'film' }, video, caption),
    h('div', { cls: 'rules' },
      list('How to win',
        'Shoot your opponent until their health is gone. That wins the round.',
        `The first to win ${MATCH.roundsToWin} rounds wins the duel. You change sides after every round.`,
        `A round lasts ${MATCH.roundMs / 1000} seconds. After ${MATCH.revealAfterMs / 1000} seconds you both see where the other one is. When the time is up, more health wins.`,
        `Rounds ${MATCH.pistolRounds.join(' and ')}: pistol and knife only, no helmets.`),
      list('Tips',
        'Stand still when you shoot. Aim at head height.',
        `${k('aim')} brings the gun to your eye: click it, or hold it. The rifle has a red dot sight.`,
        `${k('slot3')} takes the knife. One slice kills, but only up close.`,
        `Listen for steps. ${k('walk')} makes yours silent.`)),
    keysLine(keys),
  ];
}
