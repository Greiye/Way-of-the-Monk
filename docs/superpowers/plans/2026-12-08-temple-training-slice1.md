# Temple Training — First Playable Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Browser 3D fitness RPG: webcam pose tracking (1 or 2 cams) drives step-to-move, Muay Thai + Boxing strikes with form checks, a stretch ritual, fights and first rank exams.

**Architecture:** Pure-logic core (pose features, detectors, form checks, style packs, combat, progress) is engine-free TypeScript tested with synthetic pose fixtures. A thin browser runtime feeds MediaPipe landmarks into the core; Three.js renders world/avatar and HTML overlays render UI. Each style is a data pack over shared detectors.

**Tech Stack:** TypeScript 5, Vite 6, Vitest, Three.js, `@mediapipe/tasks-vision` (Pose Landmarker full), Playwright (smoke test only).

**Spec:** `docs/specs/2026-12-08-temple-training-design.md`

## Global Constraints
- Desktop Chrome; no server; no video stored or transmitted — only skeleton data in memory/localStorage.
- Camera-to-reaction target < 100 ms.
- Two USB cams default to 640×480.
- Unsupported checks in current camera mode are reported `unavailable` ("needs side cam"), never scored.
- Every check result carries `confidence ∈ [0,1]`; results with confidence < 0.5 are displayed as uncertain.
- All lengths are in **torso units** (shoulder-mid to hip-mid distance at calibration).
- Original art/setting only.
- Thresholds live in `src/config/thresholds.ts` (single source; tunable).

## Initial thresholds (`src/config/thresholds.ts`)
| Name | Value |
|---|---|
| GUARD_MAX_WRIST_TO_NOSE | 0.6 |
| PUNCH_MIN_ELBOW_ANGLE (extension) | 160° |
| HOOK_ELBOW_RANGE | 70–110° |
| RECOVERY_MAX_MS | 800 |
| ROUNDHOUSE_MIN_HIP_ROTATION | 60° |
| PIVOT_MIN_FOOT_ROTATION | 45° |
| KICK_BODY_ANKLE_ABOVE | hip y; HEAD: shoulder y |
| LEAN_BACK_MAX_TORSO_ANGLE | 35° |
| TEEP_MIN_HIP_FORWARD | 0.25 |
| SLIP_MIN_HEAD_OFFSET | 0.35 |
| STEP_MIN_KNEE_LIFT | 0.08 |
| JOG_MIN_CADENCE_SPM | 120 |
| POINT_MIN_LATERAL / HOLD_MS | 0.8 / 500 |
| STILLNESS_MAX_JITTER | 0.02 |
| MIN_LANDMARK_VISIBILITY | 0.5 |
| EXAM_REPS / EXAM_MIN_FORM | 5 / 0.7 |
| Damage form multiplier | `0.25 + 0.75 * passRatio` |

## Review Focus
1. Camera denied, missing, or unplugged mid-session → clear message, game pauses, no crash. (Task 11)
2. Limbs leave frame / low visibility during a kick → no strike scored as fail; "step back" cue. (Task 5, 6)
3. No person or two people in frame → gameplay pauses with message. (Task 11)
4. Southpaw stance → lead/rear mapped correctly in classifier and checks. (Task 5)
5. Corrupt or older-version save in localStorage → reset with warning, no crash. (Task 8)

---

## File Structure
```
temple-training/
  index.html, package.json, tsconfig.json, vite.config.ts
  public/models/pose_landmarker_full.task      (vendored)
  src/
    config/thresholds.ts
    pose/types.ts        Vec3, PoseFrame, ViewId, Calibration
    pose/filter.ts       OneEuroFilter
    pose/geometry.ts     angle, dist, normalizeFrame, torsoAngle, hipRotation
    camera/config.ts     CameraConfig, viewSuitability, availableChecks
    camera/calibrate.ts  calibrate()
    motion/steps.ts      StepDetector
    motion/pointing.ts   PointDetector
    strikes/segmenter.ts StrikeSegmenter
    strikes/classify.ts  classifyStrike()
    form/types.ts        FormCheck, CheckResult
    form/checks.ts       all check definitions
    form/evaluate.ts     evaluateStrike()
    styles/types.ts, styles/muayThai.ts, styles/boxing.ts
    stretch/holds.ts     HoldSpec, HoldScorer, RITUAL
    game/progress.ts     Progress, load/save, exam
    game/combat.ts       Fight
    game/feedback.ts     speak()
    game/coach.ts        LiveCoach (consistency-based calls)
    game/debrief.ts      buildDebrief() for Review mode
    game/recorder.ts     SkeletonRecorder
    runtime/cameras.ts, runtime/landmarker.ts, runtime/presence.ts
    world/scene.ts, world/paths.ts, world/avatar.ts, world/halls.ts
    ui/setup.ts, ui/ritual.ts, ui/fight.ts, ui/report.ts, ui/replay.ts, ui/hud.ts
    main.ts              screen state machine
  test/fixtures/synth.ts synthetic pose sequences
  test/**/*.test.ts
  e2e/smoke.spec.ts
```

