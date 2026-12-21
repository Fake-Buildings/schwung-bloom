import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom } from './harness.mjs';

const sounding = b => {
    const on = new Map();
    for (const m of b.midi) on.set(m.note, m.on);
    return [...on].filter(([, v]) => v).map(([n]) => n % 12).sort((x, y) => x - y);
};

test('all 8 row 2 modifiers transform chords accurately in C major', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;
    const tap = async (r, c) => { bloom.pad(r, c); bloom.pad(r, c, false); await bloom.run(35); };

    // Hold C major
    bloom.pad(0, 0); await bloom.run(35);
    assert.deepEqual(sounding(b), [0, 4, 7]);

    // Col 0: transpose down 1 semitone -> B
    await tap(2, 0);
    assert.deepEqual(sounding(b), [3, 6, 11]);
    assert.match(bloom.text(), /B/);

    // Col 1: transpose up 1 semitone (replaces col 0) -> C#
    await tap(2, 1);
    assert.deepEqual(sounding(b), [1, 5, 8]);
    assert.match(bloom.text(), /C#/);
    await tap(2, 1); // untoggle -> back to C
    assert.deepEqual(sounding(b), [0, 4, 7]);

    // Col 2: b9 -> C(b9) [C, Db, E, G]
    await tap(2, 2);
    assert.deepEqual(sounding(b), [0, 1, 4, 7]);
    assert.match(bloom.text(), /C\(b9\)/);

    // Col 3: #9 (replaces b9) -> C(#9) [C, Eb, E, G]
    await tap(2, 3);
    assert.deepEqual(sounding(b), [0, 3, 4, 7]);
    assert.match(bloom.text(), /C\(#9\)/);
    await tap(2, 3); // untoggle -> back to C

    // Col 4: ADD11 -> C(add11) [C, E, F, G]
    await tap(2, 4);
    assert.deepEqual(sounding(b), [0, 4, 5, 7]);
    assert.match(bloom.text(), /C\(add11\)/);

    // Col 5: #11 (replaces ADD11) -> C(#11) [C, E, F#, G]
    await tap(2, 5);
    assert.deepEqual(sounding(b), [0, 4, 6, 7]);
    assert.match(bloom.text(), /C\(#11\)/);
    await tap(2, 5);

    // Col 6: ADD13 -> C(add13) [C, E, G, A]
    await tap(2, 6);
    assert.deepEqual(sounding(b), [0, 4, 7, 9]);
    assert.match(bloom.text(), /C\(add13\)/);

    // Col 7: b13 (replaces ADD13) -> C(b13) [C, E, G, Ab]
    await tap(2, 7);
    assert.deepEqual(sounding(b), [0, 4, 7, 8]);
    assert.match(bloom.text(), /C\(b13\)/);

    bloom.pad(0, 0, false); await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});

test('row 2 tensions combine across groups and with top row colours', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;
    const tap = async (r, c) => { bloom.pad(r, c); bloom.pad(r, c, false); await bloom.run(35); };

    bloom.pad(0, 0); await bloom.run(35);
    // 7 + b9 + b13 -> C7(b9,b13) [C, Db, E, G, Ab, Bb]
    await tap(3, 4); // 7
    await tap(2, 2); // b9
    await tap(2, 7); // b13
    assert.deepEqual(sounding(b), [0, 1, 4, 7, 8, 10]);
    assert.match(bloom.text(), /C7\(b9,b13\)/);

    // Top row Add9 replaces b9
    await tap(3, 7); // Add9
    assert.deepEqual(sounding(b), [0, 2, 4, 7, 8, 10]);
    assert.match(bloom.text(), /C9b13/);

    // Clear b13 & 7, add Maj7 + #11 -> Cmaj9#11 (with Add9)
    await tap(2, 7); // remove b13
    await tap(3, 5); // Maj7 (replaces 7)
    await tap(2, 5); // #11
    assert.deepEqual(sounding(b), [0, 2, 4, 6, 7, 11]);
    assert.match(bloom.text(), /Cmaj9#11/);

    // Combine with -1 transpose -> Bmaj9#11
    await tap(2, 0);
    assert.match(bloom.text(), /Bmaj9#11/);

    bloom.pad(0, 0, false); await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});

test('holding row 2 and top row modifiers before pressing a chord combines them', async () => {
    const bloom = await loadBloom({ key: 0, scale: 'Major', settings: { mode: 0, bass: false, sound: 0 } });
    const { b } = bloom;

    // Hold +1 (row 2 col 1), #11 (row 2 col 5), and Maj7 (row 3 col 5), then press C -> C#maj7#11
    bloom.pad(2, 1);
    bloom.pad(2, 5);
    bloom.pad(3, 5);
    await bloom.run(20);
    bloom.pad(0, 0);
    await bloom.run(40);
    assert.deepEqual(sounding(b), [0, 1, 5, 7, 8]);
    assert.match(bloom.text(), /C#maj7#11/);

    bloom.pad(2, 1, false);
    await bloom.run(40);
    assert.match(bloom.text(), /Cmaj7#11/);

    bloom.pad(2, 5, false);
    await bloom.run(40);
    assert.match(bloom.text(), /Cmaj7/);

    bloom.pad(3, 5, false);
    await bloom.run(40);
    assert.deepEqual(sounding(b), [0, 4, 7]);

    bloom.pad(0, 0, false);
    await bloom.run(120);
    assert.deepEqual(bloom.hanging(), []);
});
