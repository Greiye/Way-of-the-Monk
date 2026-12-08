import { listCameras, openCamera } from '../runtime/cameras';
import { PoseTracker } from '../runtime/landmarker';
import { presenceState } from '../runtime/presence';

const EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

/** ?debug=pose — skeleton over every camera with fps. */
export async function debugPose(root: HTMLElement) {
  root.innerHTML = '<h2 style="font:16px sans-serif">Pose debug</h2><div id="status" style="font:14px monospace">loading…</div><div id="views" style="display:flex;gap:8px;flex-wrap:wrap"></div>';
  const status = root.querySelector('#status')!;
  try {
    const cams = await listCameras();
    for (const cam of cams) {
      const c = await openCamera(cam.deviceId);
      const tracker = await PoseTracker.create();
      const canvas = document.createElement('canvas');
      canvas.width = c.video.videoWidth; canvas.height = c.video.videoHeight;
      root.querySelector('#views')!.append(canvas);
      const ctx = canvas.getContext('2d')!;
      let frames = 0, t0 = performance.now();
      const loop = () => {
        const t = performance.now();
        const f = tracker.detect(c.video, 'front', t);
        ctx.drawImage(c.video, 0, 0);
        if (f) {
          ctx.strokeStyle = '#3cf'; ctx.lineWidth = 3;
          for (const [a, b] of EDGES) { ctx.beginPath(); ctx.moveTo(f.lm[a].x, f.lm[a].y); ctx.lineTo(f.lm[b].x, f.lm[b].y); ctx.stroke(); }
        }
        frames++;
        if (t - t0 > 1000) { status.textContent = `${cam.label || cam.deviceId}: ${frames} fps, presence=${presenceState(tracker.poseCount, f)}`; frames = 0; t0 = t; }
        requestAnimationFrame(loop);
      };
      loop();
    }
    root.dataset.ready = 'true';
  } catch (e) {
    status.textContent = (e as Error).message;
    root.dataset.error = (e as Error).message;
  }
}
