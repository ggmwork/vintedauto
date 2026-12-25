/* global chrome, importScripts */

importScripts("handoff-protocol.js");
importScripts("studio-store.js");

chrome.storage?.local?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});
chrome.storage?.session?.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});

const PROTOCOL = globalThis.VintedAutoProtocol ?? {
  version: "2026-05-03",
  storageKeys: {
    config: "config",
    lastContext: "lastContext",
    lastFillResult: "lastFillResult",
    pendingLaunch: "pendingLaunch",
  },
  messageTypes: {
    getPopupState: "vinted-auto:get-popup-state",
    saveConfig: "vinted-auto:save-config",
    fillCurrentPage: "vinted-auto:fill-current-page",
    openVintedAndFill: "vinted-auto:open-vinted-and-fill",
    saveCurrentCategory: "vinted-auto:save-current-category",
    loadAppStockItem: "vinted-auto:load-app-stock-item",
    primeFromPage: "vinted-auto:prime-from-page",
    ping: "vinted-auto:ping",
    launchHandoff: "vinted-auto:launch-handoff",
  },
  launchSources: {
    popup: "popup",
    external: "external_message",
    fallbackUrl: "fallback_url",
  },
};

const STORAGE_KEYS = PROTOCOL.storageKeys;
const MESSAGE_TYPES = PROTOCOL.messageTypes;
const CONTENT_SCRIPT_MESSAGE_TYPES = {
  getPageState: "vinted-auto:get-page-state",
  fillPageFields: "vinted-auto:fill-page-fields",
  uploadImages: "vinted-auto:upload-images",
  readSelectedCategory: "vinted-auto:read-selected-category",
};

const MAX_MESSAGE_BASE64_BYTES = 48 * 1024 * 1024;
const POST_IMAGE_SUGGESTION_DELAY_MS = 2500;
const tabsFilling = new Set();

const DEFAULT_CONFIG = {
  appOrigin: "http://127.0.0.1:3000",
  createListingUrl: "https://www.vinted.pt/items/new",
};

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function toMessage(error, fallbackMessage) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallbackMessage;
}

function normalizeAppOrigin(value) {
  try {
    const url = new URL(String(value || DEFAULT_CONFIG.appOrigin));
    return `${url.protocol}//${url.host}`;
  } catch {
    return DEFAULT_CONFIG.appOrigin;
  }
}

