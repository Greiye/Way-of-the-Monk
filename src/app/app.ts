import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { calibrate, CalibrationError, unifyStance } from '../camera/calibrate';
import { configViews, type CameraConfig } from '../camera/config';
import type { CheckResult, MoveId } from '../form/types';
import type { Attempt, CoachCall } from '../game/coach';
import { Fight, type FightState } from '../game/combat';
import type { Debrief } from '../game/debrief';
import { speak } from '../game/feedback';
import { primaryView, TrainingPipeline } from '../game/pipeline';
import { addHistory, awardSteps, awardStrike, ExamSession, loadProgress, saveProgress, touchStreak, type CoachingMode, type Progress } from '../game/progress';
import { SkeletonRecorder } from '../game/recorder';
import { PointDetector } from '../motion/pointing';
import { StepDetector } from '../motion/steps';
import { normalizeFrame } from '../pose/geometry';
import type { Calibration, PoseFrame, ViewId } from '../pose/types';
import { CAMERA_MESSAGES, CameraError, listCameras } from '../runtime/cameras';
import { PRESENCE_MESSAGES, presenceState, type Presence } from '../runtime/presence';
import type { SynthSeq } from '../sim/synth';
import { HoldScorer, RITUAL } from '../stretch/holds';
import { STYLES, MOVE_NAMES, type StyleId, type StylePack } from '../styles';
import { Avatar } from '../world/avatar';
import { buildHall, type Hall } from '../world/halls';
import { JOG_SPEED, TEMPLE_PATHS, WALK_SPEED, Walker } from '../world/paths';
import { attackPose, guardPose, lerpPose, telegraphPose } from '../world/poses';
import { createScene, type World } from '../world/scene';
import { bar, h } from '../ui/dom';
import { CameraPreview } from '../ui/preview';
import { CameraSource, SimSource, type FrameSource, type SimItem } from './sources';

type Screen = 'setup' | 'calibrate' | 'ritual' | 'walk' | 'hall' | 'fight' | 'debrief' | 'replay';
type Handler = { onFrame?(f: PoseFrame): void; onTick?(t: number, dt: number): void; onResume?(pausedMs: number, t: number): void; pausable?: boolean };
type FightMode = 'train' | 'spar' | 'exam';

const DISCLAIMER = 'Feedback is a training aid, not coaching or medical advice. Clear ~2 m around you.';
const HALL_NODE: Record<StyleId, string> = { 'muay-thai': 'muay-thai-hall', boxing: 'boxing-hall' };
const NODE_LABEL: Record<string, string> = { 'muay-thai-hall': 'Muay Thai — Hall of Eight Limbs', 'boxing-hall': 'Boxing — The Ring Hall', courtyard: 'Courtyard', gate: 'Temple gate' };
const ROUND_MS = 3 * 60 * 1000, REST_MS = 60 * 1000, ROUNDS = 3;
const SIM_FIGHT: Record<StyleId, SynthSeq[]> = {
  boxing: ['jab', 'guard-drop-jab', 'cross', 'guard-drop-jab', 'hook', 'guard-drop-jab', 'uppercut', 'slip'],
  'muay-thai': ['jab', 'roundhouse', 'no-pivot-roundhouse', 'teep', 'cross', 'no-pivot-roundhouse', 'lift-teep'],
};

export class App {
  private params = new URLSearchParams(location.search);
  private sim = this.params.get('sim') === '1';
  private auto = this.params.get('auto') === '1';
  private speed = this.sim ? Number(this.params.get('speed') ?? 1) : 1;
  private t0 = performance.now();
  private progress: Progress;
  private ui: HTMLElement;
  private world: World;
  private avatar: Avatar;
  private opponent: Avatar;
  private halls: Record<StyleId, Hall>;
  private walker = new Walker(TEMPLE_PATHS, 'courtyard', 'fork');
  private source: FrameSource | null = null;
  private cfg: CameraConfig | null = null;
  private cals: Partial<Record<ViewId, Calibration>> = {};
  private recorder = new SkeletonRecorder(600);
  private handler: Handler = {};
  private screen: Screen = 'setup';
  private lastT = 0;
  private presence: Presence = 'ok';
  private lastPrimary: PoseFrame | null = null;
  private cameraLost = false;
  private pauseEl: HTMLElement | null = null;
  private pausedSince: number | null = null;
  private loopError = false;
  private preview: CameraPreview;
  private lastByView: Partial<Record<ViewId, PoseFrame>> = {};

