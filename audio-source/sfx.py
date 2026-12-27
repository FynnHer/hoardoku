"""Renders Hoardoku's sound effects, tuned to the music's D minor. python3 sfx.py <output folder>"""
import sys
from pathlib import Path
import numpy as np
from synth import (SR, add, band, bowed, concertina, drum, finish, hz, midi, modal, noise, pluck, resonator,
                   reverb, rng, room, save, t_axis, whistle)

SMALL = room(0.7, 4500, 8)
CAVE = room(2.2, 2600, 9)


def stage(seconds):
    return np.zeros((2, int(seconds * SR)))


def env(seconds, attack, decay):
    t = t_axis(seconds)
    return np.clip(t / attack, 0, 1) * np.exp(-t * decay)


def knock(f=210, seconds=0.16):
    """Knuckle on a ship's plank."""
    return modal([(f, 1, 38), (f * 2.3, .5, 55), (f * 4.1, .3, 80), (f * 6.7, .12, 110)], seconds)


def coin(f):
    return modal([(f, .8, 13), (f * 1.52, .6, 17), (f * 2.41, .5, 22), (f * 3.18, .25, 30)], 0.45)


def quill(seconds, strokes):
    """Pen scratches on parchment."""
    x = band(noise(int(seconds * SR)), 1700, 6500)
    grain = 0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 95 * t_axis(seconds) + 3 * np.sin(40 * t_axis(seconds))))
    shape = np.zeros(len(x))
    for start, length in strokes:
        a, n = int(start * SR), int(length * SR)
        shape[a:a + n] = np.sin(np.pi * np.linspace(0, 1, n)) ** 0.7
    paper = resonator(x, 750, 2, 1.0)
    return (x * grain + paper) * shape


def bellnote(name, seconds=1.4):
    """Soft music-box tine."""
    f = float(hz(midi(name)))
    return modal([(f, 1, 3.6), (f * 2, .28, 6), (f * 3.01, .16, 9), (f * 5.4, .1, 20)], seconds)


def melody(text):
    notes, pos = [], 0
    for item in text.split():
        name, length = item.split(":")
        notes.append((None if name == "r" else midi(name), pos, float(length), 0.9))
        pos += float(length)
    return notes


def dig():
    """Spade into sand, then the lid of a chest."""
    b = stage(0.5)
    t = t_axis(0.16)
    add(b, band(noise(len(t)), 500, 3800) * np.sin(np.pi * t / 0.16) ** 0.8 * np.exp(-t * 11), 0, 1.5)
    add(b, drum(105, 0.35, 0.3), 0.07, 0.45)
    for f, level in ((260, .5), (540, .6), (910, .35)):
        add(b, knock(f), 0.075, level)
    return reverb(b, 0.12, SMALL)


def coins():
    b = stage(1.3)
    for i in range(15):
        add(b, coin(rng.uniform(2300, 4700)), 0.03 + 0.62 * (i / 15) ** 1.35 + rng.uniform(0, 0.025), rng.uniform(0.2, 0.55) * (1 - i / 26), rng.uniform(-0.6, 0.6))
    return reverb(b, 0.2, SMALL)


def gem():
    b = stage(1.7)
    for i, n in enumerate(("A5", "D6", "F6", "A6", "D7")):
        add(b, bellnote(n), i * 0.055, 0.5 - i * 0.05, -0.5 + i * 0.25)
    return reverb(b, 0.4, CAVE)


def goblet():
    b = stage(1.7)
    add(b, modal([(587, 1, 3.2), (1391, .7, 4.5), (2510, .45, 7), (3890, .25, 11)], 1.6), 0, 0.6)
    add(b, modal([(592, .6, 3.2), (1398, .4, 5)], 1.5), 0.005, 0.4, 0.4)
    return reverb(b, 0.3, CAVE)


def pearl():
    b = stage(1.4)
    for i, at in enumerate((0, 0.17, 0.29, 0.37, 0.42)):  # one pearl bouncing to rest
        add(b, modal([(1175 + 25 * i, 1, 26), (2960, .4, 40)], 0.3), at, 0.65 * 0.68 ** i, -0.3 + i * 0.15)
    add(b, bellnote("D6"), 0.02, 0.25)
    return reverb(b, 0.4, CAVE)