---

### Task 1: Scaffold, pose types, geometry, filter

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/config/thresholds.ts`, `src/pose/types.ts`, `src/pose/geometry.ts`, `src/pose/filter.ts`; Test `test/pose/geometry.test.ts`, `test/pose/filter.test.ts`

**Interfaces — Produces:**
- `type Vec3 = {x:number;y:number;z:number}`; `type ViewId = 'front'|'side'|'45'`
- `type PoseFrame = {t:number; view:ViewId; lm:Vec3[] /*33, MediaPipe order, y down*/; vis:number[]}`
- `type Calibration = {torso:number; stance:'orthodox'|'southpaw'; view:ViewId; neutral:PoseFrame}`
- `angle(a,b,c):number` (degrees at b), `dist(a,b)`, `normalizeFrame(f, torso):PoseFrame` (origin hip-mid, divided by torso), `torsoAngle(f):number` (deg from vertical), `hipRotation(f, neutral):number` (deg, from hip-line vs neutral; uses z when view≠front)
- `class OneEuroFilter {constructor(minCutoff=1.0, beta=0.007); filter(v:number, tSec:number):number}`; `smoothFrame(filters, f)`

- [ ] **Step 1:** `git init`; `npm create vite@latest . -- --template vanilla-ts`; add `three @mediapipe/tasks-vision`, dev `vitest @types/three @playwright/test`. Script `"test":"vitest run"`.
- [ ] **Step 2: Failing tests**
  - `angle({0,0},{0,1},{1,1})` ≈ 90; straight line ≈ 180.
  - `normalizeFrame`: hip-mid → (0,0,0); shoulder-mid at distance 1.
  - `OneEuroFilter`: constant input returns constant; step input output strictly between old and new on first sample after step; noise std reduced ≥ 50% on 30 Hz sine+noise.
- [ ] **Step 3:** Run `npm test` → FAIL.
- [ ] **Step 4:** Implement (OneEuro per Casiez 2012). Thresholds file with the table above as named exports.
- [ ] **Step 5:** `npm test` → PASS. Commit `feat: scaffold, pose geometry, one-euro filter`.

### Task 2: Synthetic pose fixtures

**Files:** Create `test/fixtures/synth.ts`; Test `test/fixtures/synth.test.ts`

**Interfaces — Produces:** `synth(seq: SynthSeq, opts?:{view?:ViewId; stance?:'orthodox'|'southpaw'; fps?:number; noise?:number; dropLimb?:'leftLeg'|'rightLeg'}):PoseFrame[]` where `SynthSeq = 'stance'|'walk'|'jog'|'jab'|'cross'|'hook'|'uppercut'|'roundhouse'|'teep'|'slip'|'point-left'|'point-right'|'squat-hold'|'hamstring-hold'|'quad-hold'|'cossack-hold'|'guard-drop-jab'|'lean-back-roundhouse'|'no-pivot-roundhouse'|'lift-teep'|'empty'`. Builds a stick skeleton (torso=1 unit, in camera-ish pixel coords ×200) and keyframe-interpolates joints. Bad-form variants differ only in the named fault. `dropLimb` sets visibility 0.1 on that leg.

- [ ] **Step 1: Failing tests:** each seq returns ≥ 15 frames at 30 fps; `jab` lead elbow angle peaks ≥ 165°; `guard-drop-jab` rear wrist-to-nose > 0.6 torso at peak; `walk` alternates knee lift; southpaw mirrors x.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `test: synthetic pose fixtures`.

### Task 3: Camera config, view gating, calibration

**Files:** Create `src/camera/config.ts`, `src/camera/calibrate.ts`; Test `test/camera/*.test.ts`

**Interfaces — Produces:**
- `type CameraConfig = {mode:'one'; placement:'front'|'45'; deviceId:string} | {mode:'two'; front:string; side:string}`
- `type Suit = 'good'|'weak'|'none'`; `VIEW_SUIT: Record<CheckId, Record<ViewId,Suit>>` (values = spec "View suitability" table; ✅ good, ⚠️ weak, ❌ none)
- `bestView(check, cfg): {view:ViewId; suit:Suit} | null` (null ⇒ unavailable; in two-cam picks better of front/side)
- `calibrate(frames:PoseFrame[], view):Calibration` — needs ≥ 2 s of frames with vis ≥ MIN_LANDMARK_VISIBILITY; torso = median; stance = which ankle is forward (side view: x; front: z/apparent foot width); throws `CalibrationError('not-visible'|'moving'|'too-close')` (too-close: ankles or head out of frame).

- [ ] **Step 1: Failing tests:** one-cam front: `bestView('punch-extension')` null, `('guard')` good; 45: teep weak; two-cam: teep → side good; calibrate on `synth('stance',{stance:'southpaw'})` → southpaw, torso≈200; on `synth('jab')` throws moving; with `dropLimb` throws not-visible.
- [ ] **Step 2–4:** fail → implement → pass. **Step 5:** Commit `feat: camera config, view gating, calibration`.

### Task 4: Step detection and pointing

**Files:** Create `src/motion/steps.ts`, `src/motion/pointing.ts`; Test `test/motion/*.test.ts`

**Interfaces — Produces:**
- `class StepDetector {update(f:PoseFrame /*normalized*/):{steps:number; cadence:number; gait:'idle'|'walk'|'jog'}}` — a step = knee lift ≥ STEP_MIN_KNEE_LIFT alternating legs; cadence over last 4 s; idle if no step 1.5 s.
- `class PointDetector {update(f):'left'|'right'|null}` — wrist above shoulder and lateral ≥ POINT_MIN_LATERAL held POINT_HOLD_MS; emits once per hold.

- [ ] **Step 1: Failing tests:** `walk` 4 s → steps within ±1 of synthetic count, gait walk; `jog` → jog; `stance` → 0 steps; `jab` → 0 steps (no false steps from strikes); `roundhouse` → ≤ 0 steps; `point-left` → 'left' exactly once; brief 200 ms raise → null.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: step and pointing detectors`.

