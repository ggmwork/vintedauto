import { parsePrice, parseQuantity } from "../lib/model";
import type { EditorDraft, SimControls } from "./sim";
import type { Dispatch } from "react";
import type { Action } from "./sim";

/** Validates the draft, then simulates a Notion save with the selected outcome.
    The entered values are always kept on failure (safe retry). */
export function startSave(
  dispatch: Dispatch<Action>,
  sim: SimControls,
  draft: EditorDraft,
  mode: "quick" | "full" = "quick",
  onSaved?: () => void,
): boolean {
  try {
    if (!draft.name.trim() || draft.name.length > 2000) throw new Error("Enter a product name up to 2000 characters.");
    if (draft.notes.length > 2000) throw new Error("Keep notes within 2000 characters.");
    if (mode === "full" && (!draft.photos.length || !draft.title.trim() || !draft.description.trim())) throw new Error("Add photos, a title and a description to save the full listing. Quick edits can save product details alone.");
    parsePrice(draft.price);
    parseQuantity(draft.quantity);
  } catch (error) {
    dispatch({
      type: "save:done", draft, mode,
      outcome: "failed",
      message: error instanceof Error ? error.message : "Invalid value.",
    });
    return false;
  }
  draft = structuredClone(draft);
  dispatch({ type: "save:start", draft });
  setTimeout(() => {
    if (sim.failNextSave) {
      dispatch({ type: "sim:toggle", key: "failNextSave" });
      dispatch({
        type: "save:done", draft, mode,
        outcome: "failed",
        message: "Notion did not confirm the save (simulated failure). Your edits are kept — review and retry.",
      });
      return;
    }
    if (sim.pendingNextSave) {
      dispatch({ type: "sim:toggle", key: "pendingNextSave" });
      dispatch({
        type: "save:done", draft, mode,
        outcome: "pending",
        message: "Save awaiting confirmation in Notion (simulated).",
      });
      return;
    }
    if (sim.staleConflict) {
      dispatch({
        type: "save:done", draft, mode,
        outcome: "stale",
        message: "This item changed in another editor (simulated).",
      });
      return;
    }
    dispatch({
      type: "save:done", draft, mode,
      outcome: "saved",
      message:
        mode === "quick"
          ? "Saved to Notion (simulated)."
          : "Listing copy and photo order saved to Notion (simulated).",
    });
    onSaved?.();
  }, 850);
  return true;
}
