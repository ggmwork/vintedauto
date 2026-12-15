(() => {
  const store = globalThis.SalesStudioStore;
  const supported = /\.(jpe?g|png|webp)$/i;
  async function prepare(file, known = []) {
    if (!supported.test(file.name)) {
      throw new Error(/\.hei[cf]$/i.test(file.name)
        ? "HEIC needs conversion to JPEG, PNG or WebP before it can be used."
        : "Unsupported file. Use JPEG, PNG or WebP.");
    }
    if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Image must be between 1 byte and 20 MB.");
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); }
    catch { throw new Error("Could not read photo bytes. Make cloud files available offline, then retry."); }
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
    const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if (!jpeg && !png && !webp) throw new Error("The file contents are not JPEG, PNG or WebP.");
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
      .map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const old = known.find((photo) => photo.hash === hash);
    const cached = old && await store.read("photos", old.id);
    if (cached?.blob?.type === "image/jpeg") return { ...cached, hash };
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      if (bitmap.width * bitmap.height > 50_000_000) throw new Error("Image exceeds 50 megapixels.");
      for (const dimension of [2400, 2000, 1600, 1200]) {
        const scale = Math.min(1, dimension / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Browser image preparation is unavailable.");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.84, 0.72, 0.60, 0.48, 0.42]) {
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
          if (blob && blob.size <= 8_800_000) return { blob, hash, width: canvas.width, height: canvas.height };
        }
      }
      throw new Error("Could not reduce this photo below the Vinted upload limit.");
    } catch (error) {
      throw new Error(error instanceof Error && error.message.includes("megapixels")
        ? error.message : "Could not decode or prepare this photo. Convert it to JPEG and try again.");
    } finally { bitmap?.close(); }
  }
  async function permission(handle, ask = false) {
    const options = { mode: "read" };
    if (await handle.queryPermission(options) === "granted") return true;
    return ask && await handle.requestPermission(options) === "granted";
  }
  async function same(left, right) {
    try { return await left.isSameEntry(right); } catch { return false; }
  }
  function unavailable(error) {
    if (error?.name === "NotAllowedError" || error?.name === "SecurityError") return "Read permission was denied. Restore folder access.";
    if (error?.name === "NotFoundError") return "Folder or drive is missing. Check the drive connection, then refresh or reconnect Vendas_Online.";
    return "Could not read the source. Check that the drive is connected and cloud files are available offline.";
  }
  async function remember(handle, patch) {
    const roots = await store.read("roots");
    let record;
    for (const root of roots) if (await same(root.handle, handle)) { record = root; break; }
    record = { ...record, id: record?.id ?? crypto.randomUUID(), handle, name: handle.name, ...patch };
    return store.write("roots", record);
  }
  async function discover(project) {
    const sources = [];
    const issues = [];
    for (const name of ["01_Inbox", "02_Stock"]) {
      try {
        const handle = await project.handle.getDirectoryHandle(name);
        sources.push(await remember(handle, { kind: "source", projectId: project.id }));
      } catch (error) { issues.push(name + " · " + unavailable(error)); }
    }
    return { sources, issues };
  }
  async function choose() {
    const handle = await showDirectoryPicker({ mode: "read", id: "sales-studio-project" });
    return navigator.locks.request("sales-studio:roots", async () => {
      // Validate before replacing a saved connection. A child grant cannot reach its siblings.
      let found = false;
      for (const name of ["01_Inbox", "02_Stock"]) {
        try { await handle.getDirectoryHandle(name); found = true; } catch (error) {
          if (error.name !== "NotFoundError") throw new Error(unavailable(error));
        }
      }
      if (!found) throw new Error("Choose the Vendas_Online parent folder containing 01_Inbox and 02_Stock, not an individual source folder.");
      const project = await remember(handle, { kind: "project" });
      await discover(project);
      await store.write("operations", { id: "photo-project", rootId: project.id });
      return project;
    });
  }
  async function restore(progress = () => {}) {
    const link = await store.read("operations", "photo-project");
    const project = link && await store.read("roots", link.rootId);
    let sources = (await store.read("roots")).filter((root) => root.kind !== "project");
    const issues = [];
    let needsPermission = false;
    if (project) {
      if (!await permission(project.handle).catch(() => false)) {
        return { project, sources: sources.filter((root) => root.projectId === project.id),
          issues: ["Folder access needs permission. Restore folder access; cached working drafts remain available."], needsPermission: true };
      }
      const discovered = await navigator.locks.request("sales-studio:roots", () => discover(project));
      sources = discovered.sources;
      issues.push(...discovered.issues);
    }
    for (const source of sources) {
      try {
        const indexed = await scan(source, false, progress);
        issues.push(...indexed.issues.map((issue) => source.name + " / " + issue));
      }
      catch (error) {
        needsPermission ||= !await permission(source.handle).catch(() => false);
        issues.push(source.name + " · " + error.message);
      }
    }
    return { project, sources: await Promise.all(sources.map((source) => store.read("roots", source.id))), issues, needsPermission };
  }
  function scan(root, askPermission = false, progress = () => {}) {
    return navigator.locks.request("sales-studio:scan:" + root.id, async () => {
      if (!await permission(root.handle, askPermission)) throw new Error("Read permission is unavailable. Restore folder access. Cached working drafts remain available.");
      const previous = (await store.read("roots", root.id))?.index ?? [];
      const index = [];
      const issues = [];
      let fileCount = 0;
      let supportedCount = 0;
      let directories = 0;
      async function walk(handle, path) {
        const files = [];
        const children = [];
        try {
          for await (const [name, entry] of handle.entries()) {
            if (entry.kind === "directory") children.push({ name, handle: entry });
            else files.push({ name, handle: entry, supported: supported.test(name) });
          }
        } catch (error) {
          if (!path) throw new Error(unavailable(error));
          issues.push(path + " · " + unavailable(error)); return;
        }
        directories++;
        if (files.length) {
          let old = previous.find((candidate) => candidate.path === path);
          if (old && !await same(old.handle, handle)) old = null;
          if (!old) for (const candidate of previous) if (await same(candidate.handle, handle)) { old = candidate; break; }
          files.sort((a, b) => a.name.localeCompare(b.name));
          for (const file of files) file.id = old?.files.find((entry) => entry.name === file.name)?.id ?? crypto.randomUUID();
          index.push({ id: old?.id ?? crypto.randomUUID(), path, handle, files,
            mixed: children.length > 0, archived: path.split("/").includes("99_Arquivo") });
          fileCount += files.length;
          supportedCount += files.filter((file) => file.supported).length;
        }
        if (directories % 20 === 0 || !path) {
          progress(root.name + " · indexed " + fileCount + " files in " + directories + " folders…");
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        for (const child of children) await walk(child.handle, path ? path + "/" + child.name : child.name);
      }
      await walk(root.handle, "");
      const next = { ...(await store.read("roots", root.id)), index, fileCount, supportedCount, issues, indexedAt: new Date().toISOString() };
      await store.write("roots", next);
      return next;
    });
  }
  async function build(root, candidate, entries, existing, progress) {
    if (existing?.pending) return existing;
    const draft = existing ?? { id: crypto.randomUUID(), rootId: root.id, rootName: root.name,
      folderHandle: candidate.handle, folderName: candidate.path,
      photos: [], issues: [], acknowledged: false, title: "", description: "",
      product: candidate.path.split("/").pop() || "", categoryId: "", quantity: null, notes: "",
      revision: 1, history: [], pageId: null, pending: null, saved: null };
    const preparedPhotos = [];
    let readable = 0;
    const issues = [];
    const hashes = new Set();
    for (const [index, entry] of entries.entries()) {
      progress("Preparing " + (index + 1) + " / " + entries.length + " · " + entry.name);
      try {
        let file;
        try { file = await entry.handle.getFile(); }
        catch (error) { throw new Error(unavailable(error)); }
        const prepared = await prepare(file, draft.photos);
        readable++;
        if (hashes.has(prepared.hash)) { issues.push(entry.name + " · Duplicate photo excluded."); continue; }
        hashes.add(prepared.hash);
        const old = draft.photos.find((photo) => photo.hash === prepared.hash);
        const id = old?.id ?? crypto.randomUUID();
        if (prepared.id !== id) await store.write("photos", { id, blob: prepared.blob, width: prepared.width, height: prepared.height });
        preparedPhotos.push({ id, hash: prepared.hash, name: entry.name });
      } catch (error) {
        issues.push(entry.name + " · " + error.message);
        const cached = draft.photos.find((photo) => photo.name === entry.name);
        if (cached) preparedPhotos.push(cached);
      }
    }
    if (!readable || !preparedPhotos.length) throw new Error("No readable supported photos were prepared. " + issues.join(" ") + " Cached working drafts are unchanged.");
    const ordered = [...draft.photos.flatMap((old) => preparedPhotos.filter((photo) => photo.id === old.id)),
      ...preparedPhotos.filter((photo) => !draft.photos.some((old) => old.id === photo.id))];
    const patch = { photos: ordered, issues, folderName: candidate.path, sourceFiles: entries, sourceCandidateId: candidate.id,
      sourcePath: candidate.path, sourceArchived: candidate.archived, sourceMissing: false };
    const apply = (current) => {
      if (current.revision !== draft.revision || current.pending) throw new Error("The draft changed during preparation. Reload before trying again.");
      const changed = JSON.stringify(current.photos) !== JSON.stringify(ordered) || JSON.stringify(current.issues) !== JSON.stringify(issues);
      return store.revise(current, { ...patch, acknowledged: changed ? false : current.acknowledged });
    };
    return existing ? store.mutate(draft.id, apply) : store.write("drafts", apply(draft));
  }
  function group(root, candidateId, fileIds, progress = () => {}) {
    return navigator.locks.request("sales-studio:scan:" + root.id, async () => {
      const candidate = (await store.read("roots", root.id))?.index?.find((entry) => entry.id === candidateId);
      if (!candidate) throw new Error("The source folder changed. Refresh the index and choose it again.");
      const entries = candidate.files.filter((entry) => fileIds.includes(entry.id));
      if (!entries.length || entries.length !== new Set(fileIds).size) throw new Error("Select the photos for one item first.");
      const drafts = (await store.read("drafts")).filter((draft) => draft.rootId === root.id);
      let existing;
      for (const draft of drafts) {
        if (!await same(draft.folderHandle, candidate.handle)) continue;
        const names = (draft.sourceFiles ?? draft.photos).map((entry) => entry.name);
        // Older groups recorded excluded filenames in issues rather than sourceFiles.
        const excluded = draft.sourceFiles ? [] : draft.issues.flatMap((issue) => issue.includes(" · ") ? [issue.slice(0, issue.indexOf(" · "))] : []);
        const selectedNames = JSON.stringify(entries.map((entry) => entry.name).sort());
        if ([names, [...new Set([...names, ...excluded])]].some((list) => JSON.stringify([...list].sort()) === selectedNames)) { existing = draft; break; }
      }
      return build(root, candidate, entries, existing, progress);
    });
  }
  async function refreshDraft(id, progress = () => {}) {
    const draft = await store.read("drafts", id);
    const root = await store.read("roots", draft.rootId);
    return navigator.locks.request("sales-studio:scan:" + root.id, async () => {
      if (draft.pending) return draft;
      let entries = draft.sourceFiles;
      if (!entries) {
        entries = [];
        for (const photo of draft.photos) {
          const parts = photo.name.split("/");
          let handle = draft.folderHandle;
          for (const part of parts.slice(0, -1)) handle = await handle.getDirectoryHandle(part);
          entries.push({ name: photo.name, handle: await handle.getFileHandle(parts.at(-1)) });
        }
      }
      return build(root, { id: draft.sourceCandidateId, path: draft.sourcePath ?? draft.folderName,
        handle: draft.folderHandle, archived: draft.sourceArchived }, entries, draft, progress);
    });
  }
  globalThis.SalesStudioPhotos = { prepare, permission, choose, restore, scan, group, refreshDraft, unavailable };
})();