  constructor(root: HTMLElement) {
    const loaded = loadProgress();
    this.progress = loaded.progress;
    root.innerHTML = '';
    const canvas = h('canvas', { id: 'world' });
    this.ui = h('div', { id: 'ui' });
    this.preview = new CameraPreview(this.progress.settings.preview !== false, (shown) => { this.progress.settings.preview = shown; this.save(); });
    root.append(canvas, this.ui, this.preview.el);
    this.world = createScene(canvas);
    this.halls = { 'muay-thai': buildHall(this.world.scene, STYLES['muay-thai']), boxing: buildHall(this.world.scene, STYLES.boxing) };
    this.avatar = new Avatar(this.world.scene);
    this.avatar.setPose(guardPose());
    this.opponent = new Avatar(this.world.scene, 0x2f5fa8, 0xc99572);
    this.opponent.root.visible = false;
    this.avatar.place(this.walker.position(), this.walker.heading());
    this.world.follow(this.walker.position(), this.walker.heading(), 1);
    window.addEventListener('resize', () => this.world.resize());
    if (loaded.warning) this.toast(loaded.warning === 'reset-version' ? 'Saved progress was from an older version and has been reset.' : 'Saved progress was unreadable and has been reset.');
    if (this.sim) (window as unknown as { app: App }).app = this;
    navigator.mediaDevices?.addEventListener?.('devicechange', () => void this.tryReconnect());
    requestAnimationFrame(() => this.loop());
    void this.showSetup();
  }

  // ───────────────────────── core loop ─────────────────────────
  private now(): number { return (performance.now() - this.t0) * this.speed; }

  private loop() {
    try { this.step(); } catch (e) {
      console.error(e);
      if (!this.loopError) { this.loopError = true; this.toast(`Something went wrong: ${(e as Error).message}`); }
    } finally { requestAnimationFrame(() => this.loop()); }
  }

  private step() {
    const t = this.now();
    const dt = Math.min(0.25, (t - this.lastT) / 1000);
    this.lastT = t;
    if (this.source && this.cfg) {
      const { frames, poseCount } = this.source.poll(t);
      const pv = primaryView(this.cfg);
      for (const f of frames) { this.lastByView[f.view] = f; if (f.view === pv) this.lastPrimary = f; }
      this.drawPreview(t);
      this.presence = presenceState(poseCount[pv] ?? (frames.length ? 1 : 0), frames.some((f) => f.view === pv) ? this.lastPrimary : null);
      const paused = this.cameraLost || (this.handler.pausable && this.presence !== 'ok');
      this.showPause(paused ? (this.cameraLost ? CAMERA_MESSAGES.lost : PRESENCE_MESSAGES[this.presence as Exclude<Presence, 'ok'>]) : null);
      if (paused) { this.pausedSince ??= t; }
      else {
        if (this.pausedSince !== null) { this.handler.onResume?.(t - this.pausedSince, t); this.pausedSince = null; }
        for (const f of frames) { this.recorder.push(f); this.handler.onFrame?.(f); }
        this.handler.onTick?.(t, dt);
      }
    } else this.handler.onTick?.(t, dt);
    if (this.screen !== 'replay') this.world.render();
  }

  private drawPreview(t: number) {
    if (!this.source) return;
    const feeds: Parameters<CameraPreview['draw']>[0] = {}, frames: Parameters<CameraPreview['draw']>[1] = {};
    for (const v of this.source.views) {
      feeds[v] = this.source.feed(v);
      const f = this.lastByView[v];
      frames[v] = f && t - f.t < 500 ? f : null; // stale = nobody tracked
    }
    this.preview.draw(feeds, frames);
  }

  private async tryReconnect() {
    if (!this.source || !this.cameraLost) return;
    if (await this.source.reconnect()) { this.cameraLost = false; this.toast('Camera reconnected.'); }
  }

  private go(screen: Screen, handler: Handler, ...panel: HTMLElement[]) {
    this.screen = screen;
    this.handler = handler;
    this.ui.replaceChildren(...panel);
    this.ui.dataset.screen = screen;
    this.preview.setVisible(!!this.source && screen !== 'setup' && screen !== 'replay');
    this.preview.setLarge(screen === 'calibrate');
    this.pauseEl = null;
  }

  private showPause(msg: string | null) {
    if (!msg) { this.pauseEl?.remove(); this.pauseEl = null; return; }
    if (!this.pauseEl) { this.pauseEl = h('div', { class: 'pause' }); this.ui.append(this.pauseEl); }
    if (this.pauseEl.dataset.msg === msg) return;
    this.pauseEl.dataset.msg = msg;
    this.pauseEl.replaceChildren(h('div', {}, msg, this.cameraLost ? h('div', {}, h('button', { onclick: () => void this.tryReconnect() }, 'Reconnect camera')) : null));
  }