### Task 5: Strike segmentation and classification

**Files:** Create `src/strikes/segmenter.ts`, `src/strikes/classify.ts`; Test `test/strikes/*.test.ts`

**Interfaces — Produces:**
- `type MoveId = 'jab'|'cross'|'hook'|'uppercut'|'roundhouse'|'teep'|'slip'`; `type Side='lead'|'rear'`
- `type StrikeWindow = {t0:number; tPeak:number; t1:number; frames:Record<ViewId,PoseFrame[]>; limb:'lw'|'rw'|'la'|'ra'|'head'; lowVis:boolean}`
- `class StrikeSegmenter {constructor(cal:Calibration); push(f:PoseFrame):StrikeWindow|null}` — limb speed peak > threshold, window = until return near neutral or 1.2 s. `lowVis` if active limb vis < MIN on > 30% of frames.
- `classifyStrike(w, cal):{move:MoveId; side:Side; confidence:number}|null` — by limb, path direction (forward / horizontal arc / upward), knee chamber, head lateral displacement; lead/rear from `cal.stance`.

- [ ] **Step 1: Failing tests:** each move fixture (front and side, orthodox and southpaw) classifies correctly with side; `jab` orthodox = lead left wrist, southpaw = lead right; `stance`/`walk` → no windows; `dropLimb:'rightLeg'` roundhouse → window with `lowVis:true`.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: strike segmentation and classification`.

### Task 6: Form checks

**Files:** Create `src/form/types.ts`, `src/form/checks.ts`, `src/form/evaluate.ts`; Test `test/form/*.test.ts`

**Interfaces — Produces:**
- `type CheckId = 'guard'|'chin'|'recovery'|'punch-extension'|'cross-rotation'|'hook-elbow'|'uppercut-dip'|'hip-turnover'|'pivot'|'kick-height'|'lean-back'|'teep-hip'|'slip-depth'|'slip-hands'`
- `type CheckResult = {id:CheckId; status:'pass'|'warn'|'fail'|'unavailable'|'uncertain'; confidence:number; cue?:string; value?:number}`
- `type FormCheck = {id:CheckId; moves:MoveId[]; run(frames:PoseFrame[], cal:Calibration):{status:'pass'|'warn'|'fail'; confidence:number; value:number}; cue:string}`
- `evaluateStrike(w:StrikeWindow, move:MoveId, cfg:CameraConfig, cals:Record<ViewId,Calibration>):{results:CheckResult[]; score:number /*passRatio over scored checks*/; cue?:string /*worst failing*/}` — uses `bestView`; weak view ⇒ confidence × 0.6; conf < 0.5 ⇒ 'uncertain' (excluded from score); `lowVis` ⇒ all 'uncertain', cue "Step back — I can't see your legs" (or arms).
- Cues (exact copy): guard "Hands up", chin "Chin down", recovery "Snap it back", punch-extension "Full extension", cross-rotation "Turn the hip", hook-elbow "Elbow up, ninety degrees", uppercut-dip "Dip first", hip-turnover "Turn the hip over", pivot "Pivot the standing foot", kick-height "Higher", lean-back "Don't lean back", teep-hip "Push with the hip", slip-depth "Slip off the line", slip-hands "Keep hands up".
- warn band = within 10% of threshold.

- [ ] **Step 1: Failing tests:** clean fixtures → all scored checks pass (front & side, two-cam); `guard-drop-jab` → guard fail, cue "Hands up"; `lean-back-roundhouse` side → lean-back fail; same fixture one-cam front → lean-back `unavailable`; `no-pivot-roundhouse` front → pivot fail; `lift-teep` side → teep-hip fail; low-vis window → all uncertain + step-back cue; score of a window with one fail of four scored = 0.75.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: form checks and strike evaluation`.

