import { ProductPhoto } from "../components/ProductPhoto";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  CircleAlert,
  ImageOff,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Dialog, Sheet } from "../components/ui/dialog";
import { Field } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Skeleton, StateLine } from "../components/ui/misc";
import { ActionsMenu } from "../components/ui/menu";
import { NavRailInline } from "./PhotosView";
import { useStudio, hasDraftChanges } from "../store/studio";
import {
  activeFilterCount,
  destinationFor,
  filterInventory,
  formatPrice,
  isDirty,
} from "../lib/model";
import FullEditor from "./FullEditor";
import { cn } from "../lib/utils";

export default function Workspace() {
  const { state, dispatch, save: saveItem, categories } = useStudio();

  const items = useMemo(
    () => (state.loadState === "ready" ? filterInventory(state.products, state.filters, categories) : []),
    [state.loadState, state.products, state.filters, categories],
  );
  const selected = state.selectedId
    ? state.products.find((product) => product.id === state.selectedId) ?? null
    : null;

  const [pendingTarget, setPendingTarget] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [pendingNav, setPendingNav] = useState<"photos" | "settings" | "workspace" | null>(null);
  const scrollMemory = useRef(0);
  const narrow = useMedia("(max-width: 1024px)");

  function requestNavigate(view: "workspace" | "photos" | "settings") {
    if (state.savingId) return;
    if (selected && hasDraftChanges(selected, state.draft)) { setPendingNav(view); return; }
    dispatch({ type: "nav", view });
  }
  function finishNavigation() {
    setPendingTarget(null); setConfirmClose(false); setPendingNav(null);
    if (pendingNav) dispatch({ type: "nav", view: pendingNav });
    else dispatch({ type: "select", id: pendingTarget });
  }
  function requestSelect(id: string | null) {
    if (state.savingId) return;
    if (id === null) { closeDetails(); return; }
    const switching = state.selectedId && state.selectedId !== id;
    const editing = selected ? hasDraftChanges(selected, state.draft) : false;
    if (switching && editing) {
      setPendingTarget(id);
      return;
    }
    dispatch({ type: "select", id });
  }

  function restoreFocusAndScroll() {
    const card = document.querySelector(`[data-card="${state.selectedId}"]`);
    if (card instanceof HTMLElement) card.focus();
    window.scrollTo({ top: scrollMemory.current });
  }

  function closeDetails() {
    if (state.savingId) return;
    const leavingEdited = selected ? hasDraftChanges(selected, state.draft) : false;
    if (leavingEdited) {
      setConfirmClose(true);
      return;
    }
    dispatch({ type: "select", id: null });
    restoreFocusAndScroll();
  }

  return (
    <div className="min-h-screen">
      <div className="grid grid-cols-[64px_1fr] max-md:grid-cols-1">
        <NavRailInline active="workspace" onNavigate={requestNavigate} />
        <div className="min-w-0">
          <header className="flex flex-wrap items-center gap-3 px-5 pt-5 pb-3 max-md:pl-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold tracking-tight">Inventory</h1>
              <p className="text-xs text-muted-foreground">
                {items.length} products · Notion inventory
              </p>
            </div>
            <Button variant="outline" disabled={Boolean(state.savingId)} onClick={() => dispatch({ type: "load:retry" })}>
              <RefreshCw className="size-4" /> Refresh
            </Button>
            <Button
              size="lg"
              onClick={() => {
                requestNavigate("photos");
              }}
            >
              <Plus className="size-4" /> New product
            </Button>
          </header>

          <Toolbar />

          <main className="px-5 pb-10 max-md:px-3">
            {state.indexing ? <div className="pt-3"><StateLine tone="info" pending>Photos are being indexed. You can open and edit products now.</StateLine></div> : null}
            {state.inventoryError && state.loadState === "ready" ? <StateLine tone="warning">Showing the previous inventory. {state.inventoryError}</StateLine> : null}
            {state.loadState === "loading" ? (
              <LoadingGrid />
            ) : state.loadState === "error" ? (
              <div className="mx-auto mt-16 max-w-md rounded-2xl border border-border bg-card p-6 text-center">
                <CircleAlert className="mx-auto mb-2 size-6 text-destructive" />
                <p className="text-sm font-medium">Could not reach Notion</p>
                <StateLine tone="muted">{state.inventoryError ?? "Check your connection settings."}</StateLine>
                <Button className="mt-4" onClick={() => dispatch({ type: "load:retry" })}>
                  Retry connection
                </Button>
                <Button className="mt-4 ml-2" variant="outline" onClick={() => dispatch({ type: "nav", view: "settings" })}>Connection settings</Button>
              </div>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1024px]:grid-cols-1">
                <ProductGrid
                  items={items}
                  selectedId={state.selectedId}
                  onSelect={requestSelect}
                  hasAny={state.products.length > 0}
                />
                <aside className="sticky top-4 hidden max-h-[calc(100vh-32px)] overflow-y-auto rounded-2xl min-[1025px]:block">
                  {selected ? (
                    <QuickPanel product={selected} onClose={closeDetails} onOpenEditor={() => {
                      scrollMemory.current = window.scrollY;
                      dispatch({ type: "editor:open" });
                    }} />
                  ) : (
                    <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
                      Select a product to see its details.
                    </div>
                  )}
                </aside>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* narrow-width detail sheet */}
      <Sheet open={Boolean(selected) && narrow && !state.editorOpen} onOpenChange={(open) => { if (!open) closeDetails(); }} title="Details">
        {selected ? (
          <QuickPanel product={selected} onClose={closeDetails} onOpenEditor={() => dispatch({ type: "editor:open" })} inSheet />
        ) : null}
      </Sheet>

      {/* unsaved-changes decision when switching or closing */}
      <Dialog
        open={pendingTarget !== null || confirmClose || pendingNav !== null}
        onOpenChange={() => { setPendingTarget(null); setConfirmClose(false); setPendingNav(null); }}
        title="Unsaved changes"
        description="This product has changes that are not saved to Notion yet."
        footer={
          <>
            <Button variant="ghost" onClick={() => { setPendingTarget(null); setConfirmClose(false); setPendingNav(null); }}>
              Keep editing
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                dispatch({ type: "revert", onDiscard: finishNavigation });
              }}
            >
              Discard changes
            </Button>
            <Button disabled={state.saveState === "saving" || state.saveState === "pending"}
              onClick={() => {
                if (state.draft) saveItem("quick", finishNavigation);
              }}
            >
              Save &amp; continue
            </Button>
          </>
        }
      ><SaveStatus /></Dialog>

      {state.editorOpen && selected ? (
        <FullEditor
          product={selected}
          onReturn={() => {
            dispatch({ type: "editor:close" });
            restoreFocusAndScroll();
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- toolbar ---------- */

function Toolbar() {
  const { state, dispatch, categories: CATEGORIES, statuses: STATES } = useStudio();
  const active = activeFilterCount(state.filters);
  return (
    <div className="flex flex-wrap items-end gap-2 border-b border-border px-5 pb-3 max-md:px-3">
      <label className="relative min-w-52 flex-1">
        <span className="sr-only">Search products</span>
        <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" aria-hidden />
        <Input
          className="pl-8"
          placeholder="Search name or category"
          value={state.filters.query}
          onChange={(event) => dispatch({ type: "filters:set", patch: { query: event.target.value } })}
        />
      </label>
      <label className="w-40">
        <span className="mb-1 block text-[13px] font-medium">Status</span>
        <Select
          ariaLabel="Filter by status"
          value={state.filters.state}
          onValueChange={(value) => dispatch({ type: "filters:set", patch: { state: value } })}
          items={[{ label: "All statuses", value: "" }, ...STATES.map((state) => ({ label: state, value: state }))]}
        />
      </label>
      <label className="w-40">
        <span className="mb-1 block text-[13px] font-medium">Category</span>
        <Select
          ariaLabel="Filter by category"
          value={state.filters.categoryId}
          onValueChange={(value) => dispatch({ type: "filters:set", patch: { categoryId: value } })}
          items={[{ label: "All categories", value: "" }, ...CATEGORIES.map((c) => ({ label: c.name, value: c.id }))]}
        />
      </label>
      <div className="flex items-center gap-2 pb-0.5">
        {active > 0 ? <Badge variant="warning">{active} active</Badge> : null}
        <Button variant="ghost" size="sm" disabled={active === 0} onClick={() => dispatch({ type: "filters:clear" })}>
          Clear filters
        </Button>
      </div>
    </div>
  );
}

/* ---------- product grid ---------- */

function LoadingGrid() {
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr))]">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="rounded-xl border border-border bg-card p-2">
          <Skeleton className="aspect-square w-full" />
          <Skeleton className="mt-2 h-4 w-3/4" />
          <Skeleton className="mb-1 mt-1.5 h-3 w-1/2" />
        </div>
      ))}
      <p role="status" className="col-span-full text-center text-xs text-muted-foreground">
        Loading inventory from Notion…
      </p>
    </div>
  );
}