  private toast(msg: string) {
    const el = h('div', { class: 'toast' }, msg);
    document.body.append(el);
    setTimeout(() => el.remove(), 5000);
  }

  private saveWarned = false;
  private save() { if (!saveProgress(this.progress) && !this.saveWarned) { this.saveWarned = true; this.toast("Progress can't be saved in this browser (storage blocked or full)."); } }
  private primaryCal(): Calibration { return this.cals[primaryView(this.cfg!)]!; }
  private norm(f: PoseFrame) { return normalizeFrame(f, this.primaryCal().torso); }
  private simPlay(items: (SynthSeq | SimItem)[]) {
    if (this.source instanceof SimSource) this.source.play(items.map((x) => (typeof x === 'string' ? { seq: x } : x)), this.now());
  }

  // ───────────────────────── setup ─────────────────────────
  private async showSetup() {
    const s = this.progress.settings;
    const err = h('p', { class: 'error' });
    const panel = h('div', { class: 'panel center' }, h('h1', {}, 'Temple Training'), h('p', { class: 'hint' }, 'Loading cameras…'));
    this.go('setup', {}, panel);
    if (!s.disclaimerAccepted) {
      await new Promise<void>((resolve) => {
        const ok = h('button', { onclick: () => { s.disclaimerAccepted = true; this.save(); resolve(); } }, 'I understand');
        panel.replaceChildren(h('h1', {}, 'Before you train'), h('p', {}, DISCLAIMER), ok);
        if (this.auto) ok.click();
      });
    }
    let cams: { deviceId: string; label: string }[];
    try {
      cams = this.sim ? [{ deviceId: 'sim-front', label: 'Simulated camera A' }, { deviceId: 'sim-side', label: 'Simulated camera B' }] : await listCameras();
    } catch (e) {
      panel.replaceChildren(h('h1', {}, 'Temple Training'), h('p', { class: 'error' }, e instanceof CameraError ? e.message : String(e)), h('button', { onclick: () => location.reload() }, 'Retry'));
      return;
    }
    const opt = (v: string, label: string, sel = false) => h('option', { value: v, selected: sel }, label);
    const camOpts = (selIdx: number) => cams.map((c, i) => opt(c.deviceId, c.label || `Camera ${i + 1}`, i === selIdx));
    const mode = h('select', { id: 'mode' }, opt('one', '1 camera', s.camera?.mode !== 'two'), opt('two', '2 cameras (front + side)', s.camera?.mode === 'two'));
    const placement = h('select', { id: 'placement' }, opt('45', '45° angle (recommended)', true), opt('front', 'Straight in front'));
    const front = h('select', { id: 'cam-front' }, ...camOpts(0));
    const side = h('select', { id: 'cam-side' }, ...camOpts(Math.min(1, cams.length - 1)));
    const voice = h('input', { type: 'checkbox', checked: s.voice });
    const wide = h('input', { type: 'checkbox', id: 'wide', checked: !!s.camera?.wide });
    const coaching = h('select', {}, opt('live', 'Live Coach — trainer speaks mid-session', s.coaching === 'live'), opt('review', 'Review — silent, debrief after', s.coaching === 'review'));
    const sideRow = h('label', {}, 'Side camera ', side);
    const placeRow = h('label', {}, 'Camera position ', placement);
    const sync = () => { const two = mode.value === 'two'; sideRow.style.display = two ? '' : 'none'; placeRow.style.display = two ? 'none' : ''; };
    mode.addEventListener('change', sync);
    if (cams.length < 2) { mode.value = 'one'; mode.disabled = true; }
    sync();
    const start = h('button', { id: 'start', onclick: async () => {
      const cfg: CameraConfig = mode.value === 'two'
        ? { mode: 'two', front: front.value, side: side.value, wide: wide.checked }
        : { mode: 'one', placement: placement.value as 'front' | '45', deviceId: front.value, wide: wide.checked };
      if (cfg.mode === 'two' && cfg.front === cfg.side) { err.textContent = 'Pick two different cameras.'; return; }
      s.voice = voice.checked; s.coaching = coaching.value as CoachingMode; s.camera = cfg; this.save();
      start.disabled = true; err.textContent = '';
      try {
        this.source?.stop();
        const src = this.sim ? new SimSource(cfg) : await CameraSource.open(cfg);
        this.source = src;
        this.lastByView = {};
        this.preview.setViews(src.views);
        if (cfg.wide && src instanceof CameraSource && Object.values(src.zoomLevels()).some((z) => z === null)) {
          this.toast('This camera can\'t zoom out to 0.5× here. If your phone lists an ultra-wide camera, pick that one instead.');
        }
        this.source.onLost(() => { this.cameraLost = true; });
        this.cfg = cfg;
        this.showCalibrate();
      } catch (e) {
        err.textContent = e instanceof CameraError ? e.message : `Could not start: ${(e as Error).message}`;
        start.disabled = false;
      }
    } }, 'Calibrate');
    panel.replaceChildren(
      h('h1', {}, 'Temple Training'),
      h('p', { class: 'hint' }, `${cams.length} camera${cams.length === 1 ? '' : 's'} found. Video stays on this device; only your skeleton is analysed.`),
      h('label', {}, 'Cameras ', mode), placeRow, h('label', {}, 'Front camera ', front), sideRow,
      h('label', {}, wide, ' Wide angle (0.5×) — stand closer, e.g. phone on a stand'),
      h('label', {}, voice, ' Spoken cues'), h('label', {}, 'Coaching ', coaching),
      start, err,
    );
    if (this.auto) start.click();
  }