function isAllowedLoopbackAppOrigin(value) {
  try {
    const url = new URL(normalizeAppOrigin(value));

    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function normalizeCreateListingUrl(value) {
  try {
    return new URL(String(value || DEFAULT_CONFIG.createListingUrl)).toString();
  } catch {
    return DEFAULT_CONFIG.createListingUrl;
  }
}

function normalizePendingLaunch(value) {
  return {
    draftId: String(value?.draftId),
    appOrigin: normalizeAppOrigin(value?.appOrigin),
    tabId: typeof value?.tabId === "number" ? value.tabId : null,
    source:
      value?.source === PROTOCOL.launchSources.popup ||
      value?.source === PROTOCOL.launchSources.external ||
      value?.source === PROTOCOL.launchSources.fallbackUrl
        ? value.source
        : PROTOCOL.launchSources.popup,
    requestedAt:
      typeof value?.requestedAt === "string"
        ? value.requestedAt
        : new Date().toISOString(),
    processing: value?.processing === true,
  };
}

function isAllowedExternalSender(senderUrl, appOrigin) {
  if (!senderUrl || !isAllowedLoopbackAppOrigin(appOrigin)) {
    return false;
  }

  try {
    const sender = new URL(senderUrl);
    const requestedOrigin = new URL(normalizeAppOrigin(appOrigin));

    return (
      sender.origin === requestedOrigin.origin &&
      (sender.hostname === "localhost" || sender.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

function isValidPayload(payload) {
  return Boolean(
    payload &&
      typeof payload === "object" &&
      payload.source?.draftId &&
      payload.handoff &&
      payload.listing &&
      Array.isArray(payload.images)
  );
}

function buildHandoffUrl(context) {
  return `${normalizeAppOrigin(context.appOrigin)}/api/drafts/${encodeURIComponent(
    context.draftId
  )}/vinted-handoff${context.pilot ? "?scope=photos-and-copy" : ""}`;
}

function buildFillResultUrl(context) {
  return `${normalizeAppOrigin(context.appOrigin)}/api/drafts/${encodeURIComponent(
    context.draftId
  )}/vinted-fill-result${context.pilot ? "?scope=photos-and-copy" : ""}`;
}

function buildExtensionStockUrl(appOrigin) {
  return `${normalizeAppOrigin(appOrigin)}/api/vinted/extension-stock`;
}

function getLoopbackCandidateOrigins(appOrigin) {
  const primaryOrigin = normalizeAppOrigin(appOrigin);
  const candidates = [primaryOrigin];

  try {
    const url = new URL(primaryOrigin);

    if (url.hostname === "localhost") {
      url.hostname = "127.0.0.1";
      candidates.push(url.origin);
    } else if (url.hostname === "127.0.0.1") {
      url.hostname = "localhost";
      candidates.push(url.origin);
    }
  } catch {
    // Keep only the normalized primary origin.
  }

  return [...new Set(candidates)];
}

function summarizeAppEndpointFailure(response, responseText, label) {
  const origin = new URL(response.url).origin;
  const trimmedText = responseText.trim();
  const returnedHtml =
    trimmedText.startsWith("<!DOCTYPE") || trimmedText.startsWith("<html");

  if (returnedHtml) {
    return `${label} endpoint returned ${response.status} HTML from ${origin}. Check Local app origin points to the Sales Studio app, then restart the dev server if the route was added recently.`;
  }

  return (
    trimmedText.slice(0, 240) ||
    `${label} endpoint returned ${response.status} from ${origin}.`
  );
}

async function fetchJsonWithLoopbackFallback(options) {
  const failures = [];
  const origins = options.authorization
    ? [normalizeAppOrigin(options.appOrigin)]
    : getLoopbackCandidateOrigins(options.appOrigin);

  for (const appOrigin of origins) {
    try {
      const response = await fetch(options.buildUrl(appOrigin), {
        cache: "no-store",
        ...(options.authorization ? {
          headers: { authorization: options.authorization },
          redirect: "error",
        } : {}),
      });
      const responseText = await response.text();

      if (!response.ok) {
        throw new Error(
          summarizeAppEndpointFailure(response, responseText, options.label)
        );
      }

      let payload = null;

      try {
        payload = JSON.parse(responseText);
      } catch {
        throw new Error(
          summarizeAppEndpointFailure(response, responseText, options.label)
        );
      }

      if (!options.validate(payload)) {
        throw new Error(`${options.label} endpoint returned invalid JSON.`);
      }

      return {
        appOrigin,
        payload,
      };
    } catch (error) {
      failures.push(
        `${appOrigin}: ${toMessage(error, `${options.label} request failed.`)}`
      );
    }
  }

  throw new Error(`${options.label} request failed. ${failures.join(" | ")}`);
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

function buildExtensionFailureResult(message) {
  return {
    status: "failure",
    filledFields: [],
    skippedFields: [],
    failedFields: [],
    message,
    debug: {
      pageReason: message,
      debugLog: [message],
      fieldDiagnostics: {},
    },
  };
}

function createEmptyFillResult() {
  return {
    status: "failure",
    filledFields: [],
    skippedFields: [],
    failedFields: [],
    message: "",
    debug: {
      pageReason: null,
      debugLog: [],
      fieldDiagnostics: {},
    },
  };
}

function mergeUniqueStrings(...arrays) {
  return [...new Set(arrays.flat().filter((entry) => typeof entry === "string"))];
}

function buildFailureSummary(result) {
  return result.failedFields
    .map((field) => {
      const diagnostic = result.debug?.fieldDiagnostics?.[field];
      return diagnostic?.detail ? `${field}: ${diagnostic.detail}` : `${field}: no diagnostic detail.`;
    })
    .join(" | ");
}

function finalizeFillResult(result) {
  if (!result.message) {
    if (result.failedFields.length === 0) {
      result.status = "success";
      result.message = "Filled the supported Vinted listing page.";
    } else if (result.filledFields.length > 0) {
      result.status = "partial_success";
      result.message = `Filled some fields, but ${result.failedFields.join(", ")} still need manual work.`;
    } else {
      result.status = "failure";
      result.message = "No fields were filled.";
    }
  } else if (result.filledFields.length > 0) {
    result.status = "partial_success";
  }

  if (result.failedFields.length > 0) {
    const failureSummary = buildFailureSummary(result);

    if (failureSummary) {
      result.message = `${result.message} Diagnostics: ${failureSummary}`;
    }
  }

  return result;
}

function mergeFillResults(...parts) {
  const merged = createEmptyFillResult();

  const pageFailures = [];

  for (const part of parts) {
    if (!part || typeof part !== "object") {
      pageFailures.push("The Vinted page did not answer. Reload it and check the form.");
      continue;
    }

    // A page can fail before it reaches any field, so it has a reason but no failed fields.
    if (part.status === "failure" && !part.failedFields?.length) {
      pageFailures.push(part.message || "The Vinted page could not be filled.");
    }

    merged.filledFields = mergeUniqueStrings(merged.filledFields, part.filledFields ?? []);
    merged.skippedFields = mergeUniqueStrings(
      merged.skippedFields,
      part.skippedFields ?? []
    );
    merged.failedFields = mergeUniqueStrings(merged.failedFields, part.failedFields ?? []);

    if (part.debug && typeof part.debug === "object") {
      merged.debug.pageReason =
        part.debug.pageReason ?? merged.debug.pageReason ?? null;
      merged.debug.debugLog.push(
        ...((Array.isArray(part.debug.debugLog) ? part.debug.debugLog : []).filter(
          (entry) => typeof entry === "string"
        ))
      );
      merged.debug.fieldDiagnostics = {
        ...merged.debug.fieldDiagnostics,
        ...(part.debug.fieldDiagnostics ?? {}),
      };
    }
  }

  merged.message = mergeUniqueStrings(pageFailures).join(" ");

  return finalizeFillResult(merged);
}

/** A saved listing is filled only when the page confirms its title, description and photos. */
function confirmRequiredFields(result) {
  const labels = { title: "title", description: "description", images: "photos" };
  const missing = Object.keys(labels).filter((field) => !result.filledFields.includes(field));
  if (missing.length === 0) return result;
  const unexplained = missing.filter((field) => !result.failedFields.includes(field));
  const claimedSuccess = result.status === "success";
  const message = claimedSuccess ? "Vinted did not confirm the whole listing." : result.message;
  return {
    ...result,
    status: !claimedSuccess ? result.status : result.filledFields.length > 0 ? "partial_success" : "failure",
    failedFields: mergeUniqueStrings(result.failedFields, missing),
    message: unexplained.length > 0
      ? `${message} Not filled: ${unexplained.map((field) => labels[field]).join(", ")}.`
      : message,
  };
}

function buildImageStageFailureResult(message) {
  return finalizeFillResult({
    ...createEmptyFillResult(),
    failedFields: ["images"],
    message,
    debug: {
      pageReason: message,
      debugLog: [message],
      fieldDiagnostics: {
        images: {
          detail: message,
          matchedBy: null,
        },
      },
    },
  });
}

async function ensureDefaultConfig() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.config);

  if (stored[STORAGE_KEYS.config]) {
    return;
  }

  await chrome.storage.local.set({
    [STORAGE_KEYS.config]: DEFAULT_CONFIG,
  });
}

function configureSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) {
    return;
  }

  chrome.sidePanel
    .setPanelBehavior({
      openPanelOnActionClick: true,
    })
    .catch(() => {});
}

async function loadConfig() {
  await ensureDefaultConfig();
  const stored = await chrome.storage.local.get(STORAGE_KEYS.config);
  const config = stored[STORAGE_KEYS.config] ?? {};

  return {
    appOrigin: normalizeAppOrigin(config.appOrigin),
    createListingUrl: normalizeCreateListingUrl(config.createListingUrl),
  };
}

async function saveConfig(nextConfig) {
  const current = await loadConfig();
  const normalizedConfig = {
    appOrigin: normalizeAppOrigin(nextConfig?.appOrigin ?? current.appOrigin),
    createListingUrl: normalizeCreateListingUrl(
      nextConfig?.createListingUrl ?? current.createListingUrl
    ),
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.config]: normalizedConfig,
  });

  return normalizedConfig;
}

async function getLastContext() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.lastContext);
  return stored[STORAGE_KEYS.lastContext] ?? null;
}

