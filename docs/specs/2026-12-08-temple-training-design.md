# Temple Training — Design

Date: 2026-12-08 · Status: approved 2026-12-08

## Intent
An at-home fitness RPG played with webcams. The player is a student at a mountain temple training Muay Thai to rise through the ranks. Walking/jogging in place moves the character; real strikes (punches, kicks, knees, elbows) drive combat; stretching and mobility are woven into the game. The core value is **feedback trustworthy enough for real Muay Thai technique**, not just a gamified workout.

## Goals
- Step-to-move locomotion in a 3D world.
- Real Muay Thai strikes detected and **form-checked**, with per-strike feedback.
- Stretches/mobility as required, scored parts of play.
- Rank progression (Khan / prajied armband colours) gated by form exams.
- Toggleable **1-cam or 2-cam** mode.

## Non-goals (for now)
Multiplayer, accounts/cloud sync, mobile-as-host, music/composed audio, custom per-user form checks, true stereo 3D triangulation.

## Anti-goals (failure even if it "works")
- Confident feedback the camera can't actually support (e.g. reach scores from a front-only view).
- Rewarding bad technique (sloppy strikes scoring well).
- Input lag that makes strikes feel disconnected (target < 100 ms camera-to-reaction).
- Video leaving the machine.

## Constraints
- Runs in a desktop browser (Chrome) on a normal laptop; webcam(s) and/or phone-as-webcam.
- Space: ~3 m to front cam, ~2 m clear floor.
- Webcams at 30 fps (60 fps where available, recommended for side cam). Two USB cams default to 640×480 to avoid bandwidth failures.
- Typical session 20–30 min (assumed; player hasn't confirmed).

## Approaches considered
| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Browser: Three.js + MediaPipe Pose Landmarker (JS) | No install, one process, low latency, native multi-cam. Visuals limited vs a real engine. |
| B | Godot desktop + Python MediaPipe sidecar over WebSocket | Better 3D tooling; +20–50 ms IPC lag, two processes, harder to share. |
| C | Unity + pose plugin | Most powerful; heaviest setup, clunky plugins. |

Chosen A for fastest path to playable. Pose + form-check modules are kept engine-independent so they can port to B later.

## Decided by the player
- RPG, monk/temple theme, rank progression.
- Step-to-move; Muay Thai strikes with form review aimed at real technique.
- Stretches and mobility incorporated.
- 3D.
- Toggleable 1 or 2 cameras.
- Approach A.
- Multi-discipline: Muay Thai, Boxing, Taekwondo and other webcam-viable styles. First slice = Muay Thai + Boxing.
- Steering = point at forks (path network).
- (2026-12-09) Live camera preview with in-frame check; 0.5× wide-angle option.
- (2026-12-09) **Upper-body mode** (head-to-hips framing): punches/slips only, leg checks shown as "needs full body", arm-pump to walk, upper-body stretches; kick exams locked.
- (2026-12-09) **Stretching is optional** — the game starts in the temple with no required activity; the Morning Ritual is launched from the walk screen.
- (2026-12-09) **Tracking stability:** pixel-tuned One-Euro smoothing; visibility low-pass + hysteresis; untrusted landmarks held at last good position; hidden limbs never start a strike; optional heavy model ("Tracking quality: High").
- (2026-12-09) **Controls toggle:** Body (walk in place) / Keyboard & mouse / Gamepad, in setup and in-game Options. Training and sparring always use the camera; it is set up on first use.

## Design

### Camera modes
- **1-cam:** player picks placement — **front** or **45°** (recommended default). Checks the placement can't support are greyed out as "needs side cam".
- **2-cam:** front + side (90°). Each form check reads from its best view (table below); fall back to the other view with reduced confidence when one is occluded.
- Settings screen enumerates devices, previews each, lets the player assign roles. Switchable any time.
- **Calibration** per view: hold stance 3 s → body proportions, orientation, floor line, stance side.
- Every feedback item carries a **confidence**; low-confidence calls are shown as such, never as fact.

### View suitability (drives check gating)
| Check | Front | Side | 45° |
|---|---|---|---|
| Guard returns to face | ✅ | ✅ | ✅ |
| Chin tucked | ⚠️ | ✅ | ⚠️ |
| Stance width / squareness | ✅ | ⚠️ | ✅ |
| Punch extension / reach | ❌ | ✅ | ⚠️ |
| Roundhouse hip turnover | ⚠️ | ✅ | ✅ |
| Standing-foot pivot | ✅ | ⚠️ | ✅ |
| Kick height | ✅ | ✅ | ✅ |
| Teep hip push | ❌ | ✅ | ⚠️ |
| Leaning back on kicks | ❌ | ✅ | ⚠️ |
| Telegraphing / weight shift | ✅ | ✅ | ✅ |
| Recovery to stance (time) | ✅ | ✅ | ✅ |

### Pose pipeline
- MediaPipe Pose Landmarker (full model), one instance per camera, in the browser; One-Euro filtering on landmarks.
- Per-frame normalized skeleton (torso-length units) → feature extractor (joint angles, velocities, relative positions) → consumers: locomotion, strike classifier, form checker, stretch scorer.

### Locomotion (step-to-move)
- Steps detected from alternating knee/ankle vertical oscillation; cadence → walk vs jog speed.
- Step count persisted (session + lifetime).
- **Steering:** world is a path network. At a fork, the player raises an arm toward a branch to select it; walking follows the selected path. (Torso-twist free steering is a later option.)

### Styles
- The temple has a hall + master per style. Each style is a **data pack** (moves, form checks, rank ladder, exam spec) on a shared detection engine; adding a style = adding data.
- Viable on webcam: Muay Thai, Boxing, Taekwondo, Kickboxing, Karate (kata), Kung fu/Shaolin forms, Tai chi (doubles as mobility track); partial: Capoeira (standing only), Wing Chun (needs 60 fps). Not viable: grappling arts.
- Spinning techniques require 2-cam mode.
- Rank ladders: Muay Thai = Khan/prajied colours; Boxing = titled ranks (e.g. Novice → Amateur → Contender → …); TKD/Karate = coloured belts → dan.
- **First slice: Muay Thai + Boxing.** Taekwondo and forms styles next.

### Strikes (first slice)
Shared: jab, cross, hook, uppercut. Muay Thai: roundhouse kick, teep. Boxing: slip and roll (head movement). (Knees, elbows in later slices.)
- Classified from wrist/ankle velocity profiles + which limb + stance side (orthodox/southpaw set in settings).
- Form checks per strike, each scored pass/warn/fail with confidence:
  - **All:** guard hand stays up; strike returns to stance; balance on recovery.
  - **Jab/cross:** full extension, chin down, rear hand at face; cross includes hip/shoulder rotation and rear heel lift.
  - **Roundhouse:** standing-foot pivot, hip turnover, not leaning back excessively, kick height, arm swing counterbalance.
  - **Teep:** chamber knee, hip push (not just lift), return.
  - **Hook:** elbow ~90°, horizontal path, lead-foot pivot, chin behind shoulder.
  - **Uppercut:** dip/knee bend before, upward path, guard stays.
  - **Slip/roll:** head moves off centreline past threshold, eyes level, hands stay up, returns.
- Thresholds are tunable constants (builder sets initial values; tune with real footage).

### Training modes (coaching)
Two training modes, chosen when starting a session in a hall (also the default coaching setting for fights):

**Live Coach** — a trainer character speaks mid-session, only about *consistent* faults:
- A fault is "consistent" when a check fails in **≥ 4 of the last 6** scored attempts of that move (uncertain/unavailable and confidence < 0.7 ignored). *(Tightened 2026-12-09 after playtest: 3/5 fired on tracking noise.)*
- The trainer calls it once (spoken + large on-screen text) with how often and what was measured, e.g. "Your guard drops on the jab — 4 of your last 6. Your other hand drifts about 55 cm from your face. Bring the rear hand back to your cheek."
- If attempts repeatedly can't be judged (3 within 20 s), the trainer says it can't see the player instead of guessing (once a minute).
- Then listens: if the next 3 attempts pass → praise naming what improved; if still failing after 6 more → one follow-up with a different cue; then a 60 s cooldown for that fault.
- At most one call every 10 s; when several faults are consistent, priority = protective faults first (guard, chin), then power/mechanics (hip turnover, pivot, rotation), then cosmetic (height, extension).
- A short summary is still shown at the end.

**Review** — silent during training; detailed debrief after:
- Top 3 fixes ranked by (fail rate × priority weight), each with: what was wrong, how often (e.g. "14 of 20 roundhouses"), 3D replay of the worst attempt beside the best one, and one drill to fix it.
- Per-move score table, and trend vs. previous sessions.
- Things done well (checks passing ≥ 90%).

Common to both:
- Only skeleton data is recorded; no video stored.
- The 3D replay viewer (any angle; 2-cam gives best fidelity) is available from the debrief.

### Combat
- **Training dummy:** free striking; form score drives XP; bad form = reduced damage.
- **Sparring opponent:** telegraphed attacks; player defends by raising guard (block) or leaning back/sideways (evade). Damage = base × form multiplier.
- Combat is stationary (no stepping-to-move during a fight).

### Mobility & stretching
- **Morning Ritual** opens every session, required: guided flow of 3–4 checked holds (proposed: deep squat hold, standing hamstring hinge, standing quad stretch, Cossack/side lunge). Scored on depth reached and stillness.
- **Meditation stretches** between fights restore health/focus; stillness scored.
- **Wai Kru / Ram Muay** (later slice): slow flow learned piece by piece; performed before boss fights.
- **Mobility gates** (later slice): e.g. hip range unlocks head-kick techniques.

### Progression
- Steps → coins; good-form strikes → XP; daily streaks → temple upgrades (later).
- Ranks: Khan-style prajied colours. **Exam** = demonstrate each required strike N times at ≥ threshold form score, then win a sparring trial. First slice: white → yellow.
- Progress saved in localStorage.

### World & visuals
- Low-poly stylized: temple courtyard, training ground, path. Player avatar is driven by the live skeleton (blocky/segmented rig for the first slice; skinned rig later).
- Original art and setting only.

### Safety
- Clear-space check at calibration; disclaimer that feedback isn't coaching or medical advice; stretches never push past calibrated range.

## First playable slice (scope)
1. Camera setup (1/2-cam, role assignment, calibration).
2. Morning Ritual (4 holds).
3. Temple area walked with step-to-move.
4. Jab, cross, hook, uppercut, roundhouse, teep, slip/roll with form checks; Live Coach and Review training modes; 3D replay.
5. Muay Thai hall + Boxing hall, each with dummy → one sparring opponent.
6. First rank exam in each style (MT: white → yellow; Boxing: Novice → Amateur).

## Left to the builder
Project layout, TypeScript/Vite tooling, exact thresholds, filter parameters, UI layout, asset creation method, opponent AI details, save schema.

## Next slice (requested 2026-12-08): Video Review
- Upload a recorded video (e.g. phone, bag work); same pose pipeline runs in MediaPipe VIDEO mode using the file's frame timestamps (no on-screen timer needed).
- Outputs: per-strike form checks + Review debrief; **hand speed** (m/s via player height); **power proxies** only — hand speed at impact, bag displacement via a bright tape marker, kinetic-chain timing (hip → shoulder → hand peak order). True force needs a sensor; not claimed.
- Recommend side angle, 120–240 fps slow-motion for reliable speed.