def relic():
    """Something old and strange: a hollow wooden rattle and a low hum."""
    b = stage(1.8)
    for i in range(7):
        add(b, knock(rng.uniform(420, 720), 0.12), i * 0.055 + rng.uniform(0, 0.015), 0.42 - i * 0.04, rng.uniform(-0.5, 0.5))
    t = t_axis(1.7)
    hum = sum(np.sin(2 * np.pi * f * t + i) for i, f in enumerate((146.8, 220.6, 349.2, 440.9))) * np.sin(np.pi * t / 1.7) ** 1.5
    add(b, hum, 0.05, 0.13)
    return reverb(b, 0.45, CAVE)


def bell(f=587.3, seconds=2.2):
    """Ship's bell."""
    return modal([(f * .5, .3, 1.9), (f, 1, 2.2), (f * 1.19, .5, 3), (f * 1.5, .35, 3.6), (f * 2, .6, 3.4), (f * 2.74, .35, 6), (f * 3.76, .2, 9)], seconds)


def rare():
    """A longer glow for special finds."""
    b = stage(3)
    for i, n in enumerate(("D5", "F5", "A5", "D6", "F6", "A6", "D7")):
        add(b, bellnote(n, 2), i * 0.085, 0.42, -0.6 + i * 0.2)
    for n, pan in (("D4", -.4), ("A4", 0), ("F5", .4)):
        add(b, concertina([(midi(n), 0, 8, .8)], 0.24, 2.6, attack=0.5), 0.1, 0.16, pan)
    add(b, coins()[0], 0.15, 0.4)
    return reverb(b, 0.45, CAVE)


def mistake():
    """A dull cannon thump and a groaning low string."""
    b = stage(1.1)
    add(b, drum(62, 0.8, 0.5), 0, 0.6)
    crack = t_axis(0.3)
    add(b, band(noise(len(crack)), 450, 2600) * np.exp(-crack * 16), 0, 0.9)  # splintering wood, heard even on a phone
    add(b, knock(470, 0.2), 0.01, 0.7)
    t = t_axis(0.7)
    f = 233 * 2 ** (-t * 3.2 / 12)
    phase = 2 * np.pi * np.cumsum(f) / SR
    groan = sum(np.sin(k * phase) / k for k in range(1, 9)) + sum(np.sin(k * phase * 1.059) / k for k in range(1, 7))
    add(b, band(groan, 280, 2400) * env(0.7, 0.03, 5), 0.04, 0.4)
    return reverb(b, 0.25, SMALL)


def undo():
    """Rope running back through a block."""
    t = t_axis(0.26)
    x = band(noise(len(t)), 600, 3200) * (0.4 + 0.6 * (np.sin(2 * np.pi * (26 * t + 45 * t * t)) > 0)) * np.sin(np.pi * t / 0.26)
    b = stage(0.4)
    add(b, x, 0, 0.7)
    add(b, knock(330, 0.1), 0.2, 0.35)
    return reverb(b, 0.1, SMALL)


def hint():
    """A message in a bottle: the cork pops and a phrase floats out."""
    b = stage(2)
    t = t_axis(0.09)
    add(b, np.sin(2 * np.pi * np.cumsum(330 + 5200 * t) / SR) * np.exp(-t * 45), 0, 0.7)
    for i, n in enumerate(("A5", "G5", "D6")):
        add(b, bellnote(n), 0.12 + i * 0.13, 0.4, -0.3 + i * 0.3)
    return reverb(b, 0.4, CAVE)


def start():
    """Two strokes of the ship's bell."""
    b = stage(2.6)
    add(b, bell(), 0, 0.5, -0.1)
    add(b, bell(), 0.33, 0.62, 0.1)
    return reverb(b, 0.25, CAVE)


def pause():
    """Anchor chain and a splash."""
    b = stage(1.4)
    for i in range(8):
        add(b, modal([(rng.uniform(900, 1300), 1, 45), (rng.uniform(2100, 2900), .5, 60)], 0.12), i * 0.05, 0.3, 0.1)
    t = t_axis(0.8)
    add(b, band(noise(len(t)), 350, 2600) * np.clip(t / 0.03, 0, 1) * np.exp(-t * 6), 0.42, 0.55)
    return reverb(b, 0.25, SMALL)


