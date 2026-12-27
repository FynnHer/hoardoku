"""Instruments, effects and mp3 export for Hoardoku's audio. Everything is synthesised; no samples."""
import subprocess
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt, sosfiltfilt

SR = 44100
rng = np.random.default_rng(1720)

NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name):
    """'Bb4' -> 70"""
    accidental = {"#": 1, "b": -1}.get(name[1], 0)
    return NAMES[name[0]] + accidental + 12 * (int(name[-1]) + 1)


def hz(m):
    return 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)


def t_axis(seconds):
    return np.arange(int(seconds * SR)) / SR


def noise(n):
    return rng.standard_normal(n)


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        sos = butter(order, [lo, hi], "band", fs=SR, output="sos")
    elif lo:
        sos = butter(order, lo, "high", fs=SR, output="sos")
    else:
        sos = butter(order, hi, "low", fs=SR, output="sos")
    return sosfilt(sos, x)


def resonator(x, f, q, gain=1.0):
    """One body resonance: a peak of height `gain` at f."""
    w = 2 * np.pi * f / SR
    a = np.sin(w) / (2 * q)
    return gain * lfilter([a, 0, -a], [1 + a, -2 * np.cos(w), 1 - a], x)


def add(buf, sound, at, gain=1.0, pan=0.0):
    """Mix a mono sound into a stereo buffer. pan runs from -1 to 1."""
    i = max(0, int(at * SR))
    n = min(len(sound), buf.shape[1] - i)
    if n <= 0:
        return
    angle = (pan + 1) * np.pi / 4
    buf[0, i:i + n] += sound[:n] * gain * np.cos(angle) * 1.414
    buf[1, i:i + n] += sound[:n] * gain * np.sin(angle) * 1.414


# ---------- instruments ----------

def pluck(m, seconds, velocity=0.8, bright=0.5, sustain=3.0, body=(105, 210, 390)):
    """Karplus-Strong string. sustain is the seconds until it has faded by 60 dB."""
    f = float(hz(m))
    n = int(seconds * SR)
    period = SR / f - 0.5  # the averaging filter in the loop adds half a sample
    whole = int(period)
    frac = period - whole
    excite = noise(whole + 1)
    excite = lfilter([1 - 0.75 * (1 - bright)], [1, -0.75 * (1 - bright)], excite)
    k = max(2, int(whole * 0.18))  # where along the string the finger plucks
    excite = excite - np.concatenate([np.zeros(k), excite[:-k]])
    x = np.zeros(n)
    x[:min(n, len(excite))] = excite[:n]
    g = 10 ** (-3 / (f * sustain))
    loop = np.zeros(whole + 3)
    loop[0] = 1
    loop[whole] = -g * 0.5 * (1 - frac)
    loop[whole + 1] = -g * 0.5
    loop[whole + 2] = -g * 0.5 * frac
    y = lfilter([1], loop, x)
    y = y + sum(resonator(y, b, 4, 0.7) for b in body)
    y /= np.max(np.abs(y)) + 1e-9
    fade = min(n, int(0.06 * SR))
    y[-fade:] *= np.linspace(1, 0, fade)
    attack = int(0.0015 * SR)
    y[:attack] *= np.linspace(0, 1, attack)
    return y * velocity


def line(notes, eighth, total, glide=0.035, vib_depth=0.18, vib_rate=5.4, attack=0.07, gap=0.03, late=0.0):
    """Turn [(midi or None, start, length, velocity)] in eighths into smooth pitch, loudness and vibrato."""
    n = int(total * SR)
    pitch = np.zeros(n)
    amp = np.zeros(n)
    vib = np.zeros(n)
    last = next(m for m, *_ in notes if m is not None)
    pos = 0
    for m, start, length, vel in notes:
        if m is None:
            continue
        a = int((start * eighth + late + rng.normal(0, 0.007)) * SR)
        a = max(a, pos)
        b = min(n, int(((start + length) * eighth - gap) * SR))
        if b <= a:
            continue
        pitch[pos:a] = last
        k = min(b - a, int(glide * SR))
        pitch[a:b] = m
        pitch[a:a + k] = last + (m - last) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k)))
        dur = (b - a) / SR
        t = np.arange(b - a) / SR
        rise = np.clip(t / attack, 0, 1) ** 0.7
        swell = 0.82 + 0.18 * np.sin(np.pi * np.clip(t / dur, 0, 1))
        amp[a:b] = vel * rise * swell
        vib[a:b] = np.clip((t - 0.18) / 0.35, 0, 1)
        last, pos = m, b
    pitch[pos:] = last
    # smoothing the loudness rounds off the note ends
    amp = np.clip(sosfiltfilt(butter(1, 7, fs=SR, output="sos"), amp), 0, None)
    t = np.arange(n) / SR
    drift = sosfiltfilt(butter(1, 1.5, fs=SR, output="sos"), noise(n)) * 6
    rate = vib_rate * (1 + 0.05 * np.sin(2 * np.pi * 0.31 * t))
    pitch = pitch + vib_depth * vib * np.sin(2 * np.pi * np.cumsum(rate) / SR) + 0.03 * np.clip(drift, -1, 1)
    return pitch, amp


