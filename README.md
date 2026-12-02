# Cutest Kitten Picture Showdown — Entry #376

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![make.fun](https://img.shields.io/badge/make.fun-entry-blue)](https://make.fun/c/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
[![Node.js](https://img.shields.io/badge/Node-22-green)](https://nodejs.org)

A fully procedural portrait of Milo, a ginger tabby kitten sitting on a round
woven rug in a sunny room — big amber eyes, pink nose, red collar with a gold
bell, a ball of yarn at his paw, a plush mouse, butterflies and floating
hearts. Every pixel is drawn by code: no borrowed images, no network, no
dependencies.

## How it works

`main.ts` (Node 22, TypeScript run as-is, standard library only) paints the
scene into a 1024×1024 RGBA buffer with its own tiny rasterizer — ellipses,
polygons, bezier curves, arcs, a seeded PRNG for fur texture — then encodes a
deterministic PNG (filter 0, fixed zlib level, no metadata) and writes it to
`/output/entry.png`.

The program is fully deterministic: fixed seed, no clock, no environment
randomness. Two runs produce a byte-identical PNG (verified locally:
259,811 bytes, SHA-256 `349b7f4a…`, ~3 s per run).

## Run it

```sh
node main.ts
# writes /output/entry.png (1024×1024 PNG, < 1 MiB)
```

To write elsewhere (local testing only):

```sh
MAKEFUN_OUTPUT=/tmp/entry.png node main.ts
```

## Bounty

[Cutest Kitten Picture Showdown](https://make.fun/c/u-rainaaprilia-cutest-kitten-picture-showdown-f4a97115)
on [make.fun](https://make.fun) — entry #376, pot $2, program/v1 harness.

## License

MIT — see [LICENSE](LICENSE).
