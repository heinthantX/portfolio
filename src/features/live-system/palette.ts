export type Rgb = readonly [number, number, number];

/** Point colours, 0..1. Dark ones are added up as light, light-theme ones are painted as ink. */
export interface Palette {
  ui: Rgb;
  api: Rgb;
  pod: Rgb;
  db: Rgb;
  amber: Rgb;
  ok: Rgb;
  bad: Rgb;
  name: Rgb;
}

export const DARK: Palette = {
  ui: [0.98, 0.76, 0.44],
  api: [0.94, 0.9, 0.82],
  pod: [0.42, 0.84, 0.78],
  db: [0.4, 0.58, 1],
  amber: [1, 0.7, 0.26],
  ok: [0.4, 0.92, 0.66],
  bad: [1, 0.33, 0.32],
  name: [0.92, 0.93, 0.96],
};

export const LIGHT: Palette = {
  ui: [0.64, 0.36, 0.02],
  api: [0.2, 0.22, 0.28],
  pod: [0.02, 0.42, 0.4],
  db: [0.12, 0.27, 0.7],
  amber: [0.74, 0.4, 0],
  ok: [0.03, 0.46, 0.26],
  bad: [0.78, 0.1, 0.12],
  name: [0.09, 0.11, 0.15],
};