def win():
    """The crew's cheer: a major-key turn of the harbour theme."""
    e = 0.135
    total = 6.4
    b = stage(total)
    tune = melody("D5:2 A4:1 D5:2 F#5:1 A5:3 F#5:2 A5:1 B5:2 G5:1 E5:2 G5:1 F#5:2 E5:1 C#5:3 D5:1 E5:1 F#5:1 D6:7")
    add(b, bowed(tune, e, total), 0, 0.42, -0.25)
    add(b, whistle([(m and m + 12, *r) for m, *r in tune], e, total), 0, 0.13, 0.35)
    for bar, chord in enumerate(("D3 F#3 A3 D4", "D3 A3 D4 F#4", "G2 G3 B3 E4", "A2 E3 A3 C#4", "D3 A3 D4 F#4", "D3 A3 D4 F#4")):
        names = chord.split()
        held = 9 if bar == 5 else 5
        for i, n in enumerate(names):
            add(b, concertina([(midi(n), 0, held, .8)], e, 1.6, attack=0.02), bar * 6 * e, 0.1 if bar == 4 else 0.13, -0.4 + i * 0.25)
            for beat in (0, 3):
                add(b, pluck(midi(n), 1.2, 0.8, 0.5), (bar * 6 + beat) * e + i * 0.012, 0.22, 0.3)
        add(b, drum(80), bar * 6 * e, 0.55)
        add(b, drum(110, 0.4, 0.5), (bar * 6 + 3) * e, 0.35)
    for i in range(30):
        add(b, coin(rng.uniform(2300, 4800)), 4.0 + 1.4 * i / 30 + rng.uniform(0, 0.03), rng.uniform(0.05, 0.16), rng.uniform(-0.8, 0.8))
    return reverb(b, 0.3, CAVE)


def loss():
    """A far cannon, a tolling bell and the ship going under."""
    b = stage(4.6)
    add(b, drum(55, 1, 0.7), 0, 0.9)
    add(b, bell(293.7, 3), 0.35, 0.4)
    add(b, bell(277.2, 3), 1.35, 0.32)
    add(b, bowed(melody("A3:2 F3:2 D3:6"), 0.3, 4, low=True), 0.3, 0.4)
    for i in range(26):
        at = 1.2 + 2.6 * (i / 26) ** 0.8 + rng.uniform(0, 0.08)
        t = t_axis(0.09)
        f = rng.uniform(280, 700)
        add(b, np.sin(2 * np.pi * np.cumsum(f + 3500 * t) / SR) * np.sin(np.pi * t / 0.09), at, rng.uniform(0.04, 0.16), rng.uniform(-0.5, 0.5))
    return reverb(b, 0.4, CAVE)


def secret():
    """Easter egg: a tipsy little hornpipe."""
    e = 0.125
    total = 9.2
    tune = melody("D5:1.3 E5:.7 F5:1.3 D5:.7 A5:2 A4:2 Bb4:1.3 D5:.7 C5:1.3 Bb4:.7 A4:4 G4:1.3 Bb4:.7 D5:1.3 G5:.7 F5:1.3 D5:.7 C5:2 "
                  "E5:1.3 C#5:.7 A4:1.3 C#5:.7 D5:4 D5:1.3 F5:.7 A5:1.3 F5:.7 D6:2 A5:2 G5:1.3 Bb5:.7 A5:1.3 G5:.7 F5:2 D5:2 E5:1.3 F5:.7 E5:1.3 C#5:.7 D5:2 A4:2 D5:4")
    b = stage(total)
    add(b, concertina(tune, e, total, attack=0.015), 0, 0.42, -0.15)
    add(b, whistle([(m and m + 12, *r) for m, *r in tune], e, total, late=0.02), 0, 0.12, 0.4)
    roots = "D3 D3 Bb2 A2 G2 F2 A2 D3 D3 D3 G2 D3 A2 D3 D3".split()
    for i, r in enumerate(roots):
        at = i * 4 * e
        add(b, pluck(midi(r), 0.7, 0.9, 0.25), at, 0.45)
        for n in (7, 12):
            add(b, pluck(midi(r) + 12 + n, 0.35, 0.6, 0.5, 1), at + 2 * e, 0.25, 0.3)
        add(b, drum(85), at, 0.4)
        add(b, knock(240), at + 2 * e, 0.4, 0.2)
    return reverb(b, 0.2, SMALL)