### Task 7: Style packs

**Files:** Create `src/styles/types.ts`, `src/styles/muayThai.ts`, `src/styles/boxing.ts`, `src/styles/index.ts`; Test `test/styles/styles.test.ts`

**Interfaces — Produces:**
- `type Rank = {id:string; name:string; color?:string}`
- `type StylePack = {id:'muay-thai'|'boxing'; name:string; master:string; moves:MoveId[]; ranks:Rank[]; exam:Record<string /*fromRankId*/,{moves:MoveId[]; reps:number; minForm:number; sparringOpponent:string}>}`
- Muay Thai: moves jab, cross, hook, uppercut, roundhouse, teep; ranks prajied white, yellow, yellow-white, green, green-white, blue, blue-white, brown, brown-white, red, red-white, red-silver(khan 12+ later); exam white→yellow: jab, cross, roundhouse, teep.
- Boxing: moves jab, cross, hook, uppercut, slip; ranks Novice, Amateur, Contender, Champion; exam Novice→Amateur: jab, cross, hook, uppercut, slip.
- `STYLES: Record<StylePack['id'], StylePack>`; `getStyle(id)`.
- Exam reps/minForm = EXAM_REPS / EXAM_MIN_FORM. Master names: original.

- [ ] **Step 1: Failing tests:** every exam move ∈ pack.moves; rank ids unique; exam keys exist in ranks and aren't last rank.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: muay thai and boxing style packs`.

### Task 8: Progress, persistence, exams

**Files:** Create `src/game/progress.ts`; Test `test/game/progress.test.ts`

**Interfaces — Produces:**
- `type Progress = {version:1; coins:number; xp:Record<StyleId,number>; rank:Record<StyleId,string>; lifetimeSteps:number; streak:{last:string /*YYYY-MM-DD*/; days:number}; settings:{stance:'orthodox'|'southpaw'; voice:boolean; camera?:CameraConfig}}`
- `defaultProgress()`, `loadProgress(storage=localStorage):{progress:Progress; warning?:'reset-corrupt'|'reset-version'}`, `saveProgress(p, storage)`
- `awardStrike(p, style, score)` → xp += round(10*score); `awardSteps(p, n)` → coins += floor(n/50), lifetimeSteps += n; `touchStreak(p, today)`
- `class ExamSession {constructor(style:StylePack, fromRank:string); record(move:MoveId, score:number):void; repsDone(move):number; drillsPassed():boolean; completeWithSparring(won:boolean):{passed:boolean; newRank?:string}}` — rep counts only if score ≥ minForm.

