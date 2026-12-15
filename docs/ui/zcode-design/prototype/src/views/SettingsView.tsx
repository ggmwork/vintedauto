import { CheckCircle2, FolderOpen, Link2Off, XCircle } from "lucide-react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/label";
import { Input } from "../components/ui/input";
import { Separator, StateLine } from "../components/ui/misc";
import { useSim } from "../store/sim";
import { NavRailInline } from "./PhotosView";

export default function SettingsView() {
  const { state, dispatch } = useSim();
  return (
    <div className="min-h-screen">
      <div className="grid grid-cols-[64px_1fr] max-md:grid-cols-1">
        <NavRailInline active="settings" />
        <div className="min-w-0">
          <header className="px-5 pt-5 pb-3 max-md:pl-3">
            <h1 className="text-lg font-semibold">Settings</h1>
            <p className="text-xs text-muted-foreground">Connections for this browser · all values fictional</p>
          </header>
          <main className="mx-auto max-w-2xl space-y-4 px-5 pb-10 max-md:px-3">
            <section className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Notion connection</h2>
                {state.sim.connectionError || !state.tokenSaved ? (
                  <Badge variant="destructive">
                    <XCircle className="size-3" /> {state.tokenSaved ? "Connection error" : "Not connected"}
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <CheckCircle2 className="size-3" /> Connected
                  </Badge>
                )}
              </div>
              <div className="mt-3 grid gap-3">
                <Field label="Stock data source ID" hint="The original Stock database data source (fictional).">
                  <Input defaultValue="aaaaaaaa-0000-4000-8000-000000000001" readOnly />
                </Field>
                <Field
                  label="Notion connection token"
                  hint={
                    state.tokenSaved
                      ? "A token is saved on this device and remembered after Chrome restarts. It is not synced."
                      : "No token saved. Enter one to connect."
                  }
                >
                  <Input type="password" placeholder="Leave blank to keep the saved token" readOnly />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => dispatch({ type: "settings:token", saved: true })} disabled={state.tokenSaved}>
                    Save token (simulated)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!state.tokenSaved}
                    onClick={() => dispatch({ type: "settings:token", saved: false })}
                  >
                    <Link2Off className="size-3.5" /> Forget saved token
                  </Button>
                </div>
                {state.tokenSaved ? (
                  <StateLine tone="muted">
                    Token saved in this Chrome profile&apos;s local extension storage (simulated display).
                  </StateLine>
                ) : (
                  <StateLine tone="warning">Saved token removed. Inventory requires a new token.</StateLine>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Photo folder connection</h2>
                {state.sourceConnected ? (
                  <Badge variant="success">
                    <CheckCircle2 className="size-3" /> Vendas_Online
                  </Badge>
                ) : (
                  <Badge variant="warning">Not connected</Badge>
                )}
              </div>
              <div className="mt-3 space-y-2">
                <StateLine tone="muted">
                  Saved parent-folder permission: read-only access to <span className="font-mono">H:\O meu disco\Vendas_Online</span>
                  (fictional path). 01_Inbox and 02_Stock restore on reopening; 01_Inbox-processed is ignored.
                </StateLine>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={state.sourceConnected ? "outline" : "default"}
                    onClick={() => dispatch({ type: "source:restore" })}
                  >
                    <FolderOpen className="size-3.5" />
                    {state.sourceConnected ? "Change project folder" : "Connect Vendas_Online"}
                  </Button>
                </div>
                {state.saveMessage === "Folder access restored (simulated)." ? <StateLine tone="success">{state.saveMessage}</StateLine> : null}
                {state.sim.folderPermissionLost ? (
                  <div className="rounded-lg border border-border bg-warning-soft/50 p-3">
                    <StateLine tone="warning">
                      Permission lost (simulated). Cached drafts and prepared photos remain available.
                    </StateLine>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => dispatch({ type: "source:restore" })}
                    >
                      Restore folder access
                    </Button>
                  </div>
                ) : null}
              </div>
            </section>

            <Separator />
            <p className="text-xs text-muted-foreground">
              Design prototype — operations are simulated locally and no credentials, folders or services are
              contacted.
            </p>
          </main>
        </div>
      </div>
    </div>
  );
}
