import { STYLES } from '../styles';
import { Avatar } from '../world/avatar';
import { buildHall } from '../world/halls';
import { TEMPLE_PATHS, Walker } from '../world/paths';
import { guardPose } from '../world/poses';
import { createScene } from '../world/scene';

/** ?debug=world — renders the temple and an avatar walking the path. */
export function debugWorld(root: HTMLElement) {
  root.innerHTML = '<canvas id="c" style="width:100vw;height:100vh;display:block"></canvas>';
  const world = createScene(root.querySelector('canvas')!);
  Object.values(STYLES).forEach((s) => buildHall(world.scene, s));
  const avatar = new Avatar(world.scene);
  const walker = new Walker(TEMPLE_PATHS, 'gate');
  const at = Number(new URLSearchParams(location.search).get('at') ?? 8);
  walker.advance(at);
  avatar.setPose(guardPose());
  avatar.place(walker.position(), walker.heading());
  world.follow(walker.position(), walker.heading(), 1);
  world.render();
  root.dataset.ready = 'true';
}
