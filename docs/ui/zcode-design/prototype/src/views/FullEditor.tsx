import type * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ProductPhoto } from "../components/ProductPhoto";
import { useEffect, useRef } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ImageOff,
  Pin,
} from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/label";
import { Input, Textarea } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Separator, StateLine } from "../components/ui/misc";
import { Tooltip } from "../components/ui/tooltip";
import { useSim, hasDraftChanges } from "../store/sim";
import { startSave } from "../store/save-sim";
import { formatPrice, isDirty, listingSaveRequirements } from "../lib/model";
import { photoTile } from "../data/images";
import { CATEGORIES } from "../data/products";
import { SaveStatus } from "./Workspace";

export default function FullEditor({ product, onReturn }: { product: import("../lib/model").Product; onReturn: () => void }) {
  const { state, dispatch } = useSim();
  const draft = state.draft;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  if (!draft) return null;
  const dirty = isDirty(product) || hasDraftChanges(product, draft);
  const requirements = listingSaveRequirements({ ...product, ...mappedDraft(draft) });

  function patch(next: Partial<import("../store/sim").EditorDraft>) {
    dispatch({ type: "draft:update", patch: next });
  }

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onReturn(); }}>
      <DialogPrimitive.Portal>
      <DialogPrimitive.Popup className="fixed inset-0 z-[60] overflow-y-auto scroll-thin bg-background outline-none" aria-label="Full product editor">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-5 py-3">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Back to Inventory" onClick={onReturn}>
            <ArrowLeft className="size-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title render={<h1 />} ref={headingRef} tabIndex={-1} className="truncate text-base font-semibold outline-none">
              {draft.name || "Untitled product"}
            </DialogPrimitive.Title>
            <p className="text-xs text-muted-foreground">Full details · fictional product, simulated saves</p>
          </div>
          {dirty ? <Badge variant="warning">Unsaved</Badge> : <Badge variant="success">Saved</Badge>}
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-4 px-5 py-5 pb-16">
        <Card title="Product fields" hint="Stock properties (simulated Notion schema)">
          <div className="grid gap-3">
            <Field label="Product name">
              <Input value={draft.name} onChange={(event) => patch({ name: event.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
              <Field label="Category">
                <Select
                  ariaLabel="Category"
                  value={draft.categoryId}
                  onValueChange={(value) => patch({ categoryId: value })}
                  items={[{ label: "Uncategorised", value: "" }, ...CATEGORIES.map((c) => ({ label: c.name, value: c.id }))]}
                />
              </Field>
              <Field label="Quantity">
                <Input inputMode="numeric" placeholder="Not set" value={draft.quantity}
                  onChange={(event) => patch({ quantity: event.target.value })} />
              </Field>
              <Field label="Listed price (€)">
                <Input inputMode="decimal" placeholder="Not set" value={draft.price}
                  onChange={(event) => patch({ price: event.target.value })} />
              </Field>
            </div>
            <Field label="Notes" hint="Stored in the Notas property. Max 2000 characters.">
              <Textarea rows={2} value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />
            </Field>
          </div>
        </Card>

        <Card title="Listing text" hint="Filled into Vinted; price and category stay manual on Vinted">
          <div className="grid gap-3">
            <Field label="Vinted title" hint={`${draft.title.length}/100`}>
              <Input maxLength={100} value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
            </Field>
            <Field label="Vinted description" hint={`${draft.description.length}/2000`}>
              <Textarea rows={5} maxLength={2000} value={draft.description}
                onChange={(event) => patch({ description: event.target.value })} />
            </Field>
          </div>
        </Card>

        <Card title="Photos" hint={draft.photos.length > 0 ? "The first photo is the main photo. Order is kept on save." : "No photos linked to this product."}>
          {draft.photos.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              <ImageOff className="mx-auto mb-1.5 size-5" aria-hidden />
              No prepared photos. This product can still be edited and saved — photos can be added later.
            </div>
          ) : (
            <ul className="space-y-2">
              {draft.photos.map((photo, index) => (
                <li key={photo.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-2 max-sm:flex-wrap">
                  <span className="w-5 text-center text-xs text-muted-foreground" aria-hidden>{index + 1}</span>
                  <div className="size-14 shrink-0 overflow-hidden rounded-md bg-photo-bg">
                    {photoTile(photo.id) ? (
                      <ProductPhoto tile={photoTile(photo.id)!} alt={`Photo ${index + 1}: ${photo.name}`} className="size-full object-contain" />
                    ) : null}
                  </div>
                  <p className="min-w-0 flex-1 truncate text-xs">{photo.name}</p>
                  {index === 0 ? <Badge variant="success">Main</Badge> : null}
                  <div className="flex gap-1 max-sm:w-full max-sm:justify-end">
                    <Tooltip label="Move earlier" side="top">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move ${photo.name} earlier`}
                        disabled={index === 0}
                        onClick={() => dispatch({ type: "draft:reorder", index, shift: -1 })}
                      >
                        <ChevronUp className="size-4" />
                      </Button>
                    </Tooltip>
                    <Tooltip label="Move later" side="top">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        aria-label={`Move ${photo.name} later`}
                        disabled={index === draft.photos.length - 1}
                        onClick={() => dispatch({ type: "draft:reorder", index, shift: 1 })}
                      >
                        <ChevronDown className="size-4" />
                      </Button>
                    </Tooltip>
                    <Tooltip label="Set as main photo" side="top">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Set ${photo.name} as main photo`}
                        disabled={index === 0}
                        onClick={() => dispatch({ type: "draft:setMain", index })}
                      >
                        <Pin className="size-4" />
                      </Button>
                    </Tooltip>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Save destination" hint="Choose where this listing is saved.">
          {product.pageId ? (
            <div className="space-y-1.5">
              <StateLine tone="info">
                Linked to this product&apos;s Stock page
                <span className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                  {product.name}
                </span>
              </StateLine>
              <p className="text-xs text-muted-foreground">
                The integration updates the fields you explicitly save on this product.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <Field label="Create in Stock">
                <Select
                  ariaLabel="Save destination"
                  value={draft.destination.mode === "existing" ? draft.destination.pageId : ""}
                  onValueChange={(value) =>
                    patch({ destination: value === "" ? { mode: "new" } : { mode: "existing", pageId: value } })
                  }
                  items={[
                    { label: "A new Stock item", value: "" },
                    ...state.products.filter((item) => item.state === "Preparar" && item.pageId && item.id !== product.id).map((item) => ({ label: `Link to existing · ${item.name}`, value: item.pageId! })),
                  ]}
                />
              </Field>
              <p className="text-xs text-muted-foreground">
                Only current “Preparar” items are offered as destinations, as in the existing workflow.
                Notion creation happens on your explicit save.
              </p>
            </div>
          )}
        </Card>

        <Card title="Validation">
          <ul className="space-y-1 text-xs">
            <li className="flex items-center gap-1.5">
              <Badge variant={draft.photos.length ? "success" : "warning"}>
                {draft.photos.length ? "OK" : "Missing"}
              </Badge>
              Prepared photos ({draft.photos.length})
            </li>
            <li className="flex items-center gap-1.5">
              <Badge variant={draft.title.trim() ? "success" : "warning"}>{draft.title.trim() ? "OK" : "Missing"}</Badge>
              Vinted title
            </li>
            <li className="flex items-center gap-1.5">
              <Badge variant={draft.description.trim() ? "success" : "warning"}>
                {draft.description.trim() ? "OK" : "Missing"}
              </Badge>
              Vinted description
            </li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            {requirements.length === 0
              ? "Ready to save the full listing."
              : `A full listing save needs: ${requirements.join(", ")}. Metadata-only edits still save without photos.`}
          </p>
        </Card>

        <div className="rounded-2xl border border-border bg-card p-4">
          <SaveStatus />
          <Separator className="my-3" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Destination:{" "}
              {draft.destination.mode === "existing"
                ? `existing item ${shortId(draft.destination.pageId)}`
                : product.pageId
                  ? "this product's page"
                  : "new Stock item"}{" "}
              · price {formatPrice(product.price)}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => dispatch({ type: "revert" })}>
                Discard changes
              </Button>
              <Button disabled={state.saveState === "saving" || Boolean(product.pending)} onClick={() => startSave(dispatch, state.sim, draft, "full")}>
                Save to Stock (simulated)
              </Button>
            </div>
          </div>
        </div>
      </div>
      </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  const { state } = useSim();
  const product = state.products.find((item) => item.id === state.selectedId);
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
      <fieldset disabled={Boolean(state.savingId || product?.pending)} className="mt-3 min-w-0">{children}</fieldset>
    </section>
  );
}

function shortId(id: string): string {
  return id.slice(0, 8) + "…";
}

function mappedDraft(draft: import("../store/sim").EditorDraft) {
  return {
    photos: draft.photos,
    listing: { title: draft.title, description: draft.description },
  };
}
