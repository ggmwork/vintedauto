import { Checkbox } from "../components/ui/checkbox";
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
import { useStudio, hasDraftChanges } from "../store/studio";
import { formatPrice, isDirty, listingSaveRequirements } from "../lib/model";
import { SaveStatus } from "./Workspace";

export default function FullEditor({ product, onReturn }: { product: import("../lib/model").Product; onReturn: () => void }) {
  const { state, dispatch, save: saveItem, categories: CATEGORIES, drafts, attachPhotos, fields, task, reload } = useStudio();
  const draft = state.draft;
  const core = drafts.find((item) => item.id === product.draftId);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  if (!draft) return null;
  const dirty = isDirty(product) || hasDraftChanges(product, draft);
  const requirements = listingSaveRequirements({ ...product, ...mappedDraft(draft) });

  const labels = { name: "name", categoryId: "category", quantity: "quantity", price: "price", notes: "notes" };
  const shown = (key: keyof typeof labels, value: string | number | null) => {
    const text = key === "categoryId" ? CATEGORIES.find((entry) => entry.id === value)?.name ?? value : value;
    return text === null || text === "" ? "empty" : "\"" + text + "\"";
  };
  const unsure = product.pageId ? (Object.keys(draft.unsure ?? {}) as (keyof typeof labels)[]).map((key) => ({ key, text: labels[key] + ": " + shown(key, draft[key]) + " (Notion has " + shown(key, product[key]) + ")" })) : [];

  function patch(next: Partial<import("../store/studio").EditorDraft>) {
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
            <p className="text-xs text-muted-foreground">Full details</p>
          </div>
          {dirty ? <Badge variant="warning">Unsaved</Badge> : <Badge variant="success">Saved</Badge>}
        </div>
      </header>

      <div className="mx-auto max-w-3xl space-y-4 px-5 py-5 pb-16">
        <Card title="Product fields" hint="Product details in Notion">
          <div className="grid gap-3">
            <Field label="Product name">
              <Input value={draft.name} onChange={(event) => patch({ name: event.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
              <Field label="Category">
                <Select
                  ariaLabel="Category"
                  disabled={!fields.category}
                  value={draft.categoryId}
                  onValueChange={(value) => patch({ categoryId: value })}
                  items={[{ label: "Uncategorised", value: "" }, ...(draft.categoryId && !CATEGORIES.some((c) => c.id === draft.categoryId) ? [{ label: "Saved category (unavailable)", value: draft.categoryId }] : []), ...CATEGORIES.map((c) => ({ label: c.name, value: c.id }))]}
                />
              </Field>
              <Field label="Quantity">
                <Input disabled={!fields.quantity} inputMode="numeric" placeholder="Not set" value={draft.quantity}
                  onChange={(event) => patch({ quantity: event.target.value })} />
              </Field>
              <Field label="Listed price (€)">
                <Input disabled={!fields.price} inputMode="decimal" placeholder="Not set" value={draft.price}
                  onChange={(event) => patch({ price: event.target.value })} />
              </Field>
            </div>
            <Field label="Notes" hint="Stored in the Notas property. Max 2000 characters.">
              <Textarea disabled={!fields.notes} rows={2} value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />
            </Field>
          </div>
        </Card>

        {core?.issues.length ? <Card title="Photo checks"><ul className="space-y-1 text-sm">{core.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul><label className="mt-3 flex items-center gap-2 text-sm"><Checkbox ariaLabel="Excluded files reviewed" checked={draft.acknowledged || core.acknowledged} onCheckedChange={(checked) => patch({ acknowledged: checked })} />I reviewed the excluded files.</label></Card> : null}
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

        {product.draftId ? <Button variant="outline" disabled={Boolean(state.savingId || state.indexing || product.pending) || hasDraftChanges(product, draft)} onClick={() => void task("Checking selected source photos…", async () => { await SalesStudioPhotos.refreshDraft(product.draftId!); await reload(product.id, false); })}>Refresh selected photos</Button> : null}
        {product.draftId && state.indexing ? <StateLine tone="info" pending>Photos are being indexed. You can refresh the selected photos when that ends.</StateLine> : null}
        <Card title="Photos" hint={draft.photos.length > 0 ? "The first photo is the main photo. Order is kept on save." : "No photos linked to this product."}>
          {draft.photos.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              <ImageOff className="mx-auto mb-1.5 size-5" aria-hidden />
              <p>No prepared photos. Product details can be saved from the quick editor.</p>
              <Button className="mt-3" variant="outline" disabled={product.state !== "Preparar" && !product.draftId} onClick={attachPhotos}>Choose photos for this product</Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {draft.photos.map((photo, index) => (
                <li key={photo.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-2 max-sm:flex-wrap">
                  <span className="w-5 text-center text-xs text-muted-foreground" aria-hidden>{index + 1}</span>
                  <div className="size-14 shrink-0 overflow-hidden rounded-md bg-photo-bg">
                    {photo.id ? (
                      <ProductPhoto photoId={photo.id} alt={`Photo ${index + 1}: ${photo.name}`} className="size-full object-contain" />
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
                Saving the listing also saves the product fields you changed.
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
          {unsure.length ? <label className="mb-3 flex items-start gap-2 text-sm"><Checkbox ariaLabel="Send values from an earlier session" checked={draft.updateFields} onCheckedChange={(checked) => patch({ updateFields: checked })} /><span>Also send all of these values from an earlier session to Notion:<span className="my-1 block">{unsure.map(({ key, text }) => <span key={key} className="block break-words">{text}</span>)}</span>They may not be changes you typed, so they are not sent unless you tick this box. To send only one of them, type it again.</span></label> : null}
          {!product.pageId && draft.destination.mode === "existing" ? <label className="mb-3 flex items-start gap-2 text-sm"><Checkbox ariaLabel="Also update Notion product details" checked={draft.updateFields} onCheckedChange={(checked) => patch({ updateFields: checked })} /><span>Also replace this product&apos;s name, category, quantity, price and notes in Notion with the values above. Otherwise only the listing text and photo order are saved, and fields you typed stay here as unsaved changes.</span></label> : null}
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
              <Button disabled={state.saveState === "saving" || Boolean(product.pending)} onClick={() => saveItem("full")}>
                Save listing to Notion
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
  const { state } = useStudio();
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

function mappedDraft(draft: import("../store/studio").EditorDraft) {
  return {
    photos: draft.photos,
    listing: { title: draft.title, description: draft.description },
  };
}
