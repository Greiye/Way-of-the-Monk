import * as THREE from 'three';
import { L, type PoseFrame } from '../pose/types';

const BONES: [number, number, number][] = [
  [L.lShoulder, L.rShoulder, 0.07], [L.lHip, L.rHip, 0.08],
  [L.lShoulder, L.lElbow, 0.06], [L.lElbow, L.lWrist, 0.05], [L.rShoulder, L.rElbow, 0.06], [L.rElbow, L.rWrist, 0.05],
  [L.lHip, L.lKnee, 0.08], [L.lKnee, L.lAnkle, 0.065], [L.rHip, L.rKnee, 0.08], [L.rKnee, L.rAnkle, 0.065],
  [L.lAnkle, L.lFoot, 0.05], [L.rAnkle, L.rFoot, 0.05],
];
const TORSO_M = 0.52;  // metres per torso unit
const HIP_H = 0.95;

/** Segmented avatar driven by a normalized pose; faces −z (seen from behind). */
export class Avatar {
  readonly root = new THREE.Group();
  private bones: THREE.Mesh[] = [];
  private torso: THREE.Mesh;
  private head: THREE.Mesh;
  private hands: THREE.Mesh[];
  private mats: THREE.MeshLambertMaterial[] = [];
  private flashUntil = 0;

  constructor(scene: THREE.Scene, color = 0xe07b28, skin = 0xe8b48a) {
    const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    const s = new THREE.MeshLambertMaterial({ color: skin, flatShading: true });
    for (const [, , r] of BONES) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(r, 1, 3, 6), m); this.bones.push(b); this.root.add(b); }
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1, 0.2), m); this.root.add(this.torso);
    this.head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), s); this.root.add(this.head);
    const glove = new THREE.MeshLambertMaterial({ color: 0xb5322b, flatShading: true });
    this.hands = [0, 1].map(() => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), glove); this.root.add(h); return h; });
    this.mats = [m, s, glove];
    scene.add(this.root);
  }

  private toWorld(f: PoseFrame, i: number): THREE.Vector3 {
    const p = f.lm[i];
    return new THREE.Vector3(-p.x * TORSO_M, HIP_H - p.y * TORSO_M, -p.z * TORSO_M);
  }

  setPose(f: PoseFrame): void {
    BONES.forEach(([a, b], k) => {
      const pa = this.toWorld(f, a), pb = this.toWorld(f, b), mesh = this.bones[k];
      const len = Math.max(0.01, pa.distanceTo(pb));
      mesh.position.copy(pa).add(pb).multiplyScalar(0.5);
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pb.clone().sub(pa).normalize());
    });
    const sm = this.toWorld(f, L.lShoulder).add(this.toWorld(f, L.rShoulder)).multiplyScalar(0.5);
    const hm = this.toWorld(f, L.lHip).add(this.toWorld(f, L.rHip)).multiplyScalar(0.5);
    this.torso.position.copy(sm).add(hm).multiplyScalar(0.5);
    this.torso.scale.set(1, sm.distanceTo(hm), 1);
    this.torso.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sm.clone().sub(hm).normalize());
    this.head.position.copy(this.toWorld(f, L.nose)).add(new THREE.Vector3(0, 0.05, 0.05));
    this.hands[0].position.copy(this.toWorld(f, L.lWrist));
    this.hands[1].position.copy(this.toWorld(f, L.rWrist));
  }

  /** 1 = solid. Below 1 the avatar is see-through (so the player can see past themselves). */
  setOpacity(a: number): void {
    for (const m of this.mats) { m.transparent = a < 1; m.opacity = a; m.depthWrite = a >= 1; m.needsUpdate = true; }
  }

  /** Brief red flash, e.g. when hit. Call tick() each frame to clear it. */
  flash(now: number, ms = 160): void {
    this.flashUntil = now + ms;
    for (const m of this.mats) m.emissive.setHex(0x992211);
  }
  tick(now: number): void {
    if (this.flashUntil && now > this.flashUntil) { this.flashUntil = 0; for (const m of this.mats) m.emissive.setHex(0x000000); }
  }

  place(pos: [number, number, number], heading: number, lift = 0): void {
    this.root.position.set(pos[0], lift, pos[2]);
    this.root.rotation.y = heading - Math.PI;
  }
}
