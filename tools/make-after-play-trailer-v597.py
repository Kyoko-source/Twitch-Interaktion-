"""After Play 5.9.7 trailer: "Nachtschicht · Ultra Brutal".

Two acts and a switch, about 95 seconds:
  1. the quiet night shift (slow moves through the hall, the music box,
     calm serif cards), ending on the glass door that swings open,
  2. the switch (tape stop, record scratch, "... BIS HEUTE.", ULTRA BRUTAL),
  3. the yard cut to "Music Box Chase" at 150 bpm: the Ferris wheel, a train
     straight at the lens, the footbridge, the neon arch, carousel, dodgems,
     can alley, the coach, a silent push towards the caravan window, the
     microphone warning, flashes of Nightwatch and Partynacht, the logo.

Inputs:
  --capture DIR   trailer.avi (Godot movie maker, 30 fps) and trailer.log
                  (the "TRAILER MARK name frame" lines from trailer_director_v597.gd)
Output: games/kinderparadies/build/trailer/After-Play-Nachtschicht-Trailer-1080p.mp4

Music: the user's own tracks (Musikbox, Music Box Chase) plus generated hits.
Footage is unmodified game capture.
"""
import importlib.util
import json
import math
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('t521', ROOT / 'tools/make-after-play-trailer-v521.py')
t5 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t5)
from_521 = ['font', 'text_size', 'base', 'vignette_grain', 'centered', 'glow_text', 'add', 'rgb_split', 'scaled', 'ease_out_back',
            'write_frames', 'write_wav', 'read_audio', 'tt', 'lowpass', 'highpass', 'place', 'kick', 'snare', 'crash', 'boom', 'whoosh',
            'tape_stop', 'scratch', 'riser', 'marks', 'read_audio_segment']
from_521.remove('write_frames')
globals().update({k: getattr(t5, k) for k in from_521})

GAME = ROOT / 'games/kinderparadies'
MEDIA = Path.home() / 'Desktop/Medien After Play und Stream'
MUSIC_BOX = MEDIA / '02 After Play Sounds und Stimmen/Story/Musikbox.mp3'
CHASE = MEDIA / '01 After Play Musik/Music Box Chase.mp3'
JUMP = MEDIA / '02 After Play Sounds und Stimmen/Jumpscare Sounds/freesound_community-jumpscare-68730.mp3'
WHISPER = MEDIA / '02 After Play Sounds und Stimmen/Mikrofon-Modus/whisper-dreh-dich-nicht-um.mp3'
OUT = GAME / 'build/trailer/After-Play-Nachtschicht-Trailer-1080p.mp4'
FPS, W, H, SR = 30, 1920, 1080, 48000
OSWALD = str(GAME / 'assets/Oswald.ttf')
SERIF = str(GAME / 'assets/presentation-v250/BodoniModa.ttf')
rng = np.random.default_rng(597)
BAR = 1.6  # Music Box Chase: 150 bpm, four beats
# Intermediate clips are encoded on the GPU (NVENC); the final export stays x264.
NVENC = ['-c:v', 'h264_nvenc', '-preset', 'p7', '-rc', 'vbr', '-cq', '15', '-b:v', '0', '-pix_fmt', 'yuv420p']


def write_frames(frames, path, seconds):
    proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                             *NVENC, '-t', f'{seconds:.3f}', str(path)], stdin=subprocess.PIPE)
    for f in frames:
        proc.stdin.write(f.tobytes())
    proc.stdin.close()
    proc.wait()

