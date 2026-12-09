import * as THREE from 'three';
import { TEMPLE_PATHS, type PathGraph } from './paths';

export type World = {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer;
  follow(pos: [number, number, number], heading: number, dt: number, opts?: { back?: number; height?: number }): void;
  /** Over-the-shoulder fight camera: behind and to the side of the player, looking between both fighters. */
  frameFight(player: [number, number, number], opponent: [number, number, number], dt: number, sway: number): void;
  render(): void; resize(): void;
};

const mat = (color: number, flat = true) => new THREE.MeshLambertMaterial({ color, flatShading: flat });

function tieredRoof(w: number, tiers: number, color: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < tiers; i++) {
    const s = w * (1 - i * 0.22);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(s * 0.75, 1.4, 4), mat(color));
    roof.rotation.y = Math.PI / 4; roof.position.y = i * 1.0; g.add(roof);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.25, 2.2, 6), mat(0xd9a520));
  spire.position.y = tiers * 1.0 + 0.8; g.add(spire);
  return g;
}

export function shrine(w: number, d: number, roofColor = 0xa8322a): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 1, 0.5, d + 1), mat(0xd8cdb5)); base.position.y = 0.25; g.add(base);
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 3.2, 8), mat(0xf2ead8)); p.position.set(x, 2.1, z); g.add(p);
  }
  const roof = tieredRoof(Math.max(w, d) + 1.5, 3, roofColor); roof.position.y = 4.2; g.add(roof);
  return g;
}

function tree(): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 6), mat(0x6b4a2b)); trunk.position.y = 0.7; g.add(trunk);
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), mat(0x3e7a3a)); top.position.y = 2.1; g.add(top);
  return g;
}

function lantern(): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.2), mat(0x9c958a)); post.position.y = 0.6; g.add(post);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.MeshBasicMaterial({ color: 0xffd27a })); lamp.position.y = 1.4; g.add(lamp);
  return g;
}

function buildPaths(scene: THREE.Scene, g: PathGraph) {
  const stone = mat(0xbfb39a);
  for (const [a, b] of g.edges) {
    const p = g.nodes[a].pos, q = g.nodes[b].pos;
    const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const path = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, len), stone);
    path.position.set((p[0] + q[0]) / 2, 0.03, (p[2] + q[2]) / 2);
    path.rotation.y = Math.atan2(q[0] - p[0], q[2] - p[2]);
    scene.add(path);
    for (let s = 6; s < len - 3; s += 6) for (const side of [-1.8, 1.8]) {
      const l = lantern();
      const u = s / len, nx = (q[2] - p[2]) / len, nz = -(q[0] - p[0]) / len;
      l.position.set(p[0] + (q[0] - p[0]) * u + nx * side, 0, p[2] + (q[2] - p[2]) * u + nz * side);
      scene.add(l);
    }
  }
}

export function createScene(canvas: HTMLCanvasElement): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf3c99a);
  scene.fog = new THREE.Fog(0xf3c99a, 30, 110);
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x6b8f5a, 1.1));
  const sun = new THREE.DirectionalLight(0xffe2b0, 1.4); sun.position.set(20, 30, 10); scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0x7fa35c));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);

  // mountains
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, r = 85 + (i % 3) * 12, h = 25 + ((i * 37) % 20);
    const m = new THREE.Mesh(new THREE.ConeGeometry(18, h, 5), mat(i % 2 ? 0x7b8aa0 : 0x8c98ab));
    m.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r - 30); scene.add(m);
  }
  // trees
  for (let i = 0; i < 60; i++) {
    const x = ((i * 53) % 70) - 35, z = -((i * 29) % 70) + 10;
    if (Math.abs(x) < 5 || (z < -38 && Math.abs(x) < 24)) continue;
    const t = tree(); t.position.set(x, 0, z); t.scale.setScalar(0.8 + (i % 4) * 0.2); scene.add(t);
  }
  // gate
  const gate = new THREE.Group();
  for (const x of [-2, 2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.5), mat(0xa8322a)); p.position.set(x, 2, 0); gate.add(p); }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.5, 0.7), mat(0xd9a520)); beam.position.y = 4.1; gate.add(beam);
  gate.position.set(0, 0, -1); scene.add(gate);
  // courtyard shrine
  const cs = shrine(4, 4, 0xc0582f); cs.position.set(-6, 0, -15); scene.add(cs);
  buildPaths(scene, TEMPLE_PATHS);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
  const camPos = new THREE.Vector3(0, 3, 5), look = new THREE.Vector3();
  const world: World = {
    scene, camera, renderer,
    follow(pos, heading, dt, opts = {}) {
      const back = opts.back ?? 4.5, height = opts.height ?? 2.6;
      const target = new THREE.Vector3(pos[0] - Math.sin(heading) * back, height, pos[2] - Math.cos(heading) * back);
      camPos.lerp(target, Math.min(1, dt * 4));
      camera.position.copy(camPos);
      look.set(pos[0] + Math.sin(heading) * 3, 1.3, pos[2] + Math.cos(heading) * 3);
      camera.lookAt(look);
    },
    frameFight(p, o, dt, sw) {
      const dx = o[0] - p[0], dz = o[2] - p[2], len = Math.hypot(dx, dz) || 1;
      const fx = dx / len, fz = dz / len; // forward (player → opponent)
      const rx = -fz, rz = fx; // player's right
      const side = 2.1 + sw * 0.5, back = 2.4, height = 1.6; // ~40° off the line so both fighters and the gap between them show
      const target = new THREE.Vector3(p[0] - fx * back + rx * side, height, p[2] - fz * back + rz * side);
      camPos.lerp(target, Math.min(1, dt * 3));
      camera.position.copy(camPos);
      look.set(p[0] + dx * 0.5 + rx * sw * 0.1, 1.1, p[2] + dz * 0.5 + rz * sw * 0.1);
      camera.lookAt(look);
    },
    render() {
      const w = canvas.clientWidth, hh = canvas.clientHeight, size = renderer.getSize(new THREE.Vector2());
      if (w && hh && (size.x !== w || size.y !== hh)) world.resize();
      renderer.render(scene, camera);
    },
    resize() {
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    },
  };
  world.resize();
  return world;
}
