"""Trains the letter reader on the letters of UJI Pen Characters (version 2), CC BY 4.0.

  python train.py ujipenchars2.txt out.pt [--fold 0..3] [--steps 6000]

With --fold, a quarter of the writers is left out, for evaluate.py to test on.
"""
import argparse
import math

import numpy as np
import torch
import torch.nn.functional as F

from ink import NOT_LETTERS, OTHER, along, class_of, distort, is_letter, no_letter, picture, read_uji
from net import Net


def writers_left_out(data, fold):
    writers = sorted({w for _, w, _, _ in data})
    return set() if fold is None else set(writers[fold::4])


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument("data")
    ask.add_argument("out")
    ask.add_argument("--fold", type=int)
    ask.add_argument("--steps", type=int, default=6000)
    ask.add_argument("--seed", type=int, default=1)
    ask.add_argument("--threads", type=int, default=1)
    ask.add_argument("--widths", default="16,32,48")
    a = ask.parse_args()
    torch.set_num_threads(a.threads)
    torch.manual_seed(a.seed)
    rng = np.random.default_rng(a.seed)

    data = read_uji(a.data)
    out = writers_left_out(data, a.fold)
    data = [d for d in data if d[1] not in out]
    letters = [d for d in data if is_letter(d[0])]
    # Most people write capitals in a crossword, so those come up twice as often.
    weight = torch.tensor([2.0 if d[0].isupper() else 1.0 for d in letters])
    others = [d for d in data if d[0] in list(NOT_LETTERS)]
    ink = lambda ds: torch.tensor(np.stack([along(d[3]) for d in ds]))
    known = ink(letters)
    label = torch.tensor([class_of(d[0]) for d in letters])
    strokes = [d[3] for d in letters]
    signs = ink([d for d in others if along(d[3]) is not None])

    net = Net([int(w) for w in a.widths.split(",")])
    best = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=2e-3)
    mean = {k: v.clone() for k, v in net.state_dict().items()}
    batch, odd = 224, 32
    for step in range(a.steps):
        rate = 2.5e-3 * min(1, step / 200) * (0.5 * (1 + math.cos(math.pi * step / a.steps)) + 0.01)
        for g in best.param_groups:
            g["lr"] = rate
        i = torch.multinomial(weight, batch, replacement=True)
        made = torch.tensor(np.stack([along(no_letter(rng, strokes)) for _ in range(odd - 6)]))
        rows = torch.cat([known[i], made, signs[torch.randint(len(signs), (6,))]])
        want = torch.cat([label[i], torch.full((odd,), OTHER)])
        loss = F.cross_entropy(net(picture(rows, distort)), want, label_smoothing=0.03)
        best.zero_grad()
        loss.backward()
        best.step()
        # A running mean of the weights reads better than the last step's.
        keep = min(0.998, (step + 1) / (step + 10))
        for k, v in net.state_dict().items():
            mean[k] = v.clone() if not v.is_floating_point() else mean[k] * keep + v * (1 - keep)
        if step % 1000 == 999:
            print(a.fold, step + 1, round(loss.item(), 3), flush=True)
    torch.save({"weights": mean, "widths": a.widths, "fold": a.fold}, a.out)


if __name__ == "__main__":
    main()