async function setLastContext(context) {
  const normalizedContext = {
    draftId: String(context.draftId),
    appOrigin: normalizeAppOrigin(context.appOrigin),
    ...(context.pilot ? { pilot: true } : {}),
    savedAt: new Date().toISOString(),
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.lastContext]: normalizedContext,
  });

  return normalizedContext;
}

async function getPendingLaunch() {
  const stored = await chrome.storage.session.get(STORAGE_KEYS.pendingLaunch);
  return stored[STORAGE_KEYS.pendingLaunch] ?? null;
}

async function setPendingLaunch(pendingLaunch) {
  const normalizedPendingLaunch = normalizePendingLaunch(pendingLaunch);

  await chrome.storage.session.set({
    [STORAGE_KEYS.pendingLaunch]: normalizedPendingLaunch,
  });

  return normalizedPendingLaunch;
}

async function clearPendingLaunch() {
  await chrome.storage.session.remove(STORAGE_KEYS.pendingLaunch);
}

async function getLastFillResult() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.lastFillResult);
  return stored[STORAGE_KEYS.lastFillResult] ?? null;
}

async function clearLastFillResult() {
  await chrome.storage.local.remove(STORAGE_KEYS.lastFillResult);
}

async function setLastFillResult(result) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.lastFillResult]: {
      ...result,
      recordedAt: new Date().toISOString(),
    },
  });
}

async function fetchHandoffPayload(context, authorization) {
  return fetchJsonWithLoopbackFallback({
    appOrigin: context.appOrigin,
    buildUrl: (appOrigin) => buildHandoffUrl({ ...context, appOrigin }),
    label: "Vinted handoff",
    validate: isValidPayload,
    authorization,
  });
}

function normalizeExtensionStockItem(value) {
  return {
    stockItemId: String(value?.stockItemId ?? ""),
    stockItemName:
      typeof value?.stockItemName === "string" ? value.stockItemName : "Untitled item",
    draftId: String(value?.draftId ?? ""),
    draftTitle: typeof value?.draftTitle === "string" ? value.draftTitle : null,
    draftStatus: typeof value?.draftStatus === "string" ? value.draftStatus : "draft",
    ready: value?.ready === true,
    missingFields: Array.isArray(value?.missingFields)
      ? value.missingFields.filter((entry) => typeof entry === "string")
      : [],
    imageCount:
      typeof value?.imageCount === "number" && Number.isFinite(value.imageCount)
        ? value.imageCount
        : 0,
    sourceLabel:
      typeof value?.sourceLabel === "string" ? value.sourceLabel : "App source",
    updatedAt:
      typeof value?.updatedAt === "string"
        ? value.updatedAt
        : new Date().toISOString(),
    handoffStatus:
      typeof value?.handoffStatus === "string"
        ? value.handoffStatus
        : "not_started",
    vintedProfileLabel:
      typeof value?.vintedProfileLabel === "string"
        ? value.vintedProfileLabel
        : null,
    vintedCategoryPath:
      typeof value?.vintedCategoryPath === "string"
        ? value.vintedCategoryPath
        : null,
    vintedMissingRequiredFieldKeys: Array.isArray(value?.vintedMissingRequiredFieldKeys)
      ? value.vintedMissingRequiredFieldKeys.filter(
          (entry) => typeof entry === "string"
        )
      : [],
    previewImages: Array.isArray(value?.previewImages)
      ? value.previewImages
          .filter(
            (entry) =>
              entry &&
              typeof entry === "object" &&
              typeof entry.id === "string" &&
              typeof entry.apiPath === "string"
          )
          .map((entry) => ({
            id: entry.id,
            apiPath: entry.apiPath,
            alt: typeof entry.alt === "string" ? entry.alt : "Item image",
          }))
      : [],
  };
}