  // ───────────────────────── calibration ─────────────────────────
  private showCalibrate() {
    const views = configViews(this.cfg!);
    const buf: Record<string, PoseFrame[]> = {};
    const msg = h('p', { class: 'error' });
    const status = h('p', {}, 'Stand in your fighting stance, whole body in view, and hold still for 3 seconds.');
    let lastTry = 0;
    this.simPlay(['stance']);
    this.cals = {};
    this.go('calibrate', {
      onFrame: (f) => {
        (buf[f.view] ??= []).push(f);
        while (buf[f.view].length && f.t - buf[f.view][0].t > 3000) buf[f.view].shift();
      },
      onTick: (t) => {
        if (t - lastTry < 500) return;
        lastTry = t;
        try {
          for (const v of views) if (!this.cals[v]) this.cals[v] = calibrate(buf[v] ?? [], v);
          this.cals = unifyStance(this.cals);
          const stance = this.primaryCal().stance;
          this.progress.settings.stance = stance; this.save();
          this.toast(`Calibrated — ${stance} stance detected.`);
          this.walker = new Walker(TEMPLE_PATHS, 'courtyard', 'fork');
          this.showRitual(0);
        } catch (e) {
          msg.textContent = e instanceof CalibrationError ? e.message : String(e);
        }
      },
    }, h('div', { class: 'panel side' }, h('h2', {}, 'Calibration'), status, h('p', { class: 'hint' }, 'Use the camera view to get your whole body inside the frame — the border turns green when you are.'), h('p', { class: 'hint' }, views.length > 1 ? 'Both cameras must see you.' : ''), msg));
  }

  // ───────────────────────── ritual ─────────────────────────
  private showRitual(i: number) {
    if (i >= RITUAL.length) {
      touchStreak(this.progress, new Date().toISOString().slice(0, 10)); this.save();
      this.toast('Morning Ritual complete. Walk to a hall.');
      return this.showWalk();
    }
    const spec = RITUAL[i];
    const scorer = new HoldScorer(spec, this.primaryCal());
    const seq: Record<string, SimItem> = {
      squat: { seq: 'squat-hold' }, hamstring: { seq: 'hamstring-hold' },
      'quad-right': { seq: 'quad-hold' }, 'quad-left': { seq: 'quad-hold', stance: 'southpaw' },
      'cossack-left': { seq: 'cossack-hold' }, 'cossack-right': { seq: 'cossack-hold', stance: 'southpaw' },
    };
    this.simPlay([seq[spec.side ? `${spec.id}-${spec.side}` : spec.id]]);
    const bars = h('div');
    const panel = h('div', { class: 'panel side' }, h('h2', {}, `Morning Ritual ${i + 1}/${RITUAL.length}`), h('h3', {}, spec.name), h('p', {}, spec.cue), bars,
      this.sim ? h('button', { class: 'secondary', onclick: () => this.showRitual(i + 1) }, 'Skip') : null);
    this.placeAvatarAtWalker();
    this.go('ritual', {
      pausable: true,
      onFrame: (f) => {
        if (f.view !== primaryView(this.cfg!)) return;
        this.avatar.setPose(this.norm(f));
        const st = scorer.update(f);
        bars.replaceChildren(
          bar('Time', st.heldS / spec.durationS, 'good'), bar('Depth', st.depth), bar('Stillness', st.stillness),
          h('p', { class: 'hint' }, st.inPose ? `${Math.max(0, Math.ceil(spec.durationS - st.heldS))} s left` : 'Get into position…'),
        );
        if (st.done) this.showRitual(i + 1);
      },
      onTick: (_t, dt) => this.world.follow(this.walker.position(), this.walker.heading(), dt),
    }, panel);
  }

