import { createRoot } from "react-dom/client";
import { TooltipProvider } from "./components/ui/tooltip";
import { StudioProvider } from "./store/studio";
import SidePanel from "./views/SidePanel";
import "./styles.css";
createRoot(document.getElementById("root")!).render(<StudioProvider mode="panel"><TooltipProvider><SidePanel /></TooltipProvider></StudioProvider>);
