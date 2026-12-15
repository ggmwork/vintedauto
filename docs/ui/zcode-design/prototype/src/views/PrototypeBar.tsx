import { Check, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "../components/ui/button";
import { ActionsMenu } from "../components/ui/menu";
import { useSim, type SimControls } from "../store/sim";

const SIM_OPTIONS: { key: keyof SimControls; label: string }[] = [
  { key: "emptyInventory", label: "Empty inventory" },
  { key: "failNextSave", label: "Fail next save" },
  { key: "pendingNextSave", label: "Pending confirmation on next save" },
  { key: "staleConflict", label: "Stale-edit conflict on next save" },
  { key: "connectionError", label: "Notion connection error" },
  { key: "folderPermissionLost", label: "Photo folder permission lost" },
  { key: "failNextFill", label: "Interrupt next Vinted fill" },
];

/** Prototype-only control strip. Clearly not part of the product canvas; hidden with ?clean=1. */
export default function PrototypeBar({ route }: { route: string }) {
  const { state, dispatch } = useSim();
  const activeCount = Object.values(state.sim).filter(Boolean).length;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-foreground px-3 py-1.5 text-xs text-background">
      <span className="font-medium">Design prototype · all data fictional, all saves simulated</span>
      <span className="mx-1 opacity-40">|</span>
      <a className="rounded px-1.5 py-0.5 hover:bg-white/10 aria-[current=true]:bg-white/20" aria-current={route !== "sidepanel"} href="#/">
        Workspace
      </a>
      <a className="rounded px-1.5 py-0.5 hover:bg-white/10 aria-[current=true]:bg-white/20" aria-current={route === "sidepanel"} href="#/sidepanel">
        Side panel 360
      </a>
      <span className="mx-1 opacity-40">|</span>
      <span className="flex items-center gap-1">
        <ActionsMenu
          label="Simulation controls"
          trigger={
            <Button variant="ghost" size="sm" className="text-background hover:bg-white/10 aria-expanded:bg-white/20">
              <SlidersHorizontal className="size-3.5" /> Simulate {activeCount > 0 ? `(${activeCount})` : ""}
            </Button>
          }
          items={SIM_OPTIONS.map((option) => ({
            label: option.label,
            onSelect: () => dispatch({ type: "sim:toggle", key: option.key }),
            icon: state.sim[option.key] ? <Check className="size-3.5 text-success" /> : <span className="inline-block size-3.5" />,
          }))}
        />
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto text-background hover:bg-white/10"
        onClick={() => {
          localStorage.removeItem("sales-studio-design-v1");
          window.location.hash = "#/";
          window.location.reload();
        }}
      >
        <RotateCcw className="size-3.5" /> Reset demo
      </Button>
    </div>
  );
}
