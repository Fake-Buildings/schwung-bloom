import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_SAMPLE = 118;

test('Shift + Back calls host_exit_module on press and Back alone does not', async () => {
    const bloom = await loadBloom();
    let exits = 0;
    globalThis.host_exit_module = () => { exits++; };
    try {
        bloom.button(CC.BACK, true);
        bloom.button(CC.BACK, false);
        assert.equal(exits, 0, 'Back alone does not exit');
        bloom.button(CC_SAMPLE, true);
        bloom.button(CC_SAMPLE, false);
        assert.equal(exits, 0, 'Sample no longer exits');
        bloom.button(CC.SHIFT, true);
        bloom.button(CC.BACK, false);
        assert.equal(exits, 0, 'release does not exit');
        bloom.button(CC.BACK, true);
        assert.equal(exits, 1, 'Shift + Back exits via host_exit_module');
        bloom.button(CC.SHIFT, false);
    } finally {
        delete globalThis.host_exit_module;
    }
});

test('Shift + Back falls back to host_return_to_menu when host_exit_module is absent', async () => {
    const bloom = await loadBloom();
    let returns = 0;
    delete globalThis.host_exit_module;
    globalThis.host_return_to_menu = () => { returns++; };
    try {
        bloom.button(CC.SHIFT, true);
        bloom.button(CC.BACK, true);
        bloom.button(CC.BACK, false);
        bloom.button(CC.SHIFT, false);
        assert.equal(returns, 1, 'falls back to host_return_to_menu');
    } finally {
        delete globalThis.host_return_to_menu;
    }
});

test('Shift + Back shows a toast when no exit host API exists', async () => {
    const bloom = await loadBloom();
    delete globalThis.host_exit_module;
    delete globalThis.host_return_to_menu;
    bloom.button(CC.SHIFT, true);
    bloom.button(CC.BACK, true);
    bloom.button(CC.BACK, false);
    bloom.button(CC.SHIFT, false);
    await bloom.run(50);
    assert.ok(bloom.b.screen.some(s => s.includes('UNSUPPORTED')), 'shows fallback message');
});

test('Shift + Back does not exit while bouncing a recording', async () => {
    const bloom = await loadBloom();
    let exits = 0;
    globalThis.host_exit_module = () => { exits++; };
    try {
        bloom.pad(0, 0); await bloom.run(30); bloom.pad(0, 0, false);
        bloom.button(CC.SHIFT, true);
        bloom.step(0); bloom.step(0, false);
        bloom.button(CC.REC, true);
        bloom.button(CC.REC, false);
        await bloom.run(50);
        bloom.button(CC.BACK, true);
        bloom.button(CC.BACK, false);
        bloom.button(CC.SHIFT, false);
        assert.equal(exits, 0, 'does not exit during bounce');
    } finally {
        delete globalThis.host_exit_module;
    }
});
