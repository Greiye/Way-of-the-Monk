import type { BodyMode } from '../camera/config';
import { framingStatus } from '../camera/framing';
import type { PoseFrame, ViewId } from '../pose/types';
import { h } from './dom';

const EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const VIEW_NAME: Record<ViewId, string> = { front: 'Front camera', side: 'Side camera', '45': 'Camera' };

export type PreviewFeed = { video: HTMLVideoElement | null; w: number; h: number };

/** Mirrored live view of each camera with the tracked skeleton and an in-frame check. */
export class CameraPreview {
  readonly el: HTMLElement;
  private tiles = new Map<ViewId, { box: HTMLElement; canvas: HTMLCanvasElement; label: HTMLElement }>();
  private toggle: HTMLButtonElement;
  private shown: boolean;
  private body: BodyMode = 'full';

  constructor(shown: boolean, private onToggle: (shown: boolean) => void) {
    this.shown = shown;
    this.toggle = h('button', { class: 'secondary preview-toggle', onclick: () => this.setShown(!this.shown) });
    this.el = h('div', { id: 'preview' }, this.toggle);
    this.setShown(shown, false);
    this.setVisible(false);
  }

  setViews(views: ViewId[]) {
    this.tiles.forEach((t) => t.box.remove());
    this.tiles.clear();
    for (const v of views) {
      const canvas = h('canvas');
      const label = h('div', { class: 'preview-label' });
      const box = h('div', { class: 'preview-tile' }, canvas, label);
      this.el.insertBefore(box, this.toggle);
      this.tiles.set(v, { box, canvas, label });
    }
  }

  setBody(body: BodyMode) { this.body = body; }

  /** Large = calibration (big, can't be hidden); small = corner picture-in-picture. */
  setLarge(large: boolean) { this.el.classList.toggle('large', large); }
  setVisible(visible: boolean) { this.el.style.display = visible ? '' : 'none'; }

  private setShown(shown: boolean, notify = true) {
    this.shown = shown;
    this.el.classList.toggle('collapsed', !shown);
    this.toggle.textContent = shown ? 'Hide camera' : 'Show camera';
    if (notify) this.onToggle(shown);
  }

  draw(feeds: Partial<Record<ViewId, PreviewFeed>>, frames: Partial<Record<ViewId, PoseFrame | null>>) {
    if (this.el.style.display === 'none' || (!this.shown && !this.el.classList.contains('large'))) return;
    for (const [view, tile] of this.tiles) {
      const feed = feeds[view];
      if (!feed || !feed.w || !feed.h) continue;
      const { canvas } = tile;
      if (canvas.width !== feed.w || canvas.height !== feed.h) { canvas.width = feed.w; canvas.height = feed.h; }
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      const f = frames[view] ?? null;
      ctx.save();
      ctx.setTransform(-1, 0, 0, 1, feed.w, 0); // mirror, like a selfie view
      if (feed.video && feed.video.readyState >= 2) ctx.drawImage(feed.video, 0, 0, feed.w, feed.h);
      else { ctx.fillStyle = '#2b1d14'; ctx.fillRect(0, 0, feed.w, feed.h); }
      const st = framingStatus(f, feed.w, feed.h, this.body);
      if (f) {
        ctx.strokeStyle = st.ok ? '#5fd17a' : '#ff6b5e';
        ctx.lineWidth = Math.max(2, feed.w / 160);
        ctx.lineCap = 'round';
        for (const [a, b] of EDGES) {
          if (f.vis[a] < 0.3 || f.vis[b] < 0.3) continue;
          ctx.beginPath(); ctx.moveTo(f.lm[a].x, f.lm[a].y); ctx.lineTo(f.lm[b].x, f.lm[b].y); ctx.stroke();
        }
      }
      ctx.restore();
      tile.box.classList.toggle('ok', st.ok);
      tile.box.classList.toggle('bad', !st.ok);
      const text = `${this.tiles.size > 1 ? `${VIEW_NAME[view]}: ` : ''}${st.ok ? 'In frame ✓' : st.message}`;
      if (tile.label.textContent !== text) tile.label.textContent = text;
    }
  }
}
