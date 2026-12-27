"""Composes and renders Hoardoku's music: six sections in D minor. Four roll along in 6/8,
"moonwatch" is a slow air in 4/4 and "tavern" a quick reel. All last exactly as long.

Each section is a backing track plus two alternative lead tracks. audio.js shuffles
and layers them, so the piece keeps changing. python3 music.py <output folder> [section or "percussion" ...]
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
import synth
from synth import SR, add, band, bowed, concertina, drum, finish, midi, noise, pluck, reverb, rng, room, save, shaker, whistle

EIGHTH = 60 / 72 / 3   # 72 dotted quarters a minute
BARS = 16
LENGTH = BARS * 6 * EIGHTH
TOTAL = LENGTH + 2.6   # room for the last notes to ring into the next section

CHORDS = {
    "Dm": "D2 A2 D3 F3 A3 D4", "C": "C2 G2 C3 E3 G3 C4", "Bb": "Bb1 F2 Bb2 D3 F3 Bb3", "F": "F2 C3 F3 A3 C4 F4",
    "Gm": "G2 D3 G3 Bb3 D4 G4", "A": "A1 E2 A2 C#3 E3 A3", "Am": "A1 E2 A2 C3 E3 A3", "G": "G2 D3 G3 B3 D4 G4",
    "Eb": "Eb2 Bb2 Eb3 G3 Bb3 Eb4",
}

# Melodies: one bar per group, note:eighths, r = rest.
SECTIONS = {
    "harbour": dict(
        chords="Dm Dm C C Bb F Gm A Dm Dm C F Gm Dm A Dm",
        melody="""D5:3 A4:2 G4:1 | F4:2 G4:1 A4:3 | C5:3 G4:2 F4:1 | E4:2 F4:1 G4:3 | Bb4:2 A4:1 Bb4:2 D5:1 | C5:2 A4:1 F4:3 | G4:2 A4:1 Bb4:2 G4:1 | A4:3 E4:3 |
                  D5:3 A4:2 G4:1 | F4:2 A4:1 D5:3 | E5:3 C5:2 G4:1 | A4:2 C5:1 F5:3 | D5:2 Bb4:1 G4:2 Bb4:1 | A4:2 F4:1 D4:2 F4:1 | E4:2 F4:1 E4:2 C#4:1 | D4:6""",
        style="roll", leads=("fiddle", "whistle")),
    "fairwind": dict(
        chords="F C Dm Bb F C Bb C F C Dm Am Bb F Gm A",
        melody="""C5:2 A4:1 C5:2 F5:1 | E5:3 C5:3 | D5:2 C5:1 A4:2 C5:1 | D5:5 r:1 | C5:2 A4:1 F4:2 A4:1 | G4:3 C5:3 | Bb4:2 A4:1 G4:2 F4:1 | G4:5 r:1 |
                  A4:2 C5:1 F5:2 G5:1 | G5:2 E5:1 C5:3 | F5:2 E5:1 D5:2 A4:1 | C5:3 A4:3 | Bb4:2 C5:1 D5:2 F5:1 | C5:3 A4:3 | Bb4:2 A4:1 G4:2 Bb4:1 | A4:3 C#5:3""",
        style="waltz", leads=("concertina", "fiddle")),
    "deepwater": dict(
        chords="Dm Bb Gm Dm Bb F Gm A Dm C Bb Gm Eb Dm A Dm",
        melody="""D4:4 E4:1 F4:1 | F4:3 D4:3 | G4:3 Bb4:2 A4:1 | A4:3 F4:3 | D4:2 F4:1 Bb4:3 | A4:2 G4:1 F4:3 | G4:2 F4:1 E4:2 D4:1 | E4:3 C#4:3 |
                  D4:2 F4:1 A4:3 | G4:2 E4:1 C4:3 | D4:2 F4:1 Bb4:2 C5:1 | D5:3 Bb4:3 | Bb4:2 G4:1 Eb4:3 | F4:3 A4:3 | G4:2 E4:1 C#4:2 E4:1 | D4:6""",
        style="drone", leads=("cello", "whistle")),
    "lagoon": dict(
        chords="Dm G Dm G Bb F C Dm Gm C F Bb Gm A Dm Dm",
        melody="""r:3 A4:3 | B4:3 D5:3 | A4:5 r:1 | r:3 G4:3 | F4:3 Bb4:3 | A4:3 C5:3 | G4:5 r:1 | r:6 |
                  r:3 D5:3 | E5:3 C5:3 | A4:5 r:1 | r:3 F4:3 | G4:3 Bb4:3 | A4:3 C#5:3 | D5:6 | r:6""",
        style="harp", leads=("whistle", "fiddle")),
    "moonwatch": dict(
        chords="Dm Bb F C Gm Dm A Dm", bars=8, meter=8,
        melody="""A4:3 D5:1 F5:4 | D5:3 C5:1 Bb4:4 | A4:3 C5:1 F5:3 E5:1 | E5:2 D5:2 C5:4 | Bb4:3 C5:1 D5:2 G5:2 | F5:3 E5:1 D5:4 | C#5:3 D5:1 E5:2 C#5:2 | D5:6 r:2""",
        style="air", leads=("cello", "concertina")),
    "tavern": dict(
        chords="Dm Dm C C Dm Dm Gm A F C Dm Am Bb Gm A Dm", meter=8,
        melody="""D5:2 A4:1 D5:1 F5:2 D5:2 | A4:2 F4:1 A4:1 D5:4 | C5:2 G4:1 C5:1 E5:2 C5:2 | G4:2 E4:1 G4:1 C5:4 | D5:1 E5:1 F5:1 E5:1 D5:2 A4:2 | F5:2 D5:1 F5:1 A5:4 | G5:2 F5:1 D5:1 Bb4:2 D5:2 | C#5:2 E5:2 A4:4 |
                  A5:2 F5:1 C5:1 F5:2 A5:2 | G5:2 E5:1 C5:1 G5:4 | F5:2 D5:1 A4:1 D5:2 F5:2 | E5:2 C5:1 A4:1 E5:4 | D5:1 F5:1 D5:1 C5:1 Bb4:2 D5:2 | G4:2 Bb4:1 D5:1 G5:4 | E5:2 C#5:1 E5:1 A4:2 C#5:2 | D5:6 r:2""",
        style="reel", leads=("mandolin", "whistle")),
}


