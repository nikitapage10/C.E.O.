/** The three travellers on the island's table (#1367), apart from their shapes so the page can name them before 3D loads. */
export type Traveller = "staff" | "bow" | "blade";

/** Where they stand when nobody has moved them: along the table, up it (0 to 1), and which way they face. */
export const STAND: readonly { kind: Traveller; u: number; v: number; face: number }[] = [
  { kind: "blade", u: 0.27, v: 0.36, face: -0.5 },
  { kind: "bow", u: 0.37, v: 0.6, face: -1.1 },
  { kind: "staff", u: 0.6, v: 0.7, face: 0.7 },
];