async function fetchExtensionStockItems(appOrigin) {
  const result = await fetchJsonWithLoopbackFallback({
    appOrigin,
    buildUrl: buildExtensionStockUrl,
    label: "Extension stock",
    validate: (payload) =>
      Boolean(
        payload && typeof payload === "object" && Array.isArray(payload.items)
      ),
  });

  return {
    appOrigin: result.appOrigin,
    items: result.payload.items.map(normalizeExtensionStockItem),
  };
}

async function prepareImageFiles(payload, context, authorization) {
  const preparedImages = [];

  for (const image of payload.images) {
    const imageUrl = authorization
      ? new URL(image.apiPath, context.appOrigin)
      : image.apiUrl || new URL(image.apiPath, context.appOrigin).toString();
    if (authorization) {
      if (imageUrl.origin !== context.appOrigin) throw new Error("Unexpected Inbox image origin.");
      imageUrl.searchParams.set("scope", "photos-and-copy");
    }
    const response = await fetch(imageUrl, {
      cache: "no-store",
      ...(authorization ? { headers: { authorization }, redirect: "error" } : {}),
    });

    if (!response.ok) {
      const responseText = await response.text();
      throw new Error(
        responseText ||
          `Failed to fetch image ${image.filename} (${response.status}).`
      );
    }

    const blob = await response.blob();
    const bytes = await blob.arrayBuffer();
    const base64 = arrayBufferToBase64(bytes);

    if (base64.length > MAX_MESSAGE_BASE64_BYTES) {
      throw new Error(
        `Image ${image.filename} is too large for one extension message chunk.`
      );
    }

    preparedImages.push({
      id: image.id,
      filename: image.filename || `image-${image.id}.jpg`,
      contentType: blob.type || image.contentType || "application/octet-stream",
      sizeBytes: blob.size,
      sortOrder: image.sortOrder,
      base64,
    });
  }

  return preparedImages;
}

async function reportFillResult(context, result, authorization) {
  const response = await fetch(buildFillResultUrl(context), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    ...(authorization ? { redirect: "error" } : {}),
    cache: "no-store",
    body: JSON.stringify(result),
  });

  if (!response.ok) {
    const responseText = await response.text();
    throw new Error(
      responseText ||
        `App returned ${response.status} for the fill result request.`
    );
  }
}

function buildCategorySaveResult(categoryRead, previousResult) {
  const previousDebug =
    previousResult?.debug && typeof previousResult.debug === "object"
      ? previousResult.debug
      : null;
  const categoryDetail =
    categoryRead.detail ?? "Selected category read from Vinted.";
  const result = {
    ...createEmptyFillResult(),
    status: previousResult?.status ?? "partial_success",
    filledFields: mergeUniqueStrings(previousResult?.filledFields ?? [], ["category"]),
    skippedFields: previousResult?.skippedFields ?? [],
    failedFields: previousResult?.failedFields ?? [],
    message: `Saved current Vinted category "${
      categoryRead.categorySnapshot?.leaf ??
      categoryRead.categorySnapshot?.path?.join(" > ") ??
      "selected category"
    }" to the app.`,
    debug: {
      pageReason: categoryDetail,
      debugLog: mergeUniqueStrings(previousDebug?.debugLog ?? [], [categoryDetail]),
      fieldDiagnostics: {
        ...(previousDebug?.fieldDiagnostics ?? {}),
        category: {
          detail: categoryDetail,
          matchedBy:
            typeof categoryRead.matchedBy === "string"
              ? categoryRead.matchedBy
              : null,
        },
      },
    },
    categorySnapshot: categoryRead.categorySnapshot,
  };

  return result;
}

async function recordExtensionFailure(context, message) {
  const failureResult = buildExtensionFailureResult(message);
  await setLastFillResult(failureResult);

  try {
    await reportFillResult(context, failureResult);
  } catch {
    // Ignore app sync failures when recording extension-side launch failures.
  }

  return failureResult;
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  return tabs[0] ?? null;
}

async function getTargetTab(tabId) {
  if (typeof tabId === "number") {
    return chrome.tabs.get(tabId);
  }

  return getActiveTab();
}

async function requestPageState(tabId) {
  try {
    return await chrome.tabs.sendMessage(tabId, {
      type: CONTENT_SCRIPT_MESSAGE_TYPES.getPageState,
    });
  } catch {
    return {
      supported: false,
      reason: "Open a supported Vinted create-listing page first.",
    };
  }
}

