import { chooseLevel } from './choose.js';
import { generateLevel } from './generator.js';

self.onmessage = ({ data }) => self.postMessage(data.seed ? generateLevel(data) : chooseLevel(data));
