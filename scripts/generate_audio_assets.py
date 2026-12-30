"""
Generate physically modeled, high-realism acoustic WAV assets for the QianTong fortune stick wallpaper.
Outputs 44.1kHz 16-bit mono WAV files into public/audio/.
Uses physical modal synthesis (bamboo tube & slap modes, hardwood body modes, paper friction, bronze singing bell)
so zero external network downloads are required and every file sounds organic, crisp, and warm.
"""

import math
import os
import random
import struct
import wave

SAMPLE_RATE = 44100
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "audio")


def ensure_dir(path):
    os.makedirs(path, exist_ok=True)


def clamp(v, lo=-1.0, hi=1.0):
    return lo if v < lo else (hi if v > hi else v)


def write_wav(filename, samples):
    ensure_dir(OUT_DIR)
    path = os.path.join(OUT_DIR, filename)
    # Normalize softly to prevent clipping while preserving natural dynamics
    peak = max((abs(s) for s in samples), default=1.0)
    if peak > 0.92:
        scale = 0.90 / peak
        samples = [s * scale for s in samples]
    frames = bytearray()
    for s in samples:
        iv = int(clamp(s, -0.999, 0.999) * 32767.0)
        frames += struct.pack("<h", iv)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(bytes(frames))
    return path


def modal_hit(duration, modes, noise_burst_ms=2.2, noise_amp=0.28, seed=0):
    rng = random.Random(seed)
    n = int(SAMPLE_RATE * duration)
    buf = [0.0] * n
    noise_len = max(1, int(SAMPLE_RATE * noise_burst_ms / 1000.0))

    # Band-limited-ish impact transient using simple 1-pole smoothing
    lp = 0.0
    for i in range(n):
        t = i / SAMPLE_RATE
        s = 0.0
        for freq, amp, decay in modes:
            # Slight pitch droop on initial impact (physical nonlinearity)
            f_inst = freq * (1.0 + 0.015 * math.exp(-t * 140.0))
            s += amp * math.exp(-t * decay) * math.sin(2.0 * math.pi * f_inst * t)
        if i < noise_len * 3:
            env = math.exp(-i / (noise_len * 0.75))
            raw = rng.uniform(-1.0, 1.0)
            lp = lp * 0.55 + raw * 0.45
            s += noise_amp * env * (raw - lp * 0.6)
        buf[i] = s
    return buf


def mix_into(dst, src, offset_sec, gain=1.0):
    start = int(offset_sec * SAMPLE_RATE)
    for i, v in enumerate(src):
        idx = start + i
        if 0 <= idx < len(dst):
            dst[idx] += v * gain


def fade_tail(buf, fade_ms=15.0):
    n = len(buf)
    fade_n = min(n, int(SAMPLE_RATE * fade_ms / 1000.0))
    for i in range(fade_n):
        buf[n - fade_n + i] *= (fade_n - 1 - i) / max(1, fade_n - 1)
    return buf


def make_bamboo_clack(seed, pitch_scale=1.0, hollow=True):
    rng = random.Random(seed)
    modes = [
        (rng.uniform(760, 960) * pitch_scale, 0.34, rng.uniform(34, 48)),
        (rng.uniform(1380, 1720) * pitch_scale, 0.46, rng.uniform(46, 68)),
        (rng.uniform(2250, 2750) * pitch_scale, 0.30, rng.uniform(62, 90)),
        (rng.uniform(3150, 3950) * pitch_scale, 0.16, rng.uniform(85, 125)),
    ]
    if hollow:
        # Hollow bamboo tube cavity resonance
        modes.append((rng.uniform(270, 355) * pitch_scale, 0.24, rng.uniform(22, 32)))
        modes.append((rng.uniform(520, 620) * pitch_scale, 0.14, rng.uniform(30, 42)))
    hit = modal_hit(0.18, modes, noise_burst_ms=rng.uniform(1.6, 2.8), noise_amp=0.32, seed=seed)
    return fade_tail(hit, 20.0)


def generate_shake_variants():
    for i in range(1, 7):
        rng = random.Random(100 + i)
        dur = 0.26
        out = [0.0] * int(SAMPLE_RATE * dur)
        # Cluster of 2 to 4 rapid micro-clacks simulating sticks knocking inside tube
        count = rng.randint(2, 4)
        t = 0.0
        for c in range(count):
            ps = rng.uniform(0.90, 1.16)
            gain = rng.uniform(0.35, 0.95) * (0.85 ** c)
            clack = make_bamboo_clack(1000 + i * 31 + c, pitch_scale=ps, hollow=True)
            mix_into(out, clack, t, gain)
            t += rng.uniform(0.014, 0.042)
        # Subtle dry sliding rustle
        rustle_n = int(SAMPLE_RATE * rng.uniform(0.05, 0.11))
        lp = 0.0
        hp_prev = 0.0
        for k in range(rustle_n):
            env = math.sin(math.pi * k / max(1, rustle_n)) * 0.06
            raw = rng.uniform(-1.0, 1.0)
            lp = lp * 0.45 + raw * 0.55
            hp = lp - hp_prev * 0.65
            hp_prev = lp
            if k < len(out):
                out[k] += hp * env
        write_wav(f"shake_{i:02d}.wav", fade_tail(out, 25.0))