async function waitForSupportedPage(tabId, timeoutMs = 8000) {
  const startedAt = Date.now();
  let lastState = {
    supported: false,
    reason: "Waiting for the supported Vinted create-listing page.",
  };

  while (Date.now() - startedAt < timeoutMs) {
    lastState = await requestPageState(tabId);

    if (lastState?.supported) {
      return lastState;
    }

    await wait(250);
  }

  throw new Error(
    lastState?.reason ||
      "Timed out while waiting for the supported Vinted create-listing page."
  );
}

async function fillTabFromContext(tabId, context) {
  if (tabsFilling.has(tabId)) {
    throw new Error("A fill is already running on this tab. Wait for it to finish and try again.");
  }
  tabsFilling.add(tabId);
  try {
    return await fillListingTab(tabId, context);
  } finally {
    tabsFilling.delete(tabId);
  }
}

function isStandaloneSender(sender) {
  return ["inventory.html", "inventory-legacy.html", "sidepanel.html"].some((path) => sender.url === chrome.runtime.getURL(path));
}

function isVintedListingUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      /^www\.vinted\.(pt|es|fr|de|it|nl|be)$/.test(url.hostname) &&
      /^\/items\/new\/?$/.test(url.pathname);
  } catch { return false; }
}

async function standaloneFill(message) {
  const { draftId, revision, tabId } = message;
  if (typeof draftId !== "string" || !/^[0-9a-f-]{36}$/i.test(draftId) ||
      !Number.isInteger(revision) || !Number.isInteger(tabId)) {
    throw new Error("Choose a saved listing and a Vinted new-listing tab.");
  }
  if (tabsFilling.has(tabId)) throw new Error("A fill is already running on this tab.");
  const target = await chrome.tabs.get(tabId);
  if (!isVintedListingUrl(target.url)) throw new Error("Choose an actual Vinted new-listing tab.");
  const page = await requestPageState(tabId);
  if (!page?.supported) throw new Error(page?.reason || "Reload the Vinted new-listing page to load the extension.");
  if (tabsFilling.has(tabId)) throw new Error("A fill is already running on this tab.");
  tabsFilling.add(tabId);
  let attempt;
  try {
    const store = globalThis.SalesStudioStore;
    attempt = await store.startFill(draftId, revision, tabId);
    const draft = await store.read("drafts", draftId);
    const saved = draft.saved;
    const prepared = [];
    for (const [index, photo] of saved.photos.entries()) {
      const asset = await store.read("photos", photo.id);
      if (!(asset?.blob instanceof Blob) || asset.blob.type !== "image/jpeg" || asset.blob.size > 8_800_000) {
        throw new Error("A prepared photo is missing or invalid. Refresh the folder and save again.");
      }
      prepared.push({ id: photo.id, filename: photo.name.split("/").pop().replace(/\.[^.]+$/, "") + "-vinted.jpg",
        sortOrder: index, contentType: "image/jpeg", sizeBytes: asset.blob.size,
        base64: arrayBufferToBase64(await asset.blob.arrayBuffer()) });
    }
    // Check the revision again before any page mutation.
    if ((await store.read("drafts", draftId)).revision !== revision) throw new Error("The listing changed before fill. Save and review it again.");
    let imageResult;
    for (const [index, image] of prepared.entries()) {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: CONTENT_SCRIPT_MESSAGE_TYPES.uploadImages, preparedImages: [image],
        reset: index === 0, commit: index === prepared.length - 1, imagePreparationError: null,
      });
      if (index === prepared.length - 1) imageResult = response;
      else if (response?.stagedImageCount !== index + 1) {
        throw new Error("The Vinted page did not keep the photos. Reload it, then try again.");
      }
    }
    const payload = {
      version: PROTOCOL.version, marketplace: "vinted",
      source: { draftId, revision }, images: saved.photos,
      handoff: { scope: "photos-and-copy", ready: true, missingFields: [], manualSubmitRequired: true },
      listing: { title: saved.title, description: saved.description, price: null, profile: null, metadata: {} },
    };
    const fields = await chrome.tabs.sendMessage(tabId, { type: CONTENT_SCRIPT_MESSAGE_TYPES.fillPageFields, payload });
    const result = confirmRequiredFields(mergeFillResults(fields, imageResult));
    const activeAttempt = attempt;
    // A late storage error must not replace a completed fill result with a failure.
    attempt = null;
    await store.finishFill(activeAttempt, result);
    return { ok: true, result };
  } catch (error) {
    if (attempt) {
      const result = buildExtensionFailureResult(toMessage(error, "Fill was interrupted. Check the Vinted page."));
      await globalThis.SalesStudioStore.finishFill(attempt, result).catch(() => {});
    }
    throw error;
  } finally { tabsFilling.delete(tabId); }
}

