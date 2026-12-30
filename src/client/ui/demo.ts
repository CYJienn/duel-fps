import { BOMB, MATCH } from '../../shared/config.ts';
import { keyName, type Action, type Keys } from '../input/keys.ts';

let film: Promise<string> | null = null;
/**
 * The address of the whole video in memory. The web server cannot send parts of a file, and without that
 * a browser cannot go back to the start of a video, or does not play it at all.
 */
export function loadDemo(): Promise<string> {
  film ??= fetch('/assets/demo.mp4').then(async (r) => {
    if (!r.ok || !r.headers.get('content-type')?.startsWith('video/')) throw new Error(`Cannot load the demo video (${r.status})`);
    return URL.createObjectURL(await r.blob());
  }).catch((e: unknown) => {
    film = null;
    throw e;
  });
  return film;
}

/**
 * What the demo video shows and for how long. tools/demo/ records it from this list, so the text always
 * fits the picture. The text is not part of the video, because everybody can choose their own keys.
 */
export const DEMO: readonly { id: string; seconds: number; text: (key: (a: Action) => string) => string }[] = [
  { id: 'move', seconds: 5, text: (k) => `Move with ${k('forward')} ${k('left')} ${k('back')} ${k('right')} and look with the mouse. ${k('jump')} jumps. Running is loud: hold ${k('walk')} to walk without a sound.` },
  { id: 'spray', seconds: 4, text: (k) => `${k('fire')} fires. The gun climbs while you hold it, so pull the mouse down or shoot short bursts.` },
  { id: 'reload', seconds: 7, text: (k) => `${k('reload')} reloads. Do it behind cover. ${k('slot2')} takes the pistol and ${k('slot3')} the knife: one slice kills, but only up close. ${k('slot1')} takes the rifle.` },
  { id: 'plant', seconds: 5, text: (k) => `Attackers plant the bomb: hold ${k('use')} for ${BOMB.plantMs / 1000} seconds in a marked zone. Defenders defuse it with the same key. After ${BOMB.fuseMs / 1000} seconds it goes off.` },
  { id: 'aim', seconds: 5, text: (k) => `Hold ${k('aim')} to aim through the red dot sight, let go to stop. Stop before you shoot, or crouch with ${k('crouch')}: bullets of a running player miss. Go for the head.` },
  { id: 'win', seconds: 3, text: () => `Nobody is left to defuse the bomb: you win the round. The first to win ${MATCH.roundsToWin} rounds wins the match, or ${MATCH.longRoundsToWin} after a ${MATCH.halfRounds} to ${MATCH.halfRounds}.` },
];
export const DEMO_SECONDS = DEMO.reduce((sum, s) => sum + s.seconds, 0);

export function demoText(at: number, keys: Keys): string {
  let end = 0;
  const step = DEMO.find((s) => at < (end += s.seconds)) ?? DEMO.at(-1)!;
  return step.text((a) => keyName(keys[a]));
}