  // ───────────────────────── walking ─────────────────────────
  private placeAvatarAtWalker() { this.avatar.place(this.walker.position(), this.walker.heading()); this.opponent.root.visible = false; }

  private showWalk() {
    const steps = new StepDetector(), point = new PointDetector();
    let lastSteps = 0, gait = 'idle';
    const hud = h('div', { class: 'hud' });
    const choices = h('div', { class: 'choices' });
    const help = h('div', { class: 'panel center', style: 'top:auto;bottom:20px;transform:translateX(-50%)' }, h('p', {}, 'Walk or jog in place to move. Raise an arm to the side at a fork to choose a path.'));
    this.simPlay(['walk']);
    let simPointed = false;
    const choose = (d: 'left' | 'right') => { this.walker.choose(d); simPointed = false; this.simPlay(['walk']); };
    this.go('walk', {
      pausable: true,
      onFrame: (f) => {
        if (f.view !== primaryView(this.cfg!)) return;
        const n = this.norm(f);
        this.avatar.setPose(n);
        const s = steps.update(n);
        gait = s.gait;
        if (s.steps > lastSteps) { awardSteps(this.progress, s.steps - lastSteps); lastSteps = s.steps; }
        const p = point.update(n);
        if (p && this.walker.atFork()) choose(p);
      },
      onTick: (_t, dt) => {
        const speed = gait === 'jog' ? JOG_SPEED : gait === 'walk' ? WALK_SPEED : 0;
        this.walker.advance(speed * dt);
        const fork = this.walker.atFork();
        const arrived = this.walker.arrived();
        if (!fork && !this.walker.arrived() && speed === 0 && this.walkerStuck()) this.walker.turnAround();
        choices.replaceChildren(...(fork ? [
          h('button', { class: 'choice', onclick: () => choose('left') }, `◀ Raise left arm: ${NODE_LABEL[fork.left] ?? fork.left}`),
          h('button', { class: 'choice', onclick: () => choose('right') }, `${NODE_LABEL[fork.right] ?? fork.right}: raise right arm ▶`),
        ] : []));
        if (fork && this.sim && !simPointed) { simPointed = true; this.simPlay(['point-left', 'stance']); }
        hud.innerHTML = `Steps ${this.progress.lifetimeSteps} · Coins ${this.progress.coins}<br>${gait === 'idle' ? 'Standing' : gait === 'jog' ? 'Jogging' : 'Walking'}`;
        this.avatar.place(this.walker.position(), this.walker.heading());
        this.world.follow(this.walker.position(), this.walker.heading(), dt);
        if (arrived) {
          const style = (Object.keys(HALL_NODE) as StyleId[]).find((k) => HALL_NODE[k] === arrived);
          this.save();
          if (style) this.showHall(style);
        }
      },
    }, hud, choices, help);
  }

  private walkerStuck(): boolean {
    // dead end that is not a hall (e.g. the gate): turn back toward the temple
    const p = this.walker.position();
    return p[0] === TEMPLE_PATHS.nodes.gate.pos[0] && p[2] === TEMPLE_PATHS.nodes.gate.pos[2];
  }

  // ───────────────────────── hall ─────────────────────────
  private showHall(styleId: StyleId) {
    const style = STYLES[styleId];
    const hall = this.halls[styleId];
    this.avatar.place([hall.playerSpot.x, 0, hall.playerSpot.z], hall.facing);
    this.opponent.root.visible = false;
    const rankId = this.progress.rank[styleId];
    const rank = style.ranks.find((r) => r.id === rankId)!;
    const exam = style.exam[rankId];
    let coaching: CoachingMode = this.progress.settings.coaching;
    const coachBtn = h('button', { class: 'secondary' });
    const syncCoach = () => { coachBtn.textContent = `Coaching: ${coaching === 'live' ? 'Live Coach' : 'Review'}`; };
    coachBtn.addEventListener('click', () => { coaching = coaching === 'live' ? 'review' : 'live'; syncCoach(); });
    syncCoach();
    const start = (mode: FightMode) => this.showFight(style, mode, coaching);
    const point = new PointDetector();
    this.simPlay(['stance', 'point-left', 'stance']);
    const panel = h('div', { class: 'panel center' },
      h('h1', {}, style.hall), h('p', {}, `${style.master} welcomes you. Rank: ${rank.name}. XP: ${this.progress.xp[styleId]}.`),
      h('button', { id: 'train', onclick: () => start('train') }, '◀ Train on the bag (raise left arm)'),
      h('button', { id: 'spar', onclick: () => start('spar') }, 'Spar (raise right arm) ▶'),
      exam ? h('button', { id: 'exam', onclick: () => start('exam') }, `Rank exam → ${style.ranks[style.ranks.findIndex((r) => r.id === rankId) + 1].name}`) : null,
      h('br'), coachBtn,
      h('button', { class: 'secondary', onclick: () => { this.walker.turnAround(); this.showWalk(); } }, 'Leave hall'),
      h('p', { class: 'hint' }, 'Rounds: 3 × 3 min, 1 min rest. Press Esc to end a session early.'),
    );
    this.go('hall', {
      onFrame: (f) => {
        if (f.view !== primaryView(this.cfg!)) return;
        const n = this.norm(f);
        this.avatar.setPose(n);
        const p = point.update(n);
        if (p) start(p === 'left' ? 'train' : 'spar');
      },
      onTick: (_t, dt) => this.followHall(hall, dt),
    }, panel);
  }

