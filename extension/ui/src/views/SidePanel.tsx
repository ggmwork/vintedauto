import { message } from "../services";
import { ProductPhoto } from "../components/ProductPhoto";
import { ExternalLink, RefreshCw, Send } from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/label";
import { Select } from "../components/ui/select";
import { Separator, StateLine } from "../components/ui/misc";
import { useStudio, hasDraftChanges } from "../store/studio";
import { fillReadiness, isDirty } from "../lib/model";

/* Chrome side panel companion — designed for 360 px width. */
export default function SidePanelPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SidePanel />
    </div>
  );
}

function SidePanel() {
  const { state, dispatch, task, setState, refreshTabs, reload } = useStudio();

  const savedProducts = state.products.filter(
    (product) => product.saved && !product.pending && product.saved.revision === product.revision && product.photos.length > 0,
  );
  const product = state.products.find((item) => item.id === state.panelProductId) ?? savedProducts[0] ?? null;
  const tabId = state.vintedTab && state.vintedTab !== "__none" ? state.vintedTab : "";
  const readiness = product ? fillReadiness(product, Boolean(tabId)) : ["No saved listing available."];
  if (product && hasDraftChanges(product, state.draft)) readiness.push("There are unsaved edits in the workspace.");
  const canFill = readiness.length === 0 && state.fillUnlocked;

  function fill() {
    if (!product?.draftId) return;
    void task("Filling the saved listing…", async () => {
      setState((current) => ({ ...current, fill: { state: "filling", message: null }, fillUnlocked: false }));
      let result;
      try { result = await message("sales-studio:fill", { draftId: product.draftId, revision: product.revision, tabId: Number(tabId) }); }
      catch (error) {
        setState((current) => ({ ...current, fill: { state: "interrupted", message: error instanceof Error ? error.message : "The fill was interrupted. Check Vinted before retrying." } }));
        throw error;
      }
      const success = result.result?.status === "success";
      // The reload writes a general message, so the page's own result goes last.
      try { await reload(null, false); }
      finally { setState((current) => ({ ...current, fill: { state: success ? "filled" : "interrupted", message: result.result?.message ?? "Check the Vinted form before trying another fill." } })); }
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-[360px] flex-1 flex-col">
      <header className="px-4 pt-4 pb-2">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Sales Studio</p>
        <h1 className="text-base font-semibold">Prepare &amp; fill</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">Compact companion for the Vinted listing page.</p>
      </header>

      <div className="space-y-3 px-4 pb-4">
        {state.saveMessage ? <StateLine tone={state.saveState === "failed" ? "destructive" : "muted"}>{state.saveMessage}</StateLine> : null}
        <Field label="Saved listing">
          <Select ariaLabel="Saved listing" value={product?.id ?? ""}
            disabled={state.fill.state === "filling"}
            onValueChange={(id) => dispatch({ type: "panel:product", id })}
            items={state.products.filter((item) => item.saved || item.id === state.panelProductId).map((item) => ({ label: item.name, value: item.id }))} />
          {product ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2">
              <span className="block size-10 shrink-0 overflow-hidden rounded-md bg-photo-bg">
                {product.photos[0] ? (
                  <ProductPhoto photoId={product.photos[0].id} alt="" className="size-full object-contain" />
                ) : null}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{product.listing.title || product.name}</span>
                <span className="block text-[11px] text-muted-foreground">
                  Saved listing · {product.photos.length} photos
                </span>
              </span>
              {isDirty(product) ? <Badge variant="warning" className="ml-auto">Edited</Badge> : null}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
              No saved listing yet. Open the workspace to prepare and save one.
            </p>
          )}
        </Field>

        <Field label="Vinted new-listing tab">
          <Select
            ariaLabel="Vinted new-listing tab"
            value={tabId}
            onValueChange={(value) => dispatch({ type: "panel:tab", tab: value })}
            items={[{ label: "Choose a Vinted tab", value: "" }, ...state.tabs.map((tab) => ({ label: tab.title || tab.url, value: String(tab.id) }))]}
          />
        </Field>

        {/* readiness explains itself next to the action */}
        <div className="space-y-1">
          {readiness.map((issue) => (
            <StateLine key={issue} tone="warning">
              {issue}
            </StateLine>
          ))}
          {readiness.length === 0 ? (
            <StateLine tone="success">Ready: saved revision and compatible tab selected.</StateLine>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => void task("Opening Vinted…", async () => { const result = await message("sales-studio:open-vinted"); await refreshTabs(result.tabId); })}>
            <ExternalLink className="size-3.5" /> Open Vinted
          </Button>
          <Button size="sm" disabled={!canFill || state.fill.state === "filling"} onClick={fill}>
            {state.fill.state === "filling" ? <RefreshCw className="studio-spinner size-3.5" /> : <Send className="size-3.5" />}
            Fill saved listing
          </Button>
        </div>

        {product?.pending?.stage === "metadata" ? (
          <StateLine tone="warning">A product save needs checking. Open the workspace and choose Check product save.</StateLine>
        ) : product?.pending && product.draftId ? (
          <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void task("Discarding pending save…", async () => {
                await SalesStudioNotion.discardPending(product.draftId!);
                await reload(null, false);
              })}
            >
              Discard pending save
            </Button>
            <p className="text-[11px] text-muted-foreground">
              Use this only after you check Notion and see that no listing page was saved. Then save again to retry.
            </p>
          </div>
        ) : null}

        {state.fill.state === "filled" ? (
          <div className="rounded-lg border border-success/30 bg-success-soft p-3">
            <StateLine tone="success">{state.fill.message}</StateLine>
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Send className="size-3" aria-hidden /> Set price and category on Vinted, review the page, then
              submit manually.
            </p>
          </div>
        ) : null}
        {(state.fill.state === "interrupted" || state.fill.state === "filled") ? (
          <div className="rounded-lg border border-warning/40 bg-warning-soft p-3">
            {state.fill.state === "interrupted" ? <StateLine tone="warning">{state.fill.message}</StateLine> : null}
            <Button size="sm" variant="outline" className="mt-2" onClick={() => dispatch({ type: "panel:fill:reset" })}>
              I checked Vinted · allow another fill
            </Button>
          </div>
        ) : null}

        <Separator />

        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={() => {
            void message("vinted-auto:open-inventory");
          }}
        >
          <ExternalLink className="size-3.5" /> Open workspace
        </Button>
        <p className="text-center text-[11px] text-muted-foreground">
          Review the Vinted page before publishing.
        </p>
      </div>
    </div>
  );
}
