import { BOMB, MATCH, MONEY, THROW, WEAPONS } from '../../shared/config.ts';
import { keyName, type Keys } from '../input/keys.ts';
import { DEMO_SECONDS, demoText, loadDemo } from './demo.ts';
import { h } from './dom.ts';
import { keysLine } from './keysControl.ts';
import { dollars } from './shop.ts';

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
  const [short, long] = MATCH.lengths;
  return [
    h('div', { cls: 'film' }, video, caption),
    h('div', { cls: 'rules' },
      list('How to win',
        `One team attacks. It wins a round by planting the bomb at A, B or C and letting it go off after ${BOMB.fuseMs / 1000} seconds.`,
        `The other team defends. It wins by stopping that until the time is up, or by defusing the bomb, which takes ${BOMB.defuseMs / 1000} seconds.`,
        'A team also wins when nobody of the other one is left. A bomb that ticks must still be defused.',
        'The bomb lies in front of the attackers. Whoever walks over it carries it. The zone where they start is closed for that round, and only they see that.',
        'Once the bomb is planted the clock is gone, and nobody is told how much time is left. The sign in its place blinks with the beeps of the bomb: the faster, the less time.',
        `Whoever stops halfway through defusing has to begin again. After half of it that half is kept, and the next try goes on from there.`,
        'Every try to defuse makes a sound, three rising tones, but only for whoever is near the bomb. No text tells the attackers: stay close and listen.',
        `The first to win ${short} rounds wins the match, or ${long} in a long one. The host of the room chooses, and also which team has the bomb first. The sides change after ${short! - 1} rounds, or ${long! - 1}. At ${short! - 1} to ${short! - 1} one round more is needed.`,
        `Deathmatch has no bomb: the last team alive wins the round. ${MATCH.revealMs / 1000} seconds before the end everybody is shown on the small map.`,
        `When a round is decided the game goes on for ${MATCH.resultMs / 1000} seconds. You can still shoot, throw and swap guns. The score does not change any more, but whoever dies then loses their things.`),
      list('Money',
        `${k('shop')} opens the shop before the start and for a moment after it. The first round, and the one after the sides have changed, begin with ${dollars(MONEY.start)} and a pistol.`,
        `A kill, a round won and being alive at the end bring money. A round lost brings less.`,
        `A helmet stops the first shot to the head from the ${WEAPONS[0].name.toLowerCase()} and the ${WEAPONS[4].name.toLowerCase()}. The second one kills. Against the ${WEAPONS[3].name.toLowerCase()} it does not help.`,
        `Whoever survives keeps guns and armour. ${k('toss')} drops your gun, and anybody can walk over it and take it, also an enemy.`),
      list('Tips',
        `${k('use')} plants and defuses while you hold it. ${k('drop')} drops the bomb for a team-mate.`,
        'The small map shows your team, and enemies that somebody sees. Shots and steps of enemies are never shown there: listen. ' + `${k('map')} makes it large.`,
        `Press ${k('forward')} twice and hold it to sprint. On a phone, push the stick forward twice. Everybody hears it from further away.`,
        `${k('slot4')} takes the grenade and ${k('slot5')} a flashbang. You can carry ${THROW.total} in all, and ${THROW.most[1]} of them can be flashbangs. Hold ${k('fire')} and let go to throw, or ${k('aim')} for a short throw. The fuse burns while you hold it: the ring shows how long, and after the throw it goes on beside the crosshair until the bang. Look away from your own flashbang.`,
        `Hold ${k('table')} to see the kills, deaths and assists of everybody. On a phone, tap the button beside the pause button.`,
        `Stand still when you shoot, and aim at head height. ${k('aim')} brings the gun to your eye, and the next ${k('aim')} takes it down. There it climbs much less, and the dot shows where the bullets go.`,
        `${k('slot3')} takes the knife. Two slices kill, and from behind one is enough. Then everybody sees a bullseye behind the knife, as with a shot to the head.`,
        `The ${WEAPONS[3].name.toLowerCase()} needs its scope: from the hip it hits nobody far away. ${k('closer')} and ${k('wider')} make the picture in it closer and wider. On a phone, + and − appear.`,
        `Listen for steps. ${k('walk')} makes yours silent.`)),
    keysLine(keys),
  ];
}
