import { useEffect, useState } from "react";
import { Images, LayoutGrid, Settings, FolderOpen, RefreshCw, ImageOff, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "../components/ui/button";
import { Select } from "../components/ui/select";
import { Checkbox } from "../components/ui/checkbox";
import { Tooltip } from "../components/ui/tooltip";
import { StateLine } from "../components/ui/misc";
import { useStudio } from "../store/studio";
import type { SourceFile } from "../services";

export default function PhotosView() {
  const { state, dispatch, task, setState, refreshSources, openPrepared } = useStudio();
  const [page, setPage] = useState(0);
  const roots = state.connection?.sources ?? [];
  const root = roots.find((entry) => entry.id === state.selectedRootId) ?? roots[0];
  const folders = (root?.index ?? []).filter((folder) => state.showArchived || !folder.archived);
  const folder = folders.find((entry) => entry.id === state.selectedFolderId) ?? folders[0];
  const files = folder?.files ?? [];
  const busy = Boolean(state.savingId);
  function choose() {
    const selected = SalesStudioPhotos.choose();
    void task("Connecting photo folder…", async () => { await selected; await refreshSources(); });
  }
  function restore() {
    const handle = state.connection?.project?.handle ?? root?.handle;
    if (!handle) return;
    const granted = SalesStudioPhotos.permission(handle, true);
    void task("Restoring folder access…", async () => {
      if (!await granted) throw new Error("Folder access was denied. Cached working items remain available.");
      await refreshSources();
    });
  }
  function prepare() {
    if (!root || !folder) return;
    void task("Preparing your selected photos…", async () => {
      const prepared = await SalesStudioPhotos.group(root, folder.id, state.selectedPhotoIds,
        (sourceMessage) => setState((value) => ({ ...value, sourceMessage })));
      await openPrepared(prepared, state.intentPageId);
    });
  }
  return <div className="grid min-h-screen grid-cols-[64px_1fr] max-md:grid-cols-1">
    <NavRailInline active="photos" />
    <main className="min-w-0 px-5 py-5 max-md:px-3">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">Photos</h1><p className="mt-1 text-sm text-muted-foreground">Choose photos for one product, then review its listing.</p></div>
        <Button disabled={busy || state.indexing || !state.selectedPhotoIds.length || state.connection?.needsPermission} onClick={prepare}>Prepare {state.selectedPhotoIds.length || ""} selected photos <ArrowRight className="size-4" /></Button>
      </header>
      {state.indexing ? <div className="mb-4"><StateLine tone="info" pending>Photos are being indexed. You can prepare the selected photos when that ends.</StateLine></div> : null}
      <section className="mb-5 rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3"><FolderOpen className="size-4" /><span className="flex-1 text-sm font-medium">{state.connection?.project?.name ?? "Connect your Vendas_Online folder"}</span>
          <Button variant="outline" disabled={busy} onClick={choose}>{state.connection?.project ? "Change folder" : "Connect folder"}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void task("Refreshing photo index…", refreshSources)}><RefreshCw className="size-4" /> Refresh index</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Read-only access to 01_Inbox and 02_Stock. Your source files stay in place.</p>
        {state.connection?.needsPermission ? <Button className="mt-3" variant="outline" disabled={busy} onClick={restore}>Restore folder access</Button> : null}
        <div className="mt-3"><StateLine tone={state.connection?.issues.length ? "warning" : "muted"}>{state.sourceMessage}</StateLine></div>
      </section>
      {roots.length ? <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-40 flex-1"><span className="mb-1 block text-sm font-medium">Photo source</span><Select ariaLabel="Photo source" disabled={busy} value={root?.id ?? ""} items={roots.map((entry) => ({ label: entry.name, value: entry.id }))} onValueChange={(id) => { setPage(0); setState((value) => ({ ...value, selectedRootId: id, selectedFolderId: "", selectedPhotoIds: [] })); }} /></label>
          <label className="min-w-52 flex-[2]"><span className="mb-1 block text-sm font-medium">Source folder</span><Select ariaLabel="Source folder" disabled={busy} value={folder?.id ?? ""} items={folders.map((entry) => ({ label: (entry.archived ? "Archived · " : "") + (entry.path || "Unassigned Inbox photos") + " · " + entry.files.length + " files", value: entry.id }))} onValueChange={(id) => { setPage(0); setState((value) => ({ ...value, selectedFolderId: id, selectedPhotoIds: [] })); }} /></label>
          <label className="flex items-center gap-2 pb-1.5 text-sm"><Checkbox ariaLabel="Browse archived photo sources" disabled={busy} checked={state.showArchived} onCheckedChange={(checked) => setState((value) => ({ ...value, showArchived: checked }))} /> Include archive</label>
        </div>
        <p className="my-3 text-xs text-muted-foreground">{folder?.mixed ? "This folder contains files and subfolders. Only its direct files are shown." : "Select the photos for one item explicitly."}</p>
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">
          {files.slice(page * 12, (page + 1) * 12).map((entry) => <li key={entry.id}><label className="block overflow-hidden rounded-xl border border-border bg-card">
            <div className="aspect-square bg-photo-bg"><SourcePreview entry={entry} /></div>
            <span className="flex items-center gap-2 p-2 text-xs"><Checkbox ariaLabel={"Select " + entry.name} disabled={busy || !entry.supported || state.connection?.needsPermission} checked={state.selectedPhotoIds.includes(entry.id)} onCheckedChange={(checked) => setState((value) => ({ ...value, selectedPhotoIds: checked ? [...value.selectedPhotoIds, entry.id] : value.selectedPhotoIds.filter((id) => id !== entry.id) }))} /><span className="min-w-0 truncate">{entry.name}</span></span>
          </label></li>)}
        </ul>
        {!files.length ? <p className="py-8 text-center text-sm text-muted-foreground">No files in this source folder.</p> : null}
        <div className="mt-4 flex flex-wrap items-center gap-3"><Button variant="outline" disabled={busy || page === 0} onClick={() => setPage(page - 1)}><ArrowLeft className="size-4" /> Previous</Button><span className="text-sm">{files.length ? page * 12 + 1 : 0}–{Math.min((page + 1) * 12, files.length)} of {files.length} · {state.selectedPhotoIds.length} selected</span><Button variant="outline" disabled={busy || (page + 1) * 12 >= files.length} onClick={() => setPage(page + 1)}>Next <ArrowRight className="size-4" /></Button></div>
      </section> : null}
      <section className="mt-5"><h2 className="mb-3 text-base font-semibold">Cached working items</h2><div className="space-y-2">
        {state.products.filter((product) => product.draftId).map((product) => <div key={product.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"><span className="min-w-0 flex-1 truncate text-sm">{product.name || "Untitled item"} · {product.photos.length} photos{product.pending ? " · save awaiting confirmation" : ""}</span><Button variant="outline" disabled={busy} onClick={() => { dispatch({ type: "select", id: product.id }); dispatch({ type: "nav", view: "workspace" }); dispatch({ type: "editor:open" }); }}>Open item</Button></div>)}
        {!state.products.some((product) => product.draftId) ? <p className="text-sm text-muted-foreground">Prepared items will appear here after you select photos.</p> : null}
      </div></section>
      {state.saveState === "failed" ? <div className="mt-4"><StateLine tone="destructive">{state.saveMessage}</StateLine></div> : null}
    </main>
  </div>;
}

function SourcePreview({ entry }: { entry: SourceFile }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    if (entry.supported) void entry.handle.getFile().then((file) => {
      if (!active) return;
      if (file.size > 20 * 1024 * 1024) { setError("Over 20 MB"); return; }
      objectUrl = URL.createObjectURL(file); setUrl(objectUrl);
    }).catch((failure: unknown) => { if (active) setError(SalesStudioPhotos.unavailable(failure)); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [entry]);
  if (url && !error) return <img src={url} alt={entry.name} loading="lazy" className="size-full object-contain" onError={() => setError("Preview unavailable. Make cloud files available offline or convert to JPEG.")} />;
  return <div className="flex size-full flex-col items-center justify-center gap-2 px-3 text-center text-xs text-muted-foreground"><ImageOff className="size-5" />{error || (entry.supported ? "Loading preview…" : "Unsupported file · JPEG, PNG or WebP required")}</div>;
}

export function NavRailInline({ active, onNavigate }: { active: "workspace" | "photos" | "settings"; onNavigate?: (view: "workspace" | "photos" | "settings") => void }) {
  const { state, dispatch } = useStudio();
  return <nav aria-label="Main" className="flex flex-row items-center gap-1 border-b border-border bg-card px-2 py-1 max-md:sticky max-md:top-0 max-md:z-20 md:sticky md:top-0 md:h-screen md:flex-col md:border-r md:border-b-0 md:px-0 md:py-3">
    <div className="mx-1.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-[13px] font-bold text-primary-foreground md:mb-4">SS</div>
    {[{ id: "workspace", label: "Inventory", icon: LayoutGrid }, { id: "photos", label: "Photos", icon: Images }, { id: "settings", label: "Settings", icon: Settings }].map((item) => <Tooltip key={item.id} label={item.label} side="right"><Button aria-label={item.label} aria-current={active === item.id ? "page" : undefined} variant="ghost" size="icon" disabled={Boolean(state.savingId)} className={"size-10 rounded-xl " + (active === item.id ? "bg-primary-soft text-primary" : "text-muted-foreground")} onClick={() => onNavigate ? onNavigate(item.id as typeof active) : dispatch({ type: "nav", view: item.id as typeof active })}><item.icon className="size-4.5" /></Button></Tooltip>)}
  </nav>;
}
