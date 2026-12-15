import type * as React from "react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { type Product, type PhotoRef, type Destination, destinationFor, movePhoto, setMainPhoto, parsePrice, parseQuantity } from "../lib/model";
import { type CoreDraft, type Inventory, type InventoryItem, type Metadata, type MetadataOperation, type Connection, message } from "../services";

export type EditorDraft = {
  productId: string; name: string; categoryId: string; quantity: string; price: string;
  notes: string; title: string; description: string; photos: PhotoRef[];
  destination: Destination; acknowledged: boolean; updateFields: boolean;
};
type EditRecord = { id: string; form: EditorDraft | null; expected: Metadata | null; baseRevision?: number; targetPageId?: string | null };
type View = "workspace" | "photos" | "settings";
type SaveState = "idle" | "saving" | "saved" | "failed" | "pending" | "stale";
type State = {
  products: Product[]; selectedId: string | null; draft: EditorDraft | null;
  view: View; editorOpen: boolean; loadState: "loading" | "ready" | "error";
  filters: { query: string; state: string; categoryId: string };
  savingId: string | null; saveState: SaveState; saveMessage: string | null;
  inventoryError: string | null; connection: Connection | null; sourceMessage: string;
  selectedRootId: string; selectedFolderId: string; selectedPhotoIds: string[];
  showArchived: boolean; vintedTab: string; panelProductId: string;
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
  selectedPhotoIds: [], showArchived: false, vintedTab: "", panelProductId: "",
  tabs: [], fill: { state: "idle", message: null }, fillUnlocked: true,
  tokenSaved: false, sourceId: "", intentPageId: null,
};