async function fillListingTab(tabId, context) {
  let authorization;
  if (context.pilot) {
    if (!isAllowedLoopbackAppOrigin(context.appOrigin)) {
      throw new Error("Set a loopback local app origin in the extension settings.");
    }
    const pageState = await requestPageState(tabId);
    if (!pageState?.supported) {
      throw new Error("Open a supported Vinted create-listing page before filling.");
    }
    if (context.inbox) {
      const { inboxAccess } = await chrome.storage.session.get("inboxAccess");
      if (inboxAccess?.origin !== normalizeAppOrigin(context.appOrigin) || !inboxAccess?.key) {
        throw new Error("Unlock Inbox with the local access key before filling.");
      }
      authorization = `Bearer ${inboxAccess.key}`;
    }
  }

  let normalizedContext = context.pilot ? context : await setLastContext(context);
  const handoff = await fetchHandoffPayload(normalizedContext, authorization);
  const payload = handoff.payload;

  if (payload.handoff?.scope === "photos-and-copy") {
    if (!context.pilot) {
      throw new Error("Use Fill saved draft in the Notion queue.");
    }
    if (!payload.handoff.ready) {
      throw new Error("Save the reviewed Notion draft before filling Vinted.");
    }
  } else if (context.pilot) {
    throw new Error("The local app did not return the Notion pilot handoff.");
  }
  if (context.pilot || handoff.appOrigin !== normalizedContext.appOrigin) {
    normalizedContext = await setLastContext({ ...context, appOrigin: handoff.appOrigin });
  }

  let fieldResult = null;
  let imageResult = null;
  let preparedImages = [];
  let imagePreparationError = null;

  try {
    preparedImages = await prepareImageFiles(payload, normalizedContext, authorization);
  } catch (error) {
    imagePreparationError = toMessage(
      error,
      "Extension failed to prepare images for upload."
    );
  }

  if (imagePreparationError) {
    imageResult = buildImageStageFailureResult(imagePreparationError);
  } else if (preparedImages.length > 0) {
    try {
      for (let index = 0; index < preparedImages.length; index += 1) {
        const response = await chrome.tabs.sendMessage(tabId, {
          type: CONTENT_SCRIPT_MESSAGE_TYPES.uploadImages,
          preparedImages: [preparedImages[index]],
          reset: index === 0,
          commit: index === preparedImages.length - 1,
          imagePreparationError: null,
        });

        if (index === preparedImages.length - 1) {
          imageResult = response;
        }
      }
    } catch (error) {
      imageResult = buildImageStageFailureResult(
        toMessage(error, "Extension failed while relaying images to the page.")
      );
    }
  } else {
    imageResult = buildImageStageFailureResult(
      "Extension worker did not provide any prepared images."
    );
  }

  if (imageResult?.filledFields?.includes("images")) {
    await wait(POST_IMAGE_SUGGESTION_DELAY_MS);
  }

  fieldResult = await chrome.tabs.sendMessage(tabId, {
    type: CONTENT_SCRIPT_MESSAGE_TYPES.fillPageFields,
    payload,
    context: normalizedContext,
  });

  const result = mergeFillResults(fieldResult, imageResult);

  await setLastFillResult(result);

  try {
    await reportFillResult(normalizedContext, result, authorization);
    return result;
  } catch (error) {
    const syncedResult = {
      ...result,
      message: `${result.message} App sync failed: ${toMessage(
        error,
        "Unknown app sync failure."
      )}`,
    };

    await setLastFillResult(syncedResult);

    return syncedResult;
  }
}

async function openListingTabForContext(context, source) {
  const [config, normalizedContext] = await Promise.all([
    loadConfig(),
    setLastContext(context),
  ]);

  const tab = await chrome.tabs.create({
    url: config.createListingUrl,
  });

  if (typeof tab.id !== "number") {
    throw new Error("Extension could not create the Vinted listing tab.");
  }

  await setPendingLaunch({
    draftId: normalizedContext.draftId,
    appOrigin: normalizedContext.appOrigin,
    tabId: tab.id,
    source,
    requestedAt: new Date().toISOString(),
    processing: false,
  });

  return {
    url: config.createListingUrl,
    tabId: tab.id,
    context: normalizedContext,
  };
}

async function processPendingLaunchForTab(tabId) {
  const pendingLaunch = await getPendingLaunch();

  if (!pendingLaunch || pendingLaunch.tabId !== tabId || pendingLaunch.processing) {
    return;
  }

  const lockedPendingLaunch = await setPendingLaunch({
    ...pendingLaunch,
    processing: true,
  });

  try {
    await waitForSupportedPage(tabId);
    await fillTabFromContext(tabId, lockedPendingLaunch);
  } catch (error) {
    await recordExtensionFailure(
      lockedPendingLaunch,
      toMessage(error, "Failed to fill the launched Vinted tab.")
    );
  } finally {
    await clearPendingLaunch();
  }
}

async function getPopupState() {
  const [storedConfig, lastContext, lastFillResult, pendingLaunch, activeTab] =
    await Promise.all([
      loadConfig(),
      getLastContext(),
      getLastFillResult(),
      getPendingLaunch(),
      getActiveTab(),
    ]);
  let config = storedConfig;

  const pageState =
    activeTab?.id !== undefined ? await requestPageState(activeTab.id) : null;
  let appStockItems = [];
  let appStockError = null;
  let appStockWarning = null;

  try {
    const stockResult = await fetchExtensionStockItems(config.appOrigin);
    appStockItems = stockResult.items;

    if (stockResult.appOrigin !== config.appOrigin) {
      config = await saveConfig({
        ...config,
        appOrigin: stockResult.appOrigin,
      });
      appStockWarning = `Switched local app origin to ${stockResult.appOrigin}.`;
    }
  } catch (error) {
    appStockError = toMessage(
      error,
      "Extension could not load the drafted stock list from the app."
    );
  }

  return {
    config,
    lastContext,
    lastFillResult,
    pendingLaunch,
    activeTab: activeTab
      ? {
          id: activeTab.id,
          title: activeTab.title ?? null,
          url: activeTab.url ?? null,
        }
      : null,
    pageState,
    appStockItems,
    appStockError,
    appStockWarning,
  };
}

