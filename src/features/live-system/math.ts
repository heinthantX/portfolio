export const TAU = Math.PI * 2;
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Share of the way to go this frame for an ease of `rate` per second, same feel at any frame rate. */
export const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

export interface Vec {
  x: number;
  y: number;
  z: number;
}