  private followHall(hall: Hall, dt: number) {
    this.world.follow([hall.playerSpot.x, 0, hall.playerSpot.z], hall.facing, dt, { back: 2.8, height: 2.1 });
  }

  // ───────────────────────── fight / training ─────────────────────────
  private showFight(style: StylePack, mode: FightMode, coaching: CoachingMode) {
    const hall = this.halls[style.id];
    const pipeline = new TrainingPipeline({ cfg: this.cfg!, cals: this.cals, style, coaching });
    const examS = mode === 'exam' ? new ExamSession(style, this.progress.rank[style.id]) : null;
    const oppName = examS ? examS.exam.sparringOpponent : mode === 'spar' ? `${style.master}'s senior student` : 'Heavy bag';
    let fight = new Fight({ opponent: { name: oppName, hp: 60, attackEveryMs: 4000, telegraphMs: 900, damage: 8 }, playerHp: 100, dummy: mode !== 'spar' });
    let examSparring = false;
    const calls: CoachCall[] = [];
    let round = 1, roundStart = this.now(), resting = false, ended = false;
    const rounds = mode === 'exam' ? 1 : this.auto ? 1 : ROUNDS;
    const roundMs = this.auto ? 20000 : ROUND_MS;
    const hud = h('div', { class: 'hud' });
    const cue = h('div', { class: 'cue', style: 'display:none' });
    const warn = h('div', { class: 'warn', style: 'display:none' }, 'GUARD or SLIP!');
    const examPanel = h('div', { class: 'panel side', style: examS ? '' : 'display:none' });
    const endBtn = h('button', { class: 'secondary', style: 'position:absolute;right:20px;bottom:20px', onclick: () => end() }, 'End session (Esc)');
    let cueUntil = 0;
    const showCue = (text: string, sub = '') => { cue.innerHTML = ''; cue.append(text, ...(sub ? [h('small', {}, sub)] : [])); cue.style.display = ''; cueUntil = this.now() + 5000 * this.speed; };

    this.avatar.place([hall.playerSpot.x, 0, hall.playerSpot.z], hall.facing);
    this.opponent.root.visible = mode === 'spar';
    this.opponent.place([hall.opponentSpot.x, 0, hall.opponentSpot.z], 0);
    this.opponent.setPose(guardPose());
    this.simPlay(SIM_FIGHT[style.id]);

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') end(); };
    window.addEventListener('keydown', onKey);
    const end = () => {
      if (ended) return;
      ended = true;
      window.removeEventListener('keydown', onKey);
      let examResult: { passed: boolean; newRank?: string } | null = null;
      if (examS) {
        const s = fight.tick(this.now());
        examResult = examS.completeWithSparring(examSparring && s.winner === 'player');
        if (examResult.newRank) this.progress.rank[style.id] = examResult.newRank;
      }
      const prev = [...this.progress.history].reverse().find(() => true);
      const debrief = pipeline.debrief(prev);
      if (pipeline.attempts.length) addHistory(this.progress, debrief.summary);
      this.save();
      this.showDebrief(style, coaching, debrief, calls, fight.tick(this.now()), mode, examResult);
    };

    const renderExam = () => {
      if (!examS) return;
      const rows = examS.exam.moves.map((m) => h('tr', {}, h('td', {}, MOVE_NAMES[m]), h('td', {}, `${examS.repsDone(m)}/${examS.exam.reps}`)));
      examPanel.replaceChildren(h('h2', {}, 'Rank exam'), h('p', { class: 'hint' }, `Each rep needs form ≥ ${Math.round(examS.exam.minForm * 100)}%.`),
        h('table', {}, ...rows), h('p', {}, examSparring ? `Now spar ${examS.exam.sparringOpponent}!` : 'Drills first, then a sparring trial.'));
    };
    renderExam();

    this.go('fight', {
      pausable: true,
      onResume: (pausedMs, t) => { roundStart += pausedMs; if (cueUntil) cueUntil += pausedMs; fight.resume(t); },
      onFrame: (f) => {
        if (resting || ended) return;
        const pv = primaryView(this.cfg!);
        if (f.view === pv) { const n = this.norm(f); this.avatar.setPose(n); fight.onPose(n, f.t); }
        for (const ev of pipeline.push(f)) {
          if (!ev.counted) { if (ev.evaluation.cue) showCue(ev.evaluation.cue); continue; }
          awardStrike(this.progress, style.id, ev.attempt.score);
          fight.onStrike(ev.attempt.move, ev.attempt.score, ev.attempt.t);
          if (examS && !examSparring) {
            examS.record(ev.attempt.move, ev.attempt.score);
            if (examS.drillsPassed()) {
              examSparring = true;
              fight = new Fight({ opponent: { name: examS.exam.sparringOpponent, hp: 60, attackEveryMs: 4000, telegraphMs: 900, damage: 8 }, playerHp: 100 });
              this.opponent.root.visible = true;
              showCue('Drills passed!', `Now spar ${examS.exam.sparringOpponent}`);
            }
            renderExam();
          }
          if (ev.call) {
            calls.push(ev.call);
            showCue(ev.call.text, ev.call.kind === 'praise' ? '' : `${MOVE_NAMES[ev.call.move]} · coach`);
            speak(ev.call.text, this.progress.settings.voice);
          }
        }
      },
      onTick: (t, dt) => {
        if (ended) return;
        const s = fight.tick(t);
        const inRound = t - roundStart;
        if (!resting && inRound >= roundMs && mode !== 'exam') {
          if (round >= rounds) return end();
          resting = true; roundStart = t; showCue('Rest', 'Shake it out — 1 minute');
        } else if (resting && inRound >= REST_MS) { resting = false; round++; roundStart = t; showCue(`Round ${round}`); }
        if (s.phase === 'over') return end();
        // opponent animation
        if (this.opponent.root.visible) {
          const pose = s.phase === 'telegraph' ? lerpPose(guardPose(), telegraphPose(), 0.8) : s.phase === 'attack' ? attackPose() : guardPose();
          this.opponent.setPose(pose);
        }
        warn.style.display = s.phase === 'telegraph' ? '' : 'none';
        if (cueUntil && t > cueUntil) { cue.style.display = 'none'; cueUntil = 0; }
        const left = Math.max(0, (resting ? REST_MS : roundMs) - (t - roundStart));
        const mmss = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
        const fightLine = this.opponent.root.visible ? `You ${Math.max(0, Math.round(s.playerHp))} · ${oppName} ${Math.max(0, Math.round(s.oppHp))}` : `Damage ${Math.round(s.damageDealt)}`;
        hud.innerHTML = `${style.name} · ${mode === 'train' ? 'Bag work' : mode === 'spar' ? 'Sparring' : 'Exam'} · ${coaching === 'live' ? 'Live Coach' : 'Review'}<br>`
          + `${mode === 'exam' ? '' : `Round ${round}/${rounds} · ${resting ? 'Rest ' : ''}${mmss}<br>`}${fightLine}<br>Strikes ${pipeline.attempts.length}`;
        this.followHall(hall, dt);
      },
    }, hud, warn, cue, examPanel, endBtn);
  }

