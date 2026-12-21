import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBloom, CC } from './harness.mjs';

const CC_SAMPLE = 118;

test('Sample button calls host_exit_module on press and ignores release', async () => {
    const bloom = await loadBloom();
    let exits = 0;
    globalThis.host_exit_module = () => { exits++; };
    try {
        bloom.button(CC_SAMPLE, false);
        assert.equal(exits, 0, 'release does not exit');
        bloom.button(CC_SAMPLE, true);
        assert.equal(exits, 1, 'press exits via host_exit_module');
    } finally {
        delete globalThis.host_exit_module;
    }
});

test('Sample button falls back to host_return_to_menu when host_exit_module is absent', async () => {
    const bloom = await loadBloom();
    let returns = 0;
    delete globalThis.host_exit_module;
    globalThis.host_return_to_menu = () => { returns++; };
    try {
        bloom.button(CC_SAMPLE, true);
        assert.equal(returns, 1, 'falls back to host_return_to_menu');
    } finally {
        delete globalThis.host_return_to_menu;
    }
});

test('Sample button shows a toast when no exit host API exists', async () => {
    const bloom = await loadBloom();
    delete globalThis.host_exit_module;
    delete globalThis.host_return_to_menu;
    bloom.button(CC_SAMPLE, true);
    await bloom.run(50);
    assert.ok(bloom.b.screen.some(s => s.includes('UNSUPPORTED')), 'shows fallback message');
});

test('Sample button does not exit while bouncing a recording', async () => {
    const bloom = await loadBloom();
    let exits = 0;
    globalThis.host_exit_module = () => { exits++; };
    try {
        bloom.button(CC.CAPTURE, true);
        bloom.button(CC.CAPTURE, false);
        bloom.button(CC.SHIFT, true);
        bloom.button(CC.REC, true);
        bloom.button(CC.REC, false);
        bloom.button(CC.SHIFT, false);
        await bloom.run(50);
        bloom.button(CC_SAMPLE, true);
        assert.equal(exits, 0, 'does not exit during bounce');
    } finally {
        delete globalThis.host_exit_module;
    }
});
