import type * as React from "react";
import { createContext, useContext, useEffect, useMemo, useReducer } from "react";
import {
  type Destination,
  type PhotoRef,
  type Product,
  destinationFor,
  editProduct,
  movePhoto,
  setMainPhoto,
  parsePrice,
  parseQuantity,
} from "../lib/model";
import { CATEGORIES, PRODUCTS } from "../data/products";

/* Simulated application store. Notion/Vinted operations are local simulations,
   clearly labelled in the UI; no network calls. */

export type SaveState = "idle" | "saving" | "saved" | "failed" | "pending" | "stale";
export type NavView = "workspace" | "photos" | "settings";

export type EditorDraft = {
  productId: string;
  name: string;
  categoryId: string;
  quantity: string;
  price: string;
  notes: string;
  title: string;
  description: string;
  photos: PhotoRef[];
  destination: Destination;
};

export type SimControls = {
  emptyInventory: boolean;
  failNextSave: boolean;
  pendingNextSave: boolean;
  staleConflict: boolean;
  connectionError: boolean;
  folderPermissionLost: boolean;
  failNextFill: boolean;
};

type FillState = { state: "idle" | "filling" | "filled" | "interrupted"; message: string | null };

type State = {
  loadState: "loading" | "ready" | "error";
  products: Product[];
  selectedId: string | null;
  savingId: string | null;
  panelProductId: string;
  draft: EditorDraft | null;
  editorOpen: boolean;
  view: NavView;
  filters: { query: string; state: string; categoryId: string };
  saveState: SaveState;
  saveMessage: string | null;
  conflict: { savedRevision: number } | null;
  scrolledFrom: number;
  sim: SimControls;
  /* new product / photos flow */
  sourceConnected: boolean;
  selectedFolderId: string;
  selectedPhotoIds: string[];
  showArchived: boolean;
  newDraft: { photos: PhotoRef[]; name: string } | null;
  /* side panel */
  vintedTab: string;
  fill: FillState;
  fillUnlocked: boolean;
  /* settings */
  tokenSaved: boolean;
};

function draftFromProduct(product: Product): EditorDraft {
  return {
    productId: product.id,
    name: product.name,
    categoryId: product.categoryId ?? "",
    quantity: product.quantity === null ? "" : String(product.quantity),
    price: product.price === null ? "" : String(product.price).replace(".", ","),
    notes: product.notes,
    title: product.listing.title,
    description: product.listing.description,
    photos: [...product.photos],
    destination: destinationFor(product),
  };
}

function snapshotDraft(draft: EditorDraft): Partial<Product> {
  return {
    name: draft.name,
    categoryId: draft.categoryId === "" ? null : draft.categoryId,
    quantity: parseQuantity(draft.quantity),
    price: parsePrice(draft.price),
    notes: draft.notes,
    listing: { title: draft.title, description: draft.description },
    photos: [...draft.photos],
  };
}

const initialState: State = {
  loadState: "loading",
  products: PRODUCTS,
  selectedId: null,
  savingId: null,
  panelProductId: PRODUCTS[0]!.id,
  draft: null,
  editorOpen: false,
  view: "workspace",
  filters: { query: "", state: "", categoryId: "" },
  saveState: "idle",
  saveMessage: null,
  conflict: null,
  scrolledFrom: 0,
  sim: {
    emptyInventory: false,
    failNextSave: false,
    pendingNextSave: false,
    staleConflict: false,
    connectionError: false,
    folderPermissionLost: false,
    failNextFill: false,
  },
  sourceConnected: true,
  selectedFolderId: "inbox-cacheador",
  selectedPhotoIds: [],
  showArchived: false,
  newDraft: null,
  vintedTab: "",
  fill: { state: "idle", message: null },
  fillUnlocked: true,
  tokenSaved: true,
};

