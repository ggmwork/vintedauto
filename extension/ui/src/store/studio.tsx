import type * as React from "react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { type Product, type PhotoRef, type Destination, destinationFor, movePhoto, setMainPhoto, parsePrice, parseQuantity } from "../lib/model";
import { type CoreDraft, type Inventory, type InventoryItem, type Metadata, type MetadataOperation, type Connection, type Root, message } from "../services";

export type EditorDraft = {
  productId: string; name: string; categoryId: string; quantity: string; price: string;
  notes: string; title: string; description: string; photos: PhotoRef[];
  destination: Destination; acknowledged: boolean; updateFields: boolean;
  /** Fields the user typed, each with the Notion text they saw at that moment. This is the only
      record of a product edit. In a form that is not linked yet, `null` means the value the chosen
      product had when it was chosen. Forms stored by older versions have no `typed`. */
  typed?: SeenValues;
  /** Values from an older version that may not have been typed. Shown, but sent only with the box ticked. */
  unsure?: SeenValues;
  /** Notion's version of the page when typing started. */
  seenVersion?: string | null;
};
type SeenValues = Partial<Record<ProductField, string | null>>;
const productFields = ["name", "categoryId", "quantity", "price", "notes"] as const;
type ProductField = (typeof productFields)[number];
type EditRecord = { id: string; form: EditorDraft | null; expected: Metadata | null; baseRevision?: number; targetPageId?: string | null;
  /** The working item whose first-link edits are already part of this product edit. */
  includes?: string;
  /** The form's values are saved in the working copy. Only its choices still matter. */
  workingCopy?: boolean;
  /** On an empty record: the form that a page saved or discarded. */
  cleared?: EditorDraft | null };
type View = "workspace" | "photos" | "settings";
type SaveState = "idle" | "saving" | "saved" | "failed" | "pending" | "stale";
type State = {
  products: Product[]; selectedId: string | null; draft: EditorDraft | null;
  view: View; editorOpen: boolean; loadState: "loading" | "ready" | "error";
  filters: { query: string; state: string; categoryId: string };
  savingId: string | null; saveState: SaveState; saveMessage: string | null;
  inventoryError: string | null; connection: Connection | null; sourceMessage: string;
  selectedRootId: string; selectedFolderId: string; selectedPhotoIds: string[];
  showArchived: boolean; indexing: boolean; vintedTab: string; panelProductId: string;
  tabs: { id: number; title: string; url: string }[];
  fill: { state: "idle" | "filling" | "filled" | "interrupted"; message: string | null };
  fillUnlocked: boolean; tokenSaved: boolean; sourceId: string; intentPageId: string | null;
};
type Action =
  | { type: "select"; id: string | null }
  | { type: "draft:update"; patch: Partial<EditorDraft> }
  | { type: "draft:reorder"; index: number; shift: -1 | 1 }
  | { type: "draft:setMain"; index: number }
  | { type: "nav"; view: View }
  | { type: "revert"; onDiscard?: () => void }
  | { type: "editor:open" | "editor:close" | "load:retry" | "save:recover" | "save:discard" | "conflict:reload" | "conflict:keep" | "panel:fill:reset" }
  | { type: "filters:set"; patch: Partial<State["filters"]> }
  | { type: "filters:clear" }
  | { type: "panel:tab"; tab: string }
  | { type: "panel:product"; id: string };

const initial: State = {
  products: [], selectedId: null, draft: null, view: "workspace", editorOpen: false,
  loadState: "loading", filters: { query: "", state: "", categoryId: "" },
  savingId: null, saveState: "idle", saveMessage: null, inventoryError: null,
  connection: null, sourceMessage: "", selectedRootId: "", selectedFolderId: "",
  selectedPhotoIds: [], showArchived: false, indexing: false, vintedTab: "", panelProductId: "",
  tabs: [], fill: { state: "idle", message: null }, fillUnlocked: true,
  tokenSaved: false, sourceId: "", intentPageId: null,
};

function fieldText(values: Metadata): Record<ProductField, string> {
  return { name: values.name, categoryId: values.categoryId ?? "", quantity: values.quantity === null ? "" : String(values.quantity),
    price: values.price === null ? "" : String(values.price), notes: values.notes };
}
function formFrom(product: Product): EditorDraft {
  return { productId: product.id, ...fieldText(product), title: product.listing.title, description: product.listing.description,
    photos: [...product.photos], destination: destinationFor(product), acknowledged: false, updateFields: false };
}
function metadataFrom(product: Product): Metadata {
  return { name: product.name, categoryId: product.categoryId, quantity: product.quantity, price: product.price, notes: product.notes, version: product.version };
}
function fillState(draft?: CoreDraft): { fill: State["fill"]; fillUnlocked: boolean } {
  const status = draft?.fillAttempt?.status;
  return status && status !== "acknowledged" ? { fillUnlocked: false, fill: {
    state: status === "finished" && draft?.lastFill?.status === "success" ? "filled" : "interrupted",
    message: "A fill was already attempted. Check the Vinted page before allowing another fill.",
  } } : { fillUnlocked: true, fill: initial.fill };
}
function changed(form: EditorDraft, product: Product): boolean {
  return JSON.stringify({ ...form, acknowledged: false, typed: undefined, unsure: undefined, seenVersion: undefined }) !== JSON.stringify(formFrom(product));
}
export function hasDraftChanges(product: Product, form: EditorDraft | null): boolean {
  return Boolean(form && form.productId === product.id && changed(form, product));
}
/** Compares typed text the way a save reads it, so "12,50" equals "12.5". */
function sameField(key: ProductField, left: string, right: string): boolean {
  if (left === right) return true;
  try {
    if (key === "price") return parsePrice(left) === parsePrice(right);
    if (key === "quantity") return parseQuantity(left) === parseQuantity(right);
    return key === "name" && left.trim() === right.trim();
  } catch { return false; }
}
/** Applies typed values to a form and records which product fields they changed. */
function typeIn(form: EditorDraft, patch: Partial<EditorDraft>, product: Product): EditorDraft {
  const typed = { ...form.typed };
  const unsure = { ...form.unsure };
  const next: EditorDraft = { ...form, ...patch, typed, unsure };
  // Another product was chosen, so what was seen on the previous one no longer counts.
  if (patch.destination) for (const key of productFields) for (const fields of [typed, unsure]) if (key in fields) fields[key] = null;
  if (product.pageId && !Object.keys(typed).length) next.seenVersion = product.version;
  for (const key of productFields) {
    if (!(key in patch) || key in typed) continue;
    typed[key] = key in unsure ? unsure[key] : product.pageId ? fieldText(product)[key] : null;
    delete unsure[key];
  }
  return next;
}
function fieldValue(key: ProductField, text: string): string | number | null {
  if (key === "name" || key === "notes") return text;
  if (key === "categoryId" || text.trim() === "") return text || null;
  return Number(text.replace(/[€\s]/g, "").replace(",", "."));
}
/** `values`, with the Notion values the user saw for the fields they typed. */
function seenBy(form: EditorDraft, values: Metadata): Metadata {
  const seen = { ...values };
  for (const key of productFields) {
    const text = form.typed?.[key] ?? form.unsure?.[key];
    if (typeof text === "string") Object.assign(seen, { [key]: fieldValue(key, text) });
  }
  return seen;
}
/** After a confirmed write, the fields of a linked product are no longer edits.
    In a first link, the user has now seen the values that were written. */
