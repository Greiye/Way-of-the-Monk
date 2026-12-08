import { configViews, type CameraConfig } from '../camera/config';
import { makeFrameFilters, smoothFrame, type FrameFilters } from '../pose/filter';
import type { PoseFrame, Stance, ViewId } from '../pose/types';
import { openCamera, type OpenCamera } from '../runtime/cameras';
import { PoseTracker } from '../runtime/landmarker';
import { synth, type SynthSeq } from '../sim/synth';

export type Poll = { frames: PoseFrame[]; poseCount: Partial<Record<ViewId, number>> };
export interface FrameSource {
  views: ViewId[];
  poll(t: number): Poll;
  onLost(cb: () => void): void;
  stop(): void;
}

const deviceFor = (cfg: CameraConfig, view: ViewId) => (cfg.mode === 'one' ? cfg.deviceId : view === 'side' ? cfg.side : cfg.front);

/** Live webcams → MediaPipe → smoothed frames. */
export class CameraSource implements FrameSource {
  views: ViewId[];
  private cams: { view: ViewId; cam: OpenCamera; tracker: PoseTracker; filters: FrameFilters }[] = [];
  private lost: (() => void)[] = [];
  private constructor(cfg: CameraConfig) { this.views = configViews(cfg); }

  static async open(cfg: CameraConfig): Promise<CameraSource> {
    const s = new CameraSource(cfg);
    for (const view of s.views) {
      const cam = await openCamera(deviceFor(cfg, view));
      cam.onLost(() => s.lost.forEach((cb) => cb()));
      s.cams.push({ view, cam, tracker: await PoseTracker.create(), filters: makeFrameFilters() });
    }
    return s;
  }

  poll(t: number): Poll {
    const frames: PoseFrame[] = [], poseCount: Poll['poseCount'] = {};
    for (const c of this.cams) {
      if (c.cam.video.readyState < 2) continue;
      const f = c.tracker.detect(c.cam.video, c.view, t);
      poseCount[c.view] = c.tracker.poseCount;
      if (f) frames.push(smoothFrame(c.filters, f));
    }
    return { frames, poseCount };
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
  constructor(cfg: CameraConfig) { this.views = configViews(cfg); }

  play(items: SimItem[], t: number) { this.playlist = items; this.idx = 0; this.itemStart = t; }
  current(): SynthSeq { return this.playlist[this.idx].seq; }

  private frames(item: SimItem, view: ViewId): PoseFrame[] {
    const k = `${item.seq}|${item.stance ?? this.stance}|${view}`;
    if (!this.cache.has(k)) this.cache.set(k, synth(item.seq, { view, stance: item.stance ?? this.stance, seconds: 3 }));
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
  onLost() {}
  stop() {}
}
