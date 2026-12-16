# Recorded pose fixtures

Drop recorded keypoint clips here as `*.json` and the pose accuracy benchmark picks them up
(condition `recorded`). Keypoints only: never commit video or images of people.

```json
{
  "name": "jab-cross-front",
  "view": "front",
  "stance": "orthodox",
  "body": "full",
  "calibration": [{ "t": 0, "view": "front", "lm": [{ "x": 0, "y": 0, "z": 0 }], "vis": [1] }],
  "frames": [{ "t": 1000, "view": "front", "lm": [], "vis": [] }],
  "labels": [{ "move": "jab", "side": "lead", "tPeak": 1350 }]
}
```

- `calibration`: 2 s or more of still stance (the frames the game calibrates from).
- `frames` / `lm`: 33 MediaPipe pose landmarks per frame in image pixels, as `SkeletonRecorder` stores them; `t` in ms.
- `labels`: one entry per strike; a reported strike whose peak is within 500 ms counts as that strike.

Adding a clip changes the corpus, so run `npm run bench:pose:update` and commit the new baseline with it.
