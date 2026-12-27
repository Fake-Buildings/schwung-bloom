import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    HARMONIES, VOICINGS, OCTAVES, MAJOR,
    buildChord, renderChord, applyVoicing, stackOctaves
} from '../src/chords.mjs';
import { loadBloom } from './harness.mjs';

test('VOICINGS, OCTAVES, and HARMONIES export expected modes', () => {
    assert.deepEqual(VOICINGS, [
        'CLOSE', 'OPEN', 'WIDE', 'DROP 2', 'DROP 3', 'DROP 2+4',
        'SHELL', 'ROOTLESS', 'SPLIT', 'TENTHS', 'POWER', 'CLUSTER', 'UPPER STR',
        'OPENTUNE', 'RANDOM'
    ]);
    assert.deepEqual(OCTAVES, [
        '1 OCT', '2 OCT', '3 OCT', '4 OCT', '5 OCT',
        'HARP 2', 'HARP 3', 'HARP 4', 'HARP 5'
    ]);
    assert.deepEqual(HARMONIES, [
        'TERTIAL', 'QUARTAL', 'DIA 4THS', 'QUINTAL', 'SO WHAT', 'SECUNDAL'
    ]);
});

test('applyVoicing builds distinct Drop, Shell, Rootless, Split, Tenths, Power, Cluster, Upper Str, and OPENTUNE voicings', () => {
    const cmaj7 = [60, 64, 67, 71];
    assert.deepEqual(applyVoicing(cmaj7, 0), [60, 64, 67, 71], 'CLOSE');
    assert.deepEqual(applyVoicing(cmaj7, 3), [55, 60, 64, 71], 'DROP 2 drops G');
    assert.deepEqual(applyVoicing(cmaj7, 4), [52, 60, 67, 71], 'DROP 3 drops E');
    assert.deepEqual(applyVoicing(cmaj7, 5), [48, 55, 64, 71], 'DROP 2+4 drops C and G');
    assert.deepEqual(applyVoicing(cmaj7, 6), [60, 64, 71], 'SHELL keeps root, 3rd, 7th');
    assert.deepEqual(applyVoicing(cmaj7, 7), [64, 67, 71], 'ROOTLESS omits root');
    assert.deepEqual(applyVoicing(cmaj7, 8), [60, 64, 79, 83], 'SPLIT lifts upper notes +1 oct');
    assert.deepEqual(applyVoicing(cmaj7, 9), [60, 67, 71, 76], 'TENTHS lifts 3rd +1 oct above root');
    assert.equal(applyVoicing(cmaj7, 10).length, 3, 'POWER = root/5th/oct');
    const cluster = applyVoicing(cmaj7, 11);
    assert.ok(cluster[cluster.length - 1] - cluster[0] <= 11, 'CLUSTER stays compact');
    assert.deepEqual(applyVoicing(cmaj7, 12), [60, 76, 79, 83], 'UPPER STR lifts all upper notes +1 oct');

    // OPENTUNE in D major (keyRoot = 2): tonicLow = D3 (50), tonicHigh = D5 (74)
    const dMaj = applyVoicing([62, 66, 69], 13, { keyRoot: 2, oct: 0, pc: 2, q: 'maj' });
    assert.deepEqual(dMaj, [50, 57, 62, 66, 69, 74], 'OPENTUNE D = D3 A3 D4 F#4 A4 D5');
    const eMin = applyVoicing([64, 67, 71], 13, { keyRoot: 2, oct: 0, pc: 4, q: 'min' });
    assert.deepEqual(eMin, [50, 59, 64, 67, 71, 74], 'OPENTUNE Em keeps D3 and D5 drones');
    const aMaj = applyVoicing([69, 73, 76], 13, { keyRoot: 2, oct: 0, pc: 9, q: 'maj' });
    assert.deepEqual(aMaj, [50, 52, 57, 61, 64, 74], 'OPENTUNE A keeps D3 and D5 drones');
    const bMin = applyVoicing([71, 74, 78], 13, { keyRoot: 2, oct: 0, pc: 11, q: 'min' });
    assert.deepEqual(bMin, [50, 54, 59, 62, 66, 74], 'OPENTUNE Bm keeps D3 and D5 drones');
});

test('stackOctaves supports 1-5 OCT and HARP 2-5 across any voicing', () => {
    const drop2 = applyVoicing([60, 64, 67, 71], 3);
    assert.deepEqual(stackOctaves(drop2, 0), drop2, '1 OCT unchanged');
    assert.ok(stackOctaves(drop2, 1).length === drop2.length * 2, '2 OCT doubles notes');
    assert.ok(stackOctaves(drop2, 4).length >= drop2.length * 4, '5 OCT stacks wide');
    const harp2 = stackOctaves(drop2, 5);
    assert.ok(harp2.length === drop2.length * 2 - 1, 'HARP 2 drops 2nd-lowest note of bottom octave');
    const harp3 = stackOctaves(drop2, 6);
    assert.ok(harp3.length > harp2.length, 'HARP 3 extends higher');
});

test('buildChord and renderChord produce distinct harmony structures', () => {
    const base = { pc: 0, q: 'maj', ext: [], oct: 0, voicing: 0 };
    const tert = buildChord(0, 'maj', new Set(), { harmony: 0 });
    const quart = buildChord(0, 'maj', new Set(), { harmony: 1 });
    const dia4 = buildChord(0, 'maj', new Set(), { harmony: 2, keyRoot: 0, scale: MAJOR });
    const quint = buildChord(0, 'maj', new Set(), { harmony: 3 });
    const soWhat = buildChord(0, 'maj', new Set(), { harmony: 4 });
    const sec = buildChord(0, 'maj', new Set(), { harmony: 5 });

    assert.notDeepEqual(quart.notes, tert.notes);
    assert.match(quart.name, /4th/);
    assert.ok(dia4.notes.every(n => MAJOR.includes(((n % 12) + 12) % 12)), 'DIA 4THS stays diatonic');
    assert.match(quint.name, /5th/);
    assert.equal(soWhat.notes.length, 5, 'SO WHAT builds 5-note voicing');
    assert.match(sec.name, /2nd/);
    assert.equal(renderChord(base, { harmony: 1 }).name, quart.name);
});

test('voicingSplit migration converts old saved spread indices accurately', async () => {
    const b1 = await loadBloom({ settings: { v: 3, spread: 4 } }); // old STACK 3 -> spread 0, octaves 2 (3 OCT)
    assert.ok(typeof b1.text() === 'string');
    const s1 = globalThis.__bloomStrum.get();
    assert.equal(s1.spread, 0);
    assert.equal(s1.octaves, 2);

    const b2 = await loadBloom({ settings: { v: 3, spread: 8 } }); // old HARP 4 -> spread 0, octaves 7 (HARP 4)
    assert.ok(typeof b2.text() === 'string');
    const s2 = globalThis.__bloomStrum.get();
    assert.equal(s2.spread, 0);
    assert.equal(s2.octaves, 7);

    const b3 = await loadBloom({ settings: { v: 3, spread: 10 } }); // old RANDOM -> spread 13, octaves 0
    assert.ok(typeof b3.text() === 'string');
    const s3 = globalThis.__bloomStrum.get();
    assert.equal(s3.spread, VOICINGS.length - 1);
    assert.equal(s3.octaves, 0);
});
