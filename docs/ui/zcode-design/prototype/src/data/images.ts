// Generated demo product photography. See DESIGN.md for provenance and limits.
export type PhotoTile = { column: number; row: number };
const products: Record<string, number> = {
  vestido: 0, sapatilha: 1, camisola: 2, livro: 3, fone: 4,
  camisa: 5, jeans: 6, lenco: 7, cacheador: 7, tshirt: 8,
};
export function photoTile(id: string): PhotoTile | null {
  const index = products[id.split("-")[0] ?? ""];
  return index === undefined ? null : { column: index % 3, row: Math.floor(index / 3) };
}
