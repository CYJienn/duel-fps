"""Somebody shouts "ACE!". Nobody was recorded: throat, mouth and breath are worked out here, so it needs no licence.

pack.py uses it. Where the recordings are not complete (guns.7z is a large file that not every copy has), this adds the voice
to the finished file and changes nothing else in it. Needs numpy and soundfile:
  python tools/audio/voice.py <project folder> [wav file to listen to]
"""
import json
import os
import sys

import numpy as np

RATE = 48_000


def smooth(points, t):
    """A soft curve through some points (time, value)."""
    x, y = np.array(points, float).T
    i = np.clip(np.searchsorted(x, t, side='right') - 1, 0, len(x) - 2)
    s = np.clip((t - x[i]) / (x[i + 1] - x[i]), 0, 1)
    return y[i] + (y[i + 1] - y[i]) * s * s * (3 - 2 * s)


def wander(n, hz, seed):
    """No voice is steady."""
    k = max(4, int(n / RATE * hz) + 3)
    return np.interp(np.arange(n) / RATE * hz, np.arange(k), np.random.default_rng(seed).standard_normal(k))


def shout(pitch, size, length, seed, rough=0.2):
    """pitch in Hz. size: above 1 for a smaller head. A long "ay" that ends in "s"."""
    n = int(length * RATE)
    t = np.arange(n) / RATE
    rise = pitch * smooth([(0, 0.80), (0.10, 1.0), (0.45, 1.06), (length - 0.18, 1.03), (length, 0.86)], t)
    sing = 0.012 * np.sin(2 * np.pi * (5.3 + seed % 3 * 0.4) * t) * smooth([(0, 0), (0.3, 0), (0.55, 1), (length, 1)], t)
    f0 = rise * (1 + sing + 0.008 * wander(n, 38, seed))
    phase = 2 * np.pi * np.cumsum(f0) / RATE
    # The mouth: five tones that it makes stronger. The first two make the vowel, and glide from "e" towards "i".
    first, last = length * 0.44, length * 0.92
    tones = [smooth([(0, 700), (0.08, 700), (first, 665), (last, 455), (length, 455)], t), smooth([(0, 1765), (0.08, 1765), (first, 1960), (last, 2420), (length, 2420)], t),
             smooth([(0, 2550), (0.36, 2850), (length, 2950)], t), np.full(n, 3650.0), np.full(n, 4700.0)]
    tones = [f * size for f in tones]
    widths = [110, 130, 190, 260, 340]
    x = np.zeros(n)
    for k in range(1, int(9000 / f0.min()) + 1):
        f = k * f0
        mouth = np.ones(n, complex)
        for tone, wide in zip(tones, widths):
            mouth *= tone ** 2 / (tone ** 2 - f ** 2 + 1j * f * wide)
        # A pressed throat: the overtones fall slowly.
        x += k ** -0.63 * np.clip((9500 - f) / 1500, 0, 1) * np.abs(mouth) * np.sin(k * phase + np.angle(mouth) + 0.35 * np.sin(k * 1.7))
    # The rough edge of a shout: every second beat of the voice is weaker, and it flutters.
    x *= 1 + rough * np.sin(phase / 2 + 1.1 * wander(n, 9, seed + 7)) + 0.10 * wander(n, 70, seed + 3)
    # Breath through the same mouth.
    hz = np.fft.rfftfreq(n, 1 / RATE)
    air = np.fft.rfft(np.random.default_rng(seed + 20).standard_normal(n)) * np.clip(hz / 900, 0, 1)
    for tone, wide in zip(tones, widths):
        c = np.median(tone)
        air = air * c ** 2 / (c ** 2 - hz ** 2 + 1.6j * hz * wide)
    breath = np.fft.irfft(air, n)
    loud = smooth([(0, 0), (0.028, 1), (0.12, 0.92), (length - 0.16, 1), (length - 0.03, 0.35), (length, 0)], t)
    vowel = np.tanh(1.9 * (x / np.abs(x).max() + 0.07 * breath / np.abs(breath).max()) * loud) / np.tanh(1.9)
    # "s": a hiss that grows out of the vowel.
    m = int(0.29 * RATE)
    hz, c = np.fft.rfftfreq(m, 1 / RATE), 5340 * size
    s = np.fft.irfft(np.fft.rfft(np.random.default_rng(seed + 40).standard_normal(m)) * (np.exp(-((hz - c) / 1500) ** 2) + 0.55 * np.exp(-((hz - c * 1.32) / 1900) ** 2)), m)
    s *= smooth([(0, 0), (0.05, 1), (0.19, 0.85), (0.29, 0)], np.arange(m) / RATE) / np.abs(s).max()
    out = np.zeros(n + m)
    out[:n] += vowel
    at = n - int(0.03 * RATE)
    out[at:at + m] += 0.52 * s
    return out


def ace():
    """One proud voice in front and three friends behind it, never exactly at the same time, in a large hall."""
    voices = [(shout(240, 1.0, 1.0, 1, 0.24), 1.0, 0), (shout(262, 0.96, 0.94, 2), 0.18, 0.035), (shout(392, 1.07, 0.95, 5), 0.15, 0.05), (shout(458, 1.14, 0.88, 8, 0.12), 0.10, 0.075)]
    x = np.zeros(max(len(v) + int(d * RATE) for v, _, d in voices))
    for v, share, d in voices:
        i = int(d * RATE)
        x[i:i + len(v)] += share * v
    m = int(0.5 * RATE)
    n = len(x) + m
    hz = np.fft.rfftfreq(n, 1 / RATE)
    hall = np.random.default_rng(5).standard_normal(m) * 10 ** (-3 * np.arange(m) / RATE / 0.5)
    echo = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(hall, n) * np.exp(-(hz / 4200) ** 2) * np.clip(hz / 250, 0, 1), n)
    return np.concatenate([x, np.zeros(m)]) + 0.2 * np.abs(x).max() * echo / np.abs(echo).max()


if __name__ == '__main__':
    import soundfile

    root = sys.argv[1]
    x = ace()
    x *= 0.2 / np.sqrt(np.convolve(x ** 2, np.ones(1920) / 1920)[:len(x)].max())
    x = np.clip(x, -0.97, 0.97)
    if len(sys.argv) > 2:
        soundfile.write(sys.argv[2], x, RATE, 'PCM_16')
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
    print(f'voice-ace {len(x) / RATE:.2f} s, peak {np.abs(x).max():.2f}, all sounds {os.path.getsize(sounds) / 1e6:.2f} MB')
