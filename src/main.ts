import { debugPose } from './ui/debugPose';

const root = document.getElementById('app')!;
const params = new URLSearchParams(location.search);
if (params.get('debug') === 'pose') void debugPose(root);
