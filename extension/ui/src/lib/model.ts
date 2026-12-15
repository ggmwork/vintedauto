/* Pure data transformations for the extension.
   No React, no DOM — kept independent of the browser services. */

export type PhotoRef = { id: string; name: string };

export type Listing = { title: string; description: string };

export type Product = {
  id: string;
  pageId: string | null;
  draftId?: string;
  version?: string | null;
  uiDirty?: boolean;
  name: string;
  state: string;
  categoryId: string | null;
  quantity: number | null;
  price: number | null;
  notes: string;
  photos: PhotoRef[];
  listing: Listing;
  revision: number;
  saved: {
    revision: number;
    listing: Listing;
    photos: PhotoRef[];
    fields: { name: string; categoryId: string | null; quantity: number | null; price: number | null; notes: string };
  } | null;
  pending: { destination: string | null; stage: string } | null;
};

export type Category = { id: string; name: string };

/* ---------- value parsing (pt-PT conventions) ---------- */

/** Parses a price like "€12,50" / "12.5" / "" into euros. Empty means "no price". */
export function parsePrice(input: string): number | null {
  const cleaned = input.replace(/[€\s]/g, "").replace(",", ".");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned) || !Number.isFinite(value) || !Number.isSafeInteger(Math.round(value * 100))) {
    throw new Error("Enter a non-negative price with up to two decimal places, or leave it empty.");
  }
  return Math.round(value * 100) / 100;
}

/** Parses a quantity. Empty means "not set". */
export function parseQuantity(input: string): number | null {
  if (input.trim() === "") return null;
  const value = Number(input);
  if (!/^\d+$/.test(input.trim()) || !Number.isSafeInteger(value) || value < 1) {
    throw new Error("Enter a positive whole quantity, or leave it empty.");
  }
  return value;
}

export function formatPrice(price: number | null): string {
  if (price === null) return "—";
  return new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(price);
}

/* ---------- inventory filtering ---------- */

export type InventoryFilter = { query: string; state: string; categoryId: string };

/** Search, status and category compose with AND; empty filter values match everything. */
export function filterInventory(items: Product[], filter: InventoryFilter, categories: Category[] = []): Product[] {
  const query = filter.query.trim().toLocaleLowerCase();
  return items.filter((item) => {
    const matchesQuery =
      query === "" ||
      `${item.name} ${categories.find((category) => category.id === item.categoryId)?.name ?? item.categoryId ?? ""}`.toLocaleLowerCase().includes(query);
    const matchesState = filter.state === "" || item.state === filter.state;
    const matchesCategory = filter.categoryId === "" || item.categoryId === filter.categoryId;
    return matchesQuery && matchesState && matchesCategory;
  });
}

export function activeFilterCount(filter: InventoryFilter): number {
  return [filter.query.trim() !== "", filter.state !== "", filter.categoryId !== ""]
    .filter(Boolean).length;
}

/* ---------- photo ordering ---------- */

/** Swaps the photo at `index` with its neighbour. Out-of-range shifts return the original order. */
export function movePhoto(photos: PhotoRef[], index: number, shift: -1 | 1): PhotoRef[] {
  const target = index + shift;
  if (index < 0 || index >= photos.length || target < 0 || target >= photos.length) {
    return photos;
  }
  const next = [...photos];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** The first photo is the card/panel main photo. */
export function setMainPhoto(photos: PhotoRef[], index: number): PhotoRef[] {
  if (index <= 0 || index >= photos.length) return photos;
  const next = [...photos];
  const [picked] = next.splice(index, 1);
  return [picked!, ...next];
}

/* ---------- save model (mirrors studio-store.js contracts) ---------- */

/** Local changes exist when the working revision is newer than the saved revision. */
export function isDirty(product: Product): boolean {
  return product.saved === null || product.saved.revision !== product.revision;
}

/** Fill is available only for a saved revision with no pending save (service-worker.js rule). */
export function fillReadiness(product: Product, hasVintedTab: boolean): string[] {
  const issues: string[] = [];
  if (!hasVintedTab) issues.push("Choose a Vinted new-listing tab.");
  if (!product.pageId) issues.push("Save this item to Notion first.");
  if (product.uiDirty) issues.push("There are unsaved edits in the workspace.");
  if (product.pending) {
    issues.push("A previous save is pending confirmation in Notion. Check the saved listing first.");
  } else if (product.photos.length === 0) {
    issues.push("This item has no prepared photos to upload.");
  } else if (!product.saved || isDirty(product)) {
    issues.push("Save this reviewed revision to Notion before filling.");
  }
  if (!product.listing.title.trim() || !product.listing.description.trim()) issues.push("Complete and save the listing text.");
  return issues;
}

/* ---------- destination ownership (the carry-over fix) ---------- */

/**
 * The save destination always belongs to the currently selected product.
 * Switching products must re-derive it from that product's own Notion link,
 * never from whatever the previous product had chosen. This encodes the rule
 * that fixes the studio-inbox.js destination carry-over bug.
 */
export type Destination = { mode: "new" } | { mode: "existing"; pageId: string };

export function destinationFor(product: Product): Destination {
  return product.pageId ? { mode: "existing", pageId: product.pageId } : { mode: "new" };
}

/** Listing save (title/description/photos) requires prepared photos, as in studio-store.js. */
export function listingSaveRequirements(product: Product): string[] {
  const missing: string[] = [];
  if (!product.photos.length) missing.push("prepared photos");
  if (!product.listing.title.trim()) missing.push("a Vinted title");
  if (!product.listing.description.trim()) missing.push("a description");
  return missing;
}

/* ---------- editing ---------- */

function contentChanged(a: Product, patch: Partial<Product>): boolean {
  const comparable = (p: Product) =>
    JSON.stringify([p.name, p.categoryId, p.quantity, p.price, p.notes, p.listing, p.photos]);
  return comparable({ ...a, ...patch }) !== comparable(a);
}

/** Applies quick-edit fields; bumps the revision only when content actually changes. */
export function editProduct(product: Product, patch: Partial<Product>): Product {
  if (!contentChanged(product, patch)) return product;
  return { ...product, ...patch, revision: product.revision + 1 };
}

export function formatQuantity(quantity: number | null): string {
  return quantity === null ? "—" : new Intl.NumberFormat("pt-PT").format(quantity);
}