  // ───────────────────────── debrief ─────────────────────────
  private showDebrief(style: StylePack, coaching: CoachingMode, d: Debrief, calls: CoachCall[], fs: FightState, mode: FightMode, exam: { passed: boolean; newRank?: string } | null) {
    this.opponent.root.visible = false;
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const perMove = Object.entries(d.perMove) as [MoveId, { count: number; avg: number }][];
    const table = perMove.length
      ? h('table', {}, h('tr', {}, h('th', {}, 'Strike'), h('th', {}, 'Count'), h('th', {}, 'Avg form'), h('th', {}, 'vs last')),
        ...perMove.map(([m, v]) => h('tr', {}, h('td', {}, MOVE_NAMES[m]), h('td', {}, String(v.count)), h('td', {}, pct(v.avg)),
          h('td', {}, d.trend?.[m] !== undefined ? `${d.trend[m]! >= 0 ? '+' : ''}${Math.round(d.trend[m]! * 100)}` : '—'))))
      : h('p', {}, 'No strikes recorded this time.');
    const fixes = d.fixes.map((f, i) => h('div', { class: 'fix' },
      h('strong', {}, `${i + 1}. `), f.text, h('p', { class: 'hint' }, `Drill: ${f.drill}`),
      h('button', { class: 'secondary', onclick: () => this.showReplay([f.worst, f.best], ['Worst', 'Best'], () => this.showDebrief(style, coaching, d, calls, fs, mode, exam)) }, 'Replay worst vs best')));
    const outcome = mode === 'spar' ? (fs.winner === 'player' ? 'You won the spar!' : fs.winner === 'opponent' ? 'You lost the spar — rest and go again.' : 'Spar ended.')
      : exam ? (exam.passed ? `Exam passed! New rank: ${style.ranks.find((r) => r.id === exam.newRank)?.name}.` : 'Exam not passed yet — keep training.') : '';
    const body: (HTMLElement | string | null)[] = [h('h1', {}, coaching === 'review' ? 'Session review' : 'Session summary'), outcome ? h('p', {}, h('strong', {}, outcome)) : null, table];
    if (coaching === 'review') {
      body.push(h('h3', {}, 'Top fixes'), ...(fixes.length ? fixes : [h('p', {}, 'Nothing consistent to fix — clean session.')]));
      if (d.strengths.length) body.push(h('h3', {}, 'Doing well'), h('ul', { class: 'checks' }, ...d.strengths.map((s) => h('li', {}, `${s.check.replace('-', ' ')} on the ${MOVE_NAMES[s.move]} — ${pct(s.rate)}`))));
    } else {
      body.push(h('h3', {}, 'Coach calls'), calls.length ? h('ul', { class: 'checks' }, ...calls.map((c) => h('li', {}, c.text))) : h('p', {}, 'No repeated faults — the coach stayed quiet.'));
      if (fixes.length) body.push(h('h3', {}, 'Worth a look'), fixes[0]);
    }
    body.push(h('button', { id: 'continue', onclick: () => this.showHall(style.id) }, 'Back to the hall'));
    this.go('debrief', {}, h('div', { class: 'panel center', id: 'debrief' }, ...body));
  }

