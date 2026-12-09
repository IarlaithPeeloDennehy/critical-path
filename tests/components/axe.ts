import axe from 'axe-core';

/** jsdom has no layout or canvas, so colour contrast cannot be computed here; every other rule runs. */
export const runAxe = (container: HTMLElement) =>
  axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