async function handleFillCurrentPage(message) {
  const [config, storedContext, targetTab] = await Promise.all([
    loadConfig(),
    getLastContext(),
    getTargetTab(message.tabId),
  ]);

  if (!targetTab?.id) {
    return {
      ok: false,
      message: "No active tab found.",
    };
  }

  const context = {
    draftId: message.context?.draftId ?? storedContext?.draftId,
    appOrigin:
      message.context?.appOrigin ??
      storedContext?.appOrigin ??
      config.appOrigin,
    pilot: message.context?.pilot === true,
    inbox: message.context?.pilot === true && message.context?.inbox === true,
  };

  if (!context.draftId || !context.appOrigin) {
    return {
      ok: false,
      message: "No draft handoff is loaded yet. Open Vinted from the app first.",
    };
  }

  try {
    const result = await fillTabFromContext(targetTab.id, context);

    return {
      ok: true,
      result,
    };
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Failed to fill the current page."),
    };
  }
}

async function handleOpenVintedAndFill(message) {
  const [config, storedContext] = await Promise.all([
    loadConfig(),
    getLastContext(),
  ]);

  const context = {
    draftId: message.context?.draftId ?? storedContext?.draftId,
    appOrigin:
      message.context?.appOrigin ??
      storedContext?.appOrigin ??
      config.appOrigin,
  };

  if (!context.draftId || !context.appOrigin) {
    return {
      ok: false,
      message: "No draft handoff is loaded yet. Open the flow from the app first.",
    };
  }

  try {
    if (message.context?.draftId) {
      await clearLastFillResult();
    }

    const launch = await openListingTabForContext(
      context,
      PROTOCOL.launchSources.popup
    );

    return {
      ok: true,
      url: launch.url,
      tabId: launch.tabId,
    };
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Failed to open the Vinted listing page."),
    };
  }
}

async function handleSaveCurrentCategory(message) {
  const [config, storedContext, targetTab, previousResult] = await Promise.all([
    loadConfig(),
    getLastContext(),
    getTargetTab(message.tabId),
    getLastFillResult(),
  ]);

  if (!targetTab?.id) {
    return {
      ok: false,
      message: "No active tab found.",
    };
  }

  const context = {
    draftId: message.context?.draftId ?? storedContext?.draftId,
    appOrigin:
      message.context?.appOrigin ??
      storedContext?.appOrigin ??
      config.appOrigin,
  };

  if (!context.draftId || !context.appOrigin) {
    return {
      ok: false,
      message: "No draft handoff is loaded yet. Load a ready app item first.",
    };
  }

  const categoryRead = await chrome.tabs.sendMessage(targetTab.id, {
    type: CONTENT_SCRIPT_MESSAGE_TYPES.readSelectedCategory,
    source: "user_manual",
  });

  if (!categoryRead?.ok || !categoryRead.categorySnapshot) {
    return {
      ok: false,
      message:
        categoryRead?.detail ??
        "Could not read the selected Vinted category from this page.",
    };
  }

  const normalizedContext = await setLastContext(context);
  const result = buildCategorySaveResult(categoryRead, previousResult);

  await reportFillResult(normalizedContext, result);
  await setLastFillResult(result);

  return {
    ok: true,
    result,
  };
}

async function handleLoadAppStockItem(message) {
  const config = await loadConfig();
  const draftId = message.context?.draftId;

  if (!draftId) {
    return {
      ok: false,
      message: "Missing draft ID for the extension load request.",
    };
  }

  const context = await setLastContext({
    draftId,
    appOrigin: message.context?.appOrigin ?? config.appOrigin,
  });

  await clearLastFillResult();

  return {
    ok: true,
    lastContext: context,
  };
}

async function handlePrimeFromPage(message, sender) {
  const tabId = sender.tab?.id;

  if (tabId === undefined) {
    return {
      ok: false,
      message: "Extension could not resolve the Vinted tab.",
    };
  }

  if (!message.draftId || !message.appOrigin) {
    return {
      ok: false,
      message: "Missing draft context in the Vinted page URL.",
    };
  }

  if (!isAllowedLoopbackAppOrigin(message.appOrigin)) {
    return {
      ok: false,
      message: "The app origin in the Vinted page URL is not allowed.",
    };
  }

  try {
    const result = await fillTabFromContext(tabId, {
      draftId: message.draftId,
      appOrigin: normalizeAppOrigin(message.appOrigin),
    });

    return {
      ok: true,
      result,
    };
  } catch (error) {
    return {
      ok: false,
      message: toMessage(
        error,
        "Failed to load the handoff payload from the app."
      ),
    };
  }
}

