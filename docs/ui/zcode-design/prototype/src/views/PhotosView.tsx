import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ProductPhoto } from "../components/ProductPhoto";
import { ArrowLeft, Check, FolderOpen, ImageOff, Lock, RefreshCw, LayoutGrid, Images, Settings } from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Field } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Separator, StateLine } from "../components/ui/misc";
import { Tooltip } from "../components/ui/tooltip";
import { useSim } from "../store/sim";
import { SOURCE_TREE, CACHED_DRAFTS } from "../data/products";
import { photoTile } from "../data/images";
import { cn } from "../lib/utils";

/* Photos view: source browsing, explicit selection, New product flow. */
export default function PhotosView() {
  const { state, dispatch } = useSim();
  const folders = SOURCE_TREE.filter((folder) => state.showArchived || !folder.archived);
  const folder = folders.find((f) => f.id === state.selectedFolderId) ?? folders[0]!;
  const permissionLost = state.sim.folderPermissionLost;

  return (
    <div className="min-h-screen">
      <div className="grid grid-cols-[64px_1fr] max-md:grid-cols-1">
        <NavRailInline active="photos" />
        <div className="min-w-0">
          <header className="flex flex-wrap items-center gap-3 px-5 pt-5 pb-3 max-md:pl-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-semibold">Photos</h1>
              <p className="text-xs text-muted-foreground">
                Browse Vendas_Online sources and select photos for one item · simulated
              </p>
            </div>
            <Button
              variant="outline"
              disabled={!state.sourceConnected || permissionLost || !folder.files.some((file) => file.supported && state.selectedPhotoIds.includes(file.id))}
              onClick={() => {
                const photos = folder.files
                  .filter((file) => state.selectedPhotoIds.includes(file.id) && file.supported)
                  .map((file) => ({ id: file.photoId ?? file.id, name: file.name }));
                dispatch({ type: "newflow:photos", photos, name: folder.path.split("/").pop() ?? "" });
              }}
            >
              <Check className="size-4" /> Continue with {state.selectedPhotoIds.length} selected
            </Button>
          </header>

          <main className="space-y-4 px-5 pb-10 max-md:px-3">
            {/* source connection */}
            <section className="rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FolderOpen className="size-4 text-muted-foreground" aria-hidden />
                  <p className="text-sm font-medium">
                    {state.sourceConnected ? "Vendas_Online connected" : "No photo source connected"}
                  </p>
                  {state.sourceConnected ? (
                    <Badge variant="success">01_Inbox · 02_Stock</Badge>
                  ) : null}
                </div>
                {state.sourceConnected ? (
                  <Button variant="ghost" size="sm" onClick={() => dispatch({ type: "source:refresh" })}>
                    <RefreshCw className="size-3.5" /> Refresh index (simulated)
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => dispatch({ type: "source:restore" })}>
                    Connect folder
                  </Button>
                )}
              </div>
              {permissionLost ? (
                <div className="mt-3 rounded-lg border border-border bg-warning-soft/50 p-3">
                  <StateLine tone="warning">
                    Read permission to Vendas_Online was lost (simulated). Cached working drafts and prepared
                    photos remain available below.
                  </StateLine>
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => dispatch({ type: "source:restore" })}>
                    <Lock className="size-3.5" /> Restore folder access
                  </Button>
                </div>
              ) : null}
            </section>

            {state.saveMessage === "Photo index refreshed (simulated)." ? <StateLine tone="success">{state.saveMessage}</StateLine> : null}
            {/* cached drafts (always available) */}
            <section className="rounded-2xl border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">Cached working items</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Local browser work — survives reopening; nothing is sent to Notion until an explicit save.
              </p>
              <ul className="mt-3 space-y-1.5">
                {CACHED_DRAFTS.map((draft) => (
                  <li key={draft.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <span className="min-w-0 truncate text-xs">{draft.label}</span>
                    <Button size="sm" variant="outline" onClick={() => {
                      const existing = state.products.find((item) => item.id === draft.id);
                      if (existing) { dispatch({ type: "select", id: existing.id }); dispatch({ type: "nav", view: "workspace" }); return; }
                      dispatch({ type: "product:add", product: {
                        id: draft.id, pageId: draft.pageId, name: "Cachecol de lã", state: "Preparar", categoryId: "acessorios",
                        quantity: 1, price: null, notes: "", photos: [{ id: "cacheador-frente", name: "front.jpg" }, { id: "cacheador-detalhe", name: "detail.jpg" }],
                        listing: { title: "Cachecol de lã", description: "Fictional cached listing for review." },
                        revision: 1, saved: null, pending: draft.pending ? { destination: draft.pageId, stage: "verify" } : null,
                      } });
                    }}>Open item</Button>
                    {draft.pending ? (
                      <Badge variant="warning">Pending save</Badge>
                    ) : (
                      <Badge variant="neutral">Local only</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {state.sourceConnected ? (
              <section className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-52 flex-1">
                    <span className="mb-1 block text-[13px] font-medium">Source folder</span>
                    <Select
                      ariaLabel="Source folder"
                      value={folder.id}
                      onValueChange={(value) => dispatch({ type: "newflow:folder", folderId: value })}
                      items={folders.map((f) => ({
                        label: (f.archived ? "Archived · " : "") + (f.path === "" ? "01_Inbox · loose photos" : f.path) + ` · ${f.files.length} files`,
                        value: f.id,
                      }))}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 pb-1.5 text-[13px]">
                    <Checkbox
                      ariaLabel="Browse archived photo sources"
                      checked={state.showArchived}
                      onCheckedChange={(checked) => dispatch({ type: "newflow:archived", show: checked })}
                    />
                    Include archive (99_Arquivo)
                  </label>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {folder.mixed
                    ? "Mixed folder: only direct files are shown; review grouping manually."
                    : folder.archived
                      ? "Archived photos: browsing only — Notion state is unchanged."
                      : "Select photos for one item explicitly. Folder contents never create or match Notion items automatically."}
                </p>

                <Separator className="my-3" />

                <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">
                  {folder.files.map((file) => {
                    const selected = state.selectedPhotoIds.includes(file.id);
                    const src = file.photoId ? photoTile(file.photoId) : null;
                    return (
                      <li key={file.id}>
                        <label
                          className={cn(
                            "block cursor-pointer overflow-hidden rounded-xl border bg-card transition-colors",
                            selected ? "border-primary" : "border-border hover:border-muted-foreground/40",
                            !file.supported && "cursor-not-allowed opacity-70",
                          )}
                        >
                          <span className="relative block aspect-square bg-photo-bg">
                            {src ? (
                              <ProductPhoto tile={src} alt="" className="size-full object-contain" loading="lazy" />
                            ) : (
                              <span className="grid size-full place-items-center text-muted-foreground">
                                {file.supported ? (
                                  <span className="text-[11px]">No preview</span>
                                ) : (
                                  <span className="flex flex-col items-center gap-1 px-2 text-center text-[11px]">
                                    <ImageOff className="size-4" aria-hidden />
                                    {file.name.match(/\.hei[cf]$/i) ? "HEIC · convert to JPEG" : "Unsupported file"}
                                  </span>
                                )}
                              </span>
                            )}
                            {selected ? (
                              <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                                <Check className="size-3" />
                              </span>
                            ) : null}
                          </span>
                          <span className="flex items-center gap-2 p-2 text-[11px]">
                            <Checkbox
                              ariaLabel={`Select ${file.name}`}
                              checked={selected}
                              onCheckedChange={() => dispatch({ type: "newflow:photo", photoId: file.id })}
                              disabled={!file.supported || permissionLost}
                            />
                            <span className="min-w-0 truncate">{file.name}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {state.selectedPhotoIds.length > 0 ? (
                  <div role="status" className="mt-3">
                    <StateLine tone="info">{state.selectedPhotoIds.length} photo(s) selected.</StateLine>
                  </div>
                ) : null}
              </section>
            ) : null}
          </main>
        </div>
      </div>

      {state.newDraft ? <NewProductDialog /> : null}
    </div>
  );
}

/* Review step before entering details. */
function NewProductDialog() {
  const { state, dispatch } = useSim();
  const draft = state.newDraft!;
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) dispatch({ type: "newflow:clear" }); }}>
      <DialogPrimitive.Portal>
      <DialogPrimitive.Popup className="fixed inset-0 z-[60] overflow-y-auto bg-background outline-none" aria-label="New product">
      <header className="sticky top-0 border-b border-border bg-card px-5 py-3">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Back to photos" onClick={() => dispatch({ type: "newflow:clear" })}>
            <ArrowLeft className="size-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="text-base font-semibold">New product</DialogPrimitive.Title>
            <p className="text-xs text-muted-foreground">
              Review the selected photos, then enter details. Your selected photos stay local until you save to Notion.
            </p>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 px-5 py-5">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">Selected photos ({draft.photos.length})</h2>
          <ul className="mt-3 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(120px,1fr))]">
            {draft.photos.map((photo, index) => (
              <li key={photo.id} className="overflow-hidden rounded-lg border border-border">
                <span className="block aspect-square bg-photo-bg">
                  {photoTile(photo.id) ? (
                    <ProductPhoto tile={photoTile(photo.id)!} alt={`Photo ${index + 1}: ${photo.name}`} className="size-full object-contain" />
                  ) : null}
                </span>
                <p className="truncate p-1.5 text-[11px] text-muted-foreground">{index + 1}. {photo.name}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Photos are associated by their explicit prepared-photo IDs. Folder or product names never create a
            Notion match.
          </p>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">Product and listing</h2>
          <div className="mt-3 grid gap-3">
            <Field label="Product name">
              <Input
                placeholder="e.g. Cachecol de lã"
                value={draft.name}
                onChange={(event) => dispatch({ type: "newflow:photos", photos: draft.photos, name: event.target.value })}
              />
            </Field>
            <StateLine tone="muted">
              Full fields, listing text and photo order continue in the full editor after creation.
            </StateLine>
            <Button
              disabled={draft.photos.length === 0 || draft.name.trim() === ""}
              onClick={() => {
                const id = crypto.randomUUID();
                dispatch({
                  type: "product:add",
                  product: {
                    id,
                    pageId: null,
                    name: draft.name,
                    state: "Preparar",
                    categoryId: null,
                    quantity: 1,
                    price: null,
                    notes: "",
                    photos: draft.photos,
                    listing: { title: "", description: "" },
                    revision: 1,
                    saved: null,
                    pending: null,
                  },
                });
                dispatch({ type: "newflow:clear" });
              }}
            >
              Create working item (local)
            </Button>
            <p className="text-xs text-muted-foreground">
              Simulated: creates a local working item. Saving to Notion is the separate explicit “Save to Stock”.
            </p>
          </div>
        </section>
      </div>
      </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function NavRailInline({ active, onNavigate }: { active: "photos" | "settings" | "workspace"; onNavigate?: (view: "photos" | "settings" | "workspace") => void }) {
  const { state, dispatch } = useSim();
  return (
    <nav
      aria-label="Main"
      className="flex flex-row items-center gap-1 border-b border-border bg-card px-2 py-1 max-md:sticky max-md:top-0 max-md:z-20 md:sticky md:top-0 md:h-screen md:flex-col md:border-r md:border-b-0 md:px-0 md:py-3"
    >
      <div className="mx-1.5 mb-0 grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground md:mb-4">
        SS
      </div>
      {[
        { id: "workspace" as const, label: "Inventory" },
        { id: "photos" as const, label: "Photos" },
        { id: "settings" as const, label: "Settings" },
      ].map((item) => (
        <Tooltip key={item.id} label={item.label} side="right">
          <Button
            variant="ghost"
            size="icon"
            aria-current={active === item.id ? "page" : undefined}
            aria-label={item.label}
            className={cn(
              "size-10 rounded-xl text-muted-foreground",
              active === item.id && "bg-primary-soft text-primary",
            )}
            disabled={Boolean(state.savingId)}
            onClick={() => onNavigate ? onNavigate(item.id) : dispatch({ type: "nav", view: item.id })}
          >
            {item.id === "photos" ? <Images className="size-4.5" /> : item.id === "workspace" ? <LayoutGrid className="size-4.5" /> : <Settings className="size-4.5" />}
          </Button>
        </Tooltip>
      ))}
    </nav>
  );
}
