"""Somebody shouts "ACE!".

The word was spoken by a computer voice that sounds like a person (Kokoro, Apache 2.0, see assets-src/voice). Here it becomes a shout:
higher, longer, louder in the middle tones, with a hall and a low hit behind it. Three versions: man, team, woman.

Writes assets-src/voice/ace.wav, which pack.py reads, and changes the shout in the finished file. Nothing else in it changes.
Needs numpy, soundfile and pyworld:
  python tools/audio/voice.py <project folder> [man | team | woman]
"""
import json
import os
import sys

import numpy as np
import pyworld
import soundfile

RATE = 48_000
SPOKEN = 24_000
STEP = 0.005
SPOKEN_IN = os.path.join(os.path.dirname(__file__), '..', '..', 'assets-src', 'voice')


def smooth(points, t):
    """A soft curve through some points (time, value)."""
    x, y = np.array(points, float).T
    i = np.clip(np.searchsorted(x, t, side='right') - 1, 0, len(x) - 2)
    s = np.clip((t - x[i]) / (x[i + 1] - x[i]), 0, 1)
    return y[i] + (y[i + 1] - y[i]) * s * s * (3 - 2 * s)


def listen(name):
    """Takes the spoken word apart: pitch, mouth and breath for every 5 ms, and where the "ay" and the "s" are."""
    x, rate = soundfile.read(os.path.join(SPOKEN_IN, name + '.wav'))
    assert rate == SPOKEN and x.ndim == 1
    pitch, t = pyworld.harvest(x, rate, f0_floor=60, f0_ceil=500, frame_period=1000 * STEP)
    pitch = pyworld.stonemask(x, pitch, t, rate)
    mouth, breath = pyworld.cheaptrick(x, pitch, t, rate), pyworld.d4c(x, pitch, t, rate)
    hop = int(STEP * rate)
    loud = np.array([np.sqrt((x[k * hop:k * hop + 240] ** 2).mean() + 1e-12) if k * hop < len(x) else 0 for k in range(len(pitch))])
    hz = np.linspace(0, rate / 2, mouth.shape[1])
    vowel = mouth[:, (hz > 150) & (hz < 3000)].sum(1) > 1.5 * mouth[:, hz > 4000].sum(1)
    ay = np.where((pitch > 0) & (loud > 0.12 * loud.max()) & vowel)[0]
    end = max(np.where(loud > 0.03 * loud.max())[0][-1], ay[-1] + 4)
    return mouth, breath, ay[0], ay[-1], end


def shout(word, pitch, length, size, seed, effort=0.7, rough=0.1, hiss=0.22):
    """pitch in Hz, length of the "ay" in seconds. size: below 1 for a larger body, so a woman's voice becomes a man's."""
    mouth, breath, a, b, end = word
    rng = np.random.default_rng(seed)
    lead, held, last = 8, int(length / STEP), int(hiss / STEP)
    # The beginning and the end of the "ay" keep their speed. Only the middle is held.
    head, tail = int((b - a) * 0.30), int((b - a) * 0.28)
    k = np.concatenate([np.linspace(max(0, a - lead), a, lead), a + np.arange(head), a + head + np.linspace(0, 1, held - head - tail) * (b - a - head - tail),
                        b - tail + np.arange(tail), b + np.linspace(0, 1, last) * (end - b)])
    k = np.clip(k, 0, len(mouth) - 1)
    i, j, w = np.floor(k).astype(int), np.minimum(np.floor(k).astype(int) + 1, len(mouth) - 1), (k - np.floor(k))[:, None]
    m = np.exp(np.log(mouth[i] + 1e-16) * (1 - w) + np.log(mouth[j] + 1e-16) * w)
    air = breath[i] * (1 - w) + breath[j] * w
    n = len(k)
    t, stop = np.arange(n) * STEP, (lead + held) * STEP

    def wander(every):
        at = np.arange(0, t[-1] + 0.1, every)
        return at, rng.standard_normal(len(at))
    f0 = pitch * smooth([(0, 0.78), (0.09, 1), (0.30, 1.10), (stop - 0.16, 1.09), (stop, 0.80), (stop + 1, 0.8)], t)
    f0 *= 1 + 0.010 * np.sin(2 * np.pi * 5.6 * t + seed) * np.clip((t - 0.32) / 0.2, 0, 1) + 0.006 * np.interp(t, *wander(0.03))
    voiced = np.arange(n) < lead + held
    f0[~voiced] = 0
    f0[:lead] = 0
    # Somebody who shouts presses: much more between 1 and 4 kHz.
    hz = np.linspace(0, SPOKEN / 2, m.shape[1])
    m = np.array([np.interp(hz / size, hz, row) for row in m])
    push = effort * smooth([(0, -7), (350, -5), (900, 1), (1800, 7), (3200, 9), (5000, 5), (12000, 2)], hz)
    m *= np.where(voiced[:, None], 10 ** (push / 10)[None], 1.0)
    # The same loudness all through the vowel, and silence before it: noise there turns "ace" into "face".
    power = m.sum(1)
    flat = np.where(voiced, (np.median(power[lead + head:lead + held - tail]) / power) ** 0.75, 1)
    flat[lead:lead + 4] = np.minimum(flat[lead:lead + 4], flat[lead + 4] * np.array([0.5, 0.8, 1, 1]))
    flat[:lead] = 0
    m = np.maximum(m * flat[:, None], 1e-14)
    air = np.clip(np.where(voiced[:, None], air * 0.8, air), 1e-6, 1)
    y = pyworld.synthesize(f0, m.copy(order='C'), air.copy(order='C'), SPOKEN, 1000 * STEP)
    at = np.arange(len(y)) / SPOKEN
    phase = 2 * np.pi * np.cumsum(np.interp(at, t, np.where(f0 > 0, f0, pitch))) / SPOKEN
    on = np.clip((stop - at) / 0.03, 0, 1)
    y *= 1 + on * rough * np.sin(phase / 2) + on * 0.05 * np.interp(at, *wander(0.02))
    # Nobody can shout an "s": it stays quieter than the vowel.
    ay = at < stop
    s = 0.42 * np.sqrt((y[ay] ** 2).mean()) / np.sqrt(np.convolve(y[~ay] ** 2, np.ones(480) / 480, 'same').max())
    y *= np.interp(at, [0, stop - 0.03, stop + 0.02, at[-1]], [1, 1, s, s * 0.8])
    y = np.tanh(1.6 * y / np.abs(y).max()) / np.tanh(1.6)
    y *= smooth([(0, 0), (0.015, 1), (at[-1] - 0.06, 1), (at[-1], 0)], at)
    # To 48 kHz.
    f, m2 = np.fft.rfft(y), len(y) * RATE // SPOKEN
    full = np.zeros(m2 // 2 + 1, complex)
    full[:len(f)] = f
    return np.fft.irfft(full, m2) * m2 / len(y)


def equal(x, points):
    hz = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x) * 10 ** (smooth(points, hz) / 20), len(x))