export type Action =
  | { type: "load:ready" }
  | { type: "load:error" }
  | { type: "load:retry" }
  | { type: "select"; id: string | null; scrolledFrom?: number }
  | { type: "draft:update"; patch: Partial<EditorDraft> }
  | { type: "draft:reorder"; index: number; shift: -1 | 1 }
  | { type: "draft:setMain"; index: number }
  | { type: "save:start"; draft: EditorDraft }
  | { type: "save:done"; draft: EditorDraft; mode: "quick" | "full"; outcome: "saved" | "failed" | "pending" | "stale"; message: string }
  | { type: "save:recover" }
  | { type: "conflict:reload" }
  | { type: "conflict:keep" }
  | { type: "revert" }
  | { type: "filters:set"; patch: Partial<State["filters"]> }
  | { type: "filters:clear" }
  | { type: "editor:open" }
  | { type: "editor:close" }
  | { type: "nav"; view: NavView }
  | { type: "sim:toggle"; key: keyof SimControls }
  | { type: "newflow:source"; connected: boolean }
  | { type: "newflow:folder"; folderId: string }
  | { type: "newflow:photo"; photoId: string }
  | { type: "newflow:photos"; photos: PhotoRef[]; name: string }
  | { type: "newflow:clear" }
  | { type: "newflow:archived"; show: boolean }
  | { type: "product:add"; product: Product }
  | { type: "panel:tab"; tab: string }
  | { type: "panel:product"; id: string }
  | { type: "source:restore" }
  | { type: "source:refresh" }
  | { type: "panel:fill:start" }
  | { type: "panel:fill:done"; outcome: "filled" | "interrupted"; message: string }
  | { type: "panel:fill:reset" }
  | { type: "settings:token"; saved: boolean };

