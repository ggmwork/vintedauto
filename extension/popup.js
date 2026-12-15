/* global chrome */

const elements = {
  pageStatus: document.getElementById("page-status"),
  pageDetail: document.getElementById("page-detail"),
  pageDebug: document.getElementById("page-debug"),
  draftStatus: document.getElementById("draft-status"),
  fillStatus: document.getElementById("fill-status"),
  fillDebug: document.getElementById("fill-debug"),
  appStockStatus: document.getElementById("app-stock-status"),
  appStockList: document.getElementById("app-stock-list"),
  refreshAppStockButton: document.getElementById("refresh-app-stock"),
  actionStatus: document.getElementById("action-status"),
  configForm: document.getElementById("config-form"),
  appOrigin: document.getElementById("app-origin"),
  createListingUrl: document.getElementById("create-listing-url"),
  fillCurrentPageButton: document.getElementById("fill-current-page"),
  openVintedAndFillButton: document.getElementById("open-vinted-and-fill"),
  saveCurrentCategoryButton: document.getElementById("save-current-category"),
};

let currentPopupState = null;

function setActionStatus(message, isError = false) {
  if (!elements.actionStatus) {
    return;
  }

  elements.actionStatus.textContent = message;
  elements.actionStatus.style.color = isError ? "#a12828" : "#62574b";
}

