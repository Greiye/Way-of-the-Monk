import { configViews, type CameraConfig } from '../camera/config';
import { makeFrameFilters, smoothFrame, type FrameFilters } from '../pose/filter';
import type { PoseFrame, Stance, ViewId } from '../pose/types';
import { openCamera, type OpenCamera } from '../runtime/cameras';
import { HEAVY_MODEL, PoseTracker } from '../runtime/landmarker';
import { SIM_FRAME, synth, type SynthSeq } from '../sim/synth';
import type { PreviewFeed } from '../ui/preview';
import { FrameGate } from './frameGate';

/** Upper-body framing: MediaPipe still guesses the legs; never let those guesses in. */
const hideLegs = (f: PoseFrame): PoseFrame => ({ ...f, vis: f.vis.map((v, i) => (i >= 25 ? 0 : v)) });

export type Poll = { frames: PoseFrame[]; poseCount: Partial<Record<ViewId, number>> };
export interface FrameSource {
  views: ViewId[];
  poll(t: number): Poll;
  onLost(cb: () => void): void;
  /** Try to reopen lost cameras; resolves true when every camera is live again. */
  reconnect(): Promise<boolean>;
  /** What the camera preview shows for a view. */
  feed(view: ViewId): PreviewFeed | undefined;
  stop(): void;
}

const deviceFor = (cfg: CameraConfig, view: ViewId) => (cfg.mode === 'one' ? cfg.deviceId : view === 'side' ? cfg.side : cfg.front);

/** Live webcams → MediaPipe → smoothed frames. */
export class CameraSource implements FrameSource {
  views: ViewId[];
  private cams: { view: ViewId; deviceId: string; cam: OpenCamera; tracker: PoseTracker; filters: FrameFilters; gate: FrameGate }[] = [];
  private lost: (() => void)[] = [];
  private wide: boolean;
  private upper: boolean;
  private constructor(cfg: CameraConfig) { this.views = configViews(cfg); this.wide = !!cfg.wide; this.upper = cfg.body === 'upper'; }

  /** Zoom actually applied per view (null = camera's normal 1×). */
  zoomLevels(): Partial<Record<ViewId, number | null>> {
    return Object.fromEntries(this.cams.map((c) => [c.view, c.cam.zoom]));
  }

  static async open(cfg: CameraConfig): Promise<CameraSource> {
    const s = new CameraSource(cfg);
    try {
      for (const view of s.views) {
        const deviceId = deviceFor(cfg, view);
        const cam = await openCamera(deviceId, { wide: s.wide });
        cam.onLost(() => s.lost.forEach((cb) => cb()));
        s.cams.push({ view, deviceId, cam, tracker: await PoseTracker.create(cfg.quality === 'high' ? HEAVY_MODEL : undefined), filters: makeFrameFilters(), gate: new FrameGate() });
      }
    } catch (e) { s.stop(); throw e; }
    return s;
  }

  async reconnect(): Promise<boolean> {
    for (const c of this.cams) {
      if (c.cam.stream.getVideoTracks().every((t) => t.readyState === 'live')) continue;
      try {
        c.cam.stop();
        c.cam = await openCamera(c.deviceId, { wide: this.wide });
        c.cam.onLost(() => this.lost.forEach((cb) => cb()));
        c.filters = makeFrameFilters(); c.gate = new FrameGate();
      } catch { return false; }
    }
    return true;
  }

  poll(t: number): Poll {
    const frames: PoseFrame[] = [], poseCount: Poll['poseCount'] = {};
    for (const c of this.cams) {
      if (c.cam.video.readyState < 2 || !c.gate.isNew(c.cam.video.currentTime)) continue;
      const f = c.tracker.detect(c.cam.video, c.view, t);
      poseCount[c.view] = c.tracker.poseCount;
      if (f) frames.push(smoothFrame(c.filters, this.upper ? hideLegs(f) : f));
    }
    return { frames, poseCount };
  }
  feed(view: ViewId): PreviewFeed | undefined {
    const c = this.cams.find((x) => x.view === view);
    return c ? { video: c.cam.video, w: c.cam.video.videoWidth, h: c.cam.video.videoHeight } : undefined;
  }
  onLost(cb: () => void) { this.lost.push(cb); }
  stop() { this.cams.forEach((c) => { c.cam.stop(); c.tracker.close(); }); }
}

export type SimItem = { seq: SynthSeq; stance?: Stance };

/** Scripted synthetic player for demos and end-to-end tests. */
export class SimSource implements FrameSource {
  views: ViewId[];
  private playlist: SimItem[] = [{ seq: 'stance' }];
  private idx = 0;
  private itemStart = 0;
  private cache = new Map<string, PoseFrame[]>();
  private lastT: number | null = null;
  private stance: Stance = 'orthodox';
  private upperOnly: boolean;
  constructor(cfg: CameraConfig) { this.views = configViews(cfg); this.upperOnly = cfg.body === 'upper'; }

  play(items: SimItem[], t: number) { this.playlist = items; this.idx = 0; this.itemStart = t; }
  current(): SynthSeq { return this.playlist[this.idx].seq; }

  private frames(item: SimItem, view: ViewId): PoseFrame[] {
    const k = `${item.seq}|${item.stance ?? this.stance}|${view}`;
    if (!this.cache.has(k)) this.cache.set(k, synth(item.seq, { view, stance: item.stance ?? this.stance, seconds: 3, upperOnly: this.upperOnly }));
    return this.cache.get(k)!;
  }

  poll(t: number): Poll {
    const out: PoseFrame[] = [];
    const step = 1000 / 30;
    let s = this.lastT === null ? t - step : this.lastT;
    for (s += step; s <= t; s += step) {
      const item = this.playlist[this.idx];
      let i = Math.round((s - this.itemStart) / step);
      const len = this.frames(item, this.views[0]).length;
      if (i >= len) { this.idx = (this.idx + 1) % this.playlist.length; this.itemStart = s; i = 0; }
      for (const v of this.views) {
        const f = this.frames(this.playlist[this.idx], v)[i];
        out.push({ ...f, t: s });
      }
      this.lastT = s;
    }
    return { frames: out, poseCount: Object.fromEntries(this.views.map((v) => [v, 1])) };
  }
  feed(): PreviewFeed { return { video: null, ...SIM_FRAME }; }
  onLost() {}
  async reconnect() { return true; }
  stop() {}
}
