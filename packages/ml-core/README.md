# @biocell/ml-core

Transport-agnostic ML core for the BioCell Analyzer. No HTTP, no framework code —
just "teach an image, predict an image, save/load the model".

See [`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) and
[`../../CLAUDE.md`](../../CLAUDE.md) for the design and the rules this package obeys.

## What it does

```
image bytes ─▶ Embedder (frozen MobileNet) ─▶ feature vector ─▶ KNN classifier ─▶ { label, confidence }
```

Only the KNN layer "learns" from your cell images; MobileNet is never trained.

## Install

```bash
cd packages/ml-core
npm install        # pure-JS tfjs + sharp (prebuilt) + MobileNet — no native compiler needed
```

> Runtime note: this package uses **pure-JS `@tensorflow/tfjs`** (CPU), not the
> native `tfjs-node`, because `tfjs-node` has no usable Windows prebuilt and would
> require a C++ build toolchain. `sharp` handles image decode/resize. See
> ARCHITECTURE.md §5 for the WASM/GPU options if throughput ever demands them.

## Usage

```ts
import { CellClassifier, MobileNetEmbedder } from '@biocell/ml-core';

const embedder = new MobileNetEmbedder();
await embedder.load();                       // downloads weights once

const clf = new CellClassifier(embedder);

// Teach
await clf.addExample(pngBytesA, 'healthy');
await clf.addExample(pngBytesB, 'abnormal');

// Save / load (teach once, reuse later)
await clf.saveToFile('./data/model/cells.json');
await clf.loadFromFile('./data/model/cells.json');

// Predict
const { label, confidence, scores } = await clf.predict(unknownImageBytes);
```

## Develop

```bash
npm run typecheck   # strict TS, no emit
npm test            # unit tests (fake embedder — no network/GPU needed)
npm run build       # emit dist/
```

The tests inject a `FakeEmbedder`, so the teach/predict/save/load logic is verified
deterministically without downloading MobileNet.
