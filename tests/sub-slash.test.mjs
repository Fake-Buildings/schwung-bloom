import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';
import { SUB_MODES, SLASH_MODES, applySub, slashBassPc, renderChord, MAJOR } from '../src/chords.mjs';

const CC_COPY = 60;
const KNOB = k => CC.KNOB1 + k - 1;
const copyTurn = async (bloom, k, detents) => {
    bloom.button(CC_COPY);
    bloom.turn(KNOB(k), detents);
    bloom.button(CC_COPY, false);
    await bloom.run(80);
};

test('SUB_MODES covers V/X, tritone sub, ii/X, quartal, RAND NEOSOUL, and RAND REHARM', () => {
    assert.equal(SUB_MODES.length, 26);
    assert.ok(SUB_MODES.includes('RAND NEOSOUL'));
    assert.ok(SUB_MODES.includes('RAND REHARM'));

    const cMaj = { pc: 0, baseQ: 'maj', q: 'maj', ext: [], oct: 0, voicing: 0, open: false, bassDeg: 0 };
    assert.equal(renderChord(applySub(cMaj, 0, 0, MAJOR, 0)).name, 'G7');          // V/X
    assert.equal(renderChord(applySub(cMaj, 1, 0, MAJOR, 0)).name, 'C#7');         // TRITONE SUB (Db7/C#7)
    assert.equal(renderChord(applySub(cMaj, 2, 0, MAJOR, 0)).name, 'Dm7');         // ii/X
    assert.equal(renderChord(applySub(cMaj, 19, 0, MAJOR, 0)).name, 'C4th');       // QUARTAL

    // RAND NEOSOUL always yields rich extended chords (2+ extensions)
    for (let s = 0; s < 1000; s += 73) {
        const res = applySub(cMaj, 23, 0, MAJOR, s);
        assert.ok(res.ext.length >= 2, `neo-soul should be extended: ${JSON.stringify(res)}`);
    }

    // RAND REHARM always yields one of the 7 pivot/color/reharm shifts
    const reharmNames = new Set(['C#maj7', 'Ebmaj7', 'Abmaj7', 'F#', 'Caug', 'Cdim7', 'C4th']);
    for (let s = 0; s < 1000; s += 83) {
        const name = renderChord(applySub(cMaj, 24, 0, MAJOR, s)).name;
        assert.ok(reharmNames.has(name), `unexpected RAND REHARM result: ${name}`);
    }
});

test('slashBassPc supports CYCLE, inversions, pedals, STEP DOWN, and RANDOM', () => {
    assert.equal(SLASH_MODES.length, 9);
    const cMaj = { pc: 0, q: 'maj', ext: [] };
    assert.equal(slashBassPc(cMaj, 0, 0, 0, 0), 0);   // Root C
    assert.equal(slashBassPc(cMaj, 0, 1, 0, 0), 4);   // 3rd E
    assert.equal(slashBassPc(cMaj, 0, 2, 0, 0), 7);   // 5th G
    assert.equal(slashBassPc(cMaj, 1, 0, 0, 0), 4);   // 3RD E
    assert.equal(slashBassPc(cMaj, 2, 0, 0, 0), 7);   // 5TH G
    assert.equal(slashBassPc(cMaj, 5, 0, 5, 0), 5);   // PEDAL I in F
    assert.equal(slashBassPc(cMaj, 6, 0, 5, 0), 0);   // PEDAL V in F (C)
    assert.equal(slashBassPc(cMaj, 7, 1, 0, 0), 11);  // STEP DOWN -1 (B)
    assert.ok(slashBassPc(cMaj, 8, 0, 0, 42) >= 0);   // RANDOM valid pitch class
});

test('pad I applies harmonic substitution live and pad K cycles slash bass with no hanging notes', async () => {
    const bloom = await loadBloom({ key: 0, settings: { mode: 0, bass: true, chordCh: 2, bassCh: 1, sound: 0, smooth: false } });
    const { b } = bloom;

    // Hold C major, tap pad I (SUB, default V/X -> G7)
    bloom.pad(0, 0, true, 100);
    await bloom.run(40);
    bloom.pad(1, 7, true, 100); bloom.pad(1, 7, false);
    await bloom.run(1500);
    assert.match(bloom.text(), /G7/);

    // Tap pad I again to toggle off -> back to C
    bloom.pad(1, 7, true, 100); bloom.pad(1, 7, false);
    await bloom.run(40);
    assert.match(bloom.text(), /\| C \|/);

    // Tap pad K (SLASH, default CYCLE) -> C/E, tap again -> C/G
    bloom.pad(0, 7, true, 100); bloom.pad(0, 7, false);
    await bloom.run(40);
    assert.match(bloom.text(), /C\/E/);
    bloom.pad(0, 7, true, 100); bloom.pad(0, 7, false);
    await bloom.run(40);
    assert.match(bloom.text(), /C\/G/);

    bloom.pad(0, 0, false);
    await bloom.run(60);
    assert.deepEqual(bloom.hanging(), []);

    // Verify Copy + Knob 4 & 5 change SUB MODE and SLASH BASS
    await copyTurn(bloom, 4, 3);
    assert.ok(b.spoken.some(s => /SUB MODE, TRITONE SUB/.test(s)), b.spoken.slice(-2).join(' / '));
    await copyTurn(bloom, 5, 4);
    assert.ok(b.spoken.some(s => /SLASH BASS, 3RD/.test(s)), b.spoken.slice(-2).join(' / '));
});