async function handleExternalPing() {
  return {
    ok: true,
    protocolVersion: PROTOCOL.version,
    extensionId: chrome.runtime.id,
    capabilities: {
      externalLaunch: true,
      cleanLaunch: true,
      fallbackRoute: true,
    },
  };
}

async function handleExternalLaunch(message, sender) {
  if (!message?.draftId || !message?.appOrigin) {
    return {
      ok: false,
      message: "Missing draft handoff context for the extension launch.",
    };
  }

  if (!isAllowedExternalSender(sender.url, message.appOrigin)) {
    return {
      ok: false,
      message: "The web app origin is not allowed to control this extension.",
    };
  }

  try {
    const launch = await openListingTabForContext(
      {
        draftId: message.draftId,
        appOrigin: normalizeAppOrigin(message.appOrigin),
      },
      PROTOCOL.launchSources.external
    );

    return {
      ok: true,
      protocolVersion: PROTOCOL.version,
      launch: {
        tabId: launch.tabId,
        url: launch.url,
        flow: "external_message",
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: toMessage(error, "Extension could not open the Vinted listing tab."),
    };
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url?.includes("vinted.")) {
    return;
  }

  processPendingLaunchForTab(tabId).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  getPendingLaunch()
    .then((pendingLaunch) => {
      if (pendingLaunch?.tabId === tabId) {
        return clearPendingLaunch();
      }

      return null;
    })
    .catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaultConfig().catch(() => {});
  configureSidePanel();
});

chrome.runtime.onStartup.addListener(() => {
  ensureDefaultConfig().catch(() => {});
  configureSidePanel();
});

configureSidePanel();

let openingInventory = null;

function openInventoryTab() {
  if (!openingInventory) {
    openingInventory = (async () => {
      const url = chrome.runtime.getURL("inventory.html");
      const tabs = await chrome.tabs.query({ url });
      const existing = tabs[0];
      if (existing) {
        await chrome.tabs.update(existing.id, { active: true });
        await chrome.windows.update(existing.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url });
      }
      return { ok: true };
    })().finally(() => { openingInventory = null; });
  }
  return openingInventory;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "vinted-auto:open-inventory":
        if (sender.url !== chrome.runtime.getURL("sidepanel.html") && sender.url !== chrome.runtime.getURL("legacy-sidepanel.html")) {
          return { ok: false, message: "Open inventory from the side panel." };
        }
        return openInventoryTab();
      case "sales-studio:list-vinted-tabs": {
        if (!isStandaloneSender(sender)) return { ok: false, message: "Open the extension workspace." };
        const tabs = await chrome.tabs.query({});
        return { ok: true, tabs: tabs.filter((tab) => isVintedListingUrl(tab.url))
          .map(({ id, title, url }) => ({ id, title, url })) };
      }
      case "sales-studio:open-vinted": {
        if (!isStandaloneSender(sender)) return { ok: false, message: "Open the extension workspace." };
        const tab = await chrome.tabs.create({ url: "https://www.vinted.pt/items/new" });
        return { ok: true, tabId: tab.id };
      }
      case "sales-studio:fill":
        if (!isStandaloneSender(sender)) return { ok: false, message: "Open the extension workspace." };
        return standaloneFill(message);
      case MESSAGE_TYPES.getPopupState:
        return {
          ok: true,
          state: await getPopupState(),
        };
      case MESSAGE_TYPES.saveConfig: {
        await saveConfig(message.config);
        const state = await getPopupState();

        return {
          ok: true,
          config: state.config,
          lastContext: state.lastContext,
          lastFillResult: state.lastFillResult,
          pageState: state.pageState,
          appStockItems: state.appStockItems,
          appStockError: state.appStockError,
          appStockWarning: state.appStockWarning,
        };
      }
      case MESSAGE_TYPES.fillCurrentPage:
        if (message.context?.pilot && !["sidepanel.html", "legacy-sidepanel.html"].some(
          (path) => sender.url === chrome.runtime.getURL(path))) {
          return { ok: false, message: "Start the Notion fill from the Chrome side panel." };
        }
        return handleFillCurrentPage(message);
      case MESSAGE_TYPES.openVintedAndFill:
        return handleOpenVintedAndFill(message);
      case MESSAGE_TYPES.saveCurrentCategory:
        return handleSaveCurrentCategory(message);
      case MESSAGE_TYPES.loadAppStockItem:
        return handleLoadAppStockItem(message);
      case MESSAGE_TYPES.primeFromPage:
        return handlePrimeFromPage(message, sender);
      default:
        return {
          ok: false,
          message: "Unknown extension message.",
        };
    }
  })()
    .then(sendResponse)
    .catch((error) => {
      sendResponse({
        ok: false,
        message: toMessage(error, "Extension worker failed."),
      });
    });

  return true;
});

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case MESSAGE_TYPES.ping:
        return handleExternalPing();
      case MESSAGE_TYPES.launchHandoff:
        return handleExternalLaunch(message, sender);
      default:
        return {
          ok: false,
          message: "Unknown external extension message.",
        };
    }
  })()
    .then(sendResponse)
    .catch((error) => {
      sendResponse({
        ok: false,
        message: toMessage(error, "External extension message failed."),
      });
    });

  return true;
});