function ProductGrid({
  items,
  selectedId,
  onSelect,
  hasAny,
}: {
  items: import("../lib/model").Product[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  hasAny: boolean;
}) {
  if (items.length === 0) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-border bg-card p-6 text-center">
        <p className="text-sm font-medium">{hasAny ? "No products match your filters" : "No products in Stock yet"}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {hasAny
            ? "Try a different search or clear the filters."
            : "Create your first product from a photo selection."}
        </p>
        {hasAny ? <ClearFiltersButton /> : null}
      </div>
    );
  }
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr))]">
      {items.map((product) => (
        <ProductCard key={product.id} product={product} selected={product.id === selectedId} onSelect={onSelect} />
      ))}
    </div>
  );
}

function ClearFiltersButton() {
  const { dispatch } = useStudio();
  return (
    <Button className="mt-3" variant="outline" onClick={() => dispatch({ type: "filters:clear" })}>
      Clear filters
    </Button>
  );
}

function ProductCard({
  product,
  selected,
  onSelect,
}: {
  product: import("../lib/model").Product;
  selected: boolean;
  onSelect: (id: string | null) => void;
}) {
  const { categories: CATEGORIES } = useStudio();
  const src = product.photos[0]?.id;
  const category = CATEGORIES.find((c) => c.id === product.categoryId)?.name ?? "Uncategorised";
  return (
    <div className="relative">
      <button
        type="button"
        data-card={product.id}
        aria-pressed={selected}
        onClick={() => onSelect(selected ? null : product.id)}
        className={cn(
          "w-full overflow-hidden rounded-xl border bg-card text-left transition-shadow outline-none hover:shadow-sm",
          selected ? "border-primary shadow-[0_0_0_2px_var(--color-primary-soft)]" : "border-border",
        )}
      >
        <div className="relative aspect-square w-full bg-photo-bg">
          {src ? (
            <ProductPhoto photoId={src} alt={`Photo of ${product.name}`} className="size-full object-contain" />
          ) : (
            <div className="grid size-full place-items-center text-muted-foreground">
              <span className="flex flex-col items-center gap-1.5 text-xs">
                <ImageOff className="size-5" aria-hidden />
                No photos linked
              </span>
            </div>
          )}
          <span className="absolute top-2 left-2">
            <StatusBadge state={product.state} />
          </span>
        </div>
        <div className="p-2.5">
          <p className="line-clamp-2 min-h-9 text-sm leading-5 font-medium">{product.name}</p>
          <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate">{category}</span>
            <span className="font-medium text-foreground">{formatPrice(product.price)}</span>
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            {product.photos.length > 0 ? `${product.photos.length} photos` : "No photos"}
            {product.saved && isDirty(product) ? <Badge variant="warning" className="ml-auto">Edited</Badge> : null}
            {product.pending ? <Badge variant="warning" className="ml-auto">Pending</Badge> : null}
          </p>
        </div>
      </button>
      <div className="absolute top-2 right-2">
        <ActionsMenu
          label={`Actions for ${product.name}`}
          trigger={
            <Button variant="outline" size="icon-sm" className="bg-card">
              <MoreHorizontal className="size-4" />
            </Button>
          }
          items={[
            { label: "Open details", onSelect: () => onSelect(product.id) },
            
          ]}
        />
      </div>
    </div>
  );
}

