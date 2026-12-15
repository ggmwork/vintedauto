import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parsePrice, parseQuantity, filterInventory, activeFilterCount, movePhoto, setMainPhoto, destinationFor, fillReadiness, editProduct } from "../src/lib/model.ts";

const product = {
  id: "local-one", pageId: null, name: "Blue shirt", state: "Preparar", categoryId: "clothing-id",
  quantity: 1, price: 12, notes: "", photos: [{ id: "front", name: "front.jpg" }, { id: "back", name: "back.jpg" }],
  listing: { title: "Blue shirt", description: "Fictional listing" }, revision: 1, saved: null, pending: null,
};
assert.equal(parsePrice("€ 12,50"), 12.5);
assert.equal(parsePrice("0"), 0);
assert.equal(parsePrice(""), null);
for (const invalid of ["-1", "1e3", "0x10", "NaN", "1.234", "Infinity"]) assert.throws(() => parsePrice(invalid));
assert.equal(parseQuantity("2"), 2);
assert.equal(parseQuantity(""), null);
for (const invalid of ["0", "-1", "1.5", "2e2", "Infinity"]) assert.throws(() => parseQuantity(invalid));
const categories = [{ id: "clothing-id", name: "Clothing" }];
assert.equal(filterInventory([product], { query: "clothing", state: "Preparar", categoryId: "clothing-id" }, categories).length, 1);
assert.equal(filterInventory([product], { query: "shirt", state: "Publicado", categoryId: "" }, categories).length, 0);
assert.equal(activeFilterCount({ query: " ", state: "Preparar", categoryId: "" }), 1);
assert.deepEqual(movePhoto(product.photos, 0, -1), product.photos);
assert.deepEqual(movePhoto(product.photos, 0, 1).map((photo) => photo.id), ["back", "front"]);
assert.deepEqual(setMainPhoto(product.photos, 1).map((photo) => photo.id), ["back", "front"]);
assert.equal(product.photos[0]?.id, "front");
assert.deepEqual(destinationFor(product), { mode: "new" });
assert.deepEqual(destinationFor({ ...product, pageId: "page-a" }), { mode: "existing", pageId: "page-a" });
assert.deepEqual(destinationFor(product), { mode: "new" });
assert.ok(fillReadiness(product, true).length > 0);
assert.equal(editProduct(product, { name: product.name }).revision, 1);
assert.equal(editProduct(product, { name: "Changed" }).revision, 2);
console.log("PASS value validation, composed category search, photo order, per-item destination and fill guards");

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
function color(name) {
  const match = css.match(new RegExp("--color-" + name + ": (#[0-9a-f]{6});"));
  assert.ok(match, "Missing color token " + name);
  return match[1];
}
function luminance(hex) {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
function contrast(first, second) {
  const values = [luminance(first), luminance(second)];
  return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
}
for (const tone of ["success", "warning", "destructive"]) {
  const ratio = contrast(color(tone), color(tone + "-soft"));
  assert.ok(ratio >= 4.5, tone + " text contrast is below 4.5:1");
  console.log("PASS " + tone + " text contrast " + ratio.toFixed(2) + ":1");
}
assert.ok(contrast(color("input"), "#f5f4f0") >= 3, "Input boundary contrast is below 3:1");