- [ ] **Step 1: Failing tests:** round-trip save/load with in-memory Storage; garbage JSON → default + 'reset-corrupt'; `{version:0}` → 'reset-version'; streak increments on consecutive day, resets after gap; exam: 4 good jabs + 1 at 0.6 → jab reps 4; all reps + won → newRank yellow (MT) / Amateur (Boxing); lost → not passed.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: progress persistence and rank exams`.

### Task 9: Stretch holds and Morning Ritual

**Files:** Create `src/stretch/holds.ts`; Test `test/stretch/holds.test.ts`

**Interfaces — Produces:**
- `type HoldSpec = {id:'squat'|'hamstring'|'quad'|'cossack'; name:string; durationS:number; inPose(f):boolean; depth(f):number /*0..1*/; cue:string}`
- `RITUAL: HoldSpec[]` = squat 30 s, hamstring 30 s, quad 20 s per side, cossack 20 s per side.
- `class HoldScorer {constructor(spec, cal); update(f):{inPose:boolean; heldS:number; depth:number; stillness:number /*0..1 from jitter vs STILLNESS_MAX_JITTER*/; done:boolean}}` — timer only advances while inPose.
- Depth targets: squat hip below knee = 1.0; hamstring torso angle 90° = 1.0; quad heel to glute dist ≤ 0.3 = 1.0; cossack bent knee ≤ 90° = 1.0. Never instruct deeper than calibrated best + 10%.

- [ ] **Step 1: Failing tests:** each hold fixture reaches done after duration; `stance` never inPose; added noise 0.05 → stillness < 0.5; leaving pose pauses timer.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: stretch hold scoring and ritual`.

### Task 10: Combat, recorder

**Files:** Create `src/game/combat.ts`, `src/game/feedback.ts`, `src/game/recorder.ts`; Test `test/game/combat.test.ts`, `test/game/recorder.test.ts`

**Interfaces — Produces:**
- `class Fight {constructor(opts:{opponent:{name:string; hp:number; attackEveryMs:number; telegraphMs:number; damage:number}; playerHp:number; dummy?:boolean}); onStrike(move:MoveId, score:number, t:number):void; onPose(f:PoseFrame, t:number):void; tick(t:number):FightState}`
- `type FightState = {playerHp:number; oppHp:number; phase:'idle'|'telegraph'|'attack'|'over'; winner?:'player'|'opponent'; lastEvent?:'blocked'|'evaded'|'hit'|'landed'}`
- Damage dealt = BASE[move] × (0.25 + 0.75 × score); BASE: jab 4, cross 6, hook 6, uppercut 6, roundhouse 10, teep 5, slip 0. Defense at attack moment: evade if head offset ≥ SLIP_MIN_HEAD_OFFSET or slip move within telegraph → 0 damage; block if guard check passes → 25% damage; else full. Dummy never attacks, never dies (hp displayed as total damage).
- `speak(text)` via `speechSynthesis` if `settings.voice`.
- `class SkeletonRecorder {constructor(maxSeconds=120); push(f):void; slice(t0,t1):PoseFrame[]}` ring buffer.

- [ ] **Step 1: Failing tests:** perfect cross deals 6, score 0 deals 1.5; guard up at attack → 25% damage; slip during telegraph → 0; opponent hp ≤ 0 → over, winner player; dummy never attacks; recorder slice returns frames in range and caps size.
- [ ] **Step 2–4.** **Step 5:** Commit `feat: combat and skeleton recorder`.

### Task 10b: Live Coach and Review debrief

**Files:** Create `src/game/coach.ts`, `src/game/debrief.ts`; Test `test/game/coach.test.ts`, `test/game/debrief.test.ts`

