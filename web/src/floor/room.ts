// Finds room for a label, so words on the picture never cover each other.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const touches = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** The nearest free place straight above or below, or null if there is none. */
export function findRoom(wanted: Box, taken: Box[], pictureHeight: number): Box | null {
  for (let moved = 0; moved <= wanted.height * 4; moved += 4) {
    for (const top of [wanted.top + moved, wanted.top - moved]) {
      const box = { ...wanted, top };
      const inside = top >= 2 && top + box.height <= pictureHeight - 2;
      if (inside && !taken.some((other) => touches(box, other))) return box;
    }
  }
  return null;
}
