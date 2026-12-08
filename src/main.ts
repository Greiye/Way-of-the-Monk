import './ui/styles.css';
import { App } from './app/app';
import { debugPose } from './ui/debugPose';
import { debugWorld } from './ui/debugWorld';

const root = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
if (params.get('debug') === 'pose') void debugPose(root);
else if (params.get('debug') === 'world') debugWorld(root);
else new App(root);
