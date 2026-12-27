# The letter network

Trains the network that reads letters, tests it on people it has never seen, and writes it into the app. This runs on a computer, by hand, only when the network should change. The tablet never trains it. It keeps samples of its owner's letters and compares new letters with them.

You need Python 3 with `torch` and `numpy`, and `ujipenchars2.txt` from [UJI Pen Characters (Version 2)](https://doi.org/10.24432/C5FG8S) (CC BY 4.0). The data set is not in this repository.

```bash
for f in 0 1 2 3; do python train.py ujipenchars2.txt fold$f.pt --fold $f --steps 5000 & done; wait
python evaluate.py ujipenchars2.txt fold{0,1,2,3}.pt       # prints PULL, BASE and HEAT
python train.py ujipenchars2.txt final.pt --steps 7000 --threads 4
python export.py ujipenchars2.txt final.pt PULL BASE HEAT
```

`export.py` writes `packages/core/src/ink/letterNet.data.ts` and `packages/core/test/letters.json`. Then run `npm run check` and `npm run check:native`, which hold the TypeScript and Kotlin versions to the scores computed here.

## Results

Four networks, each tested on the 15 writers left out of its training, 60 writers in all, on 27 December 2026. A letter counts as unsure below a confidence of 0.85, which is what the app uses.

| Writing | Samples of the writer's own | Read right | Unsure | Sure and wrong |
|---|---|---|---|---|
| Capitals | none | 96.8% | 11.0% | 0.35% |
| Capitals | one for half of the letters | 97.8% | 6.7% | 0.64% |
| Capitals | one for each letter | 98.7% | 2.9% | 0.54% |
| Small letters | none | 52.0% | 62.9% | 1.76% |
| Small letters | one for each letter | 97.1% | 4.3% | 0.99% |

PULL, BASE and HEAT were chosen on these same answers, so expect a little less. There are only three of them for 6,240 letters, so it cannot be much. Small letters need samples because the network says "small l" and not "L" until it knows that the owner writes that way. Otherwise every I would be in doubt.