function markSent(form: EditorDraft, sent: Partial<Metadata>, linked: boolean, creating: boolean): EditorDraft {
  const typed = { ...form.typed };
  const unsure = { ...form.unsure };
  for (const key of productFields) {
    if (!(key in sent) || !creating && !(key in typed) && !(key in unsure)) continue;
    if (linked) delete typed[key];
    else typed[key] = form[key];
    delete unsure[key];
  }
  return { ...form, typed, unsure, seenVersion: undefined };
}
type FieldEdits = Partial<Record<ProductField, { value: string; seen: string; sure: boolean }>>;
/** The side panel does not read Notion, so it compares each stored edit with the value the user saw. */
function hasUnsent(edits: FieldEdits): boolean {
  return productFields.some((key) => { const edit = edits[key]; return Boolean(edit && (!edit.sure || !sameField(key, edit.value, edit.seen))); });
}
function textChanged(form: EditorDraft, product: Product): boolean {
  return form.title !== product.listing.title || form.description !== product.listing.description ||
    JSON.stringify(form.photos.map(({ id }) => id)) !== JSON.stringify(product.photos.map(({ id }) => id));
}
/** Edits stored for a product that is in Notion. */
function productEdits(record: EditRecord): FieldEdits {
  const { form, expected } = record;
  const edits: FieldEdits = {};
  if (!form) return edits;
  const before = expected && fieldText(expected);
  for (const key of productFields) {
    const seen = form.typed?.[key] ?? form.unsure?.[key] ?? before?.[key];
    if (seen === undefined) continue;
    // An older version stored the product's own values next to the typed ones, so none of them is sure.
    if (form.typed ? key in form.typed || key in (form.unsure ?? {}) : !sameField(key, form[key], seen)) {
      edits[key] = { value: form[key], seen, sure: Boolean(form.typed) && !(key in (form.unsure ?? {})) };
    }
  }
  return edits;
}
function coreText(core: CoreDraft): Record<ProductField, string> {
  return fieldText({ name: core.product, categoryId: core.categoryId, quantity: core.quantity, price: core.price ?? null, notes: core.notes });
}
/** True when the working copy already holds everything in the form. */
function holds(core: CoreDraft, form: EditorDraft): boolean {
  const stored = coreText(core);
  return core.title === form.title && core.description === form.description && productFields.every((key) => sameField(key, form[key], stored[key])) &&
    JSON.stringify(core.photos.map(({ id }) => id)) === JSON.stringify(form.photos.map(({ id }) => id));
}
function folderText(core?: CoreDraft): Record<ProductField, string> {
  return fieldText({ name: core?.folderName.split("/").pop() ?? "", categoryId: null, quantity: null, price: null, notes: "" });
}
/** Reads a form of a working item. An older version did not store which fields were typed. */
function readWorkingForm(record: EditRecord, core?: CoreDraft): EditorDraft {
  const form = record.form!;
  if (form.typed) return form;
  const typed: SeenValues = {};
  const unsure: SeenValues = {};
  const seen = record.expected && fieldText(record.expected);
  const folder = folderText(core);
  // The folder's name on another product shows that the form never held the product's own values.
  const fromFolder = Boolean(seen && sameField("name", form.name, folder.name) && !sameField("name", form.name, seen.name));
  for (const key of productFields) {
    if (seen && sameField(key, form[key], seen[key])) continue;
    if (form.destination.mode === "new") typed[key] = null;
    else if (!sameField(key, form[key], folder[key])) {
      // The working copy can hold a value that was copied from a product earlier.
      const stored = core && coreText(core)[key];
      (stored !== undefined && sameField(key, form[key], stored) ? unsure : typed)[key] = null;
    } else if (!fromFolder) unsure[key] = null;
  }
  return { ...form, typed, unsure };
}
/** Another page made this item a product, while this form held edits that were not part of that save. */
function missedSave(record: EditRecord | undefined, core: CoreDraft | undefined): boolean {
  return Boolean(record?.form && core?.pageId && !holds(core, record.form));
}
/** Another page cleared the stored edit of this page. Returns the part that page did not save or discard. */
function notCleared(record: EditRecord, shown: Product | undefined, core: CoreDraft | undefined, cleared?: EditorDraft | null): EditRecord | null {
  const form: EditorDraft = { ...record.form!, typed: { ...record.form!.typed }, unsure: { ...record.form!.unsure } };
  const before = shown && fieldText(shown);
  const now = core ? coreText(core) : before;
  for (const key of productFields) {
    const handled = Boolean(cleared && sameField(key, form[key], cleared[key]));
    if (handled) { delete form.typed![key]; delete form.unsure![key]; }
    if (now && !(key in form.typed!) && !(key in form.unsure!) && (handled || before && sameField(key, form[key], before[key]))) form[key] = now[key];
  }
  // Text and photos that this page did not change follow the working copy.
  const old = shown && { ...shown.listing, photos: shown.photos };
  const current = core ?? old;
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
  let edited = Object.keys({ ...form.typed, ...form.unsure }).length > 0;
  for (const key of ["title", "description", "photos"] as const) {
    if (current && (old && same(form[key], old[key]) || cleared && same(form[key], cleared[key]))) Object.assign(form, { [key]: current[key] });
    else edited = true;
  }
  if (!shown?.pageId && !core?.pageId && !same(form.destination, cleared?.destination ?? { mode: "new" })) edited = true;
  return edited ? { ...record, form } : null;
}
/** What a finished first link still has to send to the product. */
function linkEdits(record: EditRecord, core: CoreDraft | undefined, product: Product): FieldEdits {
  const form = readWorkingForm(record, core);
  const edits: FieldEdits = {};
  if (form.destination.mode === "new" && missedSave(record, core)) {
    const before = fieldText(record.expected ?? metadataFrom(product));
    for (const key of productFields) if (key in form.typed!) edits[key] = { value: form[key], seen: form.typed![key] ?? before[key], sure: true };
    return edits;
  }
  if (form.destination.mode === "new") {
    // Notion creates a product with every field except the price, which is sent after it.
    if (form.price.trim()) edits.price = { value: form.price, seen: form.typed?.price ?? "", sure: true };
    return edits;
  }
  const chosen = record.targetPageId === product.pageId && record.expected ? fieldText(record.expected) : null;
  const folder = folderText(core);
  for (const key of productFields) {
    const typed = Boolean(form.typed && key in form.typed);
    const unsure = Boolean(form.unsure && key in form.unsure);
    const seen = form.typed?.[key] ?? form.unsure?.[key] ?? chosen?.[key];
    if (typed || unsure || !(chosen && sameField(key, form[key], chosen[key])) && !sameField(key, form[key], folder[key])) {
      edits[key] = { value: form[key], seen: seen ?? fieldText(product)[key], sure: typed && seen !== undefined };
    }
  }
  return edits;
}
function present(item: Metadata & { pageId: string | null; state: string | null }, draft?: CoreDraft): Product {
  const product: Product = {
    ...item, id: item.pageId ?? "draft:" + draft!.id, draftId: draft?.id,
    state: item.state ?? "", revision: draft?.revision ?? 1,
    listing: { title: draft?.title ?? "", description: draft?.description ?? "" },
    photos: draft?.photos ?? [], saved: null,
    pending: draft?.pending ? { destination: draft.pending.pageId ?? null, stage: draft.pending.stage } : null,
  };
  if (draft?.saved) product.saved = { revision: draft.saved.revision, listing: { title: draft.saved.title, description: draft.saved.description }, photos: draft.saved.photos,
    fields: { name: item.name, categoryId: item.categoryId, quantity: item.quantity, price: item.price, notes: item.notes } };
  return product;
}

