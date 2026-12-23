import type { PlantId } from "../../../api/_haven/plantShape.ts";

/**
 * The noble houses' arms (#1352), as plain paths in a 200 by 270 box: the page draws them as SVG and the portrait's
 * banners as a canvas (plantStage.ts), from the same list. `line` strokes a path instead of filling it.
 */
export interface Stroke {
  d: string;
  fill: string;
  line?: number;
}
export type House = Exclude<PlantId, "humidifier">;
export const isHouse = (id: PlantId | null): id is House => id !== null && id !== "humidifier";

export const SHIELD = "M18 58H182V150C182 208 132 244 100 260C68 244 18 208 18 150Z";
const GOLD = "#e9bf6c", PALE = "#fff1cf";
const crown = (cap: string): Stroke[] => [
  { d: "M58 46L48 14L76 30L100 4L124 30L152 14L142 46Z", fill: cap },
  { d: "M58 46L48 14L76 30L100 4L124 30L152 14L142 46Z", fill: GOLD, line: 4 },
  { d: "M56 40H144V51H56Z", fill: GOLD },
  ...[[48, 13], [100, 5], [152, 13]].map(([x, y]) => ({ d: `M${x! - 5} ${y}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0`, fill: PALE })),
];
const arms = (field: string, cap: string, charge: Stroke[]): Stroke[] => [
  ...crown(cap),
  { d: SHIELD, fill: field },
  ...charge,
  { d: SHIELD, fill: GOLD, line: 7 },
  { d: "M30 70H170V150C170 200 128 231 100 246C72 231 30 200 30 150Z", fill: GOLD, line: 1.5 },
];
const HEART = "M100 214C76 196 54 170 56 140C58 116 84 110 100 130C116 110 142 116 144 140C146 170 124 196 100 214Z";

/** Each house's colours: `cloth` for its curtain and banners, `trim` for its jewels, `bloom` for the flower on its roots. */
export const HOUSE_LOOK: Record<House, { cloth: string; trim: string; bloom: string; arms: Stroke[] }> = {
  // A marbled heart leaf under a crescent moon.
  pothos: {
    cloth: "#4a2352",
    trim: "#efe6ff",
    bloom: "#d9a8ef",
    arms: arms("#4a2352", "#8b5a96", [
      { d: "M100 78a18 18 0 1 0 16 27a15 15 0 1 1 -16 -27Z", fill: PALE },
      { d: HEART, fill: "#5f9a4c" },
      { d: "M98 134C88 124 68 126 66 142C76 138 88 142 98 152ZM98 166C88 156 74 156 66 162C72 176 84 190 98 200ZM102 146C110 134 128 126 134 138C126 142 112 150 102 162ZM102 176C112 164 126 160 134 162C128 176 114 192 102 202Z", fill: "#eaf0c0" },
      { d: "M100 130V222", fill: GOLD, line: 3 },
    ]),
  },
  // Golden stripes on green, and a sword before the heart leaf.
  philodendron: {
    cloth: "#133f2a",
    trim: "#c3d849",
    bloom: "#f2d44e",
    arms: arms("#133f2a", "#2f7a45", [
      { d: "M46 62H60V214L46 200ZM140 62H154V200L140 214Z", fill: "#cfae3d" },
      { d: HEART, fill: "#3f8a4a" },
      { d: "M100 238L92 224V108H108V224Z", fill: "#eef3f6" },
      { d: "M100 108V232", fill: "#9fb0ba", line: 2 },
      { d: "M72 100H128V109H72ZM96 80H104V101H96Z", fill: GOLD },
      { d: "M92 76a8 8 0 1 0 16 0a8 8 0 1 0 -16 0", fill: GOLD },
    ]),
  },
  // The fiddle he has never played.
  fig: {
    cloth: "#6b1420",
    trim: "#a80c26",
    bloom: "#e8506a",
    arms: arms("#6b1420", "#a3283a", [
      { d: "M100 134C84 134 74 144 76 156C77 163 84 166 84 172C84 178 70 184 70 202C70 220 84 230 100 230C116 230 130 220 130 202C130 184 116 178 116 172C116 166 123 163 124 156C126 144 116 134 100 134Z", fill: GOLD },
      { d: "M95 84H105V200H95Z", fill: "#3a1410" },
      { d: "M100 92V212M88 176C84 184 90 190 86 198M112 176C116 184 110 190 114 198", fill: "#3a1410", line: 3 },
      { d: "M91 74C91 66 109 66 109 74V88H91ZM82 76H91V82H82ZM109 76H118V82H109Z", fill: GOLD },
      { d: "M90 208H110V214H90Z", fill: "#3a1410" },
      { d: "M42 206L160 96", fill: PALE, line: 3.5 },
    ]),
  },
  // A dragon's eye over three blades and a fire.
  snake: {
    cloth: "#17181d",
    trim: "#d42a08",
    bloom: "#ff7a36",
    arms: arms("#17181d", "#7a2413", [
      { d: "M40 112C62 80 138 80 160 112C138 144 62 144 40 112Z", fill: "#ff8a2e" },
      { d: "M62 112a38 27 0 1 0 76 0a38 27 0 1 0 -76 0", fill: "#ffc24a" },
      { d: "M100 86C109 100 109 124 100 138C91 124 91 100 100 86Z", fill: "#17181d" },
      { d: "M38 104C64 68 136 68 162 104", fill: GOLD, line: 5 },
      { d: "M100 150L112 214L100 240L88 214ZM68 162L86 212L82 226L62 202ZM132 162L138 202L118 226L114 212Z", fill: "#7fa060" },
      { d: "M100 162V228M70 172L80 216M130 172L120 216", fill: "#d8df8a", line: 2.5 },
    ]),
  },
  // A cut emerald over her private well.
  zz: {
    cloth: "#0b4635",
    trim: "#12b86a",
    bloom: "#d8fff0",
    arms: arms("#0b4635", "#17805c", [
      { d: "M78 82H122L144 104V142L122 164H78L56 142V104Z", fill: "#23c47d" },
      { d: "M78 82L88 102H112L122 82ZM56 104L88 102V144L56 142Z", fill: "#8bf5c4" },
      { d: "M78 164L88 144H112L122 164Z", fill: "#0f7a4e" },
      { d: "M78 82H122L144 104V142L122 164H78L56 142V104ZM88 102H112V144H88ZM78 82L88 102M122 82L112 102M144 104L112 102M144 142L112 144M122 164L112 144M78 164L88 144M56 142L88 144M56 104L88 102", fill: PALE, line: 2 },
      { d: "M44 188Q58 178 72 188T100 188T128 188T156 188M58 206Q72 196 86 206T114 206T142 206M76 224Q88 215 100 224T124 224", fill: "#9fe3ff", line: 5 },
    ]),
  },
};

/** The arms on a canvas, `h` tall, centred on x with their top at y. */
export function drawArms(x: CanvasRenderingContext2D, id: House, cx: number, y: number, h: number) {
  const k = h / 270;
  x.save();
  x.translate(cx - 100 * k, y);
  x.scale(k, k);
  x.lineJoin = x.lineCap = "round";
  for (const s of HOUSE_LOOK[id].arms) {
    const p = new Path2D(s.d);
    if (s.line) {
      x.strokeStyle = s.fill;
      x.lineWidth = s.line;
      x.stroke(p);
    } else {
      x.fillStyle = s.fill;
      x.fill(p);
    }
  }
  x.restore();
}
