/* global chrome */
(() => {
  const get = (id) => document.getElementById("studio-panel-" + id);
  let busy = false;
  function status(message) { get("status").textContent = message; }
  async function message(type, args = {}) {
    const result = await chrome.runtime.sendMessage({ type, ...args });
    if (!result?.ok) throw new Error(result?.message || "The extension could not finish the request.");
    return result;
  }
  async function refresh(selectedTab) {
    const previous = get("draft").value;
    const drafts = (await globalThis.SalesStudioStore.read("drafts")).filter((draft) =>
      draft.pageId && draft.saved?.revision === draft.revision && !draft.pending);
    get("draft").replaceChildren(new Option("Choose a saved listing", ""),
      ...drafts.map((draft) => new Option(draft.title || draft.folderName, draft.id)));
    if (previous) get("draft").value = previous;
    const { tabs } = await message("sales-studio:list-vinted-tabs");
    const previousTab = selectedTab ?? Number(get("tab").value);
    get("tab").replaceChildren(new Option("Choose a Vinted tab", ""),
      ...tabs.map((tab) => new Option(tab.title || tab.url, String(tab.id))));
    if (previousTab) get("tab").value = String(previousTab);
    status(drafts.length ? "Choose a saved listing and the Vinted tab." : "Open the workspace to prepare and save a listing to Notion.");
  }
  async function run(task) {
    if (busy) return;
    busy = true;
    for (const id of ["fill", "refresh", "open-vinted", "draft", "tab"]) get(id).disabled = true;
    try { await task(); } catch (error) { status(error.message); }
    finally {
      busy = false;
      for (const id of ["fill", "refresh", "open-vinted", "draft", "tab"]) get(id).disabled = false;
    }
  }
  document.getElementById("studio-open-workspace").addEventListener("click", () => run(() => message("vinted-auto:open-inventory")));
  get("refresh").addEventListener("click", () => run(() => refresh()));
  get("open-vinted").addEventListener("click", () => run(async () => {
    const result = await message("sales-studio:open-vinted"); await refresh(result.tabId);
  }));
  get("fill").addEventListener("click", () => run(async () => {
    const draft = await globalThis.SalesStudioStore.read("drafts", get("draft").value);
    if (!draft) throw new Error("Choose a saved listing.");
    status("Filling the saved revision…");
    const result = await message("sales-studio:fill", {
      draftId: draft.id, revision: draft.revision, tabId: Number(get("tab").value),
    });
    status(result.result.message);
  }));
  run(() => refresh());
})();