# ---------------------------------------------------------------- timeline
TIMELINE = [
    ('card', 'open', 3.0, {}),
    ('clip', 'a1', 4.0, {}),
    ('card', 'night', 2.2, {}),
    ('clip', 'a2', 3.4, {}),
    ('clip', 'a3', 3.4, {}),
    ('card', 'memo', 2.4, {}),
    ('clip', 'a4', 3.0, {}),
    ('clip', 'a5', 3.0, {}),
    ('card', 'rounds', 2.6, {}),
    ('clip', 'd1', 3.7, {'last': True}),
    ('card', 'locked', 2.5, {}),         # tape stop at its end
    ('card', 'scratch', .6, {}),
    ('card', 'untilnow', 2.4, {}),
    ('card', 'brutal', 2.2, {}),         # drop at its end
    ('clip', 'y2', 4.8, {'lower': 'EIN ÜBERTRIEBEN GROSSES GELÄNDE'}),
    ('clip', 'y3', 3.2, {'lower': 'ALLE 30 SEKUNDEN · KEIN HALT', 'offset': .4}),
    ('clip', 'y4', 2.4, {}),
    ('card', 'count', 1.6, {}),
    ('clip', 'y5', 2.4, {}),
    ('clip', 'y6', 3.2, {'lower': 'DER RUMMELPLATZ'}),
    ('clip', 'y7', 2.4, {}),
    ('clip', 'y8', 1.6, {}),
    ('clip', 'y10', 2.4, {'lower': 'KLASSENFAHRT HAPPYLAND'}),
    ('card', 'quiet', 1.6, {}),
    ('clip', 'y9', 4.0, {}),             # music ducks, heartbeat
    ('clip', 'y15', 3.2, {'offset': .4}),
    ('card', 'tiny', 1.6, {}),
    ('clip', 'y17', 1.6, {}),
    ('card', 'more', 1.6, {}),
    ('card', 'protocol', 1.6, {}),
    ('clip', 'b1', 1.6, {'lower': 'NIGHTWATCH PROTOCOL'}),
    ('clip', 'b2', 1.6, {}),
    ('clip', 'b3', 1.6, {}),
    ('clip', 'c4', .8, {}),
    ('clip', 'y11', .8, {}),
    ('clip', 'c5', .8, {}),
    ('clip', 'y13', .8, {}),
    ('clip', 'c8', .8, {}),
    ('card', 'list', 3.2, {}),
    ('clip', 'y14', 3.2, {'offset': .3}),
    ('card', 'logo', 6.0, {}),
    ('card', 'sting', 3.2, {}),
]


def starts():
    t, out = 0.0, []
    for row in TIMELINE:
        out.append(t)
        t += row[2]
    return out, t


def at_of(name):
    s, _ = starts()
    for row, at in zip(TIMELINE, s):
        if row[1] == name:
            return at
    raise KeyError(name)


