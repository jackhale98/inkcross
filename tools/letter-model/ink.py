"""Handwriting in, small pictures out. What `picture` does has to match packages/core/src/ink/letterNet.ts
and packages/host-android/.../LetterNet.kt number for number."""
import re

import numpy as np
import torch

POINTS = 64
GRID = 16
CHANNELS = 6
CAPITALS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
# Small letters with a shape of their own. The rest, c o s u v w x z, are the capital, only smaller.
SMALL = "abdefghijklmnpqrty"
# What the network tells apart: capitals, small letters, and ink that is no letter.
OTHER = len(CAPITALS) + len(SMALL)
CLASSES = OTHER + 1
NOT_LETTERS = '?%$@":;3478'


def class_of(letter):
    return CAPITALS.index(letter.upper()) if letter.upper() == letter or letter not in SMALL else 26 + SMALL.index(letter)


def is_letter(text):
    return len(text) == 1 and text.isascii() and text.isalpha()


def read_uji(path):
    """[(text, writer, repetition, [stroke as n×2 array])] from the file "ujipenchars2.txt"."""
    out, strokes = [], None
    for line in open(path, encoding="latin1"):
        word = re.match(r"WORD (\S+) (\S+?)_?(W\d+)-(\d+)", line)
        if word:
            strokes = []
            out.append((word[1], word[2] + word[3], int(word[4]), strokes))
        else:
            points = re.search(r"POINTS \d+ # (.*)", line)
            if points and strokes is not None:
                strokes.append(np.array(points[1].split(), float).reshape(-1, 2))
    return out


def along(strokes):
    """POINTS rows of x, y, dx, dy, evenly spaced along the ink, then the ends of up to 8 strokes. None for a dot."""
    starts, steps, lengths, ends = [], [], [], []
    for s in strokes:
        if len(s) < 2:
            continue
        d = np.diff(s, axis=0)
        n = np.hypot(d[:, 0], d[:, 1])
        keep = n > 0
        if not keep.any():
            continue
        starts.append(s[:-1][keep])
        steps.append(d[keep] / n[keep][:, None])
        lengths.append(n[keep])
        ends += [s[0], s[-1]]
    if not starts:
        return None
    a, d, n = np.concatenate(starts), np.concatenate(steps), np.concatenate(lengths)
    total = np.cumsum(n)
    at = (np.arange(POINTS) + 0.5) * total[-1] / POINTS
    i = np.minimum(np.searchsorted(total, at), len(n) - 1)
    rows = np.concatenate([a[i] + d[i] * (at - total[i] + n[i])[:, None], d[i]], 1)
    tips = np.full((16, 2), np.nan)
    ends = np.array(ends[:16])
    tips[: len(ends)] = ends
    return np.concatenate([rows.reshape(-1), tips.reshape(-1)]).astype(np.float32)


def fit(xy, tips):
    """Centred, and scaled so the longer side is 1. An I stays narrow."""
    low, high = xy.amin(1), xy.amax(1)
    size = (high - low).amax(1).clamp(min=1e-6)[:, None, None]
    mid = ((low + high) / 2)[:, None]
    return (xy - mid) / size, (tips - mid) / size


BLUR = 0.045
SPAN = 1.15
CENTRES = (torch.arange(GRID) + 0.5) / GRID * SPAN - SPAN / 2


def spots(xy):
    """How much each point adds to each column and each row."""
    x = torch.exp(-((xy[..., 0:1] - CENTRES) ** 2) / (2 * BLUR**2))
    y = torch.exp(-((xy[..., 1:2] - CENTRES) ** 2) / (2 * BLUR**2))
    return x, y


def picture(rows, strengthen=None):
    """6 channels of 16×16: ink, flat, upright, falling and rising ink, and where strokes begin and end."""
    b = rows.shape[0]
    body, tips = rows[:, : POINTS * 4].reshape(b, POINTS, 4), rows[:, POINTS * 4 :].reshape(b, 16, 2)
    xy, d = body[..., :2], body[..., 2:]
    drop = None
    if strengthen is not None:
        xy, d, tips, drop = strengthen(xy, d, tips)
    xy, tips = fit(xy, tips)
    if strengthen is not None:
        shift = torch.randn(b, 1, 2) * 0.02
        xy, tips = xy + shift, tips + shift
    d = d / (d.norm(dim=-1, keepdim=True) + 1e-6)
    c, s = d[..., 0] ** 2 - d[..., 1] ** 2, 2 * d[..., 0] * d[..., 1]
    x, y = spots(xy)
    if drop is not None:
        y = y * (~drop)[..., None]
    ways = torch.stack([torch.ones_like(c), c.clamp(min=0), (-c).clamp(min=0), s.clamp(min=0), (-s).clamp(min=0)], 1)
    ink = torch.einsum("bcp,bph,bpw->bchw", ways, y, x)
    tx, ty = spots(torch.nan_to_num(tips, nan=99.0))
    ends = torch.einsum("bph,bpw->bhw", ty, tx)[:, None]
    image = torch.cat([ink, ends], 1)
    return image / (1 + image)


def distort(xy, d, tips):
    """Every letter a little differently each time: turned, slanted, stretched, bent, with a few gaps."""
    b = xy.shape[0]
    xy, tips = fit(xy, tips)
    r = lambda k: (torch.rand(b, 1) * 2 - 1) * k
    turn, slant, wide, tall = r(0.24), r(0.35), torch.exp(r(0.28)), torch.exp(r(0.18))
    m = torch.stack(
        [torch.cat([wide * turn.cos(), wide * (slant - turn.sin())], 1), torch.cat([tall * turn.sin(), tall * turn.cos()], 1)], 1
    ).transpose(1, 2)
    xy, d, tips = xy @ m, d @ m, tips @ m
    for _ in range(2):
        k, phase, size = torch.randn(b, 2, 2) * 2.2, torch.rand(b, 1, 2) * 6.283, torch.rand(b, 1, 2) * 0.06
        xy, tips = xy + size * torch.sin(xy @ k + phase), tips + size * torch.sin(tips @ k + phase)
    return xy, d, tips, torch.rand(b, POINTS) < 0.03 * torch.rand(b, 1)


def no_letter(rng, letters):
    """Two letters in one square, a letter crossed out, or a scribble."""
    size = lambda s: max(np.ptp(np.concatenate(s), 0).max(), 1e-6)
    unit = lambda s: [(p - np.concatenate(s).mean(0)) / size(s) for p in s]
    kind = rng.random()
    if kind < 0.55:
        a, b = unit(letters[rng.integers(len(letters))]), unit(letters[rng.integers(len(letters))])
        gap = np.array([rng.uniform(0.45, 1.1), rng.uniform(-0.25, 0.25)])
        return a + [p * rng.uniform(0.7, 1.2) + gap for p in b]
    if kind < 0.8:
        a = unit(letters[rng.integers(len(letters))])
        for _ in range(rng.integers(2, 5)):
            y, tilt = rng.uniform(-0.4, 0.4), rng.uniform(-0.5, 0.5)
            a = a + [np.array([[-0.6, y + tilt], [0, y + rng.normal(0, 0.05)], [0.6, y - tilt]])]
        return a
    n = rng.integers(8, 26)
    zigzag = np.stack([np.where(np.arange(n) % 2, 0.5, -0.5) + rng.normal(0, 0.15, n), np.linspace(-0.4, 0.4, n) + rng.normal(0, 0.12, n)], 1)
    return [zigzag if rng.random() < 0.6 else np.cumsum(rng.normal(0, 0.3, (n, 2)), 0)]
