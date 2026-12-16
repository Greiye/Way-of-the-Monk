# Way of the Monk

An at-home fitness RPG played with webcams. MediaPipe pose tracking turns real strikes into
combat and form feedback; walking or jogging in place moves the character. Design:
[docs/specs/2026-12-08-temple-training-design.md](docs/specs/2026-12-08-temple-training-design.md).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (copies the MediaPipe wasm into `public/wasm` first) |
| `npm test` | Unit tests, including the pose accuracy benchmark gate |
| `npm run build` | Type check and production build |
| `npm run e2e` | Playwright smoke tests with a simulated player and a fake camera |
| `npm run bench:pose` | Pose accuracy benchmark, report in `bench/report.md` |
| `npm run bench:pose:update` | Re-run the benchmark and rewrite `bench/pose-baseline.json` |

## Pose accuracy benchmark

Measures how well the game reads strikes: labeled pose clips go through the same strike
segmenter and classifier the game runs (`src/strikes/segmenter.ts`, `src/strikes/classify.ts`),
headlessly, and every reported strike is scored against its label.

**Corpus** (`src/bench/poseBench.ts`). Generated in the repo from the synthetic skeleton
(`src/sim/synth.ts`), so no video of real people is ever committed. Every clip runs in 3 camera
views (front, side, 45°) × 2 stances × 11 capture conditions:

- clean 30 fps, landmark jitter of ±1% and ±3% of torso length, 15 fps and 60 fps cameras,
  strikes 30% slower and 20% faster, camera yawed 12°, player far from the camera,
  flickering leg tracking, and upper-body framing (no kicks);
- the 7 scored moves (jab, cross, hook, uppercut, roundhouse, teep, slip), flawed versions that
  must still count as their move (guard-drop jab, lean-back and no-pivot roundhouse, lift teep),
  combos (jab-cross, jab-cross-hook, teep-cross-roundhouse, slip-cross-hook-uppercut);
- negatives that must not be reported as strikes: stance, walking, jogging, arm pumping.

Recorded keypoint clips can be added as JSON in `bench/fixtures/` (format in
[bench/fixtures/README.md](bench/fixtures/README.md)).

**Metrics.** Per move: precision, recall and F1. Overall: accuracy, macro F1, lead/rear side
accuracy, false alarms (strikes reported on negatives, between strikes, or twice for one strike),
recall per capture condition and per view, and a confusion matrix. Latency: time from a strike's
peak to the game reporting it (game time, so deterministic; it includes the return to guard,
because a strike is reported once the limb comes back), and wall-clock compute per frame
(machine-dependent, reported only).

**CI gate.** `test/bench/pose-accuracy.test.ts` runs as part of `npm test`, so the CI workflow
and the Pages deploy both run it. It fails when, against `bench/pose-baseline.json`:

- accuracy, side accuracy, any move's precision or recall, or any condition's recall drops by more
  than `tolerance.rate` (default 0.03, i.e. 3 points);
- false alarms grow by more than `tolerance.falseAlarms` (default 2);
- p95 detection latency grows by more than `tolerance.latencyMs` (default 50 ms);
- the corpus changed size without a new baseline.

On GitHub Actions the full report is added to the job summary; on a failure it is also printed
in the test output.

**Changing thresholds or the classifier.** Run `npm run bench:pose` and read `bench/report.md`.
If the numbers improved, or a drop is intended, run `npm run bench:pose:update` and commit
`bench/pose-baseline.json` with the change. Tolerances live in the same file.

**Current baseline** (December 2026): accuracy 95.7%, side accuracy 99.5%, macro F1 91.2%,
255 false alarms, p95 detection latency 617 ms. Weak spots it shows: arm pumping and jogging are
read as jabs and crosses (jab precision 58%), ±3% jitter drops recall to 70%, and flickering
leg tracking sometimes turns hooks and uppercuts into teeps.