def generate_drop_variants():
    for i in range(1, 6):
        rng = random.Random(200 + i)
        dur = 0.42
        out = [0.0] * int(SAMPLE_RATE * dur)
        # Hardwood desk thud + crisp bamboo slap
        def make_table_tap(seed_val, ps):
            r = random.Random(seed_val)
            modes = [
                (r.uniform(135, 190), 0.34, 28),          # hardwood table body
                (r.uniform(310, 420), 0.22, 38),          # table upper warmth
                (r.uniform(1180, 1520) * ps, 0.42, 56),   # bamboo stick knock
                (r.uniform(2100, 2650) * ps, 0.32, 78),
                (r.uniform(3200, 4100) * ps, 0.18, 110),
            ]
            return modal_hit(0.16, modes, noise_burst_ms=1.8, noise_amp=0.35, seed=seed_val)

        ps = rng.uniform(0.92, 1.12)
        mix_into(out, make_table_tap(2000 + i * 17, ps), 0.0, 0.95)
        # 2 natural decaying bounces
        b1 = rng.uniform(0.085, 0.135)
        b2 = b1 + rng.uniform(0.048, 0.075)
        mix_into(out, make_table_tap(2200 + i * 17, ps * 1.04), b1, rng.uniform(0.32, 0.46))
        mix_into(out, make_table_tap(2400 + i * 17, ps * 1.08), b2, rng.uniform(0.12, 0.22))
        write_wav(f"drop_{i:02d}.wav", fade_tail(out, 30.0))


def generate_pick_variants():
    for i in range(1, 4):
        rng = random.Random(300 + i)
        dur = 0.14
        out = [0.0] * int(SAMPLE_RATE * dur)
        # Soft tap + delicate fabric/wood brush
        clack = make_bamboo_clack(3000 + i * 19, pitch_scale=rng.uniform(1.08, 1.24), hollow=False)
        mix_into(out, clack, 0.0, 0.42)
        lp = 0.0
        for k in range(len(out)):
            u = k / len(out)
            env = math.sin(math.pi * min(1.0, u * 1.3)) * math.exp(-u * 3.8) * 0.11
            raw = rng.uniform(-1.0, 1.0)
            lp = lp * 0.62 + raw * 0.38
            out[k] += (raw - lp * 0.5) * env
        write_wav(f"pick_{i:02d}.wav", fade_tail(out, 20.0))


def generate_return_variants():
    for i in range(1, 3):
        rng = random.Random(400 + i)
        dur = 0.65
        out = [0.0] * int(SAMPLE_RATE * dur)
        # Several sticks sliding back into the hollow bamboo cylinder
        t = 0.02
        for k in range(7):
            clack = make_bamboo_clack(4000 + i * 53 + k, pitch_scale=rng.uniform(0.88, 1.15), hollow=True)
            mix_into(out, clack, t, rng.uniform(0.28, 0.62))
            t += rng.uniform(0.052, 0.095)
        write_wav(f"return_{i:02d}.wav", fade_tail(out, 45.0))


def generate_scroll_open():
    rng = random.Random(501)
    dur = 0.68
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    # Soft Xuan-paper unfurling friction sound (bandpass filtered pink-ish noise with subtle wave)
    b0 = b1 = b2 = 0.0
    prev = 0.0
    for i in range(n):
        u = i / n
        env = math.sin(math.pi * min(1.0, u * 1.05)) * (0.65 + 0.35 * math.sin(u * 18.0))
        w = rng.uniform(-1.0, 1.0)
        b0 = 0.99 * b0 + w * 0.055
        b1 = 0.95 * b1 + w * 0.14
        b2 = 0.80 * b2 + w * 0.25
        pink = b0 + b1 + b2 + w * 0.12
        # High-pass gently for crisp papery whisper
        hp = pink - prev * 0.72
        prev = pink
        out[i] = hp * env * 0.55
    write_wav("scroll_open.wav", fade_tail(out, 60.0))


def generate_chime_zen():
    # Small antique temple bronze chime (inharmonic partials, warm slow bloom)
    dur = 3.2
    n = int(SAMPLE_RATE * dur)
    out = [0.0] * n
    base = 528.0
    partials = [
        (base * 1.000, 0.42, 0.82),
        (base * 2.003, 0.22, 1.25),
        (base * 2.756, 0.16, 1.65),
        (base * 3.924, 0.10, 2.35),
        (base * 5.402, 0.05, 3.10),
    ]
    for i in range(n):
        t = i / SAMPLE_RATE
        attack = 1.0 - math.exp(-t * 160.0)
        s = 0.0
        for freq, amp, decay in partials:
            # Tiny shimmering beat frequency
            s += amp * math.exp(-t * decay) * (
                0.55 * math.sin(2.0 * math.pi * freq * t)
                + 0.45 * math.sin(2.0 * math.pi * (freq + 0.65) * t)
            )
        out[i] = s * attack
    write_wav("chime_zen.wav", fade_tail(out, 250.0))


def generate_jiaobei_drop():
    rng = random.Random(701)
    dur = 0.55
    out = [0.0] * int(SAMPLE_RATE * dur)

    def make_block(seed_val, ps):
        modes = [
            (290 * ps, 0.44, 24),
            (540 * ps, 0.34, 34),
            (920 * ps, 0.24, 46),
            (1580 * ps, 0.16, 68),
        ]
        return modal_hit(0.22, modes, noise_burst_ms=2.6, noise_amp=0.28, seed=seed_val)

    mix_into(out, make_block(710, 1.0), 0.0, 0.88)
    mix_into(out, make_block(720, 1.09), 0.065, 0.72)
    mix_into(out, make_block(730, 1.03), 0.165, 0.40)
    mix_into(out, make_block(740, 1.12), 0.245, 0.24)
    write_wav("jiaobei_drop.wav", fade_tail(out, 45.0))


def main():
    generate_shake_variants()
    generate_drop_variants()
    generate_pick_variants()
    generate_return_variants()
    generate_scroll_open()
    generate_chime_zen()
    generate_jiaobei_drop()
    files = sorted(f for f in os.listdir(OUT_DIR) if f.endswith(".wav"))
    print(f"Generated {len(files)} WAV files in {OUT_DIR}")


if __name__ == "__main__":
    main()
