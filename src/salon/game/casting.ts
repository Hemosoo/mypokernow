/** Who plays whom. The same name gets the same person every night, and nobody at the table shares a face while there are faces left. */
export function castFor(name: string, faces: number, taken: ReadonlySet<number>): number {
  let hash = 2166136261;
  for (const letter of name.trim().toLowerCase()) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619) >>> 0;
  const first = hash % faces;
  for (let step = 0; step < faces; step++) { const face = (first + step) % faces; if (!taken.has(face)) return face; }
  return first;
}