def gull(calls):
    """A distant gull."""
    b = stage(3.2)
    at = 0.05
    for length, top in calls:
        t = t_axis(length)
        x = t / length
        f = top * (0.72 + 0.28 * np.sin(np.pi * np.clip(x * 1.5, 0, 1)) - 0.12 * x)
        phase = 2 * np.pi * np.cumsum(f * (1 + 0.012 * np.sin(2 * np.pi * 31 * t))) / SR
        cry = sum(a * np.sin(k * phase) for k, a in ((1, 1), (2, .7), (3, .45), (4, .2)))
        add(b, cry * np.sin(np.pi * x) ** 0.6, at, 0.3, 0.3)
        at += length + 0.09
    return reverb(np.stack([band(c, 600, 4200, 1) for c in b]), 1.0, CAVE)


def creak(f0, seconds):
    """Hull timber: a slow stick-slip rasp through wooden resonances."""
    t = t_axis(seconds)
    f = f0 * (1 + 0.5 * np.sin(np.pi * t / seconds) + 0.12 * np.sin(2 * np.pi * 1.7 * t))
    ticks = np.diff(np.floor(np.cumsum(f) / SR), prepend=0) * rng.uniform(0.5, 1, len(t))
    x = sum(resonator(ticks, r, 14, g) for r, g in ((310, 1), (520, .8), (870, .6), (1430, .35)))
    b = stage(seconds + 1)
    add(b, x * np.sin(np.pi * t / seconds), 0, 1, -0.3)
    return reverb(b, 0.5, CAVE)


# name: (sound, peak level, stereo, kbps)
SOUNDS = {
    "tap": (lambda: knock(330, 0.1), .35, False, 64),
    "mark1": (lambda: quill(0.17, [(0, .06), (.085, .07)]), .4, False, 64),
    "mark2": (lambda: quill(0.16, [(0, .055), (.075, .075)]), .4, False, 64),
    "mark3": (lambda: quill(0.18, [(0, .07), (.095, .065)]), .4, False, 64),
    "unmark": (lambda: quill(0.2, [(0, .19)]) * 0.7, .26, False, 64),
    "dig": (dig, .7, False, 64),
    "note": (lambda: reverb(np.stack([bellnote("D5", 1.6)] * 2), .25, SMALL), .4, False, 64),
    "coins": (coins, .5, True, 80), "gem": (gem, .45, True, 80), "goblet": (goblet, .45, True, 80),
    "pearl": (pearl, .5, True, 80), "relic": (relic, .5, True, 80),
    "bell": (lambda: reverb(np.stack([bell(880, 1.8)] * 2), .3, CAVE), .4, True, 80),
    "rare": (rare, .6, True, 80),
    "mistake": (mistake, .75, False, 64), "undo": (undo, .35, False, 64), "hint": (hint, .45, True, 80),
    "start": (start, .45, True, 80), "pause": (pause, .4, False, 64),
    "win": (win, .8, True, 96), "loss": (loss, .75, True, 80), "secret": (secret, .7, True, 80),
    "gull1": (lambda: gull([(.55, 1500), (.35, 1650), (.3, 1600), (.28, 1520)]), .3, True, 64),
    "gull2": (lambda: gull([(.8, 1350), (.5, 1420)]), .3, True, 64),
    "creak1": (lambda: creak(26, 1.7), .3, False, 64), "creak2": (lambda: creak(17, 2.3), .3, False, 64),
}


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, (make, peak, stereo, kbps) in SOUNDS.items():
        x = np.atleast_2d(make())
        if not stereo and len(x) == 2:
            x = x.mean(axis=0, keepdims=True)
        save(finish(x, peak, min(0.05, x.shape[1] / SR / 4)), out / f"{name}.mp3", kbps)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
