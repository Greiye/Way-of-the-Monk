import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PoseFrame, ViewId } from '../pose/types';

const asset = (p: string) => new URL(import.meta.env.BASE_URL + p, document.baseURI).href;
const LOCAL_MODEL = asset('models/pose_landmarker_full.task');
const REMOTE_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
/** More accurate, slower (~29 MB, fetched on first use). */
export const HEAVY_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task';

/** One MediaPipe landmarker per camera (VIDEO mode needs monotonic timestamps per stream). */
export class PoseTracker {
  poseCount = 0;
  private lastTs = -1;
  private constructor(private lm: PoseLandmarker) {}

  static async create(modelUrl = LOCAL_MODEL): Promise<PoseTracker> {
    const fileset = await FilesetResolver.forVisionTasks(asset('wasm'));
    const make = (delegate: 'GPU' | 'CPU', url: string) => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: url, delegate }, runningMode: 'VIDEO', numPoses: 2,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    for (const url of [...new Set([modelUrl, LOCAL_MODEL, REMOTE_MODEL])]) {
      for (const d of ['GPU', 'CPU'] as const) {
        try { return new PoseTracker(await make(d, url)); } catch { /* try next */ }
      }
    }
    throw new Error('Could not load the pose model.');
  }

  /** Returns the first person's frame in image pixels; z grows TOWARD the camera. */
  detect(video: HTMLVideoElement, view: ViewId, tMs: number): PoseFrame | null {
    const ts = Math.max(tMs, this.lastTs + 1);
    this.lastTs = ts;
    const r = this.lm.detectForVideo(video, ts);
    this.poseCount = r.landmarks.length;
    if (!r.landmarks.length) return null;
    const w = video.videoWidth, h = video.videoHeight;
    const p = r.landmarks[0];
    return {
      t: tMs, view,
      lm: p.map((q) => ({ x: q.x * w, y: q.y * h, z: -q.z * w })),
      vis: p.map((q) => q.visibility ?? 0),
    };
  }

  close() { this.lm.close(); }
}
