"""Cuts, cleans and levels the recordings in assets-src/audio and packs them into one file.

Run with Blender, which can read and write sound files:
  blender -b --factory-startup -P tools/audio/pack.py -- <project folder> [folder for single wav files]
Writes public/assets/sounds.flac and src/client/audio/clips.json. Nothing here is random between runs.
"""
import json, os, subprocess, sys, tempfile, zipfile
import aud
import numpy as np

ROOT, *REST = sys.argv[sys.argv.index('--') + 1:]
SRC = os.path.join(ROOT, 'assets-src', 'audio')
RATE = 48_000
rng = np.random.default_rng(7)
clips = {}


# ---- Reading and filtering

def resample(x, ratio):
    """More samples for ratio above 1. Exact for sounds that start and end quietly."""
    n = max(8, round(len(x) * ratio))
    pad = 2048
    x = np.concatenate([np.zeros(pad), x, np.zeros(pad)])
    n = round(len(x) * ratio)
    f = np.fft.rfft(x)
    g = np.zeros(n // 2 + 1, complex)
    k = min(len(f), len(g))
    g[:k] = f[:k]
    return (np.fft.irfft(g, n) * n / len(x))[round(pad * ratio):n - round(pad * ratio)]


def load(path, channel=None):
    s = aud.Sound.file(path)
    d = np.array(s.data(), dtype=np.float64)
    x = d.mean(1) if channel is None else d[:, channel]
    return x, int(s.specs[0])


def cut(source, start, length):
    """A piece of a recording at our own rate, with soft ends."""
    x, rate = source
    x = x[max(0, int(start * rate)):int((start + length) * rate)]
    return soft(resample(x, RATE / rate))


def soft(x, up=0.0015, down=0.02):
    x = x.copy()
    a, b = min(len(x), int(up * RATE)), min(len(x), int(down * RATE))
    x[:a] *= np.linspace(0, 1, a)
    x[len(x) - b:] *= np.linspace(1, 0, b) ** 2
    return x


def biquad(x, kind, hz, q=0.707, twice=True):
    """A normal game filter. Worked out over frequencies, but it never sounds before its cause."""
    n = len(x) + RATE // 2
    w = 2 * np.pi * np.fft.rfftfreq(n)
    z = np.exp(-1j * w)
    w0 = 2 * np.pi * hz / RATE
    c, a = np.cos(w0), np.sin(w0) / (2 * q)
    b = {'low': ((1 - c) / 2, 1 - c, (1 - c) / 2), 'high': ((1 + c) / 2, -(1 + c), (1 + c) / 2)}[kind]
    h = (b[0] + b[1] * z + b[2] * z * z) / ((1 + a) - 2 * c * z + (1 - a) * z * z)
    return np.fft.irfft(np.fft.rfft(x, n) * (h * h if twice else h), n)[:len(x)]


low = lambda x, hz: biquad(x, 'low', hz)
high = lambda x, hz: biquad(x, 'high', hz)


def mix(*parts):
    """Each part is (sound, gain, delay in seconds)."""
    n = max(len(x) + int(d * RATE) for x, _, d in parts)
    out = np.zeros(n)
    for x, g, d in parts:
        i = int(d * RATE)
        out[i:i + len(x)] += g * x
    return out


def seconds(n):
    return np.arange(int(n * RATE)) / RATE


def fall(x, sixty):
    """Extra fading: 60 dB after this many seconds."""
    return x * 10 ** (-3 * np.arange(len(x)) / RATE / sixty)


def squash(x, drive):
    """Rounds off the peaks, which makes a short bang fuller."""
    return np.tanh(x * drive) / np.tanh(drive)


def loudness(x):
    """Loudest 40 ms, ignoring the deep tones that small speakers cannot play."""
    y = high(x, 150) ** 2
    k = int(0.04 * RATE)
    return np.sqrt(np.convolve(y, np.ones(k) / k)[:len(y)].max() + 1e-12)


def add(name, x, level, peak=0.97, down=0.02):
    """level is the loudness of the clip. Peaks that would go over are rounded off."""
    x = soft(x - x.mean(), 0.0006, down)
    x = x * level / loudness(x)
    over = np.abs(x).max()
    if over > peak:
        x = peak * squash(x / over, min(6, over / peak * 1.3))
    clips.setdefault(name, []).append(x)


# ---- Shots

def shots(folder, name, channels=(0, 1)):
    """Every single shot in a recording, from 1 ms before the bang."""
    out = []
    for c in channels:
        x, rate = load(os.path.join(guns, folder, name), c)
        level = np.abs(x)
        i = 0
        while i < len(x):
            hit = np.argmax(level[i:] > 0.3)
            if level[i + hit] <= 0.3:
                break
            at = i + hit
            out.append(resample(x[max(0, at - rate // 1000):at + int(1.35 * rate)], RATE / rate))
            i = at + rate
    return out


def thump(top, bottom, length):
    """The push in the chest: one falling deep tone. Made by us."""
    t = seconds(length)
    hz = bottom + (top - bottom) * np.exp(-t / (length * 0.18))
    return soft(np.sin(2 * np.pi * np.cumsum(hz) / RATE) * np.exp(-t / (length * 0.28)), 0.002, length * 0.5)


def gun(name, near, far, mech, split, deep, body_level, sustain):
    for i, x in enumerate(near):
        bang = squash(x[:int(0.075 * RATE)], 2.2)
        add(f'{name}-crack', fall(high(bang, split)[:int(0.06 * RATE)], 0.09), 0.2)
        # The field recordings are bone dry after 40 ms. The echo of the same gun from further away fills the gap.
        rest = far[i % len(far)][int(0.012 * RATE):int(0.27 * RATE)]
        full = mix((low(bang, split), 1, 0), (fall(low(rest, 5200), 0.42), sustain, 0.010), (thump(*deep), 0.26, 0.001))
        add(f'{name}-body', squash(full, 1.4), body_level, down=0.08)
    for x in far[:6]:
        # The long echo without its bang, dying away faster than over an open field.
        tail = low(high(x, 110), 4200)[int(0.05 * RATE):int(1.25 * RATE)]
        ramp = np.minimum(1, np.arange(len(tail)) / (0.05 * RATE))
        add(f'{name}-tail', fall(tail * ramp, 1.5), 0.12, down=0.3)
    for x in mech:
        add(f'{name}-mech', np.concatenate([np.zeros(int(0.012 * RATE)), fall(high(x, 1400), 0.16)]), 0.1)


# ---- Everything else

def tone(*notes, length=0.5, bright=0.25):
    """Soft bell notes: (hertz, start, gain). Made by us."""
    out = np.zeros(int((max(s for _, s, _ in notes) + length) * RATE))
    t = seconds(length)
    for hz, start, gain in notes:
        bell = np.sin(2 * np.pi * hz * t) * np.exp(-t / 0.13) + bright * np.sin(2 * np.pi * hz * 2.76 * t) * np.exp(-t / 0.045)
        i = int(start * RATE)
        out[i:i + len(t)] += gain * bell * np.minimum(1, t / 0.004)
    return out


def dust(length, hz):
    t = seconds(length)
    return low(high(rng.standard_normal(len(t)), 900), hz) * np.exp(-t / (length * 0.2))


def whoosh(length, pace):
    """Air behind a fast blade: noise whose pitch rises and falls with its speed. Made by us."""
    t = seconds(length)
    speed = np.exp(-((t / length - 0.38) / 0.2) ** 2)
    air = rng.standard_normal(len(t))
    out = np.zeros(len(t))
    bands = [(500, 1100, 0.15), (1000, 2200, 0.55), (2000, 4300, 0.95)]
    for bottom, top, at in bands:
        out += low(high(air, bottom * pace), top * pace) * np.exp(-((speed - at) / 0.32) ** 2)
    return out * speed ** 1.5


def main():
    foot = lambda s, i: load(os.path.join(temp, 'foot', 'footsteps', s, f'{i}.ogg'))
    daily = lambda n: load(os.path.join(temp, 'daily', 'DailySounds_Real_Foley_SFX_CC-BY', 'WAV', f'DailySounds_{n}.wav'))
    whack = lambda i: load(next(os.path.join(d, f) for d, _, fs in os.walk(os.path.join(temp, 'thwack')) for f in fs if f == f'thwack-{i:02d}.wav'))
    metal = lambda n: load(os.path.join(SRC, 'metal', f'{n}.wav'))
    hand = lambda n: load(os.path.join(SRC, 'reload', f'{n}.wav'))
    whole = lambda s: cut(s, 0, 9)

    cocking, pump, lock = daily('Rifle_Cocking'), daily('Shotgun_Pump'), daily('Door_Lock')
    rifle, first, pistol = hand('assaultriflereload1'), hand('gunreload1'), hand('handgun')

    gun('rifle', shots('AK-47', 'C_28P.wav'), shots('AK-47', 'C_34P.wav'),
        [cut(rifle, 1.275, 0.1), cut(cocking, 0.452, 0.1), cut(pump, 0.428, 0.1), cut(pump, 0.095, 0.1)],
        1900, (135, 46, 0.19), 0.36, 2.0)
    gun('pistol', shots('Walther PPQ', 'X_39P.wav'), shots('Walther PPQ', 'X_31P.wav'),
        [cut(pistol, 1.105, 0.075), cut(pistol, 1.185, 0.09), cut(pistol, 0.685, 0.09), cut(lock, 1.225, 0.09)],
        2300, (190, 70, 0.12), 0.31, 5.0)

    add('rifle-mag-out', high(cut(rifle, 0.14, 0.3), 200), 0.13)
    add('rifle-mag-in', cut(rifle, 1.038, 0.16), 0.2)
    add('rifle-bolt', cut(cocking, 0.205, 0.55), 0.2, down=0.1)
    add('pistol-mag-out', cut(pistol, 0.092, 0.12), 0.13)
    add('pistol-mag-in', cut(pistol, 0.645, 0.19), 0.18)
    add('pistol-slide', cut(pistol, 1.028, 0.36), 0.2, down=0.08)
    add('rifle-deploy', high(cut(first, 0.06, 0.36), 200), 0.14)
    add('pistol-deploy', high(cut(first, 0.795, 0.4), 200), 0.11)

    # Feet: heel first, then a lighter, brighter toe. A recording of the same shoe each time, but never the same pair.
    for i in range(8):
        for ground, name, toe, level in [('stone', 'boots', 0.3, 0.16), ('wood', 'wood', 0.25, 0.17), ('metal', 'metal', 0.2, 0.15)]:
            heel = resample(whole(foot(name, i)), 1 + rng.uniform(-0.09, 0.09))
            if ground == 'wood':
                # This recording is mostly rumble. Less of it, and the knock of a sole on top.
                heel = mix((high(heel, 170), 1.6, 0), (high(whole(foot('boots', i)), 300), 0.5, 0))
            # The ear finds a direction by high tones, and these recordings have few.
            heel = heel + 1.8 * high(heel, 1100)
            tip = high(resample(whole(foot(name, (i + 3) % 8)), 0.8 + rng.uniform(-0.05, 0.05)), 500)
            scuff = dust(0.1, 9000) * 0.09
            add(f'step-{ground}', mix((heel, 1, 0), (tip, toe, 0.055 + rng.uniform(0, 0.025)), (scuff, 1 if ground == 'stone' else 0.4, 0.03)), level)
    for i in range(3):
        for ground, name in [('stone', 'boots'), ('wood', 'wood'), ('metal', 'metal')]:
            both = [high(resample(whole(foot(name, (i * 2 + k) % 8)), 1.3 + 0.1 * k), 130 if ground == 'wood' else 60) for k in range(2)]
            add(f'land-{ground}', mix((both[0], 1, 0), (both[1], 0.7, 0.022), (thump(120, 55, 0.12), 0.5, 0)), 0.2)
        add('jump', mix((high(resample(whole(foot('boots', i + 4)), 0.9), 350), 1, 0), (dust(0.12, 3500) * 0.05, 1, 0.01)), 0.12)

    # Bullets hitting something: a hard knock, then what breaks off.
    for i, (k, faster) in enumerate([(6, 0.7), (7, 0.62), (9, 0.66), (1, 0.75), (6, 0.58)]):
        grit = high(resample(whole(foot('gravel', i)), 0.75), 900)
        add('impact-stone', mix((fall(high(resample(whole(whack(k)), faster), 250), 0.22), 1, 0), (dust(0.16, 7000), 0.12, 0), (fall(grit, 0.5), 0.3, 0.045)), 0.17, down=0.05)
    for name, faster in [('clink1_0', 1.0), ('clink2', 1.1), ('clink3', 0.95), ('thud3', 0.8), ('thud2', 0.75)]:
        x = metal(name)
        at = np.argmax(np.abs(x[0]) > 0.25 * np.abs(x[0]).max()) / x[1]
        add('impact-metal', mix((fall(resample(cut(x, at, 0.4), faster), 0.45), 1, 0), (dust(0.05, 9000), 0.15, 0)), 0.16, down=0.08)
    for i, (k, faster) in enumerate([(10, 0.7), (8, 0.6), (4, 0.65), (5, 0.7)]):
        chips = high(resample(whole(foot('wood', i)), 0.6), 300)
        add('impact-wood', mix((fall(resample(whole(whack(k)), faster), 0.25), 1, 0), (chips, 0.4, 0.02), (dust(0.08, 5000), 0.08, 0)), 0.17, down=0.05)

    drop = daily('Bullet_Shell_Drop_on_Concrete')
    for start, length in [(0.236, 0.3), (0.328, 0.24), (0.572, 0.33), (0.772, 0.36)]:
        # The room hum in this recording is below the ring of the shell.
        add('shell', fall(high(cut(drop, start, length), 2200), 0.5), 0.1, down=0.05)

    add('hit-body', mix((fall(high(resample(whole(whack(5)), 0.85), 160), 0.16), 1, 0), (high(whole(whack(10)), 900), 1.2, 0), (dust(0.05, 6000), 0.3, 0)), 0.2)
    add('hit-body', mix((fall(high(resample(whole(whack(5)), 0.78), 160), 0.16), 1, 0), (high(whole(whack(10)), 700), 1.2, 0), (dust(0.05, 6000), 0.3, 0)), 0.2)
    add('hit-armour', mix((fall(cut(metal('thud3'), 0.015, 0.16), 0.2), 1, 0), (fall(whole(whack(2)), 0.15), 0.6, 0)), 0.2)
    add('hit-armour', mix((fall(cut(metal('thud2'), 0.03, 0.16), 0.2), 1.6, 0), (fall(whole(whack(2)), 0.15), 0.6, 0)), 0.2)
    ring = fall(cut(metal('bing1'), 0.028, 0.2), 0.24)
    add('hit-head', mix((fall(cut(metal('clink2'), 0.04, 0.16), 0.2), 0.8, 0), (ring, 0.6, 0)), 0.2)
    add('kill', mix((fall(cut(metal('bong1'), 0.025, 0.5), 0.6), 1, 0), (thump(150, 50, 0.22), 0.7, 0)), 0.18, down=0.12)
    for k, faster in [(3, 1.0), (7, 0.9), (3, 0.88)]:
        add('hurt', mix((resample(whole(whack(k)), faster), 1, 0), (thump(110, 50, 0.16), 0.6, 0)), 0.22)

    # The knife: a blade that leaves its sheath, the air behind it, and the moment it goes in.
    blade = daily('Scissors_Cutting')
    add('knife-deploy', mix((low(high(resample(cut(blade, 1.612, 0.24), 0.52), 600), 5500), 1, 0.03), (fall(cut(metal('bing1'), 0.028, 0.2), 0.2), 0.10, 0.06), (fall(high(cut(first, 0.06, 0.2), 300), 0.25), 0.4, 0)), 0.11, down=0.06)
    for length, pace in [(0.24, 1.0), (0.22, 1.15), (0.26, 0.9)]:
        add('knife-swing', whoosh(length, pace), 0.12, down=0.04)
    for start, faster in [(3.885, 0.62), (2.195, 0.55)]:
        slit = low(resample(cut(blade, start, 0.09), faster), 5200)
        add('hit-knife', mix((fall(high(resample(whole(whack(5)), 0.8), 170), 0.2), 1, 0), (high(whole(whack(10)), 700), 0.6, 0), (slit, 1.6, 0.004), (thump(150, 70, 0.14), 0.08, 0)), 0.2)

    add('signal-start', tone((660, 0, 1), (880, 0.09, 0.9)), 0.16, down=0.1)
    add('signal-won', tone((523, 0, 0.8), (659, 0.1, 0.9), (784, 0.2, 1), length=0.6), 0.16, down=0.15)
    add('signal-lost', tone((440, 0, 0.9), (330, 0.16, 1), length=0.6, bright=0.1), 0.16, down=0.15)

    add('signal-planted', tone((392, 0, 1), (392, 0.17, 1), (294, 0.34, 1), length=0.6, bright=0.35), 0.16, down=0.15)
    add('signal-defused', tone((587, 0, 0.9), (740, 0.1, 0.9), (880, 0.2, 1), length=0.6, bright=0.15), 0.16, down=0.15)

    # The bomb. The beep is made by us: a small hard speaker, so that the ear finds it easily.
    t = seconds(0.11)
    beep = sum(np.sin(2 * np.pi * 1480 * k * t) / k ** 1.3 for k in (1, 2, 3, 5)) * np.minimum(1, t / 0.002) * np.minimum(1, (0.11 - t) / 0.03)
    add('bomb-beep', beep, 0.16)
    # Hands: a case is put down and opened, switches click, something is pushed home.
    for order in [(0, 1, 2, 3), (2, 0, 3, 1)]:
        clicks = [cut(lock, 1.225, 0.09), cut(pistol, 0.685, 0.09), cut(pistol, 1.185, 0.09), cut(cocking, 0.452, 0.1)]
        parts = [(high(cut(first, 0.06, 0.36), 200), 0.8, 0), (whole(foot('boots', 2)), 0.25, 0.05)]
        parts += [(high(clicks[k], 500), 0.7, 0.55 + 0.34 * i) for i, k in enumerate(order)]
        parts += [(high(cut(first, 0.795, 0.4), 250), 0.5, 1.75)]
        add('bomb-hands', mix(*parts), 0.13, down=0.08)
    # Somebody begins to defuse: a cover snaps open, and a small tool, made by us, answers with three rising tones.
    # Nothing else in the game sounds like it, so that whoever guards the bomb knows at once.
    t = seconds(0.1)
    pip = lambda hz: sum(np.sin(2 * np.pi * hz * k * t) / k ** 1.6 for k in (1, 2, 3)) * np.minimum(1, t / 0.003) * np.minimum(1, (0.1 - t) / 0.05)
    add('bomb-defuse', mix((high(cut(lock, 1.225, 0.09), 500), 1.2, 0), (high(cut(pistol, 0.685, 0.09), 500), 0.8, 0.07), (pip(784), 0.16, 0.14), (pip(988), 0.16, 0.26), (pip(1319), 0.18, 0.38),
                           (high(cut(pistol, 1.185, 0.09), 500), 0.5, 0.62), (high(cut(first, 0.795, 0.4), 250), 0.4, 0.7)), 0.16, down=0.1)
    # The blast: our rifle recordings played three to four times slower, the push of deep air, and falling grit.
    near, far = shots('AK-47', 'C_28P.wav'), shots('AK-47', 'C_34P.wav')
    boom = fall(low(resample(near[0], 3.4), 2600), 1.7)
    crack = fall(high(squash(near[1 % len(near)][:int(0.09 * RATE)], 3), 900), 0.12)
    grit = high(resample(whole(foot('gravel', 1)), 1.1), 700)
    more = high(resample(whole(foot('gravel', 3)), 0.9), 900)
    add('bomb-blast', squash(mix((boom, 1, 0), (crack, 0.5, 0), (thump(95, 27, 1.1), 0.9, 0.004), (low(dust(0.9, 3500), 1500), 1.2, 0.01),
                                 (fall(grit, 0.8), 0.16, 0.5), (fall(more, 0.8), 0.12, 0.85)), 1.8), 0.4, down=0.4)
    roll = low(resample(far[0], 3.0), 900)[int(0.12 * RATE):int(3.6 * RATE)]
    add('bomb-rumble', fall(roll * np.minimum(1, np.arange(len(roll)) / (0.12 * RATE)), 3.4), 0.16, down=0.9)

    # ---- One file for everything, with a little silence between the clips
    gap = np.zeros(int(0.02 * RATE))
    pieces, where, at = [gap], {}, len(gap)
    for name in sorted(clips):
        where[name] = []
        for x in clips[name]:
            where[name].append([round(at / RATE, 6), round(len(x) / RATE, 6)])
            pieces += [x, gap]
            at += len(x) + len(gap)
            if REST:
                write(os.path.join(REST[0], f'{name}-{len(where[name])}.wav'), x, aud.CONTAINER_WAV, aud.CODEC_PCM)
    out = os.path.join(ROOT, 'public', 'assets', 'sounds.flac')
    write(out, np.concatenate(pieces), aud.CONTAINER_FLAC, aud.CODEC_FLAC)
    with open(os.path.join(ROOT, 'src', 'client', 'audio', 'clips.json'), 'w', newline='\n') as f:
        f.write('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in where.items()) + '\n}\n')
    print(f'PACKED {sum(map(len, clips.values()))} clips, {at / RATE:.1f} s, {os.path.getsize(out) / 1e6:.2f} MB')
    for name in sorted(clips):
        print(f'{name:16s} {len(clips[name])}  ' + '  '.join(f'{len(x) / RATE:.2f}s pk {np.abs(x).max():.2f} {20 * np.log10(loudness(x)):.0f}dB' for x in clips[name][:4]))


def write(path, x, container, codec):
    aud.Sound.buffer(x.astype(np.float32)[:, None], RATE).write(path, RATE, 1, aud.FORMAT_S16, container, codec, 0)


with tempfile.TemporaryDirectory() as temp:
    for archive, folder in [('footsteps', 'foot'), ('dailysounds', 'daily'), ('thwack', 'thwack')]:
        # zipfile drops leading slashes and "..", so nothing can land outside the folder.
        zipfile.ZipFile(os.path.join(SRC, f'{archive}.zip')).extractall(os.path.join(temp, folder))
    guns = os.path.join(temp, 'Prepared SFX Library')
    tar = os.path.join(os.environ.get('SystemRoot', ''), 'System32', 'tar.exe')
    # Windows' own tar can open 7z files.
    subprocess.run([tar if os.path.exists(tar) else 'bsdtar', '-xf', os.path.join(SRC, 'guns.7z'), '-C', temp,
                    'Prepared SFX Library/AK-47/C_28P.wav', 'Prepared SFX Library/AK-47/C_34P.wav',
                    'Prepared SFX Library/Walther PPQ/X_31P.wav', 'Prepared SFX Library/Walther PPQ/X_39P.wav'], check=True)
    main()
