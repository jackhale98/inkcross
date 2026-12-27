"""Turns a trained network into packages/core/src/ink/letterNet.data.ts, and writes the examples that keep
the TypeScript and Kotlin versions honest.

  python export.py ujipenchars2.txt final.pt PULL BASE HEAT

Weights are stored as whole numbers from -127 to 127 with one scale for each output, about 45 kB in all.
"""
import base64
import json
import struct
import sys
from pathlib import Path

import numpy as np
import torch

from evaluate import load
from ink import along, picture, read_uji

ROOT = Path(__file__).resolve().parents[2]


def layers(net):
    """(weights by output, bias), with each batch norm worked into the convolution before it."""
    for conv, norm in ((net.c1, net.n1), (net.c2, net.n2), (net.c3, net.n3)):
        k = norm.weight / torch.sqrt(norm.running_var + norm.eps)
        yield (conv.weight * k[:, None, None, None]).flatten(1), (conv.bias - norm.running_mean) * k + norm.bias
    for dense in (net.f1, net.f2):
        yield dense.weight, dense.bias


@torch.no_grad()
def main():
    data, path, pull, base, heat = sys.argv[1], sys.argv[2], *map(float, sys.argv[3:6])
    net = load(path)
    parts = list(layers(net))
    out = b"ICN1" + struct.pack("<B", len(parts))
    for weights, bias in parts:
        w, b = weights.numpy(), bias.numpy()
        out += struct.pack("<HH", *w.shape)
        for row, start in zip(w, b):
            scale = float(np.abs(row).max()) / 127 or 1.0
            out += struct.pack("<ff", scale, start) + np.clip(np.rint(row / scale), -127, 127).astype(np.int8).tobytes()
    text = base64.b64encode(out).decode()
    lines = " +\n".join(f"  '{text[i : i + 116]}'" for i in range(0, len(text), 116))
    (ROOT / "packages/core/src/ink/letterNet.data.ts").write_text(
        "// Written by tools/letter-model/export.py. Trained on UJI Pen Characters (version 2), CC BY 4.0. See THIRD_PARTY.md.\n"
        f"export const LETTER_NET =\n{lines};\n\n"
        "/** How much the owner's own samples count, and how sure the network may be. Found by evaluate.py. */\n"
        f"export const LETTER_MIXING = {{ pull: {pull:g}, base: {base:g}, heat: {heat:g} }};\n"
    )
    # One writer's capitals, both times. Read by the tests of core and of the Kotlin module.
    letters = [d for d in read_uji(data) if d[1].endswith("W07") and len(d[0]) == 1 and "A" <= d[0] <= "Z"]
    rows = torch.tensor(np.stack([along(d[3]) for d in letters]))
    features = net.feature(picture(rows))
    scores = net.f2(features)
    examples = [
        {"letter": d[0], "strokes": [s.astype(int).reshape(-1).tolist() for s in d[3]], "scores": [round(v, 3) for v in s.tolist()]}
        for d, s in zip(letters, scores)
    ]
    (ROOT / "packages/core/test/letters.json").write_text(
        json.dumps({"from": "UJI Pen Characters (version 2), one writer, CC BY 4.0. See THIRD_PARTY.md.", "letters": examples}, separators=(",", ":")) + "\n"
    )
    print(f"{len(out)} bytes, {len(letters)} examples, {sum(chr(65 + int(np.argmax(s[:26]))) == d[0] for d, s in zip(letters, scores.numpy()))} read right")


if __name__ == "__main__":
    main()
