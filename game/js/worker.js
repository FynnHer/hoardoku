import { generateLevel } from './generator.js';

self.onmessage = ({ data }) => self.postMessage(generateLevel(data));
