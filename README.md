# Sentience-N-back

A standalone listening game for nested relational composition, adapted from the supplied **TRUE LOVE.html** relational n-back design.

## Play

- Main route: https://www.philosophyofintelligence.life/sentience-n-back/
- CogniVision entry: https://www.philosophyofintelligence.life/cognivision/sentience-n-back/
- Offline edition: `/sentience-n-back/sentience-n-back-offline.html`

Each trial contains **one premise, four distinct letters, and four spoken letter occurrences**. Compare it only with the premise exactly N trials earlier, keeping those letters' identities fixed. A logic match requires a new permitted relationship that the two premises jointly entail and neither entails alone. There are no answer buttons or performance scores.

## Relational model

Premises describe two nested deterministic transformations applied to a pair of objects. For example, **A after D distinguishes B from C** means the complete D-then-A transformation produces different results for B and C. **D before A** names the same processing order. **Merges** means equal results; **erases distinctions** additionally asserts that the first transformation's results were different before the second merged them.

An exact equality/congruence engine checks each generated comparison. Its permitted consequences include new equality/distinction bridges and new contrasts involving observers, contexts, operation order, or nested information loss. Contradictory pairs are excluded. No arbitrary letter renaming is used to decide matches. All inference uses only the designated pair; intervening trials are not additional premises.

The **4, 16 and 32** settings count distinct composition patterns across the two compared trials, not additional words for the same operator. The full 32-pattern mode is selected by default. Four patterns provide a foundational shared-object bridge exercise; expanded modes add further bindings and inference families. See [LOGIC.md](LOGIC.md) for the exact model, catalogue and validation.

The Da Vinci panel supplies editable cross-domain letter meanings. They remain fixed during a session. Imagine coherent mechanisms implementing the transformations while retaining the game's formal inference rules. The session review exposes the actual compared premises and their necessary consequence after stopping, supporting discovery and application of the composition rules.

## Preserved listening controls

- N-back levels 1–8; custom match probability 0–100%.
- Continuous listening or a custom interval, with complete speech before advancing.
- Session duration or open-ended play.
- Speech rates 1×, 1.25× and 1.5×.
- Independent optional numbers before and after the premise.
- Separate digit volume and live premise volume from 0–200%.
- Pause/resume, replay of interrupted trials and page-visibility pause.

The original persistent Web Audio scheduling and boost control are retained. New neural letter/phrase recordings are bundled and assembled before scheduling. Browser speech synthesis is not used. All narration and code are included in the downloadable offline HTML. Actual simultaneous playback with another app is ultimately subject to the device's audio-session behaviour.

## Develop and validate

Node.js 20 or later; no runtime package dependencies.

```sh
npm test
npm run build
```

`dist/` contains the static release, a file-digest manifest, and the complete offline HTML. Audio-generation instructions and provenance are in [audio/README.md](audio/README.md). The voice model is a development dependency and is not distributed in this repository. Recording licences and attribution are preserved in the game.

## Publication

The `main` branch contains source. `.github/workflows/release.yml` runs the tests and build, then advances `web-release` to the verified static files. Publication preserves release history and checks that the source revision remains current.

`dream-unity/Philosophy-of-intelligence` mounts `web-release` at `sentience-n-back`. Its existing module updater advances that pointer. `dream-unity/cogni-vision` contains the query/hash-preserving alias under its own `sentience-n-back/` directory. The website Games page and CogniVision hub both link to the game.