function reducer(state: State, action: Action): State {
  if (state.savingId && ["select", "draft:update", "draft:reorder", "draft:setMain", "revert", "nav", "product:add"].includes(action.type)) return state;
  const selected = state.products.find((product) => product.id === state.selectedId);
  if (selected?.pending && ["draft:update", "draft:reorder", "draft:setMain", "save:start"].includes(action.type)) return state;
  switch (action.type) {
    case "load:ready":
      return { ...state, loadState: "ready" };
    case "load:error":
      return { ...state, loadState: "error" };
    case "load:retry":
      return { ...state, loadState: "loading" };

    case "select": {
      const product = action.id ? state.products.find((p) => p.id === action.id) : null;
      return {
        ...state,
        selectedId: action.id,
        draft: product ? draftFromProduct(product) : null,
        saveState: product?.pending ? "pending" : "idle",
        saveMessage: null,
        conflict: null,
        scrolledFrom: action.scrolledFrom ?? state.scrolledFrom,
      };
    }
    case "draft:update":
      return state.draft ? { ...state, draft: { ...state.draft, ...action.patch }, saveState: "idle", saveMessage: null } : state;
    case "draft:reorder":
      return state.draft
        ? { ...state, draft: { ...state.draft, photos: movePhoto(state.draft.photos, action.index, action.shift) } }
        : state;
    case "draft:setMain":
      return state.draft
        ? { ...state, draft: { ...state.draft, photos: setMainPhoto(state.draft.photos, action.index) } }
        : state;

    case "save:start":
      return { ...state, savingId: action.draft.productId, saveState: "saving", saveMessage: null };
    case "save:done": {
      const draft = action.draft;
      let products = state.products.map((product) => {
        if (product.id !== draft.productId) return product;
        if (action.outcome === "failed" || action.outcome === "stale") return product;
        const next = editProduct(product, snapshotDraft(draft));
        if (action.outcome === "pending") {
          return { ...next, pending: { destination: draft.destination.mode === "existing" ? draft.destination.pageId : null, stage: "verify" } };
        }
        const pageId = draft.destination.mode === "existing" ? draft.destination.pageId : product.pageId ?? crypto.randomUUID();
        return { ...next, pageId, pending: null, saved: {
          revision: next.revision,
          listing: { ...next.listing }, photos: [...next.photos],
          fields: { name: next.name, categoryId: next.categoryId, quantity: next.quantity, price: next.price, notes: next.notes },
        } };
      });
      const merged = action.outcome === "saved" ? mergeLinkedItem(products, draft.productId) : { products, selectedId: state.selectedId };
      products = merged.products;
      const current = products.find((product) => product.id === merged.selectedId);
      return {
        ...state, products, selectedId: merged.selectedId, savingId: null,
        draft: current && action.outcome === "saved" ? draftFromProduct(current) : state.draft,
        saveState: action.outcome, saveMessage: action.message,
        conflict: action.outcome === "stale" ? { savedRevision: 900 } : null,
      };
    }
    case "save:recover": {
      if (!state.selectedId) return state;
      let products = state.products.map((product) => {
        if (product.id !== state.selectedId || !state.draft || !product.pending) return product;
        const pageId = product.pending.destination ?? product.pageId ?? crypto.randomUUID();
        return {
          ...product,
          pageId,
          pending: null,
          saved: {
            revision: product.revision,
            listing: { title: state.draft.title, description: state.draft.description },
            photos: [...state.draft.photos],
            fields: { name: state.draft.name, categoryId: state.draft.categoryId || null,
              quantity: draftQuantity(state.draft), price: draftPrice(state.draft), notes: state.draft.notes },
          },
        };
      });
      const merged = mergeLinkedItem(products, state.selectedId);
      products = merged.products;
      const recovered = products.find((product) => product.id === merged.selectedId);
      return { ...state, products, selectedId: merged.selectedId, saveState: "saved", draft: recovered ? draftFromProduct(recovered) : state.draft, saveMessage: "Pending save confirmed (simulated)." };
    }
    case "conflict:reload": {
      if (!state.selectedId) return state;
      const products = state.products.map((product) => {
        if (product.id !== state.selectedId || !product.saved) return product;
        return {
          ...product,
          name: product.saved.fields.name,
          categoryId: product.saved.fields.categoryId,
          quantity: product.saved.fields.quantity,
          price: product.saved.fields.price,
          notes: product.saved.fields.notes,
          listing: product.saved.listing,
          photos: [...product.saved.photos],
          revision: product.saved.revision,
        };
      });
      const next = products.find((p) => p.id === state.selectedId);
      return { ...state, products, conflict: null, saveState: "idle", saveMessage: null, draft: next ? draftFromProduct(next) : null };
    }
    case "conflict:keep":
      return { ...state, conflict: null, saveState: "idle", saveMessage: "Your edits are kept. Review before retrying.", sim: { ...state.sim, staleConflict: false } };

    case "revert": {
      const product = state.products.find((item) => item.id === state.selectedId);
      return { ...state, draft: product ? draftFromProduct(product) : null,
        saveState: product?.pending ? "pending" : "idle", saveMessage: null };
    }

    case "filters:set":
      return { ...state, filters: { ...state.filters, ...action.patch } };
    case "filters:clear":
      return { ...state, filters: { query: "", state: "", categoryId: "" } };
    case "editor:open":
      return { ...state, editorOpen: true };
    case "editor:close":
      return { ...state, editorOpen: false };
    case "nav":
      return { ...state, view: action.view };

    case "sim:toggle":
      return { ...state, loadState: action.key === "connectionError" ? (state.sim.connectionError ? "ready" : "error") : state.loadState, sim: { ...state.sim, [action.key]: !state.sim[action.key] } };

    case "newflow:source":
      return { ...state, sourceConnected: action.connected };
    case "newflow:folder":
      return { ...state, selectedFolderId: action.folderId, selectedPhotoIds: [] };
    case "newflow:photo": {
      const has = state.selectedPhotoIds.includes(action.photoId);
      return {
        ...state,
        selectedPhotoIds: has
          ? state.selectedPhotoIds.filter((id) => id !== action.photoId)
          : [...state.selectedPhotoIds, action.photoId],
      };
    }
    case "newflow:photos":
      return { ...state, newDraft: { photos: action.photos, name: action.name }, selectedPhotoIds: [] };
    case "newflow:clear":
      return { ...state, newDraft: null, selectedPhotoIds: [] };
    case "newflow:archived":
      return { ...state, showArchived: action.show };
    case "source:restore":
      return { ...state, sourceConnected: true, saveMessage: "Folder access restored (simulated).", sim: { ...state.sim, folderPermissionLost: false } };
    case "source:refresh":
      return { ...state, saveMessage: "Photo index refreshed (simulated)." };

    case "product:add":
      return { ...state, products: [...state.products, action.product], view: "workspace", selectedId: action.product.id, editorOpen: true, saveState: action.product.pending ? "pending" : "idle", saveMessage: null, draft: draftFromProduct(action.product) };

    case "panel:product":
      return { ...state, panelProductId: action.id, fill: { state: "idle", message: null }, fillUnlocked: true };
    case "panel:tab":
      return { ...state, vintedTab: action.tab };
    case "panel:fill:start":
      return { ...state, fill: { state: "filling", message: null }, fillUnlocked: false };
    case "panel:fill:done":
      return { ...state, fill: { state: action.outcome === "filled" ? "filled" : "interrupted", message: action.message } };
    case "panel:fill:reset":
      return { ...state, fill: { state: "idle", message: null }, fillUnlocked: true };

    case "settings:token":
      return { ...state, tokenSaved: action.saved };

    default:
      return state;
  }
}