def read_melody(text, bars, meter):
    notes, pos = [], 0
    for i, bar in enumerate(text.split("|")):
        start = pos
        for item in bar.split():
            name, length = item.split(":")
            accent = 0.95 if (pos - start) == 0 else 0.82
            phrase = 0.88 + 0.12 * np.sin(np.pi * ((i % 4) + 0.5) / 4)
            notes.append((None if name == "r" else midi(name), pos, int(length), accent * phrase))
            pos += int(length)
        if pos - start != meter:
            raise ValueError(f"bar {i + 1} has {pos - start} eighths")
    if pos != bars * meter:
        raise ValueError(f"{pos} eighths in all")
    return notes


SCALE = [0, 2, 4, 5, 7, 9, 10]  # D minor, as pitch classes


def ornament(notes):
    """Folk ornaments for the second lead: quick grace notes and a few passing notes."""
    out = []
    for i, (m, start, length, vel) in enumerate(notes):
        following = notes[i + 1][0] if i + 1 < len(notes) else None
        if m is None:
            out.append((m, start, length, vel))
        elif length == 3 and following and abs(following - m) in (3, 4):
            step = 1 if following > m else -1
            passing = next(p for p in range(m + step, following, step) if p % 12 in SCALE)
            out += [(m, start, 2, vel), (passing, start + 2, 1, vel * 0.8)]
        elif length >= 2 and i % 3 == 0:
            upper = next(p for p in range(m + 1, m + 4) if p % 12 in SCALE)
            out += [(upper, start, 0.28, vel * 0.7), (m, start + 0.28, length - 0.28, vel)]
        else:
            out.append((m, start, length, vel))
    return out


