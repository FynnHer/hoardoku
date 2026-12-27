/** Fails if any known seed gives a different level than when version 1 was frozen. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ALL_SIZES, DIFFICULTIES, generateLevel } from '../js/generator.js';

const FROZEN = {
  '1-6-easy-GOLDEN': '9b3920688efe',
  '1-6-medium-GOLDEN': '2dd18f9409f1',
  '1-6-hard-GOLDEN': '09942e409d6e',
  '1-6-expert-GOLDEN': '2035a65ed1db',
  '1-7-easy-GOLDEN': '6c3e1639892b',
  '1-7-medium-GOLDEN': '9660575702e3',
  '1-7-hard-GOLDEN': '711b77d546d6',
  '1-7-expert-GOLDEN': 'a5dfd587ec03',
  '1-8-easy-GOLDEN': '0addd6cf22ac',
  '1-8-medium-GOLDEN': '9e3531ee5d02',
  '1-8-hard-GOLDEN': 'bd23578c34c9',
  '1-8-expert-GOLDEN': 'd53f62047967',
  '1-9-easy-GOLDEN': '27f7068e332d',
  '1-9-medium-GOLDEN': '149e0d849af7',
  '1-9-hard-GOLDEN': '8bfc93dba06e',
  '1-9-expert-GOLDEN': '580ce02cbb40',
  '1-10-easy-GOLDEN': '72c3b4f6091f',
  '1-10-medium-GOLDEN': 'fadf278f263b',
  '1-10-hard-GOLDEN': 'a72c50e17f77',
  '1-10-expert-GOLDEN': '0b148211bb3e',
  '1-12-easy-GOLDEN': 'd349f313cb4f',
  '1-12-medium-GOLDEN': '662892dd2ab6',
  '1-12-hard-GOLDEN': 'f5e2a74f983d',
  '1-12-expert-GOLDEN': '001ebe280615',
  '1-14-easy-GOLDEN': '3d5b750269b3',
  '1-14-medium-GOLDEN': '8d5e32eada71',
  '1-14-hard-GOLDEN': 'b684c1ffb691',
  '1-14-expert-GOLDEN': '3ee3c9695379',
};

const fresh = {};
for (const size of ALL_SIZES) {
  for (const difficulty of DIFFICULTIES) {
    const { code, regions, solution } = generateLevel({ size, difficulty, seed: 'GOLDEN' });
    fresh[code] = createHash('sha256').update(JSON.stringify([regions, solution])).digest('hex').slice(0, 12);
  }
}
if (process.argv.includes('--print')) console.log(fresh);
else {
  assert.deepEqual(fresh, FROZEN);
  console.log(`${Object.keys(FROZEN).length} known levels unchanged.`);
}
