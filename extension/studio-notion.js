/* global chrome */
(() => {
  const store = globalThis.SalesStudioStore;
  const uuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
  let lastReadAt = 0;
  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  class NotionError extends Error {
    constructor(message, rejected = false) { super(message); this.rejected = rejected; }
  }
  async function connection() {
    return navigator.locks.request("sales-studio:connection", readConnection);
  }
  async function readConnection() {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    const { studioConfig, studioNotionToken: savedToken } = await chrome.storage.local.get(["studioConfig", "studioNotionToken"]);
    let studioNotionToken = savedToken;
    if (!studioNotionToken) {
      ({ studioNotionToken } = await chrome.storage.session.get("studioNotionToken"));
      if (studioNotionToken) {
        await chrome.storage.local.set({ studioNotionToken });
        await chrome.storage.session.remove("studioNotionToken");
      }
    }
    if (!uuid(studioConfig?.sourceId)) throw new NotionError("Enter the Notion Stock data source ID in Settings.");
    if (!studioNotionToken) throw new NotionError("Enter your Notion connection token in Notion connection. It will be remembered on this device.");
    return { sourceId: studioConfig.sourceId.toLowerCase(), token: studioNotionToken };
  }
  async function saveConnection(sourceId, token = "") {
    if (!uuid(sourceId) || typeof token !== "string") throw new NotionError("Enter the Stock data source ID.");
    return navigator.locks.request("sales-studio:connection", async () => {
      await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
      await chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
      await chrome.storage.local.set({ studioConfig: { sourceId: sourceId.toLowerCase() } });
      if (token.trim()) {
        await chrome.storage.local.set({ studioNotionToken: token.trim() });
        await chrome.storage.session.remove("studioNotionToken");
      }
    });
  }
  async function forgetToken() {
    return navigator.locks.request("sales-studio:connection", async () => {
      await chrome.storage.local.remove("studioNotionToken");
      await chrome.storage.session.remove("studioNotionToken");
    });
  }
  async function request(config, path, method = "GET", body) {
    const read = method === "GET" || path.includes("/query?");
    if (read) {
      await wait(Math.max(0, lastReadAt + 350 - Date.now()));
      lastReadAt = Date.now();
    }
    const perform = () => fetch("https://api.notion.com/v1/" + path, {
      method, headers: { authorization: "Bearer " + config.token,
        "notion-version": "2026-03-11", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error", signal: AbortSignal.timeout(15000),
    }).catch(() => { throw new NotionError("Notion did not confirm the request. Check your connection. A pending save must be checked before retrying."); });
    let response = await perform();
    if (read && response.status === 429) {
      const seconds = Number(response.headers.get("retry-after"));
      if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 30) {
        await wait(Math.max(350, seconds * 1000));
        lastReadAt = Date.now();
        response = await perform();
      }
    }
    if (!response.ok) {
      const rejected = [400, 401, 403, 404, 429].includes(response.status);
      const message = [401, 403, 404].includes(response.status)
        ? "Notion denied access. Check the token, original Stock database sharing, and Read / Insert / Update content permissions."
        : response.status === 429
          ? "Notion is rate limiting requests. Wait a moment, then try again."
          : response.status === 400
            ? "Notion rejected the fields. Refresh inventory and check the Stock selections."
            : "Notion did not confirm the save. Check the saved listing before retrying.";
      throw new NotionError(message, rejected);
    }
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object") throw new NotionError("Notion returned an invalid response. Check any pending save.");
    return data;
  }
  async function pages(config, names = ["Produto", "Estado", "Categoria", "Qtd Stock", "Preço Listado"]) {
    const query = new URLSearchParams();
    for (const name of names) query.append("filter_properties", name);
    return collect(config, "data_sources/" + config.sourceId + "/query?" + query, "POST");
  }
  async function collect(config, path, method = "GET") {
    const records = [];
    const cursors = new Set();
    let cursor;
    do {
      const data = await request(config, method === "GET" && cursor
        ? path + (path.includes("?") ? "&" : "?") + "start_cursor=" + encodeURIComponent(cursor) : path,
      method, method === "POST" ? { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) } : undefined);
      if (data.request_status?.type === "incomplete") throw new NotionError("Notion marked this query incomplete. Inventory and save checks cannot use this partial result.");
      if (!Array.isArray(data.results) || typeof data.has_more !== "boolean" ||
          (data.has_more && (typeof data.next_cursor !== "string" || !data.next_cursor || cursors.has(data.next_cursor)))) {
        throw new NotionError("Notion returned an incomplete page list. Refresh to try again.");
      }
      records.push(...data.results);
      cursor = data.has_more ? data.next_cursor : null;
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return records;
  }
  function active(page) { return page.object === "page" && uuid(page.id) && !page.archived && !page.is_archived && !page.in_trash; }
  function plain(text) {
    return Array.isArray(text) ? text.map((part) => part.plain_text ?? part.text?.content ?? "").join("") : "";
  }
  function rich(text) {
    const parts = [];
    for (let start = 0; start < text.length; start += 1800) parts.push({ type: "text", text: { content: text.slice(start, start + 1800) } });
    return parts;
  }
  async function schema(config) {
    const data = await request(config, "data_sources/" + config.sourceId);
    if (data.object !== "data_source" || data.id?.toLowerCase() !== config.sourceId ||
        data.properties?.Produto?.type !== "title") throw new NotionError("Stock is missing its Produto title property.");
    return data.properties;
  }
  function options(properties, name) {
    const field = properties[name];
    return field?.type === "select" && Array.isArray(field.select?.options) ? field.select.options : [];
  }
  async function inventory() {
    const config = await connection();
    const properties = await schema(config);
    const fields = { state: properties.Estado?.type === "select", category: properties.Categoria?.type === "select",
      quantity: properties["Qtd Stock"]?.type === "number", price: properties["Preço Listado"]?.type === "number", notes: properties.Notas?.type === "rich_text" };
    const names = ["Produto", ...(fields.state ? ["Estado"] : []), ...(fields.category ? ["Categoria"] : []),
      ...(fields.quantity ? ["Qtd Stock"] : []), ...(fields.price ? ["Preço Listado"] : []), ...(fields.notes ? ["Notas"] : [])];
    const data = await pages(config, names);
    if (data.some((page) => page.object !== "page" || !uuid(page.id))) throw new NotionError("Notion returned an invalid Stock item.");
    return { fields, categories: options(properties, "Categoria").map(({ id, name }) => ({ id, name })),
      sourceId: config.sourceId,
      items: data.filter(active).map((page) => ({
        pageId: page.id.toLowerCase(), ...metadata(page),
        state: fields.state ? page.properties?.Estado?.select?.name ?? null : null,
        category: fields.category ? page.properties?.Categoria?.select?.name ?? null : null,
        quantity: fields.quantity ? page.properties?.["Qtd Stock"]?.number ?? null : null,
        price: fields.price ? page.properties?.["Preço Listado"]?.number ?? null : null,
      })) };
  }
  function metadata(page) {
    return {
      name: plain(page.properties?.Produto?.title).trim(),
      categoryId: page.properties?.Categoria?.select?.id ?? null,
      quantity: page.properties?.["Qtd Stock"]?.number ?? null,
      price: page.properties?.["Preço Listado"]?.number ?? null,
      notes: plain(page.properties?.Notas?.rich_text),
      version: page.last_edited_time ?? null,
    };
  }
  function metadataProperties(patch, properties) {
    const result = {};
    for (const [key, value] of Object.entries(patch)) {
      if (key === "name") {
        if (typeof value !== "string" || !value.trim() || value.length > 2000) throw new NotionError("Enter a product name up to 2000 characters.");
        result.Produto = { title: rich(value.trim()) };
      } else if (key === "categoryId") {
        if (properties.Categoria?.type !== "select" || value !== null && !options(properties, "Categoria").some((option) => option.id === value)) throw new NotionError("Choose a current category.");
        result.Categoria = { select: value === null ? null : { id: value } };
      } else if (key === "quantity") {
        if (properties["Qtd Stock"]?.type !== "number" || value !== null && (!Number.isSafeInteger(value) || value < 1)) throw new NotionError("Enter a positive whole quantity or leave it empty.");
        result["Qtd Stock"] = { number: value };
      } else if (key === "price") {
        if (properties["Preço Listado"]?.type !== "number" || value !== null && (!Number.isFinite(value) || value < 0)) throw new NotionError("Enter a non-negative price or leave it empty.");
        result["Preço Listado"] = { number: value };
      } else if (key === "notes") {
        if (properties.Notas?.type !== "rich_text" || typeof value !== "string" || value.length > 2000) throw new NotionError("Check the notes field and its 2000-character limit.");
        result.Notas = { rich_text: rich(value) };
      } else throw new NotionError("This product field cannot be edited here.");
    }
    return result;
  }
  function matchesFields(current, expected, keys) {
    return keys.every((key) => JSON.stringify(current[key]) === JSON.stringify(expected[key]));
  }
  async function confirmMetadata(config, operation) {
    const current = metadata(await stockPage(config, operation.pageId));
    const keys = Object.keys(operation.patch);
    if (!matchesFields(current, operation.patch, keys)) throw new NotionError("The product save is not confirmed. Check it before retrying.");
    await store.write("operations", { ...operation, pending: false });
  }
  async function updateMetadata(pageId, expected, patch, requirePreparing = false) {
    if (!uuid(pageId) || !expected || !patch || typeof patch !== "object" || Array.isArray(patch)) throw new NotionError("Choose a valid product before saving.");
    return navigator.locks.request("sales-studio:page:" + pageId, async () => {
      const config = await connection();
      const operationId = "metadata:" + pageId;
      if ((await store.read("operations", operationId))?.pending) throw new NotionError("A product save awaits confirmation. Check the product save first.");
      const stock = await schema(config);
      metadataProperties(patch, stock);
      const keys = Object.keys(patch);
      if (!keys.length) return;
      const page = await stockPage(config, pageId);
      if (requirePreparing && page.properties?.Estado?.select?.name !== "Preparar") throw new NotionError("Only a current Preparar product can be linked.");
      const current = metadata(page);
      if (matchesFields(current, patch, keys)) return;
      if (!matchesFields(current, expected, keys) || expected.version && current.version && expected.version !== current.version) throw new NotionError("This product changed in Notion. Reload the saved version before applying your changes.");
      const pendingListing = (await store.read("drafts")).some((draft) => draft.pending?.pageId === pageId);
      if (pendingListing) throw new NotionError("Check the pending listing save before changing product fields.");
      // Every field was checked. Write only the ones that differ, so that equal notes keep their formatting.
      const differs = Object.fromEntries(Object.entries(patch).filter(([key]) => !matchesFields(current, patch, [key])));
      const properties = metadataProperties(differs, stock);
      const operation = { id: operationId, pageId, sourceId: config.sourceId, expected: current, patch: differs, properties, pending: true };
      await store.write("operations", operation);
      try {
        await request(config, "pages/" + pageId, "PATCH", { properties });
      } catch (error) {
        if (error instanceof NotionError && error.rejected) await store.write("operations", { ...operation, pending: false });
        throw error;
      }
      await confirmMetadata(config, operation);
    });
  }
  async function recoverMetadata(pageId) {
    if (!uuid(pageId)) throw new NotionError("Choose a valid product.");
    return navigator.locks.request("sales-studio:page:" + pageId, async () => {
      const config = await connection();
      const operation = await store.read("operations", "metadata:" + pageId);
      if (!operation?.pending) return;
      if (operation.sourceId !== config.sourceId) throw new NotionError("Use the original Stock source for this save.");
      const current = metadata(await stockPage(config, pageId));
      const keys = Object.keys(operation.patch);
      if (!matchesFields(current, operation.patch, keys)) {
        if (!matchesFields(current, operation.expected, keys)) throw new NotionError("The product changed while the save was uncertain. Review the current product in Notion before continuing.");
        await request(config, "pages/" + pageId, "PATCH", { properties: operation.properties });
      }
      await confirmMetadata(config, operation);
    });
  }
  async function acceptMetadata(pageId) {
    if (!uuid(pageId)) throw new NotionError("Choose a valid product.");
    return navigator.locks.request("sales-studio:page:" + pageId, async () => {
      const config = await connection();
      const operation = await store.read("operations", "metadata:" + pageId);
      if (!operation?.pending) return;
      if (operation.sourceId !== config.sourceId) throw new NotionError("Use the original Stock source.");
      await stockPage(config, pageId);
      await store.write("operations", { ...operation, pending: false, acknowledged: true });
    });
  }
  function marker(id) { return "Sales Studio group " + id; }
  function codeData(id, snapshot) { return { salesStudio: { version: 1, groupId: id }, listing: snapshot }; }
  function readable(snapshot) {
    return [
      "Vinted title\n" + snapshot.title,
      "Vinted description\n" + snapshot.description,
      "Photos\n" + snapshot.rootName + " / " + snapshot.folderName + "\n" +
        snapshot.photos.map((photo, index) => (index + 1) + ". " + photo.name).join("\n"),
    ];
  }
  function managed(id, snapshot) {
    return { object: "block", type: "toggle", toggle: { rich_text: rich("Listing for Vinted"), children: [
      ...readable(snapshot).map((text) => ({ object: "block", type: "paragraph", paragraph: { rich_text: rich(text) } })),
      { object: "block", type: "code", code: { language: "json", rich_text: rich(JSON.stringify(codeData(id, snapshot))) } },
    ] } };
  }
  async function findManaged(config, pageId, id) {
    const blocks = await collect(config, "blocks/" + pageId + "/children");
    const matches = [];
    for (const toggle of blocks.filter((block) => block.type === "toggle" &&
      ["Listing for Vinted", marker(id)].includes(plain(block.toggle?.rich_text)))) {
      const children = await collect(config, "blocks/" + toggle.id + "/children");
      for (const code of children.filter((block) => block.type === "code")) {
        let data;
        try { data = JSON.parse(plain(code.code?.rich_text)); } catch { continue; }
        if (data.salesStudio?.groupId !== id) continue;
        const human = ["Vinted title\n", "Vinted description\n", "Photos\n"].map((prefix) =>
          children.filter((block) => block.type === "paragraph" && plain(block.paragraph?.rich_text).startsWith(prefix)));
        if (human.some((entries) => entries.length !== 1)) throw new NotionError("Managed listing blocks were changed. Review the page before saving.");
        matches.push({ blockId: code.id, data, human: human.map(([block]) => ({ id: block.id, text: plain(block.paragraph.rich_text) })) });
      }
    }
    if (matches.length > 1) throw new NotionError("Multiple managed listings match this group. Review the page in Notion.");
    return matches[0] ?? null;
  }
  async function patchManaged(config, block, id, snapshot) {
    for (const [index, text] of readable(snapshot).entries()) {
      await request(config, "blocks/" + block.human[index].id, "PATCH", { paragraph: { rich_text: rich(text) } });
    }
    await request(config, "blocks/" + block.blockId, "PATCH", {
      code: { language: "json", rich_text: rich(JSON.stringify(codeData(id, snapshot))) },
    });
  }
  function stockFields(snapshot, properties) {
    const state = options(properties, "Estado").find((option) => option.name === "Preparar");
    const listingState = options(properties, "Estado Anúncio").find((option) => option.name === "Sem anúncio");
    if (!state || !listingState) throw new NotionError("Stock must have Preparar and Sem anúncio state options.");
    if (snapshot.categoryId && !options(properties, "Categoria").some((option) => option.id === snapshot.categoryId)) {
      throw new NotionError("Choose a current Stock category or leave it blank.");
    }
    if (snapshot.quantity !== null && (!Number.isSafeInteger(snapshot.quantity) || snapshot.quantity < 1)) {
      throw new NotionError("Enter a positive whole-number quantity or leave it blank.");
    }
    if (!snapshot.product.trim() || snapshot.product.length > 2000 || snapshot.title.length > 100 ||
        snapshot.description.length > 2000 || snapshot.notes.length > 2000) throw new NotionError("Check the product name, title, description and notes lengths.");
    if (snapshot.quantity !== null && properties["Qtd Stock"]?.type !== "number" ||
        snapshot.notes && properties.Notas?.type !== "rich_text") throw new NotionError("Stock is missing a confirmed quantity or notes field.");
    return {
      Produto: { title: rich(snapshot.product) }, Estado: { select: { id: state.id } },
      "Estado Anúncio": { select: { id: listingState.id } },
      ...(snapshot.categoryId ? { Categoria: { select: { id: snapshot.categoryId } } } : {}),
      ...(snapshot.quantity !== null ? { "Qtd Stock": { number: snapshot.quantity } } : {}),
      ...(snapshot.notes ? { Notas: { rich_text: rich(snapshot.notes) } } : {}),
    };
  }
  async function stockPage(config, pageId) {
    const page = await request(config, "pages/" + pageId);
    if (!active(page) || page.parent?.data_source_id?.toLowerCase() !== config.sourceId) {
      throw new NotionError("The selected page is unavailable or belongs to another Stock source.");
    }
    return page;
  }
  async function saveLocked(id, revision, targetPageId, updateFields = false) {
    const config = await connection();
    if (targetPageId && !uuid(targetPageId)) throw new NotionError("Choose an existing Preparar item or create a new item.");
    const draft = await store.read("drafts", id);
    const properties = await schema(config);
    const values = stockFields(store.snapshot(draft), properties);
    if (targetPageId && !draft.pageId) {
      const page = await stockPage(config, targetPageId);
      if (page.properties?.Estado?.select?.name !== "Preparar") throw new NotionError("Only a current Preparar item can be selected.");
    }
    let current = await store.beginSave(id, revision, config, targetPageId, updateFields);
    const pending = current.pending;
    try {
      if (!pending.pageId) {
        const page = await request(config, "pages", "POST", {
          parent: { type: "data_source_id", data_source_id: config.sourceId },
          properties: values, children: [managed(id, pending.snapshot)],
        });
        if (!active(page) || page.parent?.data_source_id?.toLowerCase() !== config.sourceId) throw new NotionError("Notion did not return a confirmed Stock page. Check the saved listing.");
        await store.saveProgress(id, pending.id, { pageId: page.id, stage: "verify" });
        return await store.finishSave(id, pending.id, page.id);
      }
      await stockPage(config, pending.pageId);
      const block = await findManaged(config, pending.pageId, id);
      if (block) {
        current = await store.saveProgress(id, pending.id, { stage: "patch", blockId: block.blockId });
        await patchManaged(config, block, id, pending.snapshot);
      } else {
        current = await store.saveProgress(id, pending.id, { stage: "append" });
        await request(config, "blocks/" + pending.pageId + "/children", "PATCH", { children: [managed(id, pending.snapshot)] });
      }
      if (pending.updateFields) {
        current = await store.saveProgress(id, pending.id, { stage: "properties" });
        const editable = { ...values };
        delete editable.Estado;
        delete editable["Estado Anúncio"];
        await request(config, "pages/" + pending.pageId, "PATCH", { properties: editable });
      }
      return await store.finishSave(id, pending.id, pending.pageId);
    } catch (error) {
      if (error instanceof NotionError && error.rejected && ["create", "inspect", "append"].includes(current.pending.stage)) {
        await store.mutate(id, (record) => record.pending?.id === pending.id ? { ...record, pending: null } : record);
      }
      throw error;
    }
  }
  async function recoverLocked(id, config, operationId) {
    const draft = await store.read("drafts", id);
    const pending = draft?.pending;
    if (!pending) return draft;
    if (pending.id !== operationId) throw new NotionError("The pending save changed. Reload the item before checking it.");
    if (pending.sourceId !== config.sourceId) throw new NotionError("Use the original Stock source to check this save.");
    let pageId = pending.pageId;
    let block;
    if (!pageId) {
      const matches = [...(pending.recoveryMatches ?? [])];
      const checked = new Set(pending.recoveryChecked ?? []);
      for (const page of (await pages(config, ["Produto"])).filter(active)) {
        if (checked.has(page.id)) continue;
        const found = await findManaged(config, page.id, id);
        if (found) matches.push({ pageId: page.id, block: found });
        checked.add(page.id);
        await store.saveProgress(id, pending.id, { recoveryChecked: [...checked], recoveryMatches: matches });
      }
      if (matches.length !== 1) {
        // A completed pass must be repeatable: Notion may expose a page before its children.
        await store.saveProgress(id, pending.id, { recoveryChecked: [], recoveryMatches: [] });
        throw new NotionError(matches.length
          ? "Multiple Notion pages match this group. Review them in Notion."
          : "The previous create is still unconfirmed. Check again later. A second page will not be created.");
      }
      ({ pageId } = matches[0]);
      await stockPage(config, pageId);
      block = await findManaged(config, pageId, id);
      await store.saveProgress(id, pending.id, { pageId, stage: "verify" });
      return navigator.locks.request("sales-studio:page:" + pageId, () => recoverLocked(id, config, operationId));
    } else {
      await stockPage(config, pageId);
      block = await findManaged(config, pageId, id);
    }
    if (!block) {
      if (pending.stage === "inspect") {
        // No write happens before the inspect stage finishes, so it is safe to clear this pending save.
        return store.mutate(id, (record) => record.pending?.id === pending.id ? { ...record, pending: null } : record);
      }
      throw new NotionError("The managed listing has not appeared yet. Check again later, inspect the page in Notion, or discard the pending save if no page exists.");
    }
    if (JSON.stringify(block.data) !== JSON.stringify(codeData(id, pending.snapshot)) ||
        block.human.some((paragraph, index) => paragraph.text !== readable(pending.snapshot)[index])) {
      if (pending.stage !== "patch" || block.blockId !== pending.blockId) {
        throw new NotionError("The managed listing differs from the pending revision. Review it in Notion.");
      }
      await patchManaged(config, block, id, pending.snapshot);
    }
    // Create verification must preserve later product edits: its properties were committed atomically.
    if (pending.updateFields && pending.pageId && pending.stage !== "verify") {
      const values = stockFields(pending.snapshot, await schema(config));
      delete values.Estado;
      delete values["Estado Anúncio"];
      await request(config, "pages/" + pageId, "PATCH", { properties: values });
    }
    return store.finishSave(id, pending.id, pageId);
  }
  async function recover(id) {
    return navigator.locks.request("sales-studio:recovery:" + id, async () => {
      const config = await connection();
      const draft = await store.read("drafts", id);
      if (!draft?.pending) return draft;
      const operationId = draft.pending.id;
      const run = () => recoverLocked(id, config, operationId);
      return draft.pending.pageId ? navigator.locks.request("sales-studio:page:" + draft.pending.pageId, run) : run();
    });
  }
  async function discardPending(id) {
    return navigator.locks.request("sales-studio:recovery:" + id, async () => {
      const draft = await store.read("drafts", id);
      const pending = draft?.pending;
      if (!pending) return draft;
      const clear = () => store.mutate(id, (record) =>
        record.pending?.id === pending.id ? { ...record, pending: null } : record);
      return pending.pageId
        ? navigator.locks.request("sales-studio:page:" + pending.pageId, clear)
        : clear();
    });
  }
  async function save(id, revision, targetPageId, updateFields = false) {
    const draft = await store.read("drafts", id);
    const pageId = draft?.pageId || targetPageId;
    if (!pageId) return saveLocked(id, revision, targetPageId, updateFields);
    return navigator.locks.request("sales-studio:page:" + pageId, async () => {
      const current = await store.read("drafts", id);
      if (current?.pageId !== draft?.pageId || JSON.stringify(current?.saved) !== JSON.stringify(draft?.saved)) throw new NotionError("This listing changed while another save was running. Reload the saved listing.");
      if ((await store.read("operations", "metadata:" + pageId))?.pending) throw new NotionError("Confirm the pending product save before saving its listing.");
      return saveLocked(id, revision, targetPageId, updateFields);
    });
  }
  globalThis.SalesStudioNotion = { connection, saveConnection, forgetToken, inventory, save, recover, discardPending, updateMetadata, recoverMetadata, acceptMetadata, uuid };
})();
