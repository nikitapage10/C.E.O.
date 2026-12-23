export function squares(path: Array<[number, number]>): { z: number; ids: string[] } | null;
export function delay(path: Array<[number, number]>, z: number, bufs: Array<[string, ArrayBuffer]>): { times: number; known: number };
/** How many times longer the way takes now than when empty, or null when that can't be told. */
export function slowed(path: Array<[number, number]>): Promise<number | null>;