  // ───────────────────────── replay ─────────────────────────
  private showReplay(attempts: Attempt[], labels: string[], back: () => void) {
    const pv = primaryView(this.cfg!);
    const clips = attempts.map((a) => this.recorder.slice(a.window.t0 - 200, a.window.t1 + 200, pv).map((f) => this.norm(f)));
    const wrap = h('div', { id: 'replay' });
    const canvas = h('canvas');
    wrap.append(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1c140f);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.4));
    const grid = new THREE.GridHelper(8, 16, 0x6b5a4a, 0x3a2e25); scene.add(grid);
    const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 50); cam.position.set(2.5, 1.6, 3);
    const controls = new OrbitControls(cam, canvas); controls.target.set(0, 1, 0);
    const avatars = clips.map((_, i) => { const a = new Avatar(scene, i === 0 ? 0xb5322b : 0x3f8f4f); a.place([(i - (clips.length - 1) / 2) * 1.4, 0, 0], Math.PI); return a; });
    const info = h('div', { class: 'panel side' }, h('h2', {}, 'Replay'), h('p', { class: 'hint' }, 'Drag to orbit, scroll to zoom.'),
      ...attempts.map((a, i) => h('div', {}, h('h3', {}, `${labels[i]} — ${MOVE_NAMES[a.move]} ${Math.round(a.score * 100)}%`),
        h('ul', { class: 'checks' }, ...a.results.map((r: CheckResult) => h('li', {}, `${statusIcon(r.status)} ${r.id}${r.value !== undefined ? ` (${Math.round(r.value)})` : ''}`))))),
      clips.some((c) => !c.length) ? h('p', { class: 'error' }, 'Part of this clip is no longer in memory.') : null,
      h('button', { onclick: () => { stop = true; controls.dispose(); renderer.forceContextLoss(); renderer.dispose(); back(); } }, 'Back'));
    let stop = false, start = performance.now();
    const loop = () => {
      if (stop) return;
      const w = canvas.clientWidth, hh = canvas.clientHeight;
      renderer.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix();
      const el = (performance.now() - start) * 0.5; // half speed
      clips.forEach((c, i) => {
        if (!c.length) return;
        const dur = c[c.length - 1].t - c[0].t + 400;
        const tt = c[0].t + (el % dur);
        const f = c.reduce((b, x) => (x.t <= tt ? x : b), c[0]);
        avatars[i].setPose(f);
      });
      controls.update();
      renderer.render(scene, cam);
      requestAnimationFrame(loop);
    };
    this.go('replay', {}, wrap, info);
    start = performance.now();
    loop();
  }
}

function statusIcon(s: CheckResult['status']) {
  return s === 'pass' ? '✅' : s === 'warn' ? '⚠️' : s === 'fail' ? '❌' : s === 'unavailable' ? '⛔' : '❔';
}
