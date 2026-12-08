import * as THREE from 'three';
import type { StylePack } from '../styles/types';
import { TEMPLE_PATHS } from './paths';
import { shrine } from './scene';

export type Hall = { group: THREE.Group; dummy: THREE.Object3D; opponentSpot: THREE.Vector3; playerSpot: THREE.Vector3; facing: number };

/** Open-sided training hall with a heavy bag. */
export function buildHall(scene: THREE.Scene, style: StylePack): Hall {
  const node = TEMPLE_PATHS.nodes[style.id === 'muay-thai' ? 'muay-thai-hall' : 'boxing-hall'];
  const group = new THREE.Group();
  const roofColor = style.id === 'muay-thai' ? 0xa8322a : 0x2f5fa8;
  const s = shrine(8, 8, roofColor); group.add(s);
  const mat = new THREE.Mesh(new THREE.BoxGeometry(6, 0.08, 6), new THREE.MeshLambertMaterial({ color: style.id === 'muay-thai' ? 0x3a3a3a : 0x2a4a7a }));
  mat.position.y = 0.54; group.add(mat);
  const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.2, 10), new THREE.MeshLambertMaterial({ color: 0x8b2b20, flatShading: true }));
  bag.position.set(2.2, 1.6, -1.6); group.add(bag);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), new THREE.MeshLambertMaterial({ color: 0x777777 }));
  chain.position.set(2.2, 3.0, -1.6); group.add(chain);
  group.position.set(node.pos[0], 0, node.pos[2]);
  scene.add(group);
  const facing = Math.PI; // player faces −z inside the hall
  return {
    group, dummy: bag,
    playerSpot: new THREE.Vector3(node.pos[0], 0.58, node.pos[2] + 1.5),
    opponentSpot: new THREE.Vector3(node.pos[0], 0.58, node.pos[2] - 1.0),
    facing,
  };
}
