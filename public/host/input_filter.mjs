export const setLED = (note, color) => {
  globalThis.__bloomHost?.setLED(note, color);
};

export const setButtonLED = (cc, color) => {
  globalThis.__bloomHost?.setButtonLED(cc, color);
};

export const decodeDelta = v => (v === 0 ? 0 : v < 64 ? v : v - 128);

export const isNoiseMessage = () => false;

export const invalidateLedCache = () => {
  globalThis.__bloomHost?.invalidateLedCache();
};
