/* global indexedDB */
(() => {
  let database;
  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("sales-studio", 1);
      request.onupgradeneeded = () => {
        for (const name of ["drafts", "photos", "roots", "operations"]) {
          request.result.createObjectStore(name, { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("Could not open browser storage."));
    });
    return database;
  }
  async function read(name, id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(name).objectStore(name)[id === undefined ? "getAll" : "get"](id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("Could not read browser storage."));
    });
  }
  async function write(name, record) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(name, "readwrite");
      transaction.objectStore(name).put(record);
      transaction.oncomplete = () => resolve(record);
      transaction.onerror = () => reject(new Error("Browser storage could not save. Check available disk space."));
      transaction.onabort = () => reject(new Error("Browser storage save was interrupted."));
    });
  }
  async function mutate(id, change) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("drafts", "readwrite");
      const store = transaction.objectStore("drafts");
      const request = store.get(id);
      let next;
      let failure;
      request.onsuccess = () => {
        try {
          next = change(request.result);
          store.put(next);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(next);
      transaction.onabort = () => reject(failure ?? new Error("Draft save was interrupted."));
      transaction.onerror = () => reject(new Error("Could not save the draft in browser storage."));
    });
  }
  function snapshot(draft) {
    return {
      revision: draft.revision, title: draft.title, description: draft.description,
      product: draft.product, categoryId: draft.categoryId, quantity: draft.quantity, notes: draft.notes,
      rootName: draft.rootName, folderName: draft.folderName,
      photos: draft.photos.map(({ id, name, hash }) => ({ id, name, hash })),
      issues: draft.issues, acknowledged: draft.acknowledged,
    };
  }
  function revise(draft, patch) {
    const next = { ...draft, ...patch };
    if (JSON.stringify(snapshot(next)) === JSON.stringify(snapshot(draft))) return next;
    next.history = [...(draft.history ?? []), snapshot(draft)].slice(-12);
    next.revision = draft.revision + 1;
    next.updatedAt = new Date().toISOString();
    return next;
  }
  function edit(id, revision, patch) {
    return mutate(id, (draft) => {
      if (!draft || draft.revision !== revision) throw new Error("This draft changed in another view. Reload the item before saving.");
      return revise(draft, patch);
    });
  }
  function beginSave(id, revision, connection, targetPageId, updateFields) {
    return mutate(id, (draft) => {
      if (!draft || draft.revision !== revision) throw new Error("The draft changed. Reload and review it before saving.");
      if (draft.pending) throw new Error("A previous Stock save needs checking. Use Check saved listing.");
      if (!draft.photos.length || !draft.title.trim() || !draft.description.trim()) {
        throw new Error("Add supported photos, a title and a description.");
      }
      if (draft.issues.length && !draft.acknowledged) throw new Error("Review the excluded files and confirm them before saving.");
      if (draft.pageId && targetPageId && draft.pageId !== targetPageId) throw new Error("This draft already belongs to another Notion page.");
      if (draft.sourceId && draft.sourceId !== connection.sourceId) throw new Error("Use the original Stock source for this draft.");
      return { ...draft, pending: {
        id: crypto.randomUUID(), sourceId: connection.sourceId,
        pageId: draft.pageId || targetPageId || null,
        snapshot: snapshot(draft), updateFields: !draft.pageId && !targetPageId || updateFields,
        stage: draft.pageId || targetPageId ? "inspect" : "create",
      } };
    });
  }
  function saveProgress(id, operationId, patch) {
    return mutate(id, (draft) => {
      if (draft?.pending?.id !== operationId) throw new Error("The save operation changed. Reload the item.");
      return { ...draft, pending: { ...draft.pending, ...patch } };
    });
  }
  function finishSave(id, operationId, pageId) {
    return mutate(id, (draft) => {
      if (draft?.pending?.id !== operationId) throw new Error("This save has already finished. Reload the item.");
      return { ...draft, pageId, sourceId: draft.pending.sourceId, savedFieldsUpdated: draft.pending.updateFields,
        saved: draft.pending.snapshot, pending: null };
    });
  }
  async function startFill(draftId, revision, tabId) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["drafts", "operations"], "readwrite");
      const drafts = tx.objectStore("drafts");
      const operations = tx.objectStore("operations");
      let failure;
      let result;
      const draftRequest = drafts.get(draftId);
      draftRequest.onsuccess = () => {
        const draft = draftRequest.result;
        const lock = operations.get("fill:" + tabId);
        lock.onsuccess = () => {
          try {
            if (!draft || draft.revision !== revision || draft.saved?.revision !== revision || !draft.pageId || draft.pending) {
              throw new Error("Save this reviewed revision to Notion before filling.");
            }
            if (lock.result?.status === "started" || draft.fillAttempt?.status === "started") {
              throw new Error("A previous fill is running or was interrupted. Check Vinted, then allow another fill explicitly.");
            }
            result = { id: "fill:" + tabId, operationId: crypto.randomUUID(), draftId, revision,
              tabId, status: "started", startedAt: new Date().toISOString() };
            operations.put(result);
            drafts.put({ ...draft, fillAttempt: result });
          } catch (error) { failure = error; tx.abort(); }
        };
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? new Error("Could not start a durable fill operation."));
      tx.onerror = () => reject(new Error("Could not record the fill operation."));
    });
  }
  async function settleFill(draftId, attempt, result) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["drafts", "operations"], "readwrite");
      const drafts = tx.objectStore("drafts");
      const operations = tx.objectStore("operations");
      let next;
      let failure;
      const request = drafts.get(draftId);
      request.onsuccess = () => {
        const draft = request.result;
        const current = draft?.fillAttempt;
        if (!draft || attempt && current?.operationId !== attempt.operationId) {
          failure = new Error("The fill operation changed. Reload the item.");
          tx.abort(); return;
        }
        if (!current) { next = draft; return; }
        const lock = operations.get(current.id);
        lock.onsuccess = () => {
          const status = attempt ? "finished" : "acknowledged";
          if (lock.result?.operationId === current.operationId) operations.put({ ...current, status, ...(attempt ? { result } : {}) });
          next = { ...draft, fillAttempt: attempt ? { ...current, status } : null,
            ...(attempt ? { lastFill: { ...result, revision: current.revision } } : {}) };
          drafts.put(next);
        };
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = () => reject(failure ?? new Error("Could not record the fill result."));
      tx.onerror = () => reject(new Error("Could not record the fill result."));
    });
  }
  const finishFill = (attempt, result) => settleFill(attempt.draftId, attempt, result);
  const resetFill = (draftId) => settleFill(draftId);
  globalThis.SalesStudioStore = { open, read, write, mutate, snapshot, revise, edit,
    beginSave, saveProgress, finishSave, startFill, finishFill, resetFill };
})();
