/* global chrome */
(() => {
  const store = globalThis.SalesStudioStore;
  const photos = globalThis.SalesStudioPhotos;
  const notion = globalThis.SalesStudioNotion;
  const get = (id) => document.getElementById("studio-" + id);
  let current;
  let targetOwner;
  let busy = false;
  let roots = [];
  let connection;
  let candidate;
  let selected = new Set();
  let trayPage = 0;
  let trayUrls = [];
  let objectUrls = [];
  let edits = Promise.resolve();
  let editFailure;

  function status(message, error = false) {
    get("status").textContent = message;
    get("status").classList.toggle("inventory-error", error);
  }
  function controls() {
    const pending = Boolean(current?.pending);
    get("fill").disabled = busy || Boolean(editFailure) || !current?.pageId ||
      current.saved?.revision !== current.revision || pending;
    get("save-stock").disabled = busy || !current?.photos.length || Boolean(editFailure);
    get("save-stock").textContent = pending ? "Check / finish saved listing" : "Save to Stock";
    get("stock-fields").disabled = busy || pending;
    get("title").disabled = get("description").disabled = busy || pending;
    get("ack").disabled = get("update").disabled = busy || pending;
    get("target").disabled = busy || pending || Boolean(current?.pageId);
    get("reset-fill").hidden = !current?.fillAttempt;
    get("discard-pending").hidden = !pending;
    get("discard-pending").disabled = busy || !pending;
    get("saved-state").textContent = pending ? "The previous save is pending confirmation in Notion." :
      current && current.saved?.revision === current.revision ? "Listing copy and photo references are saved in Notion. Stock properties were " +
        (current.savedFieldsUpdated ? "updated with this save." : "left unchanged.") :
      "Working copy is local to this browser. Save this revision to Notion before filling.";
    for (const id of ["choose", "reconnect", "scan", "item", "root", "source-folder", "archives", "save-local", "open-vinted", "refresh-tabs"]) get(id).disabled = busy;
    get("refresh-draft").disabled = busy || pending || !current;
    get("group").disabled = busy || !selected.size;
    get("select-all").disabled = busy || !candidate?.files.length;
    get("tray-prev").disabled = busy || trayPage === 0;
    get("tray-next").disabled = busy || (trayPage + 1) * 12 >= (candidate?.files.length ?? 0);
    for (const checkbox of get("tray").querySelectorAll("input")) checkbox.disabled = busy;
    get("update-label").hidden = !current?.pageId && !get("target").value;
    get("target-label").hidden = Boolean(current?.pageId);
  }
  async function run(message, task) {
    if (busy) return;
    busy = true;
    controls();
    status(message);
    try { await task(); }
    catch (error) { status(error instanceof Error ? error.message : "The operation failed. Try again.", true); }
    finally { busy = false; controls(); }
  }
  function formFields() {
    return {
      title: get("title").value, description: get("description").value,
      product: get("product").value, categoryId: get("category").value,
      quantity: get("quantity").value === "" ? null : Number(get("quantity").value),
      notes: get("notes").value, acknowledged: get("ack").checked,
    };
  }
  function queueEdit() {
    if (!current || current.pending) return edits;
    const id = current.id;
    const patch = formFields();
    edits = edits.then(async () => {
      if (editFailure || current?.id !== id) return;
      current = await store.edit(id, current.revision, patch);
      controls();
    }).catch((error) => {
      editFailure = error;
      status(error.message + " Your text is still visible here.", true);
      controls();
    });
    get("fill").disabled = true;
    return edits;
  }
  async function flush() {
    await queueEdit();
    if (editFailure) throw editFailure;
  }
  function choices() {
    const inventory = globalThis.SalesStudioInventory;
    const category = current?.categoryId ?? get("category").value;
    const target = targetOwner === current?.id ? get("target").value : "";
    targetOwner = current?.id;
    get("category").replaceChildren(new Option("Leave unset", ""),
      ...(inventory?.categories ?? []).map((item) => new Option(item.name, item.id)));
    // Keep a saved choice while inventory is loading or its option is unavailable.
    if (category && ![...get("category").options].some((option) => option.value === category)) {
      get("category").add(new Option("Saved category · refresh inventory to confirm", category));
    }
    get("category").value = category;
    get("target").replaceChildren(new Option("New Stock item", ""),
      ...(inventory?.items ?? []).filter((item) => item.state === "Preparar")
        .map((item) => new Option(item.name || "Untitled item", item.pageId)));
    get("target").value = target;
  }
  async function renderDraft(draft) {
    for (const url of objectUrls) URL.revokeObjectURL(url);
    objectUrls = [];
    current = draft;
    editFailure = null;
    get("editor").hidden = !draft;
    if (!draft) return;
    choices();
    for (const key of ["title", "description", "product", "category", "quantity", "notes"]) {
      get(key).value = key === "category" ? draft.categoryId : draft[key] ?? "";
    }
    get("ack").checked = draft.acknowledged;
    get("update").checked = false;
    get("ack-label").hidden = !draft.issues.length;
    get("issues").replaceChildren(...draft.issues.map((issue) => {
      const li = document.createElement("li"); li.textContent = issue; return li;
    }));
    get("source-state").textContent = draft.sourceMissing
      ? "Source folder is missing or renamed. Cached prepared photos are available. Choose or refresh the source to check changes."
      : draft.rootName + ((draft.sourcePath ?? draft.folderName) ? " / " + (draft.sourcePath ?? draft.folderName) : " · selected loose photos") +
        (draft.sourceArchived ? " · Archived photo source" : "");
    const frames = [];
    for (const [index, photo] of draft.photos.entries()) {
      const asset = await store.read("photos", photo.id);
      const figure = document.createElement("figure");
      const image = document.createElement("img");
      if (asset?.blob) {
        image.src = URL.createObjectURL(asset.blob);
        objectUrls.push(image.src);
      }
      image.alt = photo.name;
      const caption = document.createElement("figcaption");
      caption.textContent = (index + 1) + ". " + photo.name;
      const buttons = document.createElement("div");
      for (const [label, shift] of [["Move earlier", -1], ["Move later", 1]]) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "ghost-button"; button.textContent = label;
        button.disabled = Boolean(draft.pending) || index + shift < 0 || index + shift >= draft.photos.length;
        button.addEventListener("click", () => run("Saving photo order…", async () => {
          await flush();
          const reordered = [...current.photos];
          [reordered[index], reordered[index + shift]] = [reordered[index + shift], reordered[index]];
          await renderDraft(await store.edit(current.id, current.revision, { photos: reordered }));
          status("Photo order saved. Save to Stock to review this revision for Vinted.");
        }));
        buttons.append(button);
      }
      figure.append(image, caption, buttons); frames.push(figure);
    }
    get("photos").replaceChildren(...frames);
    controls();
  }
  async function listDrafts(selectId = current?.id) {
    const drafts = await store.read("drafts");
    get("item").replaceChildren(new Option("Choose a working draft", ""),
      ...drafts.map((draft) => new Option(draft.rootName + " / " + (draft.folderName || "Unassigned Inbox photos") + " · " + draft.photos.length + " photos" +
        (draft.pageId ? " · saved to Stock" : ""), draft.id)));
    get("item").value = selectId ?? "";
    await renderDraft(drafts.find((draft) => draft.id === get("item").value));
  }
  async function renderTray() {
    for (const url of trayUrls) URL.revokeObjectURL(url);
    trayUrls = [];
    const files = candidate?.files ?? [];
    if (get("inbox-view").hidden) { get("tray").replaceChildren(); trayCount(); controls(); return; }
    const used = new Set((await store.read("drafts")).filter((draft) => draft.rootId === get("root").value &&
      draft.sourceCandidateId === candidate?.id).flatMap((draft) => draft.sourceFiles?.map((entry) => entry.id) ?? []));
    const frames = [];
    for (const entry of files.slice(trayPage * 12, (trayPage + 1) * 12)) {
      const figure = document.createElement("figure");
      const label = document.createElement("label");
      const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = selected.has(entry.id);
      checkbox.addEventListener("change", () => { if (checkbox.checked) selected.add(entry.id); else selected.delete(entry.id); controls(); trayCount(); });
      label.append(checkbox, " " + entry.name + (used.has(entry.id) ? " · in a working draft" : ""));
      const detail = document.createElement("p"); detail.className = "muted";
      if (entry.supported) {
        try {
          const file = await entry.handle.getFile();
          if (file.size > 20 * 1024 * 1024) detail.textContent = "Over 20 MB · excluded during preparation.";
          else {
            const image = document.createElement("img"); image.alt = entry.name; image.loading = "lazy";
            image.src = URL.createObjectURL(file); trayUrls.push(image.src);
            image.addEventListener("error", () => { detail.textContent = "Preview cannot decode this image. Try making the cloud file available offline or converting it to JPEG."; });
            figure.append(image);
          }
        } catch (error) { detail.textContent = photos.unavailable(error); }
      } else detail.textContent = /\.hei[cf]$/i.test(entry.name) ? "HEIC · convert to JPEG, PNG or WebP." : "Unsupported file · JPEG, PNG or WebP required.";
      figure.append(label, detail); frames.push(figure);
    }
    get("tray").replaceChildren(...frames);
    trayCount(); controls();
  }
  function trayCount() {
    const count = candidate?.files.length ?? 0;
    get("tray-count").textContent = count ? Math.min(trayPage * 12 + 1, count) + "–" + Math.min((trayPage + 1) * 12, count) +
      " of " + count + " files · " + selected.size + " selected" : "No files in this source folder.";
  }
  async function sourceFolders(keep = false) {
    const root = roots.find((entry) => entry.id === get("root").value);
    const previous = keep ? get("source-folder").value : "";
    const folders = (root?.index ?? []).filter((entry) => !entry.archived || get("archives").checked);
    get("source-folder").replaceChildren(...folders.map((entry) => new Option(
      (entry.archived ? "Archived · " : "") + (entry.path || (root.name === "01_Inbox" ? "Unassigned Inbox photos" : "Direct photos")) +
      " · " + entry.files.length + " files" + (entry.mixed ? " · mixed folder, review" : ""), entry.id)));
    if (folders.some((entry) => entry.id === previous)) get("source-folder").value = previous;
    candidate = folders.find((entry) => entry.id === get("source-folder").value);
    selected = new Set(); trayPage = 0;
    const archived = root?.index?.filter((entry) => entry.archived).length ?? 0;
    get("index-state").textContent = !root ? "Connect Vendas_Online to index Inbox and Stock. Cached working drafts remain below." :
      !root.indexedAt ? "Source has not been indexed. Check permission or the drive connection." :
      root.fileCount === 0 ? root.name + " · zero files found." :
      root.name + " · " + root.fileCount + " files · " + root.supportedCount + " JPEG/PNG/WebP filenames · " +
      (root.fileCount - root.supportedCount) + " other files · " + archived + " archived folders." +
      (!root.supportedCount ? " No supported filenames were found." : "") +
      (root.issues?.length ? " Partial index: " + root.issues.join(" ") : "");
    get("folder-state").textContent = !candidate ? "No photo folders in this view." :
      (candidate.path || root.name) + (candidate.archived ? " · Archived photos only; Notion state is unchanged." : "") +
      (candidate.mixed ? " · Contains direct files and child folders. Only these direct files are shown; review grouping manually." : "");
    await renderTray();
  }
  async function refreshSources() {
    const previous = get("root").value;
    connection = await photos.restore((message) => status(message));
    roots = connection.sources;
    get("root").replaceChildren(...roots.map((root) => new Option(root.name, root.id)));
    if (roots.some((root) => root.id === previous)) get("root").value = previous;
    get("reconnect").hidden = !connection.needsPermission;
    get("choose").textContent = connection.project ? "Change project folder" : "Connect Vendas_Online";
    get("connection-state").textContent = connection.project
      ? "Connected project: " + connection.project.name + " · 01_Inbox and 02_Stock restore on reopening. 01_Inbox-processed is ignored."
      : "Choose H:\\O meu disco\\Vendas_Online once. An earlier Inbox-only grant cannot access sibling Stock. Cached drafts remain available.";
    await sourceFolders(true);
    await listDrafts();
    status(connection.issues.length ? connection.issues.join(" ") + " Cached working drafts are preserved." :
      roots.reduce((total, root) => total + (root.fileCount ?? 0), 0) + " source files indexed. Select photos to create a working draft; nothing was saved to Notion.", Boolean(connection.issues.length));
  }
  async function tabs(selected) {
    const response = await chrome.runtime.sendMessage({ type: "sales-studio:list-vinted-tabs" });
    if (!response?.ok) throw new Error(response?.message || "Could not find Vinted tabs.");
    const previous = selected ?? Number(get("vinted-tab").value);
    get("vinted-tab").replaceChildren(new Option("Choose a Vinted tab", ""),
      ...response.tabs.map((tab) => new Option(tab.title || tab.url, String(tab.id))));
    if (previous) get("vinted-tab").value = String(previous);
  }
  function show(view) {
    document.getElementById("studio-inventory-view").hidden = view !== "inventory";
    get("inbox-view").hidden = view !== "inbox";
    get("inventory-tab").setAttribute("aria-pressed", String(view === "inventory"));
    get("inbox-tab").setAttribute("aria-pressed", String(view === "inbox"));
  }
  get("inventory-tab").addEventListener("click", () => show("inventory"));
  get("inbox-tab").addEventListener("click", () => {
    show("inbox");
    run("Loading source previews…", async () => { await renderTray(); await tabs(); status("Choose source photos or a cached working draft."); });
  });
  get("choose").addEventListener("click", () => {
    // Invoke the picker in the click handler to retain user activation.
    const selection = photos.choose();
    run("Connecting Vendas_Online…", async () => {
      await flush();
      await selection;
      await refreshSources();
    });
  });
  get("reconnect").addEventListener("click", () => {
    const handle = connection?.project?.handle ?? roots.find((root) => root.id === get("root").value)?.handle;
    if (!handle) return;
    const grant = photos.permission(handle, true);
    run("Restoring folder access…", async () => {
      if (!await grant) throw new Error("Read permission was denied. Cached working drafts remain available.");
      await flush(); await refreshSources();
    });
  });
  get("scan").addEventListener("click", () => run("Indexing source filenames…", async () => { await flush(); await refreshSources(); }));
  get("root").addEventListener("change", () => run("Browsing source…", () => sourceFolders()));
  get("archives").addEventListener("change", () => run("Browsing photo archive…", () => sourceFolders(true)));
  get("source-folder").addEventListener("change", () => run("Loading source photos…", () => sourceFolders(true)));
  for (const [id, direction] of [["tray-prev", -1], ["tray-next", 1]]) get(id).addEventListener("click", () => run("Loading photo previews…", async () => { trayPage += direction; await renderTray(); }));
  get("select-all").addEventListener("click", () => run("Selecting source photos…", async () => { selected = new Set(candidate?.files.map((entry) => entry.id)); await renderTray(); }));
  get("group").addEventListener("click", () => run("Preparing selected photos…", async () => {
    await flush();
    const root = roots.find((entry) => entry.id === get("root").value);
    const draft = await photos.group(root, candidate.id, [...selected], (message) => status(message));
    await listDrafts(draft.id);
    await renderTray();
    status(draft.pending ? "This working draft has a pending Stock save. Its photos and revision were preserved." :
      "Working draft ready. Review the photos and enter listing text. Save to Stock is a separate explicit action.");
  }));
  get("refresh-draft").addEventListener("click", () => run("Checking selected draft photos…", async () => {
    await flush(); await renderDraft(await photos.refreshDraft(current.id, (message) => status(message)));
    status("Selected photos checked. Changed content requires another reviewed Stock save.");
  }));
  get("item").addEventListener("change", () => {
    const id = get("item").value;
    run("Loading item…", async () => { await flush(); await renderDraft(id ? await store.read("drafts", id) : null); });
  });
  for (const id of ["title", "description", "product", "category", "quantity", "notes", "ack"]) {
    get(id).addEventListener("input", queueEdit);
  }
  get("target").addEventListener("change", controls);
  get("save-local").addEventListener("click", () => run("Saving working copy…", async () => {
    await flush(); status("Working copy saved in this browser.");
  }));
  get("review").addEventListener("submit", (event) => {
    event.preventDefault();
    run(current?.pending ? "Checking the previous Notion save…" : "Saving reviewed listing to Notion…", async () => {
      await flush();
      const id = current.id;
      try {
        const result = current.pending ? await notion.recover(id) :
          await notion.save(id, current.revision, get("target").value || null, get("update").checked);
        await renderDraft(result);
        status("Listing copy and photo references saved to Notion. Stock properties were " +
          (result.savedFieldsUpdated ? "updated." : "left unchanged.") + " Open Vinted to fill the saved revision.");
        window.dispatchEvent(new Event("studio:reload-inventory"));
      } catch (error) {
        await renderDraft(await store.read("drafts", id));
        throw error;
      }
    });
  });
  get("refresh-tabs").addEventListener("click", () => run("Finding Vinted tabs…", () => tabs()));
  get("open-vinted").addEventListener("click", () => run("Opening Vinted…", async () => {
    const result = await chrome.runtime.sendMessage({ type: "sales-studio:open-vinted" });
    if (!result?.ok) throw new Error(result?.message || "Could not open Vinted.");
    await tabs(result.tabId); status("Vinted opened. Return here and choose Fill saved listing when the form is ready.");
  }));
  get("fill").addEventListener("click", () => run("Filling the saved revision…", async () => {
    await flush();
    const result = await chrome.runtime.sendMessage({
      type: "sales-studio:fill", draftId: current.id, revision: current.revision, tabId: Number(get("vinted-tab").value),
    });
    if (!result?.ok) throw new Error(result?.message || "Could not fill Vinted.");
    await renderDraft(await store.read("drafts", current.id));
    status(result.result.message, result.result.status !== "success");
  }));
  get("reset-fill").addEventListener("click", () => run("Allowing an explicit retry…", async () => {
    await renderDraft(await store.resetFill(current.id));
    status("Another fill is allowed. It will run only when you choose Fill saved listing.");
  }));
  get("discard-pending").addEventListener("click", () => run("Discarding pending save…", async () => {
    await flush();
    if (!current?.pending) return;
    await renderDraft(await notion.discardPending(current.id));
    status("Pending save discarded. Save to Stock to retry. Check Notion first if you are unsure.");
    window.dispatchEvent(new Event("studio:reload-inventory"));
  }));
  window.addEventListener("studio:inventory", () => { edits.then(choices); });
  window.addEventListener("pagehide", () => [...objectUrls, ...trayUrls].forEach((url) => URL.revokeObjectURL(url)));
  run("Restoring photo sources…", async () => { await listDrafts(); await refreshSources(); });
})();
