import { makePosition } from './drills.js';

self.onmessage = ({ data: { id, drill, at } }) => self.postMessage({ id, position: makePosition(drill, at) });
