/**
 * Code 128, set C (#1353): the barcode the parcel mail carries, drawn from its digits, so the kiosk can scan it off the
 * phone without the mail's picture. Two digits a symbol; eight digits come to 79 modules, as in the mail.
 */

/** Each symbol's bars and spaces, widths in modules, 0 to 105 (105 starts set C); the stop is its own. */
const W = "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232".split(" ");
const START_C = 105;
const STOP = "2331112";

/** The barcode as runs, a bar first and then a space in turn, in modules. Empty for anything but an even run of digits. */
export function code128c(digits: string): number[] {
  if (!/^(?:\d\d)+$/.test(digits)) return [];
  const v = [START_C, ...digits.match(/\d\d/g)!.map(Number)];
  v.push(v.reduce((s, x, i) => s + x * (i || 1), 0) % 103);
  return [...v.map((n) => W[n]!), STOP].join("").split("").map(Number);
}

/** The dark bars as [start, width], and the whole width, in modules (no quiet zone). */
export function barsOf(digits: string): { bars: [number, number][]; width: number } {
  let x = 0;
  const bars: [number, number][] = [];
  code128c(digits).forEach((w, i) => {
    if (i % 2 === 0) bars.push([x, w]);
    x += w;
  });
  return { bars, width: x };
}

/** Eight digits read in two halves: "1020 3040". */
export const spaced = (code: string): string => code.replace(/(\d{4})(?=\d)/g, "$1 ");
