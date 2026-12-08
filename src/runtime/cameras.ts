export type CameraErrorReason = 'denied' | 'not-found' | 'lost';
export const CAMERA_MESSAGES: Record<CameraErrorReason, string> = {
  denied: 'Camera access was blocked. Allow it in the address bar and reload.',
  'not-found': 'No camera found.',
  lost: 'Camera disconnected — plug it back in to continue.',
};
export class CameraError extends Error {
  constructor(public reason: CameraErrorReason) { super(CAMERA_MESSAGES[reason]); }
}

export async function listCameras(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) throw new CameraError('not-found');
  // labels are only populated after permission; ask once
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true });
    s.getTracks().forEach((t) => t.stop());
  } catch (e) { throw toCameraError(e); }
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  if (!cams.length) throw new CameraError('not-found');
  return cams;
}

function toCameraError(e: unknown): CameraError {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return new CameraError('denied');
  return new CameraError('not-found');
}

export type OpenCamera = { video: HTMLVideoElement; stream: MediaStream; zoom: number | null; onLost(cb: () => void): void; stop(): void };

/** Zoom to request for a "0.5×" ultra-wide view, or null if the camera can't zoom out below 1×. */
export function wideZoom(caps: { zoom?: { min?: number; max?: number } } | undefined): number | null {
  const min = caps?.zoom?.min;
  if (typeof min !== 'number' || min >= 1) return null;
  return Math.max(min, 0.5);
}

export async function openCamera(deviceId: string, opts: { width?: number; height?: number; fps?: number; wide?: boolean } = {}): Promise<OpenCamera> {
  const { width = 640, height = 480, fps = 60, wide = false } = opts;
  let stream: MediaStream;
  try {
    const video: MediaTrackConstraints & { zoom?: boolean } = { deviceId: { exact: deviceId }, width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps } };
    if (wide) video.zoom = true; // asks for zoom (PTZ) permission; ignored where unsupported
    stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
  } catch (e) { throw toCameraError(e); }
  let zoom: number | null = null;
  if (wide) {
    const track = stream.getVideoTracks()[0];
    const z = wideZoom(track?.getCapabilities?.() as { zoom?: { min?: number } } | undefined);
    if (z !== null) {
      try { await track.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }); zoom = z; } catch { /* keep 1× */ }
    }
  }
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.srcObject = stream;
  await video.play();
  const lost: (() => void)[] = [];
  stream.getVideoTracks().forEach((t) => t.addEventListener('ended', () => lost.forEach((cb) => cb())));
  return { video, stream, zoom, onLost: (cb) => lost.push(cb), stop: () => stream.getTracks().forEach((t) => t.stop()) };
}
