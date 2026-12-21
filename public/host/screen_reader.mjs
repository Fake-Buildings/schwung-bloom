export const announce = text => {
  globalThis.__bloomHost?.announce(text);
};