def hall(x, seconds, share, seed):
    m, n = int(seconds * RATE), len(x) + int(seconds * RATE)
    hz = np.fft.rfftfreq(n, 1 / RATE)
    room = np.random.default_rng(seed).standard_normal(m) * 10 ** (-3 * np.arange(m) / RATE / seconds)
    room = np.concatenate([np.zeros(int(0.018 * RATE)), room])[:m]
    wet = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(room, n) * np.exp(-(hz / 5000) ** 2) * np.clip(hz / 300, 0, 1), n)
    return np.concatenate([x, np.zeros(m)]) + share * np.abs(x).max() * wet / np.abs(wet).max()


def mix(*parts):
    """Each part: sound, loudness, delay in seconds."""
    out = np.zeros(max(len(x) + int(late * RATE) for x, _, late in parts))
    for x, loud, late in parts:
        i = int(late * RATE)
        out[i:i + len(x)] += loud * x
    return out


def ace(who='man'):
    bella, af = listen('ace-bella'), listen('ace-af')
    if who == 'man':
        x, room, low = shout(bella, 200, 0.55, 0.80, 1, 0.8), (1.2, 0.26, 5), 0.5
    elif who == 'team':
        x = mix((shout(bella, 240, 0.45, 0.88, 1, 0.5), 1, 0), (shout(bella, 209, 0.48, 0.80, 2), 0.42, 0.006), (shout(af, 264, 0.45, 0.86, 3), 0.36, 0.012),
                (shout(bella, 190, 0.50, 0.84, 6), 0.30, 0.020), (shout(af, 398, 0.45, 0.97, 4), 0.26, 0.010), (shout(bella, 420, 0.45, 1.0, 5), 0.20, 0.016))
        room, low = (1.3, 0.30, 8), 0.55
    else:
        x = mix((shout(bella, 360, 0.45, 0.96, 7, 0.8, 0.06), 1, 0), (shout(af, 355, 0.45, 0.93, 8, 0.8, 0.05), 0.22, 0.01))
        room, low = (1.2, 0.26, 11), 0.45
    t = np.arange(int(0.9 * RATE)) / RATE
    hit = np.sin(2 * np.pi * np.cumsum(46 + 70 * np.exp(-t / 0.05)) / RATE) * np.exp(-t / 0.22)
    x = mix((hall(equal(x, [(0, -7), (170, 0), (24000, 0)]), *room), 1, 0), (hit, low, 0))
    # The loudest moments a little shorter, like every shout in a game.
    loud = np.sqrt(np.convolve(x ** 2, np.ones(960) / 960, 'same'))
    calm = np.minimum(1, (0.32 * loud.max() / np.maximum(loud, 1e-9)) ** 0.35)
    x *= np.convolve(calm, np.ones(480) / 480, 'same')
    x = np.tanh(1.3 * x / np.abs(x).max())
    end = int(0.12 * RATE)
    x[-end:] *= np.linspace(1, 0, end) ** 2
    return x


if __name__ == '__main__':
    root, who = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'man'
    x = ace(who)
    x *= 0.2 / np.sqrt(np.convolve(x ** 2, np.ones(1920) / 1920)[:len(x)].max())
    x = np.clip(x, -0.97, 0.97)
    soundfile.write(os.path.join(root, 'assets-src', 'voice', 'ace.wav'), 0.89 * x / np.abs(x).max(), RATE, 'PCM_16')
    sounds, index = os.path.join(root, 'public', 'assets', 'sounds.flac'), os.path.join(root, 'src', 'client', 'audio', 'clips.json')
    with open(index) as f:
        clips = json.load(f)
    old, rate = soundfile.read(sounds, dtype='int16')
    assert rate == RATE and old.ndim == 1
    if 'voice-ace' in clips:
        old = old[:round(clips.pop('voice-ace')[0][0] * RATE)]
    clips['voice-ace'] = [[round(len(old) / RATE, 6), round(len(x) / RATE, 6)]]
    new = np.concatenate([old, np.round(x * 32767).astype(np.int16), np.zeros(int(0.02 * RATE), np.int16)])
    soundfile.write(sounds, new, RATE, 'PCM_16', format='FLAC')
    with open(index, 'w', newline='\n') as f:
        f.write('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in sorted(clips.items())) + '\n}\n')
    print(f'voice-ace ({who}) {len(x) / RATE:.2f} s, peak {np.abs(x).max():.2f}, all sounds {os.path.getsize(sounds) / 1e6:.2f} MB')
