// Run: node test.mjs
import assert from 'node:assert/strict';
import { parse } from './intent.js';

const cases = [
  ['screen ki brightness kam karo', { topic: 'brightness', dir: 'down' }],
  ['स्क्रीन की ब्राइटनेस कम करो', { topic: 'brightness', dir: 'down' }],
  ['roshni badhao', { topic: 'brightness', dir: 'up' }],
  ['bahut tez hai, brightness kam karo', { topic: 'brightness', dir: 'down' }],
  ['अक्षर बड़े करो', { topic: 'font', dir: 'up' }],
  ['फ़ॉन्ट छोटा करो', { topic: 'font', dir: 'down' }],
  ['make the text bigger', { topic: 'font', dir: 'up' }],
  ['wifi chalu karo', { topic: 'wifi', dir: 'up' }],
  ['वाई-फाई बंद करो', { topic: 'wifi', dir: 'down' }],
  ['turn on the internet', { topic: 'wifi', dir: 'up' }],
  ['आवाज़ बढ़ाओ', { topic: 'volume', dir: 'up' }],
  ['ghanti ki awaaz kam karo', { topic: 'volume', dir: 'down' }],
  ['brightness', { topic: 'brightness', dir: 'down' }], // no direction -> sensible default
  ['दोबारा बताओ', { command: 'repeat' }],
  ['रुको', { command: 'pause' }],
  ['aage chalo', { command: 'resume' }],
  ['rehne do', { command: 'stop' }],
  ['आप ही कर दो', { command: 'auto' }],
  ['aaj mausam kaisa hai', null],
  ['aur bada karo', null], // no topic and nothing to refer back to
];

for (const [said, want] of cases) assert.deepEqual(parse(said), want, said);
// Follow-ups refer back to the last task; an unsupported request does not.
assert.deepEqual(parse('aur bada karo', 'font'), { topic: 'font', dir: 'up' });
assert.deepEqual(parse('थोड़ा और कम करो', 'brightness'), { topic: 'brightness', dir: 'down' });
assert.deepEqual(parse('even bigger', 'font'), { topic: 'font', dir: 'up' });
assert.equal(parse('ब्लूटूथ ऑन करके दिखाओ', 'font'), null);
assert.equal(parse('bluetooth on karo', 'wifi'), null);
console.log(`ok - ${cases.length + 5} intent cases`);
