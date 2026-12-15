import { createRoot } from "react-dom/client";
import { TooltipProvider } from "./components/ui/tooltip";
import { StudioProvider, useStudio } from "./store/studio";
import Workspace from "./views/Workspace";
import Photos from "./views/PhotosView";
import Settings from "./views/SettingsView";
import "./styles.css";

function App() {
  const { state } = useStudio();
  if (state.view === "photos") return <Photos />;
  if (state.view === "settings") return <Settings />;
  return <Workspace />;
}
createRoot(document.getElementById("root")!).render(<StudioProvider mode="workspace"><TooltipProvider><App /></TooltipProvider></StudioProvider>);