**Interfaces — Consumes:** `CheckResult`, `CheckId`, `MoveId` (Task 6). **Produces:**
- `type Attempt = {t:number; move:MoveId; results:CheckResult[]; score:number; window:{t0:number; t1:number}}`
- `PRIORITY: Record<CheckId, 1|2|3>` — 1 protective: guard, chin, slip-hands; 2 mechanics: hip-turnover, pivot, cross-rotation, teep-hip, lean-back, hook-elbow, uppercut-dip, recovery; 3 cosmetic: kick-height, punch-extension, slip-depth. Weight = {1:3, 2:2, 3:1}.
- `class LiveCoach {constructor(opts?:{window:5; failsToCall:3; passesToPraise:3; recheckAfter:5; cooldownMs:60000; minGapMs:8000}); onAttempt(a:Attempt):CoachCall|null}`
- `type CoachCall = {kind:'call'|'followup'|'praise'; move:MoveId; check:CheckId; text:string}`
- Per (move, check) state: `watching → called → (praised | followup) → cooldown`. Only pass/fail/warn count (warn = not a fail); uncertain/unavailable ignored. Simultaneous candidates → lowest PRIORITY number, then highest fail count.
- Copy, `{move}` = display name (e.g. "jab", "roundhouse"):
  - call: `"Your {fault} on the {move}. {fix}"`; followup: `"Still {fault_short}. Try this: {alt_fix}"`; praise: `"That's it. Keep it."`
  - `COACH_TEXT: Record<CheckId,{fault:string; fault_short:string; fix:string; alt_fix:string}>` e.g. guard: {fault:"guard drops", fault_short:"dropping the guard", fix:"Bring the rear hand back to your cheek.", alt_fix:"Touch your cheek with the glove after every strike."}; write all 14 in the same voice.
- `buildDebrief(attempts:Attempt[], prev?:DebriefSummary):Debrief`
- `type Debrief = {fixes:{check:CheckId; move:MoveId; fails:number; of:number; text:string; drill:string; worst:Attempt; best:Attempt}[] /*max 3*/; perMove:Record<MoveId,{count:number; avg:number}>; strengths:{check:CheckId; move:MoveId; rate:number}[] /*pass ≥ 0.9, ≥5 attempts*/; trend?:Record<MoveId,number> /*avg delta vs prev*/; summary:DebriefSummary}`
- `DebriefSummary = {date:string; perMove:Record<MoveId,number>}`; stored in `Progress.history` (last 30) — add `history:DebriefSummary[]` to Progress (Task 8 version stays 1; missing field defaults to []).
- Fix rank = failRate × weight, min 3 attempts. `DRILLS: Record<CheckId,string>` (e.g. guard: "3 × 20 slow jab-cross, touch cheek after each").

- [ ] **Step 1: Failing tests (LiveCoach):** 5 jabs with guard fail on #1,#3,#4 → call on #4 only; then 3 passes → praise; instead 5 more fails → followup; after followup no call for that pair within 60 s; two consistent faults (guard + punch-extension) → guard called first, extension not before 8 s; uncertain results never trigger; different moves tracked separately.
- [ ] **Step 2: Failing tests (debrief):** 20 roundhouses with 14 hip-turnover fails → top fix hip-turnover, "14 of 20"; worst = lowest score attempt, best = highest; ≤ 3 fixes; check with 2 attempts excluded; strength listed at 95% pass; trend = avg − prev avg.
- [ ] **Step 3–4:** implement → pass. **Step 5:** Commit `feat: live coach and review debrief`.

### Task 11: Browser runtime (cameras, landmarker, presence)

**Files:** Create `src/runtime/cameras.ts`, `src/runtime/landmarker.ts`, `src/runtime/presence.ts`, `public/models/pose_landmarker_full.task`; Test `test/runtime/presence.test.ts`

**Interfaces — Produces:**
- `listCameras():Promise<MediaDeviceInfo[]>`; `openCamera(deviceId, {width=640,height=480,fps=60}):Promise<HTMLVideoElement>`; emits `'lost'` on track `ended`.
- `class PoseTracker {static create(modelUrl='/models/pose_landmarker_full.task'):Promise<PoseTracker>; detect(video, view, tMs):PoseFrame|null; poseCount:number}` — `numPoses: 2` so a second person is detectable; GPU delegate with CPU fallback; WASM files vendored via Vite copy (no CDN at runtime).
- `presenceState(poseCount:number, frame:PoseFrame|null):'ok'|'nobody'|'multiple'` → UI pauses on non-ok.
- Errors surface as `CameraError('denied'|'not-found'|'lost')` with messages: "Camera access was blocked. Allow it in the address bar and reload.", "No camera found.", "Camera disconnected — plug it back in to continue."