export function StatusBadge({ state }: { state: string }) {
  return (
    <Badge variant={state === "Preparar" ? "warning" : state === "Publicado" ? "success" : "neutral"}>
      {state}
    </Badge>
  );
}

/* ---------- quick-edit panel ---------- */

function QuickPanel({
  product,
  onClose,
  onOpenEditor,
  inSheet = false,
}: {
  product: import("../lib/model").Product;
  onClose: () => void;
  onOpenEditor: () => void;
  inSheet?: boolean;
}) {
  const { state, dispatch, save: saveItem, categories: CATEGORIES, fields } = useStudio();
  const draft = state.draft;
  const [error, setError] = useState<string | null>(null);
  const destination = destinationFor(product);

  function patch(next: Partial<import("../store/studio").EditorDraft>) {
    dispatch({ type: "draft:update", patch: next });
  }

  function save() {
    if (!draft) return;
    setError(null);
    saveItem("quick");
  }

  return (
    <section
      aria-label="Product details"
      className={inSheet ? "bg-card" : "rounded-2xl border border-border bg-card p-4"}
    >
      {!inSheet ? (
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Details</h2>
          <Button variant="ghost" size="icon-sm" aria-label="Close details" onClick={onClose}>
            <ChevronLeft className="size-4" />
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <div className="relative mx-auto w-52 max-w-full shrink-0 overflow-hidden rounded-lg bg-photo-bg">
          <div className="aspect-square w-full">
            {product.photos[0] ? (
              <ProductPhoto
                photoId={product.photos[0].id}
                alt={`Main photo of ${product.name}`}
                className="size-full object-contain"
              />
            ) : (
              <div className="grid size-full place-items-center text-muted-foreground">
                <ImageOff className="size-4" aria-hidden />
              </div>
            )}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <StatusBadge state={product.state} />
          <p className="mt-1.5 line-clamp-2 text-sm font-medium">{product.name}</p>
          <p className="text-xs text-muted-foreground">
            {product.photos.length > 0
              ? `${product.photos.length} photos · order in full details`
              : "No photos linked"}
          </p>
        </div>
      </div>

      <fieldset disabled={state.saveState === "saving" || Boolean(product.pending)} className="mt-4 grid gap-3">
        <Field label="Product name">
          <Input value={draft?.name ?? ""} onChange={(event) => patch({ name: event.target.value })} />
        </Field>
        <Field label="Category">
          <Select
            ariaLabel="Category"
            disabled={!fields.category}
            value={draft?.categoryId ?? ""}
            onValueChange={(value) => patch({ categoryId: value })}
            items={[{ label: "Uncategorised", value: "" }, ...(draft?.categoryId && !CATEGORIES.some((c) => c.id === draft.categoryId) ? [{ label: "Saved category (unavailable)", value: draft.categoryId }] : []), ...CATEGORIES.map((c) => ({ label: c.name, value: c.id }))]}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity">
            <Input
              inputMode="numeric"
              disabled={!fields.quantity}
              value={draft?.quantity ?? ""}
              onChange={(event) => patch({ quantity: event.target.value })}
              placeholder="Not set"
            />
          </Field>
          <Field label="Listed price">
            <Input
              inputMode="decimal"
              disabled={!fields.price}
              value={draft?.price ?? ""}
              onChange={(event) => patch({ price: event.target.value })}
              placeholder="Not set"
            />
          </Field>
        </div>
        <Field label="Notes" hint="Notes are edited in full details.">
          <p className="rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
            {product.notes === "" ? "No notes" : product.notes}
          </p>
        </Field>
        <p className="text-xs text-muted-foreground">
          Saves to:{" "}
          {destination.mode === "existing" ? "this product's Stock page (linked)" : "a new Stock item"}
        </p>
      </fieldset>

      <div className="mt-4">
        <SaveStatus />
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={save} disabled={state.saveState === "saving" || Boolean(product.pending)}>
          {product.pageId ? "Save changes" : "Save working copy"}
        </Button>
        <Button variant="outline" onClick={onOpenEditor}>
          Open full details
        </Button>
      </div>
      {error ? <StateLine tone="destructive">{error}</StateLine> : null}
    </section>
  );
}

/** Shared save-state treatment (quick panel + full editor). */
export function SaveStatus() {
  const { state, dispatch, retry } = useStudio();
  const { saveState, saveMessage } = state;
  const pendingProduct = state.products.find((product) => product.id === state.selectedId);
  if (saveState === "saving") {
    return <StateLine tone="info" pending>Saving to Notion…</StateLine>;
  }
  if (saveState === "saved") {
    return <StateLine tone="success">{saveMessage ?? "Saved to Notion."}</StateLine>;
  }
  if (saveState === "failed") {
    return (
      <div className="space-y-1.5">
        <StateLine tone="destructive">
          {saveMessage ?? "The save failed. Your edits are kept."}
        </StateLine>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (state.draft) retry();
          }}
        >
          Retry save
        </Button>
      </div>
    );
  }
  if (saveState === "pending") {
    return (
      <div className="space-y-1.5">
        <StateLine tone="warning" pending>
          {saveMessage || "Save awaiting confirmation in Notion. Your working copy is kept."}
        </StateLine>
        <Button size="sm" variant="outline" onClick={() => dispatch({ type: "save:recover" })}>
          {pendingProduct?.pending?.stage === "metadata" ? "Check product save" : "Check saved listing"}
        </Button>
        {pendingProduct?.pending?.stage === "metadata" ? <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "conflict:reload" })}>Use current Notion values</Button> : null}
        {pendingProduct?.pending?.stage !== "metadata" ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "save:discard" })}>
              Discard pending save
            </Button>
            <p className="text-xs text-muted-foreground">
              Use Discard only after you check Notion and see that no page or listing was saved. Then save again to retry.
            </p>
          </>
        ) : null}
      </div>
    );
  }
  if (saveState === "stale") {
    return (
      <div className="space-y-1.5">
        <StateLine tone="destructive">
          This item changed in another editor. Reload the saved version or keep your edits.
        </StateLine>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "conflict:reload" })}>
            Reload saved version
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "conflict:keep" })}>
            Keep my edits
          </Button>
        </div>
      </div>
    );
  }
  const selected = state.products.find((p) => p.id === state.selectedId);
  return (
    <StateLine tone={selected && (isDirty(selected) || hasDraftChanges(selected, state.draft)) ? "warning" : "muted"}>
      {selected && (isDirty(selected) || hasDraftChanges(selected, state.draft))
        ? "Unsaved local changes in this browser."
        : "All changes saved to Notion."}
    </StateLine>
  );
}

/* ---------- helpers ---------- */

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
