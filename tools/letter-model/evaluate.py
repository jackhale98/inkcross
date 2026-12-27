"""Tests four networks from train.py --fold 0..3, each on the writers it has never seen, and finds how to
mix in a writer's own samples and how sure to be.

  python evaluate.py ujipenchars2.txt fold0.pt fold1.pt fold2.pt fold3.pt [PULL BASE HEAT]

The search for the three settings takes a few minutes. Give them to skip it.
"""
import sys

import numpy as np
import torch
import torch.nn.functional as F

from ink import CAPITALS, OTHER, SMALL, along, class_of, is_letter, no_letter, picture, read_uji
from net import Net
from train import writers_left_out

SMALL_OF = {CAPITALS.index(c.upper()): 26 + i for i, c in enumerate(SMALL)}


def load(path):
    saved = torch.load(path)
    net = Net([int(w) for w in saved["widths"].split(",")])
    net.load_state_dict(saved["weights"])
    net.eval()
    return net


@torch.no_grad()
def look(net, letters):
    f = net.feature(picture(torch.tensor(np.stack([along(s) for s in letters]))))
    return F.normalize(f, dim=1), net.f2(f)


def mix(scores, feature, own, own_scores, own_label, pull, base, heat):
    """27 chances: A–Z, then "not a letter".

    Each of the writer's own samples pulls towards its letter, the more so the closer it is. `base` stands in
    for letters without a sample, so that they are neither favoured nor left out. A small letter counts only
    if the writer's own samples of it look small: otherwise every l would cast doubt on an I.
    """
    out = torch.cat([scores[:, :26], scores[:, OTHER:]], 1).clone()
    near = torch.full((len(scores), 27), base)
    if len(own):
        like = feature @ own.T
        for c in own_label.unique().tolist():
            mine = own_label == c
            near[:, c] = like[:, mine].amax(1)
            if c in SMALL_OF and (own_scores[mine, SMALL_OF[c]] > own_scores[mine, c]).float().mean() >= 0.5:
                out[:, c] = torch.maximum(scores[:, c], scores[:, SMALL_OF[c]])
    return ((out + pull * near) / heat).softmax(1)


def report(p, y, name, at=(0.8, 0.85, 0.9, 0.95)):
    c, g = p[:, :26].max(1)
    ok = g == y
    line = f"{name}: {100 * ok.float().mean():.1f}% of {len(y)} right"
    for t in at:
        said = c >= t
        line += f" | {t}: {100 * (~said).float().mean():.1f}% unsure, {100 * (said & ~ok).float().mean():.2f}% sure and wrong"
    print(line)


def main():
    data = read_uji(sys.argv[1])
    rng = np.random.default_rng(5)
    parts, odd = {"capitals": [], "small letters": []}, []
    for fold, path in enumerate(sys.argv[2:6]):
        net = load(path)
        out = writers_left_out(data, fold)
        letters = [d for d in data if d[1] in out and is_letter(d[0])]
        for kind, mine in (("capitals", [d for d in letters if d[0].isupper()]), ("small letters", [d for d in letters if d[0].islower()])):
            f, s = look(net, [d[3] for d in mine])
            y = torch.tensor([CAPITALS.index(d[0].upper()) for d in mine])
            parts[kind].append((f, s, y, torch.tensor([d[2] for d in mine]), [d[1] for d in mine]))
        odd.append(look(net, [no_letter(rng, [d[3] for d in letters]) for _ in range(300)]))

    def judged(kind, pull, base, heat, share, seed=0):
        """Reads each writer's second letters, given a share of their first ones as samples."""
        gen = torch.Generator().manual_seed(seed)
        ps, ys = [], []
        for f, s, y, rep, who in parts[kind]:
            for w in sorted(set(who)):
                m = torch.tensor([x == w for x in who])
                has = torch.rand(26, generator=gen) < share
                for r in (1, 2):
                    own = m & (rep == r) & has[y]
                    test = m & (rep != r)
                    ps.append(mix(s[test], f[test], f[own], s[own], y[own], pull, base, heat))
                    ys.append(y[test])
        return torch.cat(ps), torch.cat(ys)

    loss = lambda p, y: -(p[torch.arange(len(y)), y] + 1e-9).log().mean().item()

    def total(pull, base, heat):
        return sum(loss(*judged("capitals", pull, base, heat, share)) for share in (0, 0.5, 1)) + loss(*judged("small letters", pull, base, heat, 1))

    given = [float(v) for v in sys.argv[6:9]]
    at = given or [16.0, 0.6, 1.0]
    # One at a time, in smaller and smaller steps. The three hardly depend on each other.
    for steps in () if given else ((4, 0.1, 0.2), (2, 0.05, 0.1), (1, 0.05, 0.05)):
        for _ in range(2):
            for k, step in enumerate(steps):
                tries = [at[:k] + [at[k] + step * n] + at[k + 1 :] for n in (-2, -1, 0, 1, 2) if at[k] + step * n > 0]
                at = min(tries, key=lambda t: total(*t))
    pull, base, heat = at
    print(f"pull {pull:g}, base {base:g}, heat {heat:g}")
    for share in (0, 0.5, 1):
        report(*judged("capitals", pull, base, heat, share, 1), f"capitals, own samples of {round(100 * share)}% of the letters")
    for share in (0, 1):
        report(*judged("small letters", pull, base, heat, share, 1), f"small letters, own samples of {round(100 * share)}%")
    none = torch.empty(0)
    p = torch.cat([mix(s, f, none, none, none, pull, base, heat) for f, s in odd])
    print(f"not letters: {100 * (p[:, 26] > 0.5).float().mean():.0f}% recognised as such, {100 * (p[:, :26].amax(1) > 0.9).float().mean():.1f}% read as a letter at 0.9")
    p, y = judged("capitals", pull, base, heat, 1, 1)
    g = p[:, :26].argmax(1)
    wrong = {}
    for a, b in zip(y[g != y].tolist(), g[g != y].tolist()):
        wrong[CAPITALS[a] + ">" + CAPITALS[b]] = wrong.get(CAPITALS[a] + ">" + CAPITALS[b], 0) + 1
    print("most often:", sorted(wrong.items(), key=lambda t: -t[1])[:14])


if __name__ == "__main__":
    main()
