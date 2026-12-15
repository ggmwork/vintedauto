import { useState } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Field } from "../components/ui/label";
import { StateLine } from "../components/ui/misc";
import { NavRailInline } from "./PhotosView";
import { useStudio } from "../store/studio";

export default function SettingsView() {
  const { state, task, reload, refreshSources, forgetToken } = useStudio();
  const [sourceId, setSourceId] = useState(state.sourceId);
  const [token, setToken] = useState("");
  const busy = Boolean(state.savingId);
  return <div className="grid min-h-screen grid-cols-[64px_1fr] max-md:grid-cols-1"><NavRailInline active="settings" /><main className="min-w-0 px-5 py-5 max-md:px-3">
    <header className="mb-5"><h1 className="text-2xl font-semibold tracking-tight">Settings</h1><p className="mt-1 text-sm text-muted-foreground">Connections for this browser.</p></header>
    <div className="max-w-2xl space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-4 text-base font-semibold">Notion connection</h2><form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        void task("Saving your connection…", async () => {
          if (!SalesStudioNotion.uuid(sourceId.trim())) throw new Error("Enter the Stock data source ID.");
          await SalesStudioNotion.saveConnection(sourceId.trim(), token);
          setToken("");
          await reload();
        });
      }}>
        <Field label="Stock data source ID"><Input id="inventory-source" required value={sourceId} disabled={busy} onChange={(event) => setSourceId(event.target.value)} /></Field>
        <Field label="Notion connection token" hint={state.tokenSaved ? "Saved on this device and remembered after Chrome restarts. Leave blank to keep it." : "Share your Stock database with the connection, then enter its token."}><Input id="inventory-token" type="password" autoComplete="off" value={token} disabled={busy} onChange={(event) => setToken(event.target.value)} /></Field>
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>Save connection</Button><Button id="inventory-forget-token" type="button" variant="outline" disabled={busy || !state.tokenSaved} onClick={() => void task("Forgetting saved token…", forgetToken)}>Forget saved token</Button></div>
      </form><div className="mt-4"><StateLine tone={state.inventoryError ? "warning" : "muted"}>{state.inventoryError || (state.tokenSaved ? "Token saved in trusted local extension storage." : "No token saved.")}</StateLine></div></section>
      <section className="rounded-2xl border border-border bg-card p-5"><h2 className="mb-3 text-base font-semibold">Photo folder connection</h2><p className="mb-3 text-sm">{state.connection?.project?.name ?? "No parent folder connected"}</p><p className="mb-4 text-sm text-muted-foreground">Choose the Vendas_Online parent folder containing 01_Inbox and 02_Stock.</p><Button variant="outline" disabled={busy} onClick={() => {
        const selection = SalesStudioPhotos.choose();
        void task("Connecting photo folder…", async () => { await selection; await refreshSources(); });
      }}>{state.connection?.project ? "Change project folder" : "Connect photo folder"}</Button><p className="mt-3 text-xs text-muted-foreground">Photos are read only. Cached prepared photos remain available when the drive is disconnected.</p></section>
      {state.saveMessage ? <StateLine tone={state.saveState === "failed" ? "destructive" : "muted"}>{state.saveMessage}</StateLine> : null}
      <details><summary className="cursor-pointer text-sm text-muted-foreground">Advanced</summary><a className="mt-3 block text-sm underline" href="inventory-legacy.html" target="_blank" rel="noreferrer">Open previous workspace</a></details>
    </div>
  </main></div>;
}