def harmonics(pitch, partials, detune=0.0):
    f = hz(pitch + detune / 100)
    phase = 2 * np.pi * np.cumsum(f) / SR
    out = np.zeros(len(pitch))
    for k, level in enumerate(partials, 1):
        out += level * np.sin(k * phase + k * 0.7) * (k * f < 15000)
    return out


def bowed(notes, eighth, total, low=False, **kw):
    """Fiddle, or cello with low=True."""
    pitch, amp = line(notes, eighth, total, attack=0.11 if low else 0.08, vib_depth=0.16 if low else 0.2, **kw)
    k = np.arange(1, 25)
    saw = harmonics(pitch, 1 / k ** 1.15)
    hiss = band(noise(len(saw)), 1200, 6000) * 0.05
    x = (saw + hiss) * amp
    formants = ([(110, 3, .9), (220, 4, .8), (400, 4, .6), (900, 3, .35), (1900, 3, .16)] if low else
                [(280, 5, .8), (470, 5, .9), (720, 4, .6), (1150, 3, .5), (2600, 2.2, .33)])
    y = 0.22 * x + sum(resonator(x, *f) for f in formants)
    return band(y, None, 4200 if low else 6500, 1)


def whistle(notes, eighth, total, **kw):
    """Wooden low whistle: nearly pure, with breath."""
    pitch, amp = line(notes, eighth, total, glide=0.022, vib_depth=0.13, vib_rate=4.8, attack=0.05, **kw)
    tone = harmonics(pitch, [1, .22, .1, .03, .012])
    breath = band(noise(len(tone)), 900, 3800) * 0.07
    return (tone + breath) * amp


def concertina(notes, eighth, total, attack=0.06, **kw):
    """Two reeds per note, slightly out of tune with each other."""
    pitch, amp = line(notes, eighth, total, glide=0.004, vib_depth=0.0, attack=attack, **kw)
    k = np.arange(1, 19)
    reed = np.where(k % 2 == 1, 1.0, 0.62) / k ** 0.95
    x = (harmonics(pitch, reed, -4) + harmonics(pitch, reed, 5)) * amp
    y = 0.35 * x + resonator(x, 620, 1.5, .5) + resonator(x, 1500, 2, .35)
    return band(y, None, 3800, 1) * 0.5


def drum(f=82, seconds=0.7, slap=0.25):
    """Frame drum: a falling thump with skin overtones."""
    t = t_axis(seconds)
    bend = f * (1 + 0.5 * np.exp(-t * 38))
    phase = 2 * np.pi * np.cumsum(bend) / SR
    y = np.sin(phase) * np.exp(-t * 7.5)
    for ratio, level, decay in [(1.59, .35, 12), (2.14, .25, 16), (2.65, .14, 21), (3.5, .08, 28)]:
        y += level * np.sin(ratio * phase) * np.exp(-t * decay)
    return y + slap * band(noise(len(t)), 500, 3500) * np.exp(-t * 70)


def shaker(seconds=0.09, level=1.0):
    t = t_axis(seconds)
    return level * band(noise(len(t)), 4500, 11000) * np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 2 * 0.3


def modal(modes, seconds):
    """Struck object from [(frequency, level, decay per second)]."""
    t = t_axis(seconds)
    return sum(a * np.sin(2 * np.pi * f * t + i) * np.exp(-t * d) for i, (f, a, d) in enumerate(modes)) * np.clip(t / 0.0008, 0, 1)


# ---------- space and output ----------

def room(seconds=1.6, dark=3200, seed=5):
    r = np.random.default_rng(seed)
    t = t_axis(seconds)
    ir = np.stack([band(r.standard_normal(len(t)) * np.exp(-t * 6.9 / seconds), 180, dark, 1) for _ in range(2)])
    ir[:, :int(0.012 * SR)] = 0
    return ir / np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))


def reverb(stereo, wet=0.25, ir=None):
    ir = room() if ir is None else ir
    tail = np.stack([fftconvolve(stereo[c], ir[c])[:stereo.shape[1]] for c in range(2)])
    return stereo + wet * tail


def finish(x, peak=0.8, fade=0.05):
    x = np.atleast_2d(x).copy()
    x = np.stack([band(c, 35, None, 2) for c in x])
    k = int(fade * SR)
    x[:, -k:] *= np.linspace(1, 0, k)
    return x / np.max(np.abs(x)) * peak if peak else x


def save(x, path, kbps):
    """Write mp3. Every file goes through the same encoder, so all start with the same tiny delay and stay in step."""
    x = np.atleast_2d(x)
    if np.max(np.abs(x)) > 0.99:
        raise ValueError(f"{path} would clip")
    pcm = (x.T * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(SR), "-ac", str(x.shape[0]), "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-map_metadata", "-1", str(path)], input=pcm, check=True)