- [ ] **Step 1:** Download model to `public/models/` (`curl -L -o ... https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`); if blocked, note it and load from that URL at runtime as fallback.
- [ ] **Step 2: Failing tests** for `presenceState`: 0 → nobody, 2 → multiple, 1 → ok.
- [ ] **Step 3–4:** implement → pass.
- [ ] **Step 5:** Manual check page `?debug=pose` draws skeleton over each camera feed with fps. Commit `feat: browser camera and pose runtime`.

### Task 12: 3D world, paths, avatar, halls

**Files:** Create `src/world/scene.ts`, `src/world/paths.ts`, `src/world/avatar.ts`, `src/world/halls.ts`; Test `test/world/paths.test.ts`

**Interfaces — Produces:**
- `type PathGraph = {nodes:Record<string,{pos:[number,number,number]; hall?:StyleId|'ritual'}>; edges:[string,string][]}`; `TEMPLE_PATHS` with nodes: gate, courtyard (ritual), fork, muay-thai-hall, boxing-hall.
- `class Walker {constructor(g, start); advance(metres:number):void; choose(dir:'left'|'right'):void; position():[number,number,number]; heading():number; arrived():string|null; atFork():{left:string; right:string}|null}` — stops at forks until a choice; default speed walk 1.2 m/s, jog 2.5 m/s per step-detector gait.
- `createScene(canvas):{scene; camera; renderer; update(dt)}` — low-poly temple (primitives: boxes, cones, planes), fog, sky gradient.
- `class Avatar {constructor(scene); setPose(f:PoseFrame /*normalized*/):void}` — segmented capsules per bone; mirrors player.
- `buildHall(scene, style):{dummy:Object3D; opponentSpot:Vector3}`

- [ ] **Step 1: Failing tests (Walker):** advancing past fork stops at fork; `choose('left')` then advance reaches left node; `arrived()` returns hall id.
- [ ] **Step 2–4.** **Step 5:** Manual: `npm run dev`, scene renders at ≥ 30 fps with pose running. Commit `feat: 3D temple world, paths, avatar`.

### Task 13: Screens and game loop

**Files:** Create `src/ui/*.ts`, `src/main.ts`; Modify `index.html`; Test `e2e/smoke.spec.ts`

**Interfaces — Consumes:** everything above.
- Screen flow: `setup` (camera mode, device roles, stance, voice, default coaching mode; calibration per view) → `ritual` (RITUAL holds, avatar + depth/stillness bars) → `walk` (step-to-move, fork arrows highlight, point to choose) → `hall` (choose: Train dummy / Spar / Exam if eligible; then coaching mode **Live Coach** or **Review**; timed rounds 3 × 3 min with 1 min rest default) → `fight` (HUD: hp, round timer; Live Coach: trainer portrait + CoachCall text + speech; Review: no cues) → `debrief` (Review: full `Debrief` — top 3 fixes with worst/best replay buttons, drill, per-move table, strengths, trend; Live Coach: per-move table + list of calls made) → back to `walk`.
- `replay`: plays an `Attempt.window` slice from the recorder on Avatar with OrbitControls; worst/best side by side for fixes; check results listed.
- Setup shows once: "Feedback is a training aid, not coaching or medical advice. Clear ~2 m around you." (must be acknowledged).
- HUD text ≥ 48 px for live cue (readable at 3 m). Paused overlay on presence ≠ ok or camera lost.
- Progress saved after ritual, each fight, and exam.

- [ ] **Step 1: Smoke test:** Playwright launches Chromium with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`; app loads, setup lists ≥ 1 camera, no console errors, canvas present. Run `npx playwright test --trace off` → FAIL.
- [ ] **Step 2:** Implement screens + `main.ts`.
- [ ] **Step 3:** Smoke → PASS; `npm test` → PASS; `npm run build` → no type errors.
- [ ] **Step 4:** Manual with real webcam: calibrate, complete ritual, walk to Boxing hall via pointing, throw jab/cross, run one round in each coaching mode — Live Coach calls a deliberately dropped guard after ~3 jabs; Review shows it as top fix with replay.
- [ ] **Step 5:** Commit `feat: screens and game loop for first slice`.