def lead(instrument, notes, eighth):
    if instrument == "cello":
        return bowed([(m and m - 12, *rest) for m, *rest in notes], eighth, TOTAL, low=True)
    if instrument == "mandolin":
        buf = np.zeros((2, int(TOTAL * SR)))
        for m, start, length, vel in notes:
            for i in range(2 if m else 0):  # two strings to a note, not quite together
                add(buf, pluck(m + i * 0.05, 1.3, vel, 0.6, 1.8, body=(240, 480, 900)), start * eighth + i * 0.012 + abs(rng.normal(0, 0.006)), 0.5)
        return buf[0]
    if instrument == "fiddle":
        return bowed(notes, eighth, TOTAL)
    if instrument == "whistle":
        return whistle(notes, eighth, TOTAL)
    return concertina(notes, eighth, TOTAL)


def pads(buf, chords, voices, gain, instrument, swell=0.35, bar_seconds=6 * EIGHTH):
    """Held chords, each voice its own player; common notes are held across bars."""
    for v, pan in zip(voices, (-0.5, 0.15, 0.55)):
        notes = []
        for bar, chord in enumerate(chords):
            m = midi(chord[v])
            if notes and notes[-1][0] == m and notes[-1][2] < 12:
                notes[-1] = (m, notes[-1][1], notes[-1][2] + 6, notes[-1][3])
            else:
                notes.append((m, bar * 6, 6, 0.8))
        if instrument == "strings":
            sound = bowed(notes, bar_seconds / 6, TOTAL, low=True)
        else:
            sound = concertina(notes, bar_seconds / 6, TOTAL, attack=swell)
        add(buf, sound, 0, gain, pan)


def backing(style, chords, meter, eighth):
    buf = np.zeros((2, int(TOTAL * SR)))
    for bar, chord in enumerate(chords):
        tones = [midi(c) for c in chord]
        at = lambda e: (bar * meter + e) * eighth + abs(rng.normal(0, 0.008))
        def string(e, m, vel, bright=0.42, pan=-0.25, seconds=2.4, sustain=3.2):
            add(buf, pluck(m, seconds, vel * rng.uniform(0.88, 1.05), bright, sustain), at(e), 0.34, pan)
        def bass(e, m, vel=0.8):
            add(buf, pluck(m, 1.6, vel, 0.22, 2.6, body=(75, 140, 260)), at(e), 0.5, 0.05)
        root = tones[0] if tones[0] >= 33 else tones[0] + 12
        if style == "roll":
            order = [0, 2, 3, 4, 3, 2] if bar % 2 == 0 else [0, 3, 4, 5, 4, 3]
            for e, i in enumerate(order):
                string(e, tones[i] + (12 if i == 0 else 0), 0.75 if e in (0, 3) else 0.5)
            bass(0, root)
            bass(3, tones[1], 0.55)
        elif style == "waltz":
            bass(0, root)
            bass(3, tones[1], 0.6)
            for e in (1, 2, 4, 5):
                for j, i in enumerate((2, 3, 4)):
                    add(buf, pluck(tones[i] + (12 if tones[i] < 50 else 0), 0.55, 0.42 if e in (1, 4) else 0.3, 0.45, 1.0), at(e) + j * 0.011, 0.3, -0.3)
        elif style == "drone":
            bass(0, root, 0.85)
            for e, i in ((0, 2), (2, 4), (3, 3), (5, 4)):
                string(e, tones[i], 0.5 if e else 0.6, 0.3)
        elif style == "air":
            bass(0, root, 0.7)
            for e, i in enumerate([1, 2, 3, 4, 5, 4, 3, 2]):
                string(e, tones[i] + 12 * (tones[i] < 50), 0.45 if e else 0.6, 0.35, pan=-0.35 + e * 0.1, seconds=3.2, sustain=4.5)
        elif style == "reel":
            bass(0, root)
            bass(4, tones[1], 0.6)
            for e in (2, 6):
                for j, i in enumerate((2, 3, 4)):
                    add(buf, pluck(tones[i] + 12 * (tones[i] < 50), 0.4, 0.42, 0.5, 0.8), at(e) + j * 0.008, 0.32, -0.3)
            for e in range(1, 8, 2):
                add(buf, shaker(level=0.5), at(e), 0.25, 0.4)
        else:
            for e, i in enumerate([1, 2, 3, 4, 5, 3]):
                string(e, tones[i] + 12 * (tones[i] < 57), 0.5 if e else 0.62, 0.55, pan=-0.45 + e * 0.16, seconds=3.2, sustain=4.5)
            bass(0, root, 0.6)
    buf = np.stack([band(c, None, 5200, 1) for c in buf])  # takes the scratch off the plucked strings
    if style == "roll":
        pads(buf, chords, (2, 3, 4), 0.05, "concertina")
    elif style == "waltz":
        pads(buf, chords, (3, 4, 5), 0.055, "concertina", 0.2)
    elif style == "drone":
        pads(buf, chords, (1, 2, 4), 0.10, "strings")
    elif style == "air":
        pads(buf, chords, (2, 3, 5), 0.06, "strings", bar_seconds=meter * eighth)
    elif style == "reel":
        pads(buf, chords, (3, 4, 5), 0.035, "concertina", 0.1, bar_seconds=meter * eighth)
    else:
        pads(buf, chords, (2, 3, 4), 0.045, "strings")
    return buf