function useStudioState(mode: "workspace" | "panel") {
  const [state, setState] = useState(initial);
  const ref = useRef(state);
  ref.current = state;
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const records = useRef<CoreDraft[]>([]);
  const edits = useRef<EditRecord[]>([]);
  /** The records that this page wrote last. */
  const written = useRef(new Set<string>());
  const busy = useRef(false);
  const writeQueue = useRef(Promise.resolve());
  const lastMode = useRef<"quick" | "full">("quick");
  const indexRunning = useRef(false);
  const indexAgain = useRef(false);
  const lateSourceMessage = useRef<string | null>(null);

  function editOf(productId: string) { return edits.current.find((entry) => entry.form?.productId === productId); }
  /** The first-link form of a product, while its edits are not part of the product's own record. */
  function linkEditOf(product: Product) {
    if (!product.pageId || !product.draftId || editOf(product.id)?.includes === product.draftId) return undefined;
    return editOf("draft:" + product.draftId);
  }
  function coreOf(product: Product) { return records.current.find((draft) => draft.id === product.draftId); }
  function formFor(product: Product): EditorDraft {
    const own = editOf(product.id);
    if (!product.pageId) {
      if (!own?.form) return formFrom(product);
      const form = readWorkingForm(own, coreOf(product));
      return own.workingCopy ? { ...formFrom(product), destination: form.destination, updateFields: form.updateFields, typed: form.typed, unsure: form.unsure } : form;
    }
    const link = linkEditOf(product);
    if (!own?.form && !link) return formFrom(product);
    const ownEdits = own ? productEdits(own) : {};
    const firstLink = link ? linkEdits(link, coreOf(product), product) : {};
    // The first link is newer than edits made on the product before it. Two old records do not tell, so the product's own wins.
    const all = own?.form && !own.form.typed && !link?.form?.typed ? { ...firstLink, ...ownEdits } : { ...ownEdits, ...firstLink };
    const saved = formFrom(product);
    // Without Notion's values, the product shows the working copy. Being equal to that does not mean sent.
    const listed = inventoryRef.current?.items.some((item) => item.pageId === product.pageId);
    const form: EditorDraft = { ...saved, typed: {}, unsure: {}, seenVersion: link ? undefined : own?.form?.typed ? own.form.seenVersion : own?.expected?.version };
    // A finished first link saved its listing text in the working copy.
    if (own?.form && (!link || !link.form?.typed && !own.form.typed)) {
      Object.assign(form, { title: own.form.title, description: own.form.description, photos: own.form.photos, acknowledged: own.form.acknowledged,
        updateFields: Boolean(own.form.typed && own.form.updateFields) });
    } else if (link?.form && missedSave(link, coreOf(product))) {
      Object.assign(form, { title: link.form.title, description: link.form.description, photos: link.form.photos, acknowledged: link.form.acknowledged });
    }
    for (const key of productFields) {
      const edit = all[key];
      if (!edit || listed && sameField(key, edit.value, saved[key]) || edit.sure && sameField(key, edit.value, edit.seen)) continue;
      form[key] = edit.value;
      (edit.sure ? form.typed! : form.unsure!)[key] = edit.seen;
    }
    return form;
  }
  /** True when the side panel must wait for the workspace. */
  function panelDirty(product: Product): boolean {
    const own = product.pageId ? editOf(product.pageId) : undefined;
    const link = own?.includes && own.includes === product.draftId ? undefined : editOf("draft:" + product.draftId);
    if (own?.form && (textChanged(own.form, product) || hasUnsent(productEdits(own)))) return true;
    if (!link?.form) return false;
    if (!product.pageId) return changed(link.form, product);
    return missedSave(link, coreOf(product)) || hasUnsent(linkEdits(link, coreOf(product), product));
  }
  function baseRevision(product: Product): number {
    const own = editOf(product.id);
    const core = coreOf(product);
    // The page can close after the working copy was saved and before this record was updated.
    if (own?.form && core && holds(core, own.form)) return product.revision;
    const link = linkEditOf(product);
    if (missedSave(link, core)) return link!.baseRevision ?? product.revision;
    return own && !own.workingCopy && !link ? own.baseRevision ?? product.revision : product.revision;
  }
  /** Shows confirmed Notion values until the next read. The page's new version is not known yet. */
  function rememberSaved(pageId: string, values: Partial<InventoryItem>) {
    const known = inventoryRef.current;
    if (!known) return;
    const items = known.items.some((item) => item.pageId === pageId) ? known.items
      : [...known.items, { pageId, name: "", categoryId: null, category: null, quantity: null, price: null, notes: "", state: "Preparar" }];
    inventoryRef.current = { ...known, items: items.map((item) => item.pageId === pageId ? { ...item, ...values, version: undefined } : item) };
    setInventory(inventoryRef.current);
  }

  /** Another product was chosen: values that came from the previous one do not belong to it. */
  function leaveProduct(form: EditorDraft, product: Product, nextPageId: string | null): EditorDraft {
    const pageId = form.destination.mode === "existing" ? form.destination.pageId : null;
    if (product.pageId || !pageId || pageId === nextPageId) return form;
    const record = editOf(form.productId);
    const shown = record?.targetPageId === pageId && record.expected ? fieldText(record.expected) : null;
    const previous = ref.current.products.find((entry) => entry.pageId === pageId);
    const edited = previous && formFor(previous);
    const values = fieldText(inventoryRef.current?.items.find((item) => item.pageId === nextPageId) ?? metadataFrom(product));
    const next: EditorDraft = { ...form, typed: { ...form.typed }, unsure: { ...form.unsure } };
    for (const key of productFields) {
      const typed = key in next.typed! || key in next.unsure!;
      const typedThere = Boolean(edited && (key in (edited.typed ?? {}) || key in (edited.unsure ?? {})) && sameField(key, form[key], edited[key]));
      if (!typedThere && (typed || !shown || !sameField(key, form[key], shown[key]))) continue;
      next[key] = values[key];
      delete next.typed![key];
      delete next.unsure![key];
    }
    return next;
  }
  /** Stores the form. `restart` drops what the previous record knew about the chosen product. */
  async function persistForm(form: EditorDraft, product: Product, { restart = false, workingCopy = false } = {}) {
    const previous = restart ? undefined : editOf(form.productId);
    const targetPageId = product.pageId ?? (form.destination.mode === "existing" ? form.destination.pageId : null);
    const chosen = previous?.targetPageId === targetPageId ? previous?.expected : inventoryRef.current?.items.find((item) => item.pageId === targetPageId);
    const expected = product.pageId ? { ...seenBy(form, metadataFrom(product)), version: form.seenVersion } : chosen ?? metadataFrom(product);
    const record: EditRecord = { id: "ui-edit:" + form.productId, form, expected, baseRevision: restart ? product.revision : baseRevision(product), targetPageId,
      ...(product.pageId ? { includes: product.draftId } : {}), ...(workingCopy ? { workingCopy } : {}) };
    await writeEdit(record);
  }
  async function writeEdit(record: EditRecord) {
    written.current.add(record.id);
    edits.current = [...edits.current.filter((entry) => entry.id !== record.id), record];
    writeQueue.current = writeQueue.current.catch(() => {}).then(async () => { await SalesStudioStore.write("operations", record); });
    await writeQueue.current;
  }
  /** Records a confirmed write, so that a later step can fail without these fields looking like someone else's change. */
  async function recordSent(product: Product, pageId: string, sent: Partial<Metadata>, seen: Metadata, creating = false) {
    if (!Object.keys(sent).length) return;
    // Notion's list can leave the product out. Then the values on the page are the best ones known.
    rememberSaved(pageId, inventoryRef.current?.items.some((item) => item.pageId === pageId) ? sent : { ...seen, ...sent });
    const record = editOf(product.id);
    if (!record?.form) return;
    const form = markSent(record.form, sent, Boolean(product.pageId), creating);
    if (product.pageId) form.updateFields = false;
    await writeEdit({ ...record, form, expected: { ...seen, ...sent, version: undefined } });
    setState((current) => current.draft?.productId === form.productId ? { ...current, draft: form } : current);
  }
  async function clearForms(productIds: string[]) {
    await writeQueue.current;
    for (const productId of productIds) {
      const id = "ui-edit:" + productId;
      written.current.delete(id);
      // An empty record already says what was saved or discarded.
      if (!editOf(productId) && !(await SalesStudioStore.read<EditRecord | undefined>("operations", id))?.form) continue;
      await SalesStudioStore.write("operations", { id, form: null, expected: null, cleared: editOf(productId)?.form ?? null });
    }
    edits.current = edits.current.filter((record) => !productIds.includes(record.form?.productId ?? ""));
  }
  /** The stored forms of a product, oldest edits first. Cleared in this order, a closed page never brings old edits back. */
  function formIds(product: Product): string[] {
    if (!product.pageId || !product.draftId) return [product.id];
    const link = "draft:" + product.draftId;
    return editOf(product.id)?.includes === product.draftId ? [link, product.id] : [product.id, link];
  }
  /** Clears records that hold nothing unsaved, unless another page stored a newer edit meanwhile. */
  async function clearConfirmed(product: Product) {
    for (const productId of formIds(product)) {
      const record = editOf(productId);
      if (!record) continue;
      const now = await SalesStudioStore.read<EditRecord | undefined>("operations", record.id);
      if (JSON.stringify(now) !== JSON.stringify(record)) return;
      await clearForms([productId]);
    }
  }
  /** Reloads after a save and keeps only what is still unsaved. The stored records stay valid until their
      replacement is written, so the page can be closed at any point. Returns the form when it holds unsaved work. */
  async function settleForm(selectedId: string, remote = true): Promise<EditorDraft | null> {
    const known = inventoryRef.current?.items.find((item) => item.pageId === selectedId);
    let product = await reload(selectedId, remote);
    if (known && product && !inventoryRef.current?.items.some((item) => item.pageId === selectedId)) {
      // Notion's list can be behind for a new page. Its values are known from the save.
      rememberSaved(selectedId, known);
      product = await reload(selectedId, false);
    }
    if (!product) return null;
    const form = formFor(product);
    const unsaved = changed(form, product);
    // Until Notion lists the page, its real values are unknown. Keep the records for the next read.
    if (product.pageId && !inventoryRef.current?.items.some((item) => item.pageId === product.pageId)) {
      return unsaved || Object.keys({ ...form.typed, ...form.unsure }).length ? form : null;
    }
    const draftForm = product.draftId ? ["draft:" + product.draftId] : [];
    if (product.pageId) {
      if (unsaved) await persistForm(form, product, { restart: true });
      await clearForms(unsaved ? draftForm : formIds(product));
    } else if (unsaved || Object.keys(form.typed ?? {}).length || Object.keys(form.unsure ?? {}).length) {
      await persistForm(form, product, { workingCopy: true });
    } else await clearForms(draftForm);
    return unsaved ? form : null;
  }
  function unsentMessage(form: EditorDraft | null, product: Product): string {
    if (!form) return "";
    if (Object.keys(form.unsure ?? {}).length) return " Some values from an earlier session are not in Notion yet. Check them in full details, then tick the box to send them.";
    if (Object.keys(form.typed ?? {}).length) return " Your product field changes are not in Notion yet. Save again to send them.";
    return product.draftId ? "" : " The listing text is not saved yet. It needs prepared photos.";
  }
  async function reload(selectedId = ref.current.selectedId, remote = true) {
    let nextInventory = inventoryRef.current;
    let inventoryError: string | null = null;
    if (remote && mode === "workspace") {
      try { nextInventory = await SalesStudioNotion.inventory(); inventoryRef.current = nextInventory; setInventory(nextInventory); }
      catch (error) { inventoryError = error instanceof Error ? error.message : "Could not load Notion inventory."; }
    }
    await writeQueue.current.catch(() => {});
    records.current = await SalesStudioStore.read<CoreDraft[]>("drafts");
    const operations = await SalesStudioStore.read<(EditRecord & MetadataOperation & { draftId?: string })[]>("operations");
    const mine = edits.current.filter((entry) => written.current.has(entry.id));
    edits.current = operations.filter((entry) => entry.id.startsWith("ui-edit:") && entry.form);
    for (const record of mine) {
      const stored = operations.find((entry) => entry.id === record.id);
      if (stored?.form) { if (JSON.stringify(stored) !== JSON.stringify(record)) written.current.delete(record.id); continue; }
      const shown = ref.current.products.find((product) => product.id === record.form?.productId);
      const core = records.current.find((draft) => shown?.draftId ? draft.id === shown.draftId : "ui-edit:draft:" + draft.id === record.id);
      const kept = notCleared(record, shown, core, stored?.cleared);
      if (kept) await writeEdit(kept);
      else written.current.delete(record.id);
    }
    const draftFor = (item: InventoryItem) => {
      const linked = records.current.filter((draft) => draft.pageId === item.pageId && draft.sourceId === nextInventory?.sourceId);
      const preferred = operations.find((operation) => operation.id === "listing:" + item.pageId)?.draftId;
      return linked.find((draft) => draft.id === preferred) ?? linked.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))[0];
    };
    const products = (nextInventory?.items ?? []).map((item) => present(item, draftFor(item)));
    for (const draft of records.current) {
      if (mode !== "panel" && products.some((product) => product.pageId && product.pageId === draft.pageId)) continue;
      if (nextInventory && draft.sourceId && draft.sourceId !== nextInventory.sourceId) continue;
      const product = present({ pageId: draft.pageId ?? null, state: "Preparar", name: draft.product,
        categoryId: draft.categoryId || null, quantity: draft.quantity, price: draft.price ?? null, notes: draft.notes }, draft);
      if (mode === "panel") product.id = "draft:" + draft.id;
      products.push(product);
    }
    for (const product of products) {
      product.uiDirty = mode === "panel" ? panelDirty(product) : changed(formFor(product), product);
      if (operations.some((operation) => operation.id === "metadata:" + product.pageId && operation.pending)) product.pending = { destination: product.pageId, stage: "metadata" };
      // Notion already holds these edits. The side panel cannot see that, so remove them here.
      if (remote && mode === "workspace" && !inventoryError && !product.uiDirty && !product.pending && nextInventory?.items.some((item) => item.pageId === product.pageId)) {
        await clearConfirmed(product);
      }
    }
    // A working item gets its Notion page ID when it is created, also when a later step fails.
    const selected = products.find((product) => product.id === selectedId)
      ?? products.find((product) => product.draftId && "draft:" + product.draftId === selectedId);
    const stored = await chrome.storage.local.get(["studioConfig", "studioNotionToken"]);
    const config = stored.studioConfig as { sourceId?: string } | undefined;
    setState((current) => {
      const panelProductId = current.panelProductId || products.find((product) => product.saved)?.id || "";
      const panelDraft = records.current.find((draft) => draft.id === products.find((product) => product.id === panelProductId)?.draftId);
      return { ...current, products, selectedId: selected?.id ?? null,
      draft: selected ? formFor(selected) : null,
      loadState: inventoryError && !nextInventory ? "error" : "ready", inventoryError,
      saveState: selected?.pending ? "pending" : current.saveState,
      tokenSaved: Boolean(stored.studioNotionToken), sourceId: config?.sourceId ?? "",
      panelProductId, ...(mode === "panel" ? fillState(panelDraft) : {}) };
    });
    return selected;
  }
  async function task(label: string, operation: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setState((current) => ({ ...current, savingId: current.selectedId ?? "operation", saveMessage: label }));
    try { await operation(); }
    catch (error) {
      const visibleForm = ref.current.draft;
      try { await reload(ref.current.selectedId, false); } catch { /* Keep the visible form if storage is unavailable. */ }
      setState((current) => ({ ...current, draft: visibleForm?.productId === current.selectedId ? visibleForm : current.draft, saveState: current.products.find((product) => product.id === current.selectedId)?.pending ? "pending" : error instanceof Error && /changed/.test(error.message) ? "stale" : "failed", saveMessage: error instanceof Error ? error.message : "This action failed. Your work is kept." }));
    } finally {
      busy.current = false;
      const late = lateSourceMessage.current;
      lateSourceMessage.current = null;
      setState((current) => ({ ...current, savingId: null, sourceMessage: late ?? current.sourceMessage, saveMessage: current.saveMessage === label && current.saveState === "idle" ? null : current.saveMessage }));
    }
  }
  function showSourceMessage(text: string) {
    // A running task can be showing its own photo progress. The index message waits for it.
    if (busy.current) lateSourceMessage.current = text;
    else setState((current) => ({ ...current, sourceMessage: text }));
  }
  /** Indexing only reads photo folders, so it runs beside other work and does not use `task`. */
  async function refreshSources() {
    if (indexRunning.current) { indexAgain.current = true; return; }
    indexRunning.current = true;
    void indexPhotos();
  }
  async function indexPhotos() {
    let text = "";
    setState((current) => ({ ...current, indexing: true }));
    showSourceMessage("Reading the photo folder…");
    do {
      indexAgain.current = false;
      try {
        const link = await SalesStudioStore.read<{ rootId?: string } | undefined>("operations", "photo-project");
        const project = link?.rootId ? await SalesStudioStore.read<Root | undefined>("roots", link.rootId) : undefined;
        if (project) setState((current) => current.connection ? current : { ...current, connection: { project, sources: [], needsPermission: false, issues: [] } });
        const connection = await SalesStudioPhotos.restore(showSourceMessage);
        text = connection.issues.join(" ") || "Photo index is ready. Choose photos for one product.";
        if (!indexAgain.current) setState((current) => {
          const chosen = current.selectedPhotoIds[0];
          const folder = chosen && connection.sources.flatMap((root) => root.index ?? []).find((entry) => entry.files.some((file) => file.id === chosen));
          return { ...current, connection, selectedRootId: current.selectedRootId || connection.sources[0]?.id || "",
            // The page shows the first folder by default. New folders must not replace the one in use.
            selectedFolderId: current.selectedFolderId || (folder ? folder.id : "") };
        });
      } catch (error) { text = error instanceof Error ? error.message : "Photos could not be indexed. Refresh the index to try again."; }
    } while (indexAgain.current);
    indexRunning.current = false;
    setState((current) => ({ ...current, indexing: false }));
    showSourceMessage(text);
  }
  async function refreshTabs(selected?: number) {
    const response = await message("sales-studio:list-vinted-tabs");
    setState((current) => ({ ...current, tabs: response.tabs ?? [], vintedTab: selected ? String(selected) : current.vintedTab }));
  }
  useEffect(() => {
    void task("Loading your workspace…", async () => {
      await reload();
      await refreshTabs();
    }).then(() => { if (mode === "workspace") void refreshSources(); });
    // One load per extension page. User actions perform subsequent refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(mode: "quick" | "full", onSaved?: () => void) {
    const current = ref.current;
    const product = current.products.find((entry) => entry.id === current.selectedId);
    const form = current.draft;
    if (!product || !form) return;
    lastMode.current = mode;
    let succeeded = false;
    // Photos linked for the first time to a product that is already in Notion.
    const linkPageId = mode === "full" && !product.pageId && form.destination.mode === "existing" ? form.destination.pageId : null;
    await task("Saving changes…", async () => {
      if (linkPageId && !current.products.some((entry) => entry.pageId === linkPageId)) throw new Error("Refresh the inventory, then choose the product to link again.");
      if (!form.name.trim()) throw new Error("Enter a product name.");
      const quantity = mode === "quick" && product.pageId && form.quantity === (product.quantity === null ? "" : String(product.quantity)) ? product.quantity : parseQuantity(form.quantity);
      const price = mode === "quick" && product.pageId && form.price === (product.price === null ? "" : String(product.price)) ? product.price : parsePrice(form.price);
      const core = product.draftId ? await SalesStudioStore.read<CoreDraft>("drafts", product.draftId) : undefined;
      if (core && (core.revision !== baseRevision(product) || core.pageId && !product.pageId)) throw new Error("This listing changed in another view. Reload the saved version or review your edits.");
      if (mode === "full" && (!core || !form.photos.length || !form.title.trim() || !form.description.trim())) throw new Error("Add prepared photos, a Vinted title and a description before saving the listing.");
      if (mode === "full" && core?.issues.length && !form.acknowledged && !core.acknowledged) throw new Error("Review the excluded files and confirm them before saving.");
      await persistForm(form, product);
      setState((value) => ({ ...value, saveState: "saving" }));
      const targetPageId = product.pageId ?? (form.destination.mode === "existing" ? form.destination.pageId : null);
      const patch: Partial<Metadata> = {};
      if (targetPageId && (product.pageId || mode === "full" && form.updateFields)) {
        // A linked product sends what was typed. The box on a first link sends the whole form.
        const expected = seenBy(form, editOf(product.id)?.expected ?? metadataFrom(product));
        const seen = fieldText(expected);
        const values: Metadata = { name: form.name.trim(), categoryId: form.categoryId || null, quantity, price, notes: form.notes };
        for (const key of productFields) {
          const chosen = !product.pageId || key in (form.typed ?? {}) || form.updateFields && key in (form.unsure ?? {});
          // The old value typed back is checked too, because Notion may have changed. A quantity of 0 can only come from Notion.
          const typedBack = product.pageId && key in (form.typed ?? {}) && !(key === "quantity" && quantity !== null && quantity < 1);
          if (chosen && (typedBack || !sameField(key, form[key], seen[key]))) Object.assign(patch, { [key]: values[key] });
        }
        await SalesStudioNotion.updateMetadata(targetPageId, expected, patch, !product.pageId);
        await recordSent(product, targetPageId, patch, expected);
      }
      let working = core;
      if (core) {
        const photos = form.photos.map((photo) => core.photos.find((entry) => entry.id === photo.id)).filter((photo): photo is CoreDraft["photos"][number] => Boolean(photo));
        working = await SalesStudioStore.edit(core.id, core.revision, { product: form.name.trim(), categoryId: form.categoryId,
          quantity, price, notes: form.notes, title: form.title, description: form.description, photos, acknowledged: form.acknowledged || core.acknowledged });
        records.current = records.current.map((entry) => entry.id === working!.id ? working! : entry);
        const editRecord = editOf(product.id);
        if (editRecord) await writeEdit({ ...editRecord, baseRevision: working.revision });
      }
      let selectedId = product.id;
      if (mode === "full") {
        if (!working) throw new Error("Choose and prepare photos for this product before saving its listing.");
        if (!working.photos.length || !form.title.trim() || !form.description.trim()) throw new Error("Add photos, a Vinted title and a description.");
        const saved = await SalesStudioNotion.save(working.id, working.revision, form.destination.mode === "existing" ? form.destination.pageId : null, false);
        if (saved.pageId) await SalesStudioStore.write("operations", { id: "listing:" + saved.pageId, draftId: saved.id });
        selectedId = saved.pageId ?? product.id;
        const created: Metadata = { name: form.name.trim(), categoryId: form.categoryId || null, quantity, price: null, notes: form.notes };
        if (form.destination.mode === "new" && saved.pageId) rememberSaved(saved.pageId, created);
        if (form.destination.mode === "new" && price !== null && saved.pageId && inventoryRef.current?.fields.price) {
          await SalesStudioNotion.updateMetadata(saved.pageId, created, { price });
          await recordSent(product, saved.pageId, { price }, created, true);
        }
      }
      const kept = await settleForm(selectedId);
      setState((value) => ({ ...value, saveState: "saved", saveMessage: mode === "full"
        ? "Listing and photo order saved to Notion." + (kept ? unsentMessage(kept, product) : product.pageId && Object.keys(patch).length ? " Product field changes were saved too." : "")
        : product.pageId ? (kept && !Object.keys(patch).length ? "Nothing was sent to Notion." : "Product details saved to Notion.") + unsentMessage(kept, product) : "Working copy saved in this browser. Save the full listing to create its Notion item." }));
      succeeded = true;
    });
    if (succeeded) onSaved?.();
  }

  function dispatch(action: Action) {
    const current = ref.current;
    if (busy.current && !["filters:set", "filters:clear"].includes(action.type)) return;
    if (action.type === "load:retry") { void task("Refreshing inventory…", async () => { await reload(); }); return; }
    if (action.type === "save:recover") {
      void task("Checking the previous save…", async () => {
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (!product) return;
        let selectedId = product.id;
        let clearedWithoutSaving = false;
        const metadataOnly = product.pending?.stage === "metadata" && Boolean(product.pageId);
        if (metadataOnly && product.pageId) await SalesStudioNotion.recoverMetadata(product.pageId);
        else if (product.draftId) {
          const recovered = await SalesStudioNotion.recover(product.draftId);
          clearedWithoutSaving = recovered.saved?.revision !== recovered.revision;
          if (recovered.pageId) {
            selectedId = recovered.pageId;
            await SalesStudioStore.write("operations", { id: "listing:" + recovered.pageId, draftId: recovered.id });
            // The page was created without its price. This matters when the refresh below fails.
            if (current.draft?.destination.mode === "new" && !inventoryRef.current?.items.some((item) => item.pageId === recovered.pageId)) {
              rememberSaved(recovered.pageId, { name: recovered.product, categoryId: recovered.categoryId || null, quantity: recovered.quantity, price: null, notes: recovered.notes });
            }
          }
        }
        let kept: EditorDraft | null = null;
        if (metadataOnly) {
          const confirmed = await reload(selectedId);
          // Fields that Notion now holds are no longer edits. Our own write changed the page's version.
          if (confirmed && editOf(product.id)) await persistForm({ ...formFor(confirmed), seenVersion: undefined }, confirmed);
        } else kept = await settleForm(selectedId);
        setState((value) => ({ ...value,
          saveState: metadataOnly || clearedWithoutSaving ? "idle" : "saved",
          saveMessage: metadataOnly
            ? "Product fields confirmed. Your working edits are kept for review."
            : clearedWithoutSaving
              ? "No listing was saved in Notion. The pending save was cleared. Save again to retry."
              : "Save confirmed." + unsentMessage(kept, product) }));
      }); return;
    }
    if (action.type === "save:discard") {
      void task("Discarding pending save…", async () => {
        const product = current.products.find((entry) => entry.id === current.selectedId);
        // Product-field pending saves use "Use current Notion values" in the workspace.
        if (!product?.pending || product.pending.stage === "metadata" || !product.draftId) return;
        await SalesStudioNotion.discardPending(product.draftId);
        await settleForm(product.id, false);
        setState((value) => ({ ...value, saveState: "idle", saveMessage: "Pending save discarded. Save again to retry." }));
      }); return;
    }
    if (action.type === "conflict:reload" || action.type === "revert") {
      let discarded = false;
      void task("Reloading saved values…", async () => {
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (product?.pending?.stage === "metadata" && product.pageId) await SalesStudioNotion.acceptMetadata(product.pageId);
        if (product) await clearForms(formIds(product));
        await reload(); setState((value) => ({ ...value, saveState: "idle", saveMessage: null }));
        discarded = true;
      }).then(() => { if (discarded && action.type === "revert") action.onDiscard?.(); }); return;
    }
    if (action.type === "conflict:keep") {
      void task("Loading current values for review…", async () => {
        const form = current.draft;
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (!form || !product) return;
        const fresh = await reload();
        if (!fresh) throw new Error("This product is no longer in the inventory. Refresh, then try again.");
        // The user now reviews the edits next to the current Notion values, so these become the values they saw.
        const targetPageId = fresh.pageId ?? (form.destination.mode === "existing" ? form.destination.pageId : null);
        const target = fresh.pageId ? fresh : inventoryRef.current?.items.find((item) => item.pageId === targetPageId);
        const values = fieldText(target ?? fresh);
        const copied = editOf(product.id)?.expected;
        const rebase = (fields?: SeenValues) => Object.fromEntries(Object.keys(fields ?? {}).map((key) => [key, fresh.pageId ? values[key as ProductField] : null]));
        const reviewed: EditorDraft = { ...form, typed: rebase(form.typed), unsure: rebase(form.unsure), seenVersion: fresh.version };
        // Values that were only copied from the product follow it. A first link can also hold the folder's own values.
        if (target) for (const key of productFields) {
          if (key in reviewed.typed! || key in reviewed.unsure!) continue;
          if (fresh.pageId || copied && sameField(key, form[key], fieldText(copied)[key])) reviewed[key] = values[key];
        }
        await persistForm(reviewed, fresh, { restart: true });
        setState((value) => ({ ...value, draft: reviewed, saveState: "idle", saveMessage: "Your edits are kept. Review them against the current Notion values before saving." }));
      }); return;
    }
    if (action.type === "panel:fill:reset") {
      void task("Allowing an explicit retry…", async () => {
        const product = current.products.find((entry) => entry.id === current.panelProductId);
        if (product?.draftId) await SalesStudioStore.resetFill(product.draftId);
        setState((value) => ({ ...value, fillUnlocked: true, fill: { state: "idle", message: null } }));
      }); return;
    }
    setState((value) => {
      if (action.type === "select") {
        const product = value.products.find((entry) => entry.id === action.id);
        return { ...value, selectedId: product?.id ?? null, draft: product ? formFor(product) : null, saveState: product?.pending ? "pending" : "idle", saveMessage: null };
      }
      if (action.type === "nav") return { ...value, view: action.view, intentPageId: null };
      if (action.type === "editor:open" || action.type === "editor:close") return { ...value, editorOpen: action.type === "editor:open" };
      if (action.type === "filters:set") return { ...value, filters: { ...value.filters, ...action.patch } };
      if (action.type === "filters:clear") return { ...value, filters: initial.filters };
      if (action.type === "panel:tab") return { ...value, vintedTab: action.tab };
      if (action.type === "panel:product") return { ...value, panelProductId: action.id, ...fillState(records.current.find((draft) => draft.id === value.products.find((product) => product.id === action.id)?.draftId)) };
      if (action.type === "conflict:keep") return { ...value, saveState: "idle", saveMessage: "Your changes are kept. Review them before saving." };
      return value;
    });
    if (["draft:update", "draft:reorder", "draft:setMain"].includes(action.type) && current.draft) {
      const product = current.products.find((entry) => entry.id === current.selectedId);
      if (!product || product.pending) return;
      let form = current.draft;
      if (action.type === "draft:update") {
        const { destination } = action.patch;
        if (destination) form = leaveProduct(form, product, destination.mode === "existing" ? destination.pageId : null);
        form = typeIn(form, action.patch, product);
      }
      if (action.type === "draft:reorder") form = { ...form, photos: movePhoto(form.photos, action.index, action.shift) };
      if (action.type === "draft:setMain") form = { ...form, photos: setMainPhoto(form.photos, action.index) };
      setState((value) => ({ ...value, draft: form, saveState: "idle", products: value.products.map((entry) => entry.id === product.id ? { ...entry, uiDirty: changed(form, product) } : entry) }));
      void persistForm(form, product).catch(() => setState((value) => ({ ...value, saveState: "failed", saveMessage: "Local changes could not be stored. Keep this page open and retry saving." })));
    }
  }

  async function openPrepared(prepared: CoreDraft, destinationPageId: string | null) {
    const id = prepared.pageId ?? "draft:" + prepared.id;
    if (destinationPageId && !prepared.pageId) {
      const target = inventoryRef.current?.items.find((item) => item.pageId === destinationPageId);
      if (!target || target.state !== "Preparar") throw new Error("Choose an existing Preparar product before linking photos.");
      const product = present({ pageId: null, state: "Preparar", name: prepared.product,
        categoryId: prepared.categoryId || null, quantity: prepared.quantity, price: null, notes: prepared.notes }, prepared);
      const own = leaveProduct(formFor(product), product, target.pageId);
      const linked = ref.current.products.find((entry) => entry.pageId === target.pageId);
      const previous = linked && formFor(linked);
      // Fields already changed on this listing stay. What was seen on another product no longer counts.
      const before = editOf(product.id);
      const seen = before?.targetPageId === target.pageId && before.expected ? fieldText(before.expected) : null;
      const kept = (fields?: SeenValues): SeenValues => Object.fromEntries(Object.entries(fields ?? {}).map(([key, text]) => [key, seen ? text ?? seen[key as ProductField] : null]));
      const mine = { ...own.typed, ...own.unsure };
      const samePhotos = JSON.stringify(own.photos.map(({ id }) => id).sort()) === JSON.stringify(product.photos.map(({ id }) => id).sort());
      const form: EditorDraft = { ...own, photos: samePhotos ? own.photos : [...product.photos], title: own.title || previous?.title || "", description: own.description || previous?.description || "",
        typed: kept(own.typed), unsure: kept(own.unsure), destination: { mode: "existing", pageId: target.pageId } };
      // The other fields show the product's values and its unsaved edits.
      for (const key of productFields) {
        if (key in mine) continue;
        form[key] = previous?.[key] ?? fieldText(target)[key];
        if (key in (previous?.typed ?? {})) form.typed![key] = previous!.typed![key];
        if (key in (previous?.unsure ?? {})) form.unsure![key] = previous!.unsure![key];
      }
      await persistForm(form, product, { restart: true });
    }
    await reload(id, false);
    setState((value) => ({ ...value, view: "workspace", editorOpen: true, selectedPhotoIds: [], saveState: prepared.pending ? "pending" : "idle", saveMessage: null }));
  }
  function attachPhotos() {
    const product = ref.current.products.find((item) => item.id === ref.current.selectedId);
    setState((current) => ({ ...current, view: "photos", editorOpen: false, intentPageId: product?.pageId ?? null }));
  }
  async function forgetToken() {
    await SalesStudioNotion.forgetToken();
    inventoryRef.current = null; setInventory(null);
    await reload();
  }
  return { state, dispatch, save, reload, refreshSources, refreshTabs, task, setState, forgetToken, openPrepared, attachPhotos,
    categories: inventory?.categories ?? [], fields: inventory?.fields ?? { category: false, quantity: false, price: false, notes: false, state: false },
    statuses: [...new Set(state.products.map((product) => product.state).filter(Boolean))],
    drafts: records.current,
    retry: () => save(lastMode.current),
  };
}

const Context = createContext<ReturnType<typeof useStudioState> | null>(null);
export function StudioProvider({ mode, children }: { mode: "workspace" | "panel"; children: React.ReactNode }) {
  const studio = useStudioState(mode);
  return <Context.Provider value={studio}>{children}</Context.Provider>;
}
export function useStudio() {
  const studio = useContext(Context);
  if (!studio) throw new Error("StudioProvider is missing.");
  return studio;
}