function formFrom(product: Product): EditorDraft {
  return { productId: product.id, name: product.name, categoryId: product.categoryId ?? "",
    quantity: product.quantity === null ? "" : String(product.quantity), price: product.price === null ? "" : String(product.price),
    notes: product.notes, title: product.listing.title, description: product.listing.description,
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
  return JSON.stringify({ ...form, acknowledged: false }) !== JSON.stringify(formFrom(product));
}
export function hasDraftChanges(product: Product, form: EditorDraft | null): boolean {
  return Boolean(form && form.productId === product.id && changed(form, product));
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
  const busy = useRef(false);
  const writeQueue = useRef(Promise.resolve());
  const lastMode = useRef<"quick" | "full">("quick");

  async function persistForm(form: EditorDraft, product: Product) {
    const previous = edits.current.find((record) => record.form?.productId === form.productId);
    const targetPageId = form.destination.mode === "existing" ? form.destination.pageId : product.pageId;
    const target = inventoryRef.current?.items.find((item) => item.pageId === targetPageId);
    const expected = previous?.targetPageId === targetPageId ? previous?.expected : target;
    const record: EditRecord = { id: "ui-edit:" + form.productId, form, expected: expected ?? metadataFrom(product), baseRevision: previous?.baseRevision ?? product.revision, targetPageId };
    edits.current = [...edits.current.filter((entry) => entry.id !== record.id), record];
    writeQueue.current = writeQueue.current.catch(() => {}).then(async () => { await SalesStudioStore.write("operations", record); });
    await writeQueue.current;
  }
  async function clearForm(id: string) {
    await writeQueue.current;
    const core = records.current.find((draft) => draft.pageId === id || "draft:" + draft.id === id);
    const ids = [id, ...(core ? ["draft:" + core.id] : [])];
    for (const productId of ids) await SalesStudioStore.write("operations", { id: "ui-edit:" + productId, form: null, expected: null });
    edits.current = edits.current.filter((record) => !ids.includes(record.form?.productId ?? ""));
  }
  async function reload(selectedId = ref.current.selectedId, remote = true) {
    let nextInventory = inventoryRef.current;
    let inventoryError: string | null = null;
    if (remote && mode === "workspace") {
      try { nextInventory = await SalesStudioNotion.inventory(); inventoryRef.current = nextInventory; setInventory(nextInventory); }
      catch (error) { inventoryError = error instanceof Error ? error.message : "Could not load Notion inventory."; }
    }
    records.current = await SalesStudioStore.read<CoreDraft[]>("drafts");
    const operations = await SalesStudioStore.read<(EditRecord & MetadataOperation & { draftId?: string })[]>("operations");
    edits.current = operations.filter((entry) => entry.id.startsWith("ui-edit:") && entry.form);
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
      const edit = edits.current.find((entry) => entry.form?.productId === product.id || mode === "panel" && entry.form?.productId === product.pageId || product.draftId && entry.form?.productId === "draft:" + product.draftId);
      product.uiDirty = Boolean(edit?.form && changed(edit.form, product));
      if (operations.some((operation) => operation.id === "metadata:" + product.pageId && operation.pending)) product.pending = { destination: product.pageId, stage: "metadata" };
    }
    const selected = products.find((product) => product.id === selectedId);
    const edit = edits.current.find((entry) => entry.form?.productId === selectedId || selected?.draftId && entry.form?.productId === "draft:" + selected.draftId);
    const stored = await chrome.storage.local.get(["studioConfig", "studioNotionToken"]);
    const config = stored.studioConfig as { sourceId?: string } | undefined;
    setState((current) => {
      const panelProductId = current.panelProductId || products.find((product) => product.saved)?.id || "";
      const panelDraft = records.current.find((draft) => draft.id === products.find((product) => product.id === panelProductId)?.draftId);
      return { ...current, products, selectedId: selected?.id ?? null,
      draft: selected ? edit?.form ? { ...edit.form, productId: selected.id, destination: selected.pageId ? { mode: "existing", pageId: selected.pageId } : edit.form.destination } : formFrom(selected) : null,
      loadState: inventoryError && !nextInventory ? "error" : "ready", inventoryError,
      saveState: selected?.pending ? "pending" : current.saveState,
      tokenSaved: Boolean(stored.studioNotionToken), sourceId: config?.sourceId ?? "",
      panelProductId, ...(mode === "panel" ? fillState(panelDraft) : {}) };
    });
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
    } finally { busy.current = false; setState((current) => ({ ...current, savingId: null, saveMessage: current.saveMessage === label && current.saveState === "idle" ? null : current.saveMessage })); }
  }
  async function refreshSources() {
    const connection = await SalesStudioPhotos.restore((sourceMessage) => setState((current) => ({ ...current, sourceMessage })));
    setState((current) => ({ ...current, connection, selectedRootId: current.selectedRootId || connection.sources[0]?.id || "",
      sourceMessage: connection.issues.join(" ") || "Photo index is ready. Choose photos for one product." }));
  }
  async function refreshTabs(selected?: number) {
    const response = await message("sales-studio:list-vinted-tabs");
    setState((current) => ({ ...current, tabs: response.tabs ?? [], vintedTab: selected ? String(selected) : current.vintedTab }));
  }
  useEffect(() => {
    let active = true;
    void task("Loading your workspace…", async () => {
      await reload();
      await refreshTabs();
      if (mode === "workspace" && active) await refreshSources();
    });
    return () => { active = false; };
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
    await task("Saving changes…", async () => {
      if (!form.name.trim()) throw new Error("Enter a product name.");
      const quantity = mode === "quick" && product.pageId && form.quantity === (product.quantity === null ? "" : String(product.quantity)) ? product.quantity : parseQuantity(form.quantity);
      const price = mode === "quick" && product.pageId && form.price === (product.price === null ? "" : String(product.price)) ? product.price : parsePrice(form.price);
      const core = product.draftId ? await SalesStudioStore.read<CoreDraft>("drafts", product.draftId) : undefined;
      const edit = edits.current.find((entry) => entry.form?.productId === product.id);
      if (core && core.revision !== (edit?.baseRevision ?? product.revision)) throw new Error("This listing changed in another view. Reload the saved version or review your edits.");
      if (mode === "full" && (!core || !form.photos.length || !form.title.trim() || !form.description.trim())) throw new Error("Add prepared photos, a Vinted title and a description before saving the listing.");
      if (mode === "full" && core?.issues.length && !form.acknowledged && !core.acknowledged) throw new Error("Review the excluded files and confirm them before saving.");
      await persistForm(form, product);
      setState((value) => ({ ...value, saveState: "saving" }));
      const targetPageId = product.pageId ?? (form.destination.mode === "existing" ? form.destination.pageId : null);
      if (targetPageId && (mode === "quick" && product.pageId || mode === "full" && form.updateFields)) {
        const expected = edits.current.find((entry) => entry.form?.productId === product.id)?.expected ?? metadataFrom(product);
        const values: Metadata = { name: form.name.trim(), categoryId: form.categoryId || null, quantity, price, notes: form.notes };
        const patch: Partial<Metadata> = {};
        for (const key of ["name", "categoryId", "quantity", "price", "notes"] as const) {
          if (JSON.stringify(values[key]) !== JSON.stringify(expected[key])) Object.assign(patch, { [key]: values[key] });
        }
        await SalesStudioNotion.updateMetadata(targetPageId, expected, patch, !product.pageId);
      }
      let working = core;
      if (core) {
        const photos = form.photos.map((photo) => core.photos.find((entry) => entry.id === photo.id)).filter((photo): photo is CoreDraft["photos"][number] => Boolean(photo));
        working = await SalesStudioStore.edit(core.id, core.revision, { product: form.name.trim(), categoryId: form.categoryId,
          quantity, price, notes: form.notes, title: form.title, description: form.description, photos, acknowledged: form.acknowledged || core.acknowledged });
        records.current = records.current.map((entry) => entry.id === working!.id ? working! : entry);
        const editRecord = edits.current.find((entry) => entry.form?.productId === product.id);
        if (editRecord) {
          editRecord.baseRevision = working.revision;
          await SalesStudioStore.write("operations", editRecord);
        }
      }
      let selectedId = product.id;
      if (mode === "full") {
        if (!working) throw new Error("Choose and prepare photos for this product before saving its listing.");
        if (!working.photos.length || !form.title.trim() || !form.description.trim()) throw new Error("Add photos, a Vinted title and a description.");
        const saved = await SalesStudioNotion.save(working.id, working.revision, form.destination.mode === "existing" ? form.destination.pageId : null, false);
        if (saved.pageId) await SalesStudioStore.write("operations", { id: "listing:" + saved.pageId, draftId: saved.id });
        selectedId = saved.pageId ?? product.id;
        if (form.destination.mode === "new" && price !== null && saved.pageId && inventoryRef.current?.fields.price) {
          await SalesStudioNotion.updateMetadata(saved.pageId, { name: form.name.trim(), categoryId: form.categoryId || null, quantity, price: null, notes: form.notes }, { price });
        }
      }
      await clearForm(product.id);
      if (selectedId !== product.id) await clearForm(selectedId);
      await reload(selectedId, true);
      setState((value) => ({ ...value, saveState: "saved", saveMessage: mode === "full" ? "Listing and photo order saved to Notion." : product.pageId ? "Product details saved to Notion." : "Working copy saved in this browser. Save the full listing to create its Notion item." }));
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
          clearedWithoutSaving = !recovered?.pending && !(recovered?.saved && recovered.saved.revision === recovered.revision);
          if (recovered.pageId) {
            selectedId = recovered.pageId;
            await SalesStudioStore.write("operations", { id: "listing:" + recovered.pageId, draftId: recovered.id });
          }
        }
        if (!metadataOnly) await clearForm(product.id);
        await reload(selectedId);
        if (metadataOnly) {
          const edit = edits.current.find((entry) => entry.form?.productId === product.id || product.draftId && entry.form?.productId === "draft:" + product.draftId);
          const expected = inventoryRef.current?.items.find((entry) => entry.pageId === product.pageId);
          if (edit && expected) {
            edit.expected = expected;
            await SalesStudioStore.write("operations", edit);
          }
        }
        setState((value) => ({ ...value,
          saveState: metadataOnly || clearedWithoutSaving ? "idle" : "saved",
          saveMessage: metadataOnly
            ? "Product fields confirmed. Your working edits are kept for review."
            : clearedWithoutSaving
              ? "No listing was saved in Notion. The pending save was cleared. Save again to retry."
              : "Save confirmed." }));
      }); return;
    }
    if (action.type === "save:discard") {
      void task("Discarding pending save…", async () => {
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (!product) return;
        if (product.pending?.stage === "metadata" && product.pageId) await SalesStudioNotion.acceptMetadata(product.pageId);
        else if (product.draftId) await SalesStudioNotion.discardPending(product.draftId);
        await clearForm(product.id);
        await reload(product.id, false);
        setState((value) => ({ ...value, saveState: "idle", saveMessage: "Pending save discarded. Save again to retry." }));
      }); return;
    }
    if (action.type === "conflict:reload" || action.type === "revert") {
      let discarded = false;
      void task("Reloading saved values…", async () => {
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (product?.pending?.stage === "metadata" && product.pageId) await SalesStudioNotion.acceptMetadata(product.pageId);
        if (current.selectedId) await clearForm(current.selectedId);
        await reload(); setState((value) => ({ ...value, saveState: "idle", saveMessage: null }));
        discarded = true;
      }).then(() => { if (discarded && action.type === "revert") action.onDiscard?.(); }); return;
    }
    if (action.type === "conflict:keep") {
      void task("Loading current values for review…", async () => {
        const form = current.draft;
        const product = current.products.find((entry) => entry.id === current.selectedId);
        if (!form || !product) return;
        await reload();
        const expected = inventoryRef.current?.items.find((entry) => entry.pageId === product.pageId) ?? metadataFrom(product);
        const core = product.draftId ? await SalesStudioStore.read<CoreDraft>("drafts", product.draftId) : undefined;
        const record: EditRecord = { id: "ui-edit:" + product.id, form, expected, baseRevision: core?.revision ?? product.revision };
        await writeQueue.current; await SalesStudioStore.write("operations", record);
        edits.current = [...edits.current.filter((entry) => entry.id !== record.id), record];
        setState((value) => ({ ...value, draft: form, saveState: "idle", saveMessage: "Your edits are kept. Review them against the current Notion values before saving." }));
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
        const edit = edits.current.find((entry) => entry.form?.productId === action.id);
        return { ...value, selectedId: product?.id ?? null, draft: product ? edit?.form ?? formFrom(product) : null, saveState: product?.pending ? "pending" : "idle", saveMessage: null };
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
      if (action.type === "draft:update") form = { ...form, ...action.patch };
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
      const previousForm = edits.current.find((entry) => entry.form?.productId === target.pageId)?.form;
      const form = {
        ...formFrom(product),
        name: target.name,
        categoryId: target.categoryId || "",
        quantity: target.quantity === null ? "" : String(target.quantity),
        price: target.price === null ? "" : String(target.price),
        notes: target.notes,
        ...(previousForm ? {
          name: previousForm.name,
          title: previousForm.title,
          description: previousForm.description,
          quantity: previousForm.quantity,
          categoryId: previousForm.categoryId,
          price: previousForm.price,
          notes: previousForm.notes,
        } : {}),
        destination: { mode: "existing" as const, pageId: target.pageId },
      };
      await persistForm(form, product);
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
