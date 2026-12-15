import { useEffect, useState } from "react";
import { SimProvider, useSim } from "./store/sim";
import { TooltipProvider } from "./components/ui/tooltip";
import PrototypeBar from "./views/PrototypeBar";
import Workspace from "./views/Workspace";
import PhotosView from "./views/PhotosView";
import SettingsView from "./views/SettingsView";
import SidePanelPage from "./views/SidePanel";

function useHashRoute(): { route: string; clean: boolean } {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const path = hash.replace(/^#\/?/, "").split("?")[0]!;
  const query = hash.split("?")[1] ?? "";
  return { route: path, clean: new URLSearchParams(query).has("clean") };
}

export default function App() {
  const { route, clean } = useHashRoute();
  return (
    <SimProvider>
      <TooltipProvider>
        {!clean ? <PrototypeBar route={route} /> : null}
        {route === "sidepanel" ? <SidePanelPage /> : <NavSwitch />}
      </TooltipProvider>
    </SimProvider>
  );
}

function NavSwitch() {
  const { state } = useSim();
  if (state.view === "photos") return <PhotosView />;
  if (state.view === "settings") return <SettingsView />;
  return <Workspace />;
}