function draftQuantity(draft: EditorDraft): number | null {
  return draft.quantity.trim() === "" ? null : parseQuantity(draft.quantity);
}
function draftPrice(draft: EditorDraft): number | null {
  return draft.price.trim() === "" ? null : parsePrice(draft.price);
}

function mergeLinkedItem(products: Product[], sourceId: string): { products: Product[]; selectedId: string } {
  const source = products.find((product) => product.id === sourceId);
  const target = source?.pageId ? products.find((product) => product.id !== sourceId && product.pageId === source.pageId) : null;
  if (!source || !target) return { products, selectedId: sourceId };
  return { products: products.filter((product) => product.id !== sourceId).map((product) => product.id === target.id ? { ...source, id: target.id } : product), selectedId: target.id };
}

const StoreContext = createContext<{
  state: State;
  dispatch: React.Dispatch<Action>;
  categories: typeof CATEGORIES;
} | null>(null);

export function SimProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState, (fallback) => {
    try {
      const raw = localStorage.getItem("sales-studio-design-v1");
      if (!raw) return fallback;
      const saved = JSON.parse(raw);
      if (saved.version !== 1 || !Array.isArray(saved.state?.products) || !saved.state.products.every((product: Product) => typeof product.id === "string" && typeof product.name === "string" && Array.isArray(product.photos))) return fallback;
      const selected = saved.state.products.find((product: Product) => product.id === saved.state.selectedId);
      return { ...fallback, ...saved.state, savingId: null, loadState: "ready",
        saveState: selected?.pending ? "pending" : saved.state.savingId ? "failed" : saved.state.saveState,
        saveMessage: saved.state.savingId ? "The simulated save was interrupted. Your edits are kept." : saved.state.saveMessage };

    } catch { return fallback; }
  });
  useEffect(() => {
    try { localStorage.setItem("sales-studio-design-v1", JSON.stringify({ version: 1, state })); } catch { /* Demo stays usable when browser storage is unavailable. */ }
  }, [state]);
  const value = useMemo(() => ({ state, dispatch, categories: CATEGORIES }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useSim() {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useSim must be used inside SimProvider");
  return context;
}

export { snapshotDraft };

export function hasDraftChanges(product: Product, draft: EditorDraft | null): boolean {
  if (!draft || draft.productId !== product.id) return false;
  return JSON.stringify(draft) !== JSON.stringify(draftFromProduct(product));
}