function describeFillResult(result) {
  if (!result) {
    return "No fill attempt yet.";
  }

  const fieldSummary = [
    result.filledFields?.length ? `${result.filledFields.length} filled` : null,
    result.failedFields?.length ? `${result.failedFields.length} failed` : null,
    result.skippedFields?.length ? `${result.skippedFields.length} skipped` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return `${result.status}: ${result.message}${fieldSummary ? ` (${fieldSummary})` : ""}`;
}

function formatFieldDiagnostics(fieldDiagnostics) {
  const entries = Object.entries(fieldDiagnostics ?? {});

  if (entries.length === 0) {
    return "No field diagnostics yet.";
  }

  return entries
    .map(([field, diagnostic]) => {
      const matchedBy = diagnostic?.matchedBy ? ` [${diagnostic.matchedBy}]` : "";
      return `${field}${matchedBy}: ${diagnostic?.detail ?? "No detail."}`;
    })
    .join("\n");
}

function describePageDiagnostics(pageState) {
  if (!pageState) {
    return "Open a Vinted page to inspect diagnostics.";
  }

  const sections = [
    `Reason: ${pageState.reason ?? "No reason reported."}`,
    "",
    "Field diagnostics:",
    formatFieldDiagnostics(pageState.fieldDiagnostics),
  ];

  if (Array.isArray(pageState.debugLog) && pageState.debugLog.length > 0) {
    sections.push("", "Trace:", pageState.debugLog.join("\n"));
  }

  return sections.join("\n");
}

function describeFillDiagnostics(result) {
  if (!result?.debug) {
    return "No fill diagnostics yet.";
  }

  const sections = [
    `Page reason: ${result.debug.pageReason ?? "No page reason recorded."}`,
    "",
    "Field diagnostics:",
    formatFieldDiagnostics(result.debug.fieldDiagnostics),
  ];

  if (result.categorySnapshot) {
    sections.push(
      "",
      "Category snapshot:",
      [
        `Source: ${result.categorySnapshot.source}`,
        `Path: ${result.categorySnapshot.path?.join(" > ") || "Not set"}`,
        `Leaf: ${result.categorySnapshot.leaf ?? "Not set"}`,
        `Captured: ${formatDateTime(result.categorySnapshot.capturedAt)}`,
      ].join("\n")
    );
  }

  if (Array.isArray(result.debug.debugLog) && result.debug.debugLog.length > 0) {
    sections.push("", "Trace:", result.debug.debugLog.join("\n"));
  }

  return sections.join("\n");
}

function formatDateTime(value) {
  if (!value) {
    return "unknown time";
  }

  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function getStockRowTitle(item) {
  return item.draftTitle?.trim() || item.stockItemName || `Draft ${item.draftId}`;
}

function getConfiguredAppOrigin() {
  return (
    currentPopupState?.config?.appOrigin ??
    elements.appOrigin?.value ??
    "http://127.0.0.1:3000"
  );
}

function buildPreviewImageUrl(image) {
  try {
    return new URL(image.apiPath, getConfiguredAppOrigin()).toString();
  } catch {
    return null;
  }
}

function formatMissingFieldLabel(value) {
  switch (value) {
    case "vinted:logistics.packageSize":
      return "Vinted package size";
    case "vinted:measurements.shoulderWidthCm":
      return "Vinted shoulder width";
    case "vinted:measurements.lengthCm":
      return "Vinted length";
    case "vinted:compliance.aiGeneratedPhotos":
      return "Vinted AI-photo flag";
    default:
      return value;
  }
}

function describeStockRowState(item, isLoaded) {
  if (item.ready) {
    return isLoaded
      ? `Ready for Vinted. Loaded in extension. Last updated ${formatDateTime(item.updatedAt)}.`
      : `Ready for Vinted. Last updated ${formatDateTime(item.updatedAt)}.`;
  }

  return `Not ready yet. Missing: ${item.missingFields.map(formatMissingFieldLabel).join(", ")}.`;
}

function renderPreviewImages(item) {
  const previewImages = Array.isArray(item.previewImages)
    ? item.previewImages.slice(0, 4)
    : [];
  const media = document.createElement("div");
  media.className = previewImages.length > 0 ? "stock-media" : "stock-media empty";

  if (previewImages.length === 0) {
    const placeholder = document.createElement("span");
    placeholder.textContent = `${item.imageCount} image${item.imageCount === 1 ? "" : "s"}`;
    media.append(placeholder);
    return media;
  }

  for (const previewImage of previewImages) {
    const imageUrl = buildPreviewImageUrl(previewImage);
    const frame = document.createElement("div");
    frame.className = "stock-preview-frame";

    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.alt = previewImage.alt || getStockRowTitle(item);
      image.loading = "lazy";
      image.addEventListener("error", () => {
        frame.classList.add("image-error");
        frame.textContent = "Image unavailable";
      });
      frame.append(image);
    } else {
      frame.classList.add("image-error");
      frame.textContent = "Image unavailable";
    }

    media.append(frame);
  }

  return media;
}

async function handleLoadAppStockItem(item) {
  setActionStatus("Loading app item into the extension...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:load-app-stock-item",
    context: {
      draftId: item.draftId,
      appOrigin: getConfiguredAppOrigin(),
    },
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to load the app item.", true);
    return;
  }

  setActionStatus("App item loaded into the extension.");
  await refreshPopupState();
}

async function handleFillSpecificAppStockItem(item) {
  setActionStatus("Filling current Vinted page...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:fill-current-page",
    context: {
      draftId: item.draftId,
      appOrigin: getConfiguredAppOrigin(),
    },
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Fill request failed.", true);
    return;
  }

  setActionStatus(response.result?.message ?? "Fill request sent.");
  await refreshPopupState();
}

async function handleOpenSpecificAppStockItem(item) {
  setActionStatus("Opening Vinted for the selected app item...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:open-vinted-and-fill",
    context: {
      draftId: item.draftId,
      appOrigin: getConfiguredAppOrigin(),
    },
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to open Vinted.", true);
    return;
  }

  setActionStatus("Opened Vinted for the selected app item.");
  await refreshPopupState();
}

function renderAppStockItems(state) {
  if (!elements.appStockStatus || !elements.appStockList) {
    return;
  }

  const items = Array.isArray(state.appStockItems) ? state.appStockItems : [];
  const lastContext = state.lastContext ?? null;

  if (state.appStockError) {
    elements.appStockStatus.textContent = state.appStockError;
    elements.appStockList.replaceChildren();
    return;
  }

  if (items.length === 0) {
    elements.appStockStatus.textContent =
      "No drafted stock items found in the app yet.";
    elements.appStockList.replaceChildren();
    return;
  }

  elements.appStockStatus.textContent = [
    `${items.length} app item${items.length === 1 ? "" : "s"} available.`,
    state.appStockWarning,
  ]
    .filter(Boolean)
    .join(" ");

  const rows = items.map((item) => {
    const row = document.createElement("article");
    row.className = "stock-card";
    if (!item.ready) {
      row.classList.add("is-disabled");
    }

    const title = document.createElement("p");
    title.className = "stock-title";
    title.textContent = getStockRowTitle(item);

    const meta = document.createElement("p");
    meta.className = "stock-meta";
    const profileLabel = item.vintedProfileLabel ? ` · ${item.vintedProfileLabel}` : "";
    meta.textContent = `${item.stockItemName} · ${item.imageCount} image${item.imageCount === 1 ? "" : "s"} · ${item.sourceLabel}${profileLabel}`;

    const stateCopy = document.createElement("p");
    stateCopy.className = "stock-state";
    stateCopy.textContent = describeStockRowState(
      item,
      lastContext?.draftId === item.draftId
    );

    const categoryPath = document.createElement("p");
    categoryPath.className = "stock-state";
    categoryPath.textContent = item.vintedCategoryPath
      ? `Category path: ${item.vintedCategoryPath}`
      : "Category path: manual on Vinted.";

    const badge = document.createElement("span");
    badge.className = item.ready ? "stock-badge" : "stock-badge warning";
    badge.textContent = item.ready ? "Ready" : "Needs edits";

    const cardHeader = document.createElement("div");
    cardHeader.className = "stock-card-header";
    cardHeader.append(title, badge);

    const actions = document.createElement("div");
    actions.className = "stock-actions";

    const fillButton = document.createElement("button");
    fillButton.type = "button";
    fillButton.textContent = "Fill this";
    fillButton.disabled = !item.ready;
    fillButton.addEventListener("click", () => {
      handleFillSpecificAppStockItem(item).catch((error) => {
        setActionStatus(
          error instanceof Error ? error.message : "Failed to fill the app item.",
          true
        );
      });
    });

    const loadButton = document.createElement("button");
    loadButton.type = "button";
    loadButton.className =
      lastContext?.draftId === item.draftId ? "secondary" : "ghost-button";
    loadButton.textContent =
      lastContext?.draftId === item.draftId ? "Loaded" : "Load";
    loadButton.disabled = !item.ready;
    loadButton.addEventListener("click", () => {
      handleLoadAppStockItem(item).catch((error) => {
        setActionStatus(
          error instanceof Error ? error.message : "Failed to load the app item.",
          true
        );
      });
    });

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.textContent = "Open on Vinted";
    openButton.disabled = !item.ready;
    openButton.addEventListener("click", () => {
      handleOpenSpecificAppStockItem(item).catch((error) => {
        setActionStatus(
          error instanceof Error ? error.message : "Failed to open Vinted.",
          true
        );
      });
    });

    actions.append(fillButton, openButton, loadButton);
    row.append(
      renderPreviewImages(item),
      cardHeader,
      meta,
      stateCopy,
      categoryPath,
      actions
    );

    return row;
  });

  elements.appStockList.replaceChildren(...rows);
}

function renderPopupState(state) {
  currentPopupState = state;

  const config = state.config ?? {};
  const pageState = state.pageState ?? null;
  const lastContext = state.lastContext ?? null;
  const lastFillResult = state.lastFillResult ?? null;

  if (elements.appOrigin) {
    elements.appOrigin.value = config.appOrigin ?? "";
  }

  if (elements.createListingUrl) {
    elements.createListingUrl.value = config.createListingUrl ?? "";
  }

  if (elements.pageStatus) {
    elements.pageStatus.textContent = pageState?.supported
      ? "Supported create-listing page"
      : "Unsupported or not ready";
  }

  if (elements.pageDetail) {
    elements.pageDetail.textContent = pageState?.reason ?? "Open the target Vinted page.";
  }

  if (elements.pageDebug) {
    elements.pageDebug.textContent = describePageDiagnostics(pageState);
  }

  if (elements.draftStatus) {
    elements.draftStatus.textContent = lastContext?.draftId
      ? `Draft ${lastContext.draftId}`
      : "Open a ready draft in the app and click Fill on Vinted first.";
  }

  if (elements.fillStatus) {
    elements.fillStatus.textContent = describeFillResult(lastFillResult);
  }

  if (elements.fillDebug) {
    elements.fillDebug.textContent = describeFillDiagnostics(lastFillResult);
  }

  renderAppStockItems(state);

  const canUseStoredContext = Boolean(
    lastContext?.draftId && lastContext?.appOrigin && !lastContext.pilot
  );
  const pageSupported = Boolean(pageState?.supported);

  if (elements.fillCurrentPageButton) {
    elements.fillCurrentPageButton.disabled = !canUseStoredContext || !pageSupported;
  }

  if (elements.openVintedAndFillButton) {
    elements.openVintedAndFillButton.disabled = !canUseStoredContext;
  }

  if (elements.saveCurrentCategoryButton) {
    elements.saveCurrentCategoryButton.disabled =
      !canUseStoredContext || !pageSupported;
  }
}

async function refreshPopupState() {
  setActionStatus("Refreshing status...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:get-popup-state",
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to read extension state.", true);
    return;
  }

  renderPopupState(response.state);
  setActionStatus("Ready.");
}

async function handleSaveConfig(event) {
  event.preventDefault();

  setActionStatus("Saving settings...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:save-config",
    config: {
      appOrigin: elements.appOrigin?.value ?? "",
      createListingUrl: elements.createListingUrl?.value ?? "",
    },
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to save settings.", true);
    return;
  }

  renderPopupState({
    config: response.config,
    lastContext: response.lastContext,
    lastFillResult: response.lastFillResult,
    pageState: response.pageState,
    appStockItems: response.appStockItems,
    appStockError: response.appStockError,
    appStockWarning: response.appStockWarning,
  });
  setActionStatus("Settings saved.");
}

async function handleFillCurrentPage() {
  setActionStatus("Filling current page...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:fill-current-page",
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Fill request failed.", true);
    return;
  }

  setActionStatus(response.result?.message ?? "Fill request sent.");
  await refreshPopupState();
}

async function handleOpenVintedAndFill() {
  setActionStatus("Opening Vinted...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:open-vinted-and-fill",
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to open Vinted.", true);
    return;
  }

  setActionStatus("Opened the supported Vinted page.");
}

async function handleSaveCurrentCategory() {
  setActionStatus("Saving current Vinted category...");

  const response = await chrome.runtime.sendMessage({
    type: "vinted-auto:save-current-category",
  });

  if (!response?.ok) {
    setActionStatus(response?.message ?? "Failed to save current category.", true);
    return;
  }

  setActionStatus(response.result?.message ?? "Current category saved.");
  await refreshPopupState();
}

elements.configForm?.addEventListener("submit", handleSaveConfig);
elements.fillCurrentPageButton?.addEventListener("click", handleFillCurrentPage);
elements.openVintedAndFillButton?.addEventListener("click", handleOpenVintedAndFill);
elements.saveCurrentCategoryButton?.addEventListener("click", () => {
  handleSaveCurrentCategory().catch((error) => {
    setActionStatus(
      error instanceof Error ? error.message : "Failed to save current category.",
      true
    );
  });
});
elements.refreshAppStockButton?.addEventListener("click", () => {
  refreshPopupState().catch((error) => {
    setActionStatus(error instanceof Error ? error.message : "Refresh failed.", true);
  });
});

function bindNotionQueue(section) {
  const get = (name) => section.querySelector(`#notion-${name}`);
  const source = get("source");
  const load = get("load");
  const select = get("item");
  const files = get("photos");
  const title = get("title");
  const description = get("description");
  const stockFields = get("stock-fields");
  const product = get("product");
  const category = get("category");
  const quantity = get("quantity");
  const notes = get("notes");
  const generateForm = get("generate-form");
  const reviewForm = get("review-form");
  const save = get("save");
  const discard = get("discard");
  const fill = get("fill");
  const draftsInProgress = new Map();
  const isInbox = () => source.value === "inbox";
  const itemKey = (item) => isInbox() ? item?.id : item?.pageId;
  const editKey = (item) => `${source.value}:${itemKey(item)}`;
  let items = [];
  let loadedOrigin = null;
  let busy = false;
  const selected = () => items.find((item) => itemKey(item) === select.value);

  function setStatus(message, error = false) {
    const status = get("status");
    status.textContent = message;
    status.style.color = error ? "#a12828" : "";
  }

  function updateControls() {
    const draft = selected()?.draft;
    const dirty = draft && (title.value !== draft.title || description.value !== draft.description);
    const locked = isInbox() && Boolean(draft?.pending);
    source.disabled = load.disabled = select.disabled = files.disabled = get("generate").disabled = busy;
    title.disabled = description.disabled = busy || locked;
    stockFields.disabled = busy || locked || Boolean(draft?.pageId) || !isInbox();
    save.disabled = busy || !draft?.generated ||
      (isInbox() ? Boolean(draft.pageId) && !dirty : draft.reviewed && !dirty);
    save.textContent = isInbox()
      ? draft?.pending ? "Check Stock save" : draft?.pageId ? "Save draft edits" : "Save to Stock"
      : "Save draft";
    if (discard) {
      discard.hidden = !(isInbox() && draft?.pending);
      discard.disabled = busy || !(isInbox() && draft?.pending);
    }
    fill.disabled = busy || dirty || (isInbox() ? !draft?.canFill : !draft?.reviewed);
  }

  function renderPhotoOrder(names) {
    get("photo-order").replaceChildren(...names.map((name) => {
      const row = document.createElement("li");
      row.textContent = name;
      return row;
    }));
  }

  function renderSelection(clearFiles = false) {
    const item = selected();
    const draft = item?.draft;
    if (clearFiles || draft?.imageCount) {
      files.value = "";
      renderPhotoOrder([]);
    }
    if (isInbox()) renderPhotoOrder(item?.photos ?? []);
    generateForm.hidden = !item || Boolean(item.fromInbox || draft?.generated);
    reviewForm.hidden = !draft?.generated;
    get("photo-label").hidden = isInbox() || Boolean(draft?.imageCount);
    stockFields.hidden = !isInbox();
    get("generate").textContent = draft?.imageCount ? "Retry with saved photos" : "Generate draft";
    const edit = draft?.pending ? undefined : draftsInProgress.get(editKey(item));
    const copy = edit ?? draft;
    title.value = copy?.title ?? "";
    description.value = copy?.description ?? "";
    product.value = edit?.product ?? draft?.stock?.product ?? item?.name ?? "";
    category.value = edit?.categoryId ?? draft?.stock?.categoryId ?? "";
    if (category.selectedIndex < 0) category.value = "";
    quantity.value = edit?.quantity ?? draft?.stock?.quantity ?? "";
    notes.value = edit?.notes ?? draft?.stock?.notes ?? "";
    updateControls();
  }

  async function request(origin, body) {
    const inbox = isInbox();
    const url = new URL(inbox ? "/api/vinted/inbox-stock" : "/api/vinted/notion-stock", origin);
    if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
      throw new Error("Use an HTTP localhost or 127.0.0.1 app origin in Settings.");
    }
    const isUpload = body instanceof FormData;
    const headers = isUpload ? {} : { "content-type": "application/json" };
    if (inbox) {
      const { inboxAccess } = await chrome.storage.session.get("inboxAccess");
      if (inboxAccess?.origin !== url.origin || !inboxAccess?.key) {
        get("access").open = true;
        throw new Error("Enter the local Inbox access key to continue.");
      }
      headers.authorization = `Bearer ${inboxAccess.key}`;
    }
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: isUpload ? body : JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    }).catch(() => {
      throw new Error("Could not reach the local app. Check that it is running and verify Settings.");
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      if (inbox && response.status === 401) get("access").open = true;
      if (data?.draft && selected()) {
        selected().draft = data.draft;
        renderSelection();
      }
      throw new Error(data?.error ?? "The local app did not return a queue response.");
    }
    return data;
  }

  async function run(message, work) {
    if (busy) return;
    busy = true;
    updateControls();
    setStatus(message);
    try {
      await work();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "The request failed. Try again.", true);
    } finally {
      busy = false;
      updateControls();
    }
  }

  get("access-form").addEventListener("submit", (event) => {
    event.preventDefault();
    run("Unlocking Inbox…", async () => {
      const origin = new URL(getConfiguredAppOrigin()).origin;
      const key = get("access-key").value.trim();
      if (!/^[A-Za-z0-9_-]{43,}$/.test(key)) throw new Error("Enter the access key configured in the local app.");
      await chrome.storage.session.set({ inboxAccess: { origin, key } });
      get("access-key").value = "";
      get("access").open = false;
      setStatus("Inbox key saved for this browser session. Load Inbox to continue.");
    });
  });

  source.addEventListener("change", () => {
    items = [];
    loadedOrigin = null;
    get("access").hidden = !isInbox();
    get("item-label").textContent = isInbox() ? "Imported group" : "Stock item";
    get("workspace").hidden = true;
    load.textContent = isInbox() ? "Load Inbox" : "Load queue";
    renderSelection(true);
    setStatus("");
  });

  async function loadChoices() {
    try {
      const { categories } = await request(loadedOrigin, { action: "choices" });
      category.replaceChildren(new Option("Choose a category", ""), ...categories.map(
        (option) => new Option(option.name, option.id)
      ));
      renderSelection();
      setStatus(selected()?.draft?.pending
        ? "Check whether the previous Stock save created a page."
        : "Review the draft and confirm the Stock fields.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load Stock fields.", true);
    }
  }

  load.addEventListener("click", () => run(isInbox() ? "Scanning Inbox…" : "Loading Notion queue…", async () => {
    const origin = getConfiguredAppOrigin();
    const previousId = loadedOrigin === origin ? select.value : "";
    const { items: queue, warning } = await request(origin, { action: "list" });
    if (loadedOrigin && loadedOrigin !== origin) draftsInProgress.clear();
    loadedOrigin = origin;
    items = queue;
    select.replaceChildren(new Option(isInbox() ? "Choose an imported group" : "Choose a stock item", ""), ...items.map(
      (item) => new Option(isInbox() ? `${item.folder} · ${item.photos.length} photos` : item.name, itemKey(item))
    ));
    select.value = items.some((item) => itemKey(item) === previousId) ? previousId : "";
    get("workspace").hidden = items.length === 0;
    renderSelection(select.value !== previousId);
    load.textContent = isInbox() ? "Reload Inbox" : "Reload queue";
    const summary = items.length ? "Choose an item to prepare." :
      isInbox() ? "No photo groups have been imported from Inbox." : "No Stock items are in Preparar.";
    setStatus([warning, summary].filter(Boolean).join(" "), Boolean(warning));
    if (isInbox() && selected()?.draft?.generated && !selected().draft.pageId) await loadChoices();
  }));

  select.addEventListener("change", () => {
    renderSelection(true);
    const draft = selected()?.draft;
    if (isInbox()) {
      if (draft?.pending) setStatus("Check whether the previous Stock save created a page.");
      else if (draft?.pageId) setStatus("Saved to Stock.");
      else if (draft?.generated) run("Loading Stock fields…", loadChoices);
      else setStatus("");
      return;
    }
    setStatus(selected()?.fromInbox ? "Open this draft from New from Inbox." :
      draft?.reviewed ? "Saved draft available." :
      draft?.generated ? "Review and save the generated draft." :
      draft?.imageCount ? "Saved photos are available for generation." : "");
  });

  files.addEventListener("change", () => {
    renderPhotoOrder(Array.from(files.files, (file) => file.name));
  });

  for (const input of [title, description, product, category, quantity, notes]) {
    input.addEventListener("input", () => {
      const item = selected();
      if (item) draftsInProgress.set(editKey(item), {
        title: title.value, description: description.value,
        product: product.value, categoryId: category.value, quantity: quantity.value, notes: notes.value,
      });
      updateControls();
    });
  }

  generateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const item = selected();
    if (!item) return;
    const form = isInbox() ? { action: "generate", itemId: item.id } : new FormData();
    if (form instanceof FormData) {
      form.set("pageId", item.pageId);
      for (const file of files.files) form.append("photos", file);
    }
    run("Generating draft with the configured listing AI…", async () => {
      item.draft = (await request(loadedOrigin, form)).draft;
      renderSelection();
      if (isInbox()) {
        setStatus("Review the draft and confirm the Stock fields.");
        await loadChoices();
      } else {
        setStatus("Review and save the generated draft.");
      }
    });
  });

  reviewForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const item = selected();
    if (!item?.draft) return;
    const localOnly = !isInbox() || Boolean(item.draft.pageId);
    run(localOnly ? "Saving draft locally…" : item.draft.pending ? "Checking Stock save…" : "Saving to Stock…", async () => {
      item.draft = (await request(loadedOrigin, {
        action: "save",
        pageId: item.pageId,
        draftId: item.draft.id,
        title: title.value,
        description: description.value,
        ...(isInbox() ? {
          itemId: item.id, product: product.value, categoryId: category.value,
          quantity: quantity.value === "" ? null : Number(quantity.value), notes: notes.value,
        } : {}),
      })).draft;
      draftsInProgress.delete(editKey(item));
      renderSelection();
      setStatus(localOnly ? "Draft saved locally." : "Saved to Notion Stock. The reviewed draft is ready to fill.");
    });
  });

  discard?.addEventListener("click", () => {
    const item = selected();
    if (!item?.draft?.pending || !isInbox()) return;
    run("Discarding pending Stock save…", async () => {
      item.draft = (await request(loadedOrigin, {
        action: "discard",
        itemId: item.id,
        draftId: item.draft.id,
      })).draft;
      renderSelection();
      setStatus("Pending Stock save discarded. Save to Stock to retry. Check Notion first if you are unsure.");
    });
  });

  fill.addEventListener("click", () => {
    const draft = selected()?.draft;
    if (!draft || fill.disabled) return;
    run("Filling the current Vinted page…", async () => {
      const response = await chrome.runtime.sendMessage({
        type: "vinted-auto:fill-current-page",
        context: { draftId: draft.id, appOrigin: loadedOrigin, pilot: true, inbox: isInbox() },
      });
      if (!response?.ok) throw new Error(response?.message ?? "Could not fill the Vinted page.");
      setStatus(describeFillResult(response.result), response.result?.status !== "success");
      await refreshPopupState();
    });
  });
}

const notionQueue = document.getElementById("notion-stock");
if (notionQueue) bindNotionQueue(notionQueue);

document.getElementById("open-inventory")?.addEventListener("click", async () => {
  try {
    const response = await chrome.runtime.sendMessage({ type: "vinted-auto:open-inventory" });
    if (!response?.ok) throw new Error(response?.message ?? "Could not open inventory.");
  } catch (error) {
    setActionStatus(error instanceof Error ? error.message : "Could not open inventory.", true);
  }
});

refreshPopupState().catch((error) => {
  setActionStatus(error instanceof Error ? error.message : "Popup init failed.", true);
});