# ---------------------------------------------------------------- cards
def card_frames(name, seconds, still=None):
    n = int(round(seconds * FPS))
    serif_big, serif_mid = font(SERIF, 86), font(SERIF, 54)
    osw_huge, osw_big, osw_mid, osw_small = font(OSWALD, 260), font(OSWALD, 150), font(OSWALD, 64), font(OSWALD, 38)
    for i in range(n):
        t = i / FPS
        k = i / max(n - 1, 1)
        fade = max(0., min(1, t / .45, (seconds - t) / .45))
        if name in ('open', 'night', 'memo', 'rounds', 'locked'):
            lines = {'open': ['Ein Kinderparadies.'], 'night': ['Nachts gehört es dir.'],
                     'memo': ['Präge dir jedes Detail ein.'],
                     'rounds': ['Dreizehn Rundgänge.', 'Eine falsche Tür, und alles beginnt von vorn.'],
                     'locked': ['Die Glastür am Haupteingang', 'war immer verschlossen.']}[name]
            img = base()
            d = ImageDraw.Draw(img)
            if name == 'rounds':
                centered(d, lines[:1], serif_big, (236, 228, 210), H / 2 - 50, alpha=fade)
                centered(d, lines[1:], serif_mid, (190, 182, 166), H / 2 + 60, alpha=fade)
            else:
                centered(d, lines, serif_big, (236, 228, 210), H / 2, alpha=fade)
            yield vignette_grain(scaled(img, 1 + k * .025), i)
        elif name == 'scratch':
            img = still.convert('L').convert('RGB') if still else base()
            img = scaled(img, 1 + k * .04)
            centered(ImageDraw.Draw(img), ['* KRATZ *'], osw_mid, (255, 255, 255), H - 140)
            yield img
        elif name == 'untilnow':
            img = base((0, 0, 0))
            layer, halo = glow_text(['… BIS HEUTE.'], osw_huge, (255, 40, 60), H / 2)
            img = add(add(img, layer), halo)
            pop = ease_out_back(min(t / .3, 1))
            img = scaled(img, 2.2 - 1.2 * pop)
            jitter = int((rng.random() - .5) * 26 * max(0, 1 - t / 1.2)) + (8 if (i // 3) % 4 == 0 else 0)
            img = rgb_split(img, 6 + jitter)
            arr = np.asarray(img).astype(np.float32)
            arr[::4] *= .7
            if (i // 2) % 9 == 0:
                cut = rng.integers(0, H - 80)
                arr[cut:cut + 60] = np.roll(arr[cut:cut + 60], int(rng.integers(-90, 90)), axis=1)
            yield Image.fromarray(arr.clip(0, 255).astype(np.uint8))
        elif name == 'brutal':
            img = base((8, 2, 2))
            d = ImageDraw.Draw(img)
            centered(d, ['RIESIGES GELÄNDE · WINZIGE ANOMALIEN'], osw_mid, (230, 200, 160), H / 2 - 290, alpha=min(1, t / .3))
            if t > .35:
                s = max(1., 2.8 - (t - .35) / .12 * 1.8)
                stamp = Image.new('RGBA', (1500, 330), (0, 0, 0, 0))
                sd = ImageDraw.Draw(stamp)
                sd.rounded_rectangle((10, 10, 1490, 320), radius=26, outline=(225, 25, 35, 255), width=18)
                sw, sh, sbox = text_size(sd, 'ULTRA BRUTAL', osw_big)
                sd.text(((1500 - sw) / 2 - sbox[0], (330 - sh) / 2 - sbox[1]), 'ULTRA BRUTAL', font=osw_big, fill=(230, 30, 40, 255))
                stamp = stamp.rotate(-7, expand=True, resample=Image.BICUBIC)
                stamp = stamp.resize((int(stamp.width * s), int(stamp.height * s)), Image.BICUBIC)
                img.paste(stamp, ((W - stamp.width) // 2, (H - stamp.height) // 2 + 40), stamp)
            shake = int(16 * max(0, 1 - (t - .35) / .3)) if t > .35 else 0
            img = Image.fromarray(np.roll(np.asarray(img), (int(rng.integers(-shake, shake + 1)) if shake else 0), axis=0))
            yield vignette_grain(img, i, 8)
        elif name in ('count', 'quiet', 'more', 'tiny'):
            top, big, col = {'tiny': ('FINDE DEN UNTERSCHIED', 'WINZIG.', (255, 230, 120)),
                             'count': ('DRAUSSEN · KLEINER ALS JE ZUVOR', '31 ANOMALIEN', (255, 200, 80)),
                             'quiet': ('ULTRA BRUTAL HÖRT ZU', 'SEI LEISE.', (255, 60, 70)),
                             'more': ('UND DAS IST', 'NICHT ALLES.', (120, 220, 255))}[name]
            img = base((0, 0, 0))
            layer, halo = glow_text([big], osw_big, col, H / 2 + 40, 16, 1.5)
            img = add(add(img, halo), layer)
            centered(ImageDraw.Draw(img), [top], osw_mid, (220, 214, 200), H / 2 - 110)
            pop = ease_out_back(min(t / .2, 1))
            img = scaled(img, 1.5 - .5 * pop + k * .05)
            yield rgb_split(img, 3 if name != 'quiet' else 7)
        elif name == 'protocol':
            img = base((2, 6, 4))
            d = ImageDraw.Draw(img)
            a = max(fade, 0) if t > .3 else min(1, t / .15)
            centered(d, ['NIGHTWATCH PROTOCOL'], osw_big, (140, 255, 170), H / 2 - 60, alpha=a)
            centered(d, ['Überwache die Kameras. Melde jede Anomalie.'], serif_mid, (210, 230, 210), H / 2 + 90, alpha=a)
            arr = np.asarray(img).astype(np.float32)
            arr[::3] *= .55
            yield rgb_split(vignette_grain(Image.fromarray(arr.astype(np.uint8)), i, 14), 2)
        elif name == 'list':
            words = ['NACHTSCHICHT', 'NIGHTWATCH PROTOCOL', 'PARTYNACHT', 'ENDLOS-MODUS', 'ULTRA BRUTAL']
            colors = [(236, 228, 210), (140, 255, 170), (255, 60, 150), (120, 200, 255), (255, 40, 50)]
            step = seconds / len(words)
            j = min(int(t / step), len(words) - 1)
            img = base((0, 0, 0))
            layer, halo = glow_text([words[j]], osw_big, colors[j], H / 2, 16, 1.5)
            yield rgb_split(scaled(add(add(img, layer), halo), 1.1 - (t - j * step) * .18), 5)
        elif name == 'logo':
            img = base((3, 2, 5))
            a = min(1, t / .6)
            title, halo = glow_text(['AFTER PLAY'], font(SERIF, 210), (240, 232, 214), H / 2 - 150, 22, 1.2)
            flick = 1.0 if (i % 41) not in (3, 4, 23) else .25
            neon, nhalo = glow_text(['NACHTSCHICHT'], osw_big, (255, 70, 90), H / 2 + 55, 24, 2.0)
            img = add(img, Image.eval(halo, lambda v: int(v * a)))
            img = add(img, Image.eval(title, lambda v: int(v * a)))
            if t > .5:
                img = add(img, Image.eval(nhalo, lambda v: int(v * flick)))
                img = add(img, Image.eval(neon, lambda v: int(v * flick)))
            d = ImageDraw.Draw(img)
            if t > 1.0:
                centered(d, ['JETZT MIT ULTRA BRUTAL'], osw_mid, (255, 200, 120), H / 2 + 200, alpha=min(1, (t - 1.) / .3))
            if t > 1.6:
                centered(d, ['Kostenlos · my-aviary.de · itch.io'], osw_mid, (240, 220, 170), H - 190, alpha=min(1, (t - 1.6) / .3))
                centered(d, ['Version 5.9.7 · Windows'], osw_small, (170, 165, 150), H - 115)
            img = scaled(img, 1.0 + k * .03)
            yield vignette_grain(img, i, 6)
        elif name == 'sting':
            img = base()
            d = ImageDraw.Draw(img)
            if t < 1.6:
                centered(d, ['Präge dir alles ein.'], serif_big, (236, 228, 210), H / 2, alpha=min(1, t / .4))
            else:
                centered(d, ['Es merkt sich dich auch.'], serif_big, (255, 80, 90), H / 2, alpha=min(1, (t - 1.6) / .2, (seconds - t) / .3))
            yield vignette_grain(img, i)


def lower_third(text, path):
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = font(OSWALD, 58)
    w, h, box = text_size(d, text, f)
    x, y = 90, H - 230
    d.rectangle((x - 30, y - 22, x + w + 40, y + h + 30), fill=(8, 2, 4, 175))
    d.rectangle((x - 30, y - 22, x - 18, y + h + 30), fill=(230, 30, 45, 255))
    d.text((x - box[0], y - box[1]), text, font=f, fill=(255, 245, 230, 255))
    img.save(path)


# ---------------------------------------------------------------- audio
def heartbeat(length):
    out = np.zeros(int(length * SR))
    t = tt(.18)
    thump = np.sin(2 * np.pi * 52 * t) * np.exp(-t * 22)
    pos = 0.
    while pos < length - .3:
        place(out, thump, pos)
        place(out, thump * .7, pos + .22)
        pos += .82
    return lowpass(out, 220) * 1.4


def braam(length=2.2, root=36):
    """A low, wide brass-like hit (stacked detuned saws through a closing filter)."""
    t = tt(length)
    sig = np.zeros(len(t))
    for semi, amp in [(0, 1.), (7, .6), (12, .7), (-12, .8)]:
        f = 440 * 2 ** ((root + semi - 69) / 12)
        for det in (.996, 1., 1.005):
            sig += amp * (((t * f * det) % 1) * 2 - 1)
    env = np.minimum(t / .03, 1) * np.exp(-t * 1.1)
    return np.tanh(lowpass(sig, 900) * .5) * env * .55


def chase_start():
    """Find the downbeat phase near 1:52 so the drop lands on a bar."""
    x = read_audio(CHASE)
    hop = SR // 100
    env = np.array([np.sum(x[i:i + hop] ** 2) for i in range(0, len(x) - hop, hop)])
    on = np.maximum(np.diff(np.log(env + 1e-9)), 0)
    best, best_score = 112.0, -1
    for ph in np.arange(0, BAR, .01):
        idx = [int((112 + ph + b * BAR) * 100) for b in range(16)]
        score = sum(on[i - 2:i + 3].max() for i in idx if i + 3 < len(on))
        if score > best_score:
            best, best_score = 112 + ph, score
    return x, best


def ambient_bed(length):
    """Low, slowly breathing string pads in A minor, air and room noise, a
    faint pulse that grows towards the glass door. No melody, no music box."""
    t = tt(length)
    pad = np.zeros(len(t))
    chords = [(45, 52, 57, 60), (41, 48, 53, 57), (43, 50, 55, 59), (45, 52, 57, 64)]
    span = length / len(chords)
    for c, notes in enumerate(chords):
        a, b = c * span, (c + 1) * span + 2.
        m = (t >= a) & (t < b)
        local = t[m] - a
        env = np.minimum(local / 3., 1) * np.minimum((b - a - local) / 2., 1)
        for n in notes:
            f = 440 * 2 ** ((n - 69) / 12)
            for det in (.997, 1., 1.004):
                pad[m] += (((local * f * det) % 1) * 2 - 1) * env * (.9 if n < 50 else .5)
    pad = lowpass(pad, 520) * .05
    swell = .75 + .25 * np.sin(2 * np.pi * t / 7.)
    air = highpass(lowpass(np.random.default_rng(31).standard_normal(len(t)), 2400), 500) * .012 * swell
    sub = np.sin(2 * np.pi * 36 * t) * .05 * np.minimum(t / 8, 1)
    pulse = np.zeros(len(t))
    thump = np.sin(2 * np.pi * 48 * tt(.2)) * np.exp(-tt(.2) * 20)
    pos = length * .55
    while pos < length - .4:
        k = (pos - length * .55) / (length * .45)
        place(pulse, thump * (.25 + .6 * k), pos)
        pos += 1.1 - .35 * k
    out = pad * swell + air + sub + lowpass(pulse, 200) * 1.2
    fade = int(2.5 * SR)
    out[:fade] *= np.linspace(0, 1, fade)
    return out


def music(total):
    buf = np.zeros(int((total + 1) * SR))
    t_switch = at_of('scratch')
    t_drop = at_of('y2')
    # Act one: a dark ambient bed instead of the music box (the user's wish).
    bed = ambient_bed(t_switch)
    bed = tape_stop(bed, 1.6)
    place(buf, boom(2.2, 46) * .5, at_of('d1') + .6)
    # The switch.
    place(buf, scratch(), t_switch)
    place(buf, boom(2.5, 50) * .9, t_switch + .6)
    place(buf, braam(2.4, 33) * .9, at_of('untilnow'))
    place(buf, riser(at_of('brutal') - at_of('untilnow') + 2.0), at_of('untilnow') + .3)
    place(buf, boom(1.4, 70) * .8, at_of('brutal') + .35)
    # The drop: Music Box Chase from its climb, cut to the edit.
    chase, start = chase_start()
    logo_at = at_of('logo')
    seg = chase[int(start * SR):int((start + logo_at - t_drop + 6.0) * SR)].copy()
    env = np.ones(len(seg))
    # Duck for the caravan and the microphone, back for the montage.
    def duck(a, b, level, ramp=.25):
        i0, i1 = int((a - t_drop) * SR), int((b - t_drop) * SR)
        r = int(ramp * SR)
        env[i0:i1] = level
        env[max(0, i0 - r):i0] = np.linspace(1, level, min(r, i0))
        env[i1:i1 + r] = np.linspace(level, 1, len(env[i1:i1 + r]))
    duck(at_of('y9'), at_of('tiny'), .12)
    seg *= env
    fade = int(4.5 * SR)
    seg[-fade:] *= np.linspace(1, 0, fade) ** 1.5
    place(buf, seg * 1.1, t_drop)
    # The ambient bed sits at about a third of the drop's loudness.
    rms = lambda v: float(np.sqrt(np.mean(v ** 2))) + 1e-9
    place(buf, bed * (.35 * rms(seg[:int(20 * SR)] * 1.1) / rms(bed[int(4 * SR):])), 0)
    place(buf, boom(3., 42) * 1.1, t_drop)
    place(buf, crash() * 1.3, t_drop)
    place(buf, braam(2.6, 31), t_drop)
    for name in ('count', 'quiet', 'tiny', 'more', 'protocol', 'list'):
        place(buf, whoosh(.4), at_of(name) - .25)
        place(buf, boom(.9, 75) * .7, at_of(name))
    place(buf, braam(1.8, 36) * .8, at_of('quiet'))
    place(buf, heartbeat(at_of('more') - at_of('y9')) * .9, at_of('y9'))
    try:
        place(buf, read_audio(WHISPER) * .7, at_of('y9') + 1.2)
        place(buf, read_audio(JUMP, 2.0) * .55, at_of('y15') + .2)
    except Exception:
        pass
    # Montage flashes: a hit on every cut.
    for name in ('b1', 'b2', 'b3', 'c4', 'y11', 'c5', 'y13', 'c8'):
        place(buf, kick() * .8, at_of(name))
    place(buf, braam(2.4, 31) * .9, at_of('y14'))
    # Logo: one huge hit, a ringing minor chord, the music box once more.
    place(buf, boom(4., 40) * 1.2, logo_at)
    place(buf, crash() * 1.5, logo_at)
    t = tt(5.5)
    chord = sum(np.sin(2 * np.pi * 220 * 2 ** (s_ / 12) * t) for s_ in [0, 3, 7, 12]) * np.exp(-t * .35) * .12
    place(buf, chord, logo_at)
    t = tt(3.2)
    low = sum(np.sin(2 * np.pi * f * t) for f in (55, 82.4, 110)) * np.minimum(t / .4, 1) * np.exp(-t * .9) * .09
    place(buf, low + lowpass(np.random.default_rng(12).standard_normal(len(t)), 300) * np.exp(-t * 1.2) * .05, at_of('sting'))
    place(buf, boom(2.5, 38) * .6, at_of('sting') + 1.6)
    return buf[:int(total * SR)]


# ---------------------------------------------------------------- edit
def main():
    capture = Path(sys.argv[sys.argv.index('--capture') + 1])
    avi = capture / 'trailer.avi'
    frame_of = marks(capture / 'trailer.log')
    base_frame = int(sys.argv[sys.argv.index('--base') + 1]) if '--base' in sys.argv else 0
    work = Path(tempfile.mkdtemp(prefix='ap-trailer-597-'))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    s, total = starts()
    parts, game_audio = [], np.zeros(int((total + 1) * SR))
    still = None
    for idx, ((kind, name, dur, extra), at) in enumerate(zip(TIMELINE, s)):
        clip = work / f'{idx:02d}-{name}.mp4'
        if kind == 'clip':
            start = (frame_of[name] - base_frame) / FPS + extra.get('offset', .1)
            grade = ',eq=gamma=1.3:brightness=0.02:saturation=1.1' if name.startswith(('a', 'd')) else ',eq=gamma=1.12:saturation=1.08:contrast=1.04'
            vf = 'scale=1920:1080:flags=lanczos,setsar=1' + grade
            inputs = ['-ss', f'{start:.3f}', '-t', f'{dur:.3f}', '-i', str(avi)]
            if extra.get('lower'):
                lt = work / f'{name}-lower.png'
                lower_third(extra['lower'], lt)
                inputs += ['-loop', '1', '-t', f'{dur:.3f}', '-i', str(lt)]
                fc = f'[0:v]{vf}[v0];[1:v]format=rgba,fade=t=in:st=0.2:d=0.25:alpha=1,fade=t=out:st={dur - .4:.2f}:d=0.3:alpha=1[lt];[v0][lt]overlay=0:0'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', fc, '-r', str(FPS), '-an', *NVENC, str(clip)], check=True)
            else:
                subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-vf', vf, '-r', str(FPS), '-an', *NVENC, str(clip)], check=True)
            if extra.get('last'):
                still_path = work / 'still.png'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{start + dur - .05:.3f}', '-i', str(avi), '-frames:v', '1', str(still_path)], check=True)
                still = Image.open(still_path).convert('RGB').resize((W, H))
            sound = read_audio_segment(avi, start, dur)
            level = .08 if name.startswith(('a', 'd')) else .25 if name.startswith(('b', 'c')) else .9 if name in ('y3', 'y15', 'y9') else .5
            place(game_audio, sound * level, at)
        else:
            write_frames(card_frames(name, dur, still), clip, dur)
        parts.append(clip)
    listing = work / 'parts.txt'
    listing.write_text(''.join(f"file '{p.as_posix()}'\n" for p in parts), encoding='utf-8')
    video = work / 'video.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', str(video)], check=True)
    mix = music(total) * .8 + game_audio[:int(total * SR)] * .9
    mix = np.tanh(mix / np.percentile(np.abs(mix), 99.9) * .9) * .9
    audio = work / 'mix.wav'
    write_wav(audio, mix)
    # Two-pass, linear loudness normalisation: one gain for the whole film, so
    # the quiet first act stays quiet and the drop keeps its punch.
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(audio), '-af', 'loudnorm=I=-14:TP=-1.2:LRA=20:print_format=json', '-f', 'null', '-'],
                           capture_output=True, text=True).stderr
    m = json.loads(probe[probe.rindex('{'):probe.rindex('}') + 1])
    norm = (f"loudnorm=I=-14:TP=-1.2:LRA=20:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}"
            f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']},alimiter=limit=0.85:level=false")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(video), '-i', str(audio),
                    '-af', norm, '-map', '0:v', '-map', '1:a',
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-maxrate', '16M', '-bufsize', '32M', '-pix_fmt', 'yuv420p',
                    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', '-shortest',
                    '-metadata', 'title=After Play — Nachtschicht Trailer', '-metadata', 'comment=Unmodified game capture, the creator\'s music, generated cards and hits.',
                    str(OUT)], check=True)
    print(OUT, f'{total:.1f}s')


if __name__ == '__main__':
    if '--preview-cards' in sys.argv:
        out = Path(sys.argv[sys.argv.index('--preview-cards') + 1])
        out.mkdir(parents=True, exist_ok=True)
        for kind, name, dur, extra in TIMELINE:
            if kind == 'card':
                frames = list(card_frames(name, dur))
                frames[len(frames) * 2 // 3].save(out / f'card-{name}.png')
        print('cards in', out)
    elif '--timeline' in sys.argv:
        s, total = starts()
        for row, at in zip(TIMELINE, s):
            print(f'{at:6.2f} {row[1]}')
        print('total', total)
    else:
        main()
