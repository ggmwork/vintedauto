import { ProductPhoto } from "../components/ProductPhoto";
import { ExternalLink, RefreshCw, Send } from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/label";
import { Select } from "../components/ui/select";
import { Separator, StateLine } from "../components/ui/misc";
import { useSim, hasDraftChanges } from "../store/sim";
import { fillReadiness, isDirty } from "../lib/model";
import { photoTile } from "../data/images";

/* Chrome side panel companion — designed for 360 px width. */
export default function SidePanelPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SidePanel />
    </div>
  );
}

function SidePanel() {
  const { state, dispatch } = useSim();

  /* The panel fills the most recent saved listing; fictionally the first saved one. */
  const savedProducts = state.products.filter(
    (product) => product.saved && !product.pending && product.saved.revision === product.revision && product.photos.length > 0,
  );
  const product = state.products.find((item) => item.id === state.panelProductId) ?? savedProducts[0] ?? null;
  const tabId = state.vintedTab && state.vintedTab !== "__none" ? state.vintedTab : "";
  const readiness = product ? fillReadiness(product, Boolean(tabId)) : ["No saved listing available."];
  if (product && hasDraftChanges(product, state.draft)) readiness.push("There are unsaved edits in the workspace.");
  const canFill = readiness.length === 0 && state.fillUnlocked;

  function fill() {
    dispatch({ type: "panel:fill:start" });
    setTimeout(() => {
      if (state.sim.failNextFill) {
        dispatch({ type: "sim:toggle", key: "failNextFill" });
        dispatch({
          type: "panel:fill:done",
          outcome: "interrupted",
          message: "The fill was interrupted (simulated). Check the Vinted page, then allow another fill.",
        });
        return;
      }
      dispatch({
        type: "panel:fill:done",
        outcome: "filled",
        message: "Filled title, description and ordered photos. Review the page and submit manually.",
      });
    }, 900);
  }

  return (
    <div className="mx-auto flex w-full max-w-[360px] flex-1 flex-col">
      <header className="px-4 pt-4 pb-2">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Sales Studio</p>
        <h1 className="text-base font-semibold">Prepare &amp; fill</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">Compact companion for the Vinted listing page.</p>
      </header>

      <div className="space-y-3 px-4 pb-4">
        <Field label="Saved listing">
          <Select ariaLabel="Saved listing" value={product?.id ?? ""}
            disabled={state.fill.state === "filling"}
            onValueChange={(id) => dispatch({ type: "panel:product", id })}
            items={state.products.filter((item) => item.saved || item.id === state.panelProductId).map((item) => ({ label: item.name, value: item.id }))} />
          {product ? (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-2">
              <span className="block size-10 shrink-0 overflow-hidden rounded-md bg-photo-bg">
                {product.photos[0] && photoTile(product.photos[0].id) ? (
                  <ProductPhoto tile={photoTile(product.photos[0].id)!} alt="" className="size-full object-contain" />
                ) : null}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{product.listing.title || product.name}</span>
                <span className="block text-[11px] text-muted-foreground">
                  Saved revision {product.saved?.revision} · {product.photos.length} photos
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
            items={[
              { label: "Choose a Vinted tab", value: "" },
              { label: "Novo anúncio — Vinted.pt", value: "tab-1" },
            ]}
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
          <Button size="sm" variant="outline" onClick={() => dispatch({ type: "panel:tab", tab: "tab-1" })}>
            <ExternalLink className="size-3.5" /> Open Vinted
          </Button>
          <Button size="sm" disabled={!canFill || state.fill.state === "filling"} onClick={fill}>
            {state.fill.state === "filling" ? <RefreshCw className="sim-spinner size-3.5" /> : <Send className="size-3.5" />}
            Fill saved listing
          </Button>
        </div>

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
            window.location.hash = "#/";
          }}
        >
          <ExternalLink className="size-3.5" /> Open workspace
        </Button>
        <p className="text-center text-[11px] text-muted-foreground">
          Design prototype — fills and listings are simulated.
        </p>
      </div>
    </div>
  );
}