def skin(pitch=1.0):
    """The upper, papery part of a drum stroke: what a phone speaker can still play."""
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    return (band(noise(n), 500 * pitch, 2200 * pitch) * 0.8 + np.sin(2 * np.pi * 430 * pitch * t)) * np.exp(-t * 42) * np.clip(t / 0.002, 0, 1)


def percussion():
    """Boots on deck, a frame drum and a shaker, kept soft."""
    buf = np.zeros((2, int(TOTAL * SR)))
    for bar in range(BARS):
        at = lambda e: (bar * 6 + e) * EIGHTH + abs(rng.normal(0, 0.006))
        add(buf, drum(78), at(0), 0.45, -0.1)
        add(buf, skin(), at(0), 0.75, -0.1)
        add(buf, skin(1.4), at(3), 0.5, 0.15)
        add(buf, drum(104, 0.45, 0.4), at(3), 0.3, 0.15)
        if bar % 2:
            add(buf, drum(130, 0.3, 0.5), at(5), 0.17, 0.2)
        if bar % 8 == 7:
            for e in (3.5, 4, 4.5):
                add(buf, drum(118, 0.3, 0.5), at(e), 0.14, 0.2)
        for e in range(6):
            add(buf, shaker(level=1 if e in (0, 3) else 0.55), at(e) - 0.03 if bar + e else 0, 0.32, 0.45)
    return buf


def level(x, target_db):
    """Set loudness by the average of the louder parts."""
    frames = np.sqrt(np.mean(x[:, :x.shape[1] // 4410 * 4410].reshape(2, -1, 4410) ** 2, axis=(0, 2)))
    loud = np.sqrt(np.mean(np.sort(frames)[len(frames) // 3:] ** 2))
    return x * 10 ** (target_db / 20) / loud


def render(name, out):
    # its own random numbers, so that a section sounds the same however it is rendered
    synth.rng.bit_generator.state = np.random.default_rng(sum(map(ord, name))).bit_generator.state
    space = room(1.9)
    if name == "percussion":
        save(level(finish(reverb(percussion(), 0.15, space), None, 0.6), -28), out / "percussion.mp3", 48)
        return
    s = SECTIONS[name]
    bars, meter = s.get("bars", BARS), s.get("meter", 6)
    eighth = LENGTH / bars / meter
    chords = [CHORDS[c].split() for c in s["chords"].split()]
    if len(chords) != bars:
        raise ValueError(name)
    bed = backing(s["style"], chords, meter, eighth)
    save(level(finish(reverb(bed, 0.22, space), None, 0.6), -23), out / f"{name}-bed.mp3", 64)
    plain = read_melody(s["melody"], bars, meter)
    for i, instrument in enumerate(s["leads"]):
        buf = np.zeros((2, int(TOTAL * SR)))
        add(buf, lead(instrument, ornament(plain) if i else plain, eighth), 0, 1, 0)
        tune = level(finish(reverb(buf, 0.34, space), None, 0.6), -24.5)
        save(tune.mean(axis=0, keepdims=True), out / f"{name}-{instrument}.mp3", 40)


def main(out, names):
    out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        for job in [pool.submit(render, name, out) for name in names or [*SECTIONS, "percussion"]]:
            job.result()


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
