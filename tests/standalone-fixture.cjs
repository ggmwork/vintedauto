// Injected only by standalone-browser.cjs into its isolated extension test pages.
(() => {
  if (!location.protocol.startsWith('chrome-extension')) return;
  const sourceId = '039f53e8-80de-4c26-9419-5454c9d1822f';
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const rejects = async (task, pattern) => {
    try { await task(); } catch (error) { assert(pattern.test(error.message), error.message); return; }
    throw new Error('Expected rejection: ' + pattern);
  };
  const plain = (parts) => (parts || []).map((part) => part.plain_text ?? part.text?.content ?? '').join('');
  const rich = (text) => [{ type: 'text', text: { content: text } }];
  const pageId = (i) => 'aaaaaaaa-aaaa-aaaa-aaaa-' + String(i).padStart(12, '0');
  const page = (i, name, state) => ({ object: 'page', id: pageId(i), parent: { data_source_id: sourceId },
    properties: { Produto: { title: rich(name) }, Estado: { select: { name: state } }, 'Qtd Stock': { number: 7 }, Notas: { rich_text: rich('Keep notes') } } });
  const schema = { Produto: { type: 'title' }, Estado: { type: 'select', select: { options: [{ id: 'prep', name: 'Preparar' }] } },
    'Estado Anúncio': { type: 'select', select: { options: [{ id: 'none', name: 'Sem anúncio' }] } },
    Categoria: { type: 'select', select: { options: [{ id: 'clothes', name: 'Roupa' }] } },
    'Qtd Stock': { type: 'number' }, Notas: { type: 'rich_text' }, 'Preço Listado': { type: 'number' } };
  function state() {
    return JSON.parse(localStorage.getItem('standalone-fixture') || JSON.stringify({
      pages: [page(1, 'Existing Stock', 'Preparar'), page(2, 'Published Stock', 'Publicado')],
      blocks: { [pageId(1)]: [{ object: 'block', id: 'unrelated', type: 'paragraph', paragraph: { rich_text: rich('Keep existing body') } }] },
      creates: 0, next: 10, calls: [], lost: false, invisible: false, limited: null, incomplete: false,
    }));
  }
  function persist(value) { localStorage.setItem('standalone-fixture', JSON.stringify(value)); }
  function change(patch) { persist({ ...state(), ...patch }); }
  function append(s, parent, children) {
    s.blocks[parent] ??= [];
    for (const original of children) {
      const block = structuredClone(original);
      block.id = 'block-' + s.next++;
      const descendants = block[block.type].children;
      delete block[block.type].children;
      s.blocks[parent].push(block);
      if (descendants) append(s, block.id, descendants);
    }
  }
  globalThis.fetch = (target, options = {}) => navigator.locks.request('standalone:mock-notion', async () => {
    const url = new URL(target);
    assert(url.origin === 'https://api.notion.com', 'Unexpected network request: ' + url.origin);
    assert(new Headers(options.headers).get('authorization') === 'Bearer synthetic-test-token', 'Unexpected credential');
    const method = options.method || 'GET';
    const body = options.body && JSON.parse(options.body);
    const s = state();
    const route = url.pathname.slice('/v1/'.length);
    s.calls.push(method + ' ' + route);
    persist(s);
    if (s.limited && route === s.limited) return new Response('', { status: 429, headers: { 'retry-after': '0' } });
    if (route === 'data_sources/' + sourceId) return Response.json({ object: 'data_source', id: sourceId, properties: schema });
    if (route === 'data_sources/' + sourceId + '/query') return Response.json({ results: s.pages, has_more: false,
      ...(s.incomplete ? { request_status: { type: 'incomplete' } } : {}) });
    if (route === 'pages' && method === 'POST') {
      s.creates++;
      const created = { object: 'page', id: pageId(s.next++), parent: { data_source_id: sourceId }, properties: body.properties };
      assert(body.properties.Estado.select.id === 'prep' && body.properties['Estado Anúncio'].select.id === 'none', 'Initial states');
      s.pages.push(created); append(s, created.id, body.children); persist(s);
      if (s.lost) throw new Error('Simulated lost response after commit');
      return Response.json(created);
    }
    const [kind, id, children] = route.split('/');
    if (kind === 'pages') {
      const found = s.pages.find((entry) => entry.id === id);
      if (!found) return new Response('', { status: 404 });
      if (method === 'PATCH') { Object.assign(found.properties, body.properties); persist(s); if (s.lostMetadata) { s.lostMetadata = false; persist(s); throw new Error('Lost metadata response after commit'); } }
      return Response.json(found);
    }
    if (kind === 'blocks' && children === 'children') {
      if (method === 'PATCH') { append(s, id, body.children); persist(s); }
      return Response.json({ results: s.invisible ? [] : s.blocks[id] || [], has_more: false });
    }
    if (kind === 'blocks' && method === 'PATCH') {
      const found = Object.values(s.blocks).flat().find((block) => block.id === id);
      assert(found, 'Unknown block patch'); Object.assign(found, body); persist(s); return Response.json(found);
    }
    throw new Error('Unexpected fixture request: ' + method + ' ' + route);
  });
  const store = () => globalThis.SalesStudioStore;
  const photos = () => globalThis.SalesStudioPhotos;
  const notion = () => globalThis.SalesStudioNotion;
  async function write(directory, name, blob) {
    const handle = await directory.getFileHandle(name, { create: true });
    const stream = await handle.createWritable(); await stream.write(blob); await stream.close();
  }
  async function image(color, alpha = false) {
    const canvas = document.createElement('canvas'); canvas.width = 180; canvas.height = 100;
    if (!alpha) { const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 180, 100); }
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }
  async function pixel(blob) {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(bitmap, 0, 0); bitmap.close();
    return [...ctx.getImageData(0, 0, 1, 1).data];
  }
  async function draft(name) { return (await store().read('drafts')).find((entry) => entry.folderName === name); }
  async function currentRoot() { return (await store().read('roots')).find((root) => root.name === '01_Inbox'); }
  async function until(condition) {
    for (let i = 0; i < 120; i++) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Fixture UI did not settle');
  }
  // OPFS supplies real cloneable handles; desktop picker permission itself stays a manual check.
  let fixturePermission = 'granted';
  let permissionRequests = 0;
  FileSystemHandle.prototype.queryPermission = async () => fixturePermission;
  FileSystemHandle.prototype.requestPermission = async () => { permissionRequests++; fixturePermission = 'granted'; return 'granted'; };

  globalThis.Test = {
    async configure() {
      await chrome.storage.local.set({ studioConfig: { sourceId } });
      await chrome.storage.session.set({ studioNotionToken: 'synthetic-test-token' });
    },
    async credentials() {
      assert((await chrome.storage.local.get('studioNotionToken')).studioNotionToken === 'synthetic-test-token', 'Session token was not migrated to local storage');
      assert(!(await chrome.storage.session.get('studioNotionToken')).studioNotionToken, 'Migrated session token was retained');
      await chrome.storage.session.clear();
      assert((await notion().inventory()).items.length === 2, 'Connection depends on browser session storage');
      await until(() => !document.querySelector('#inventory-reload').disabled);
      document.querySelector('#inventory-forget-token').click();
      await until(async () => !(await chrome.storage.local.get('studioNotionToken')).studioNotionToken &&
        !document.querySelector('#inventory-reload').disabled && document.querySelector('#inventory-workspace').hidden && document.querySelector('#inventory-access').open);
      assert(document.querySelector('#inventory-workspace').hidden && document.querySelector('#inventory-access').open, 'Forget token left inventory presented as connected');
      document.querySelector('#inventory-token').value = 'synthetic-test-token';
      document.querySelector('#inventory-connection').requestSubmit();
      await until(async () => (await chrome.storage.local.get('studioNotionToken')).studioNotionToken &&
        !document.querySelector('#inventory-reload').disabled && !document.querySelector('#inventory-access').open);
      assert(document.querySelector('#inventory-token').value === '', 'Saved token remains visible in the input');
      document.querySelector('#inventory-connection').requestSubmit();
      await until(() => !document.querySelector('#inventory-reload').disabled);
      assert((await chrome.storage.local.get('studioNotionToken')).studioNotionToken === 'synthetic-test-token', 'Blank settings save cleared the token');
    },
    async photos() {
      const opfs = await navigator.storage.getDirectory();
      const project = await opfs.getDirectoryHandle('Vendas_Online', { create: true });
      const handle = await project.getDirectoryHandle('01_Inbox', { create: true });
      const stock = await project.getDirectoryHandle('02_Stock', { create: true });
      const processed = await project.getDirectoryHandle('01_Inbox-processed', { create: true });
      await write(processed, 'ignored.png', await image('#eeeeee'));
      await write(handle, 'loose-one.png', await image('#123456'));
      await write(handle, 'loose-two.png', await image('#654321'));
      const alpha = await handle.getDirectoryHandle('alpha', { create: true });
      const beta = await handle.getDirectoryHandle('beta', { create: true });
      await write(alpha, '01-front.png', await image('#ee0000'));
      await write(alpha, '02-back.png', await image('#00ee00'));
      await write(beta, '01-front.png', await image('#0000ee'));
      await write(beta, '02-alpha.png', await image('', true));
      await write(beta, '03-copy.png', await image('#0000ee'));
      await write(beta, 'unsupported.HEIC', new Blob(['fixture']));
      await write(beta, 'invalid.jpg', new Blob(['fixture']));
      const root = { id: crypto.randomUUID(), name: '01_Inbox', handle };
      await store().write('roots', root);
      const legacyPhotos = [];
      for (const name of ['01-front.png', '02-back.png']) {
        const prepared = await photos().prepare(await (await alpha.getFileHandle(name)).getFile());
        const id = crypto.randomUUID(); await store().write('photos', { id, blob: prepared.blob, width: prepared.width, height: prepared.height });
        legacyPhotos.push({ id, name, hash: prepared.hash });
      }
      const legacy = { id: crypto.randomUUID(), rootId: root.id, rootName: root.name, folderName: 'alpha', folderHandle: alpha,
        photos: legacyPhotos, issues: [], acknowledged: false, title: 'Old title', description: 'Old description', product: 'Alpha',
        categoryId: '', quantity: null, notes: '', revision: 7, history: [], pageId: pageId(1), sourceId, saved: null };
      legacy.saved = store().snapshot(legacy);
      legacy.pending = { id: crypto.randomUUID(), sourceId, pageId: pageId(1), stage: 'inspect', snapshot: legacy.saved };
      await store().write('drafts', legacy);
      const legacyBefore = JSON.stringify({ ...legacy, folderHandle: null });
      const betaPhotos = [];
      for (const name of ['01-front.png', '02-alpha.png']) {
        const prepared = await photos().prepare(await (await beta.getFileHandle(name)).getFile());
        const id = crypto.randomUUID(); await store().write('photos', { id, blob: prepared.blob, width: prepared.width, height: prepared.height });
        betaPhotos.push({ id, name, hash: prepared.hash });
      }
      const oldBeta = { ...legacy, id: crypto.randomUUID(), folderName: 'beta', folderHandle: beta, photos: betaPhotos,
        title: '', description: '', product: 'Beta', pageId: null, sourceId: null, pending: null, saved: null,
        issues: ['03-copy.png · Duplicate photo excluded.', 'invalid.jpg · The file contents are not JPEG, PNG or WebP.',
          'unsupported.HEIC · HEIC needs conversion to JPEG, PNG or WebP before it can be used.'] };
      await store().write('drafts', oldBeta);
      async function directory(parent, names) { for (const name of names) parent = await parent.getDirectoryHandle(name, { create: true }); return parent; }
      const atone = await directory(stock, ['Roupa', 'Lena', 'Atone']);
      await write(atone, 'front.png', await image('#ff00ff')); await write(atone, 'front-small.png', await image('#cc00cc'));
      const books = await directory(stock, ['Livros']);
      for (let i = 0; i < 12; i++) await write(books, 'book-' + i + '.png', await image('#aa00aa'));
      await write(await directory(books, ['Part2']), 'one.jpg', new Blob(['placeholder']));
      await write(await directory(stock, ['Jogos', 'Series', 'Box', 'Item']), 'front.webp', new Blob(['placeholder']));
      const archive = await directory(stock, ['99_Arquivo', 'sKYLANDERS']);
      await write(archive, 'direct.png', await image('#aa0000'));
      await write(await directory(archive, ['01']), 'part.png', await image('#00aa00'));
      const bulk = await directory(stock, ['Geral', 'Batch']);
      for (let i = 0; i < 1350; i++) await bulk.getFileHandle('indexed-' + i + '.png', { create: true });
      let decodes = 0; let reads = 0;
      const decode = globalThis.createImageBitmap; const getFile = FileSystemFileHandle.prototype.getFile;
      globalThis.createImageBitmap = (...args) => { decodes++; return decode(...args); };
      FileSystemFileHandle.prototype.getFile = function () { reads++; return getFile.call(this); };
      globalThis.showDirectoryPicker = async () => project;
      const connected = await photos().choose();
      assert((await photos().choose()).id === connected.id, 'Repeated project connection duplicated root');
      const restored = await photos().restore();
      assert(reads === 0 && decodes === 0, 'Index opened/decoded source files');
      FileSystemFileHandle.prototype.getFile = getFile;
      assert(restored.sources.length === 2 && !restored.sources.some((entry) => entry.name.includes('processed')), 'Project discovery included processed source');
      assert((await currentRoot()).id === root.id && JSON.stringify({ ...(await draft('alpha')), folderHandle: null }) === legacyBefore, 'Parent connection reset legacy identity/revision/Notion link/pending');
      const indexedStock = restored.sources.find((entry) => entry.name === '02_Stock');
      assert(indexedStock.fileCount === 1368 && indexedStock.index.some((entry) => entry.path === 'Roupa/Lena/Atone') &&
        indexedStock.index.some((entry) => entry.path === 'Jogos/Series/Box/Item'), 'Nested Stock index lost paths');
      assert(!indexedStock.index.some((entry) => entry.path === 'Roupa'), 'Category flattened into an item');
      assert(indexedStock.index.find((entry) => entry.path === 'Livros').mixed && indexedStock.index.filter((entry) => entry.archived).length === 2, 'Mixed/archive source labels');
      assert((await store().read('drafts')).length === 2 && state().creates === 0, 'Index automatically created drafts or Notion pages');
      await store().mutate(legacy.id, (entry) => ({ ...entry, pending: null }));
      const indexedInbox = await currentRoot();
      const loose = indexedInbox.index.find((entry) => entry.path === '');
      assert(loose.files.length === 2, 'Two loose Inbox PNGs were skipped');
      for (const name of ['alpha', 'beta']) {
        const candidate = indexedInbox.index.find((entry) => entry.path === name);
        await photos().group(indexedInbox, candidate.id, candidate.files.map((file) => file.id));
      }
      let a = await draft('alpha'); const b = await draft('beta');
      assert(a.id === legacy.id && a.pageId === legacy.pageId && a.revision === legacy.revision, 'Explicit legacy group reopen reset identity/review');
      assert(b.id === oldBeta.id && (await store().read('drafts')).length === 2, 'Legacy group with exclusions was duplicated');
      const chosen = await photos().group(indexedInbox, loose.id, [loose.files[0].id]);
      assert(chosen.photos.length === 1 && chosen.photos[0].name === loose.files[0].name, 'Loose photos were grouped without selection');
      assert(chosen.folderName === '', 'Loose photo references invent a source subfolder');
      const stockCandidate = indexedStock.index.find((entry) => entry.path === 'Roupa/Lena/Atone');
      const stockDraft = await photos().group(indexedStock, stockCandidate.id, stockCandidate.files.map((file) => file.id));
      assert(stockDraft.photos.length === 2 && stockDraft.folderName === 'Roupa/Lena/Atone' && !stockDraft.pageId, 'Stock grouping guessed variants or Notion match');
      const afterPreparation = decodes;
      await photos().restore(); await photos().refreshDraft(stockDraft.id);
      assert(decodes === afterPreparation, 'Refresh re-encoded unchanged photos');
      globalThis.createImageBitmap = decode;
      await store().write('operations', { id: 'source-proof', draftCount: (await store().read('drafts')).length, legacyId: legacy.id, stockDraftId: stockDraft.id });
      const unreadable = new File([await image('#123456')], 'cloud.png');
      unreadable.arrayBuffer = async () => { throw new DOMException('Cloud bytes unavailable', 'NotReadableError'); };
      await rejects(() => photos().prepare(unreadable), /photo bytes.*offline/);
      assert(a.photos.length === 2 && b.photos.length === 2 && b.issues.length === 3, 'Photo validation/dedupe');
      assert(b.issues.some((issue) => issue.includes('HEIC')), 'Actionable HEIC warning');
      const red = await store().read('photos', a.photos[0].id);
      const white = await store().read('photos', b.photos[1].id);
      assert(red.blob.type === 'image/jpeg' && (await pixel(red.blob))[0] > 220, 'JPEG photo identity');
      assert((await pixel(white.blob)).slice(0, 3).every((value) => value > 240), 'Transparent PNG white background');
      const revision = a.revision;
      a = await store().edit(a.id, revision, { title: 'Reviewed listing', description: 'Manual description', product: 'Alpha product', photos: [...a.photos].reverse() });
      await rejects(() => store().edit(a.id, revision, { title: 'Stale editor' }), /changed/);
      assert(a.history.length, 'Missing revision history');
    },
    async rescan() { await photos().scan(await currentRoot()); },
    async regroup() {
      const root = (await store().read('roots')).find((entry) => entry.name === '02_Stock');
      const candidate = root.index.find((entry) => entry.path === 'Roupa/Lena/Atone');
      const result = await photos().group(root, candidate.id, candidate.files.map((file) => file.id));
      return { id: result.id, revision: result.revision };
    },
    async sourcesUI() {
      await until(() => !document.querySelector('#studio-scan').disabled);
      document.querySelector('#studio-inbox-tab').click();
      await until(() => !document.querySelector('#studio-scan').disabled);
      document.querySelector('#studio-scan').click();
      await until(() => !document.querySelector('#studio-scan').disabled);
      assert(document.querySelector('#studio-source-folder').selectedOptions[0].textContent.includes('Unassigned Inbox photos'), 'UI did not expose loose tray');
      assert(document.querySelectorAll('#studio-tray figure').length === 2 && document.querySelectorAll('#studio-tray img').length === 2, 'Loose PNG tray is empty');
      const before = (await store().read('drafts')).length;
      assert(document.querySelector('#studio-group').disabled, 'Grouping allowed without explicit selection');
      const checkbox = document.querySelector('#studio-tray input'); checkbox.checked = true; checkbox.dispatchEvent(new Event('change'));
      document.querySelector('#studio-group').click();
      await until(() => !document.querySelector('#studio-group').disabled);
      assert((await store().read('drafts')).length === before, 'Reopening explicit loose selection duplicated draft');
      const rootSelect = document.querySelector('#studio-root');
      const stock = (await store().read('roots')).find((root) => root.name === '02_Stock');
      rootSelect.value = stock.id; rootSelect.dispatchEvent(new Event('change'));
      await until(() => !document.querySelector('#studio-root').disabled);
      assert(![...document.querySelector('#studio-source-folder').options].some((option) => option.textContent.includes('99_Arquivo')), 'Archive shown without opt-in');
      const archive = document.querySelector('#studio-archives'); archive.checked = true; archive.dispatchEvent(new Event('change'));
      await until(() => !archive.disabled);
      assert([...document.querySelector('#studio-source-folder').options].some((option) => option.textContent.includes('Archived')), 'Archive browsing unavailable');
      const proof = await store().read('operations', 'source-proof');
      const saved = await store().read('drafts', proof.stockDraftId);
      const getFile = FileSystemFileHandle.prototype.getFile;
      FileSystemFileHandle.prototype.getFile = async function () { throw new DOMException('Cloud placeholder', 'NotReadableError'); };
      await rejects(() => photos().refreshDraft(saved.id), /cloud files.*offline/);
      FileSystemFileHandle.prototype.getFile = getFile;
      assert((await store().read('drafts', saved.id)).revision === saved.revision, 'Unreadable source changed cached draft');
      fixturePermission = 'prompt';
      const denied = await photos().restore();
      assert(denied.needsPermission && permissionRequests === 0, 'Restore requested permission without a user action');
      document.querySelector('#studio-scan').click();
      await until(() => !document.querySelector('#studio-scan').disabled);
      assert(!document.querySelector('#studio-reconnect').hidden, 'Permission recovery button missing');
      document.querySelector('#studio-reconnect').click();
      await until(() => !document.querySelector('#studio-scan').disabled);
      assert(permissionRequests === 1 && document.querySelector('#studio-reconnect').hidden, 'Explicit grant did not restore saved project');
      const empty = await (await navigator.storage.getDirectory()).getDirectoryHandle('empty-fixture', { create: true });
      const emptyRoot = { id: crypto.randomUUID(), name: empty.name, handle: empty };
      await store().write('roots', emptyRoot);
      assert((await photos().scan(emptyRoot)).fileCount === 0, 'Zero-file diagnostic');
      await write(empty, 'only.heic', new Blob(['HEIC']));
      const unsupported = await photos().scan(emptyRoot);
      assert(unsupported.fileCount === 1 && unsupported.supportedCount === 0, 'No-supported-file diagnostic');
      const missing = await (await navigator.storage.getDirectory()).getDirectoryHandle('missing-fixture', { create: true });
      const missingRoot = { id: crypto.randomUUID(), name: missing.name, handle: missing };
      await store().write('roots', missingRoot);
      await (await navigator.storage.getDirectory()).removeEntry('missing-fixture');
      await rejects(() => photos().scan(missingRoot), /Folder or drive is missing/);
      assert(state().creates === 0, 'Source browse/grant/group created Notion rows');
      archive.checked = false;
      rootSelect.value = (await currentRoot()).id; rootSelect.dispatchEvent(new Event('change'));
      await until(() => !rootSelect.disabled);
    },
    async checkScan() {
      const all = await store().read('drafts'); const a = await draft('alpha');
      assert(all.length === (await store().read('operations', 'source-proof')).draftCount, 'Concurrent scan duplicated groups');
      assert(a.photos[0].name === '02-back.png' && a.title === 'Reviewed listing', 'Scan replaced review/order');
      const prior = a.revision; await this.rescan();
      assert((await draft('alpha')).revision === prior, 'Unchanged scan invalidated revision');
    },
    async saves() {
      let a = await draft('alpha');
      const both = await Promise.allSettled([notion().save(a.id, a.revision, pageId(1)), notion().save(a.id, a.revision, pageId(1))]);
      assert(both.filter((result) => result.status === 'fulfilled').length === 1, 'Concurrent save lock');
      let s = state(); const existing = s.pages[0];
      assert(plain(existing.properties.Produto.title) === 'Existing Stock' && existing.properties['Qtd Stock'].number === 7, 'Existing properties overwritten');
      assert(plain(s.blocks[pageId(1)][0].paragraph.rich_text) === 'Keep existing body', 'Existing body overwritten');
      const toggle = s.blocks[pageId(1)].find((block) => block.type === 'toggle');
      assert(plain(toggle.toggle.rich_text) === 'Listing for Vinted', 'Readable section missing');
      assert(s.blocks[toggle.id].some((block) => block.type === 'paragraph' && plain(block.paragraph.rich_text).includes('Manual description')), 'Readable description missing');
      a = await store().read('drafts', a.id);
      a = await store().edit(a.id, a.revision, { title: 'Edited listing', description: 'Updated description' });
      await rejects(() => store().startFill(a.id, a.revision, 300), /Save this reviewed/);
      a = await notion().save(a.id, a.revision, null);
      assert(a.savedFieldsUpdated === false, 'Default edit claims Stock properties synced');
      s = state(); assert(s.creates === 0 && s.blocks[pageId(1)].filter((block) => block.type === 'toggle').length === 1, 'Edit appended duplicate');
      assert(s.blocks[toggle.id].some((block) => block.type === 'paragraph' && plain(block.paragraph.rich_text).includes('Updated description')), 'Readable edit absent');
      a = await store().edit(a.id, a.revision, { product: 'Accepted Stock name', categoryId: 'clothes', quantity: 3, notes: 'Accepted notes' });
      a = await notion().save(a.id, a.revision, null, true);
      const accepted = state().pages[0].properties;
      assert(a.savedFieldsUpdated && plain(accepted.Produto.title) === 'Accepted Stock name' && accepted['Qtd Stock'].number === 3 &&
        accepted.Categoria.select.id === 'clothes' && plain(accepted.Notas.rich_text) === 'Accepted notes', 'Accepted Stock edits were not synced');
      assert(accepted.Estado.select.name === 'Preparar', 'Existing state was overwritten');
      let b = await draft('beta');
      b = await store().edit(b.id, b.revision, { title: 'Beta listing', description: 'Beta manual text', acknowledged: true });
      change({ lost: true });
      await rejects(() => notion().save(b.id, b.revision, null), /did not confirm/);
      assert((await store().read('drafts', b.id)).pending, 'Uncertain create was not durable');
      change({ lost: false, invisible: true });
      await rejects(() => notion().recover(b.id), /still unconfirmed/);
      assert((await store().read('drafts', b.id)).pending.recoveryChecked.length === 0, 'Completed no-match scan cannot retry');
      change({ invisible: false });
      b = await notion().recover(b.id);
      assert(b.pageId && !b.pending && state().creates === 1, 'Late blocks recovery duplicated page');
      change({ incomplete: true });
      await rejects(() => notion().inventory(), /incomplete/);
      change({ incomplete: false });
      assert((await notion().inventory()).items.some((item) => item.state === 'Publicado'), 'Inventory hid other states');
      // Leave a real durable pending operation for the next page instance.
      const c = { ...b, id: crypto.randomUUID(), folderName: 'pending', pageId: null, sourceId: null, saved: null, pending: null };
      await store().write('drafts', c);
      change({ lost: true });
      await rejects(() => notion().save(c.id, c.revision, null), /did not confirm/);
      change({ lost: false, limited: 'blocks/' + pageId(2) + '/children' });
      await rejects(() => notion().recover(c.id), /rate limiting/);
      const pending = (await store().read('drafts', c.id)).pending;
      assert(pending.recoveryChecked.includes(pageId(1)), 'Rate limit lost recovery progress');
    },
    async reopen() {
      const a = await draft('alpha'); const c = await draft('pending'); const root = await currentRoot();
      assert(a.title === 'Edited listing' && a.saved.description === 'Updated description', 'Working copy did not persist');
      assert(c.pending && (await store().read('photos', c.photos[0].id)).blob instanceof Blob, 'Pending save/photo lost');
      assert(root.handle.kind === 'directory' && await root.handle.isSameEntry((await currentRoot()).handle), 'Handle not persisted');
      assert(state().creates === 2, 'Reopen replayed a write');
      await until(() => !document.querySelector('#studio-scan').disabled);
      assert(permissionRequests === 0 && document.querySelector('#studio-choose').textContent === 'Change project folder', 'Project was not restored without a picker/permission prompt');
      await until(() => [...document.querySelector('#studio-item').options].some((option) => option.value === a.id));
      document.querySelector('#studio-inbox-tab').click();
      await until(() => !document.querySelector('#studio-scan').disabled);
      const select = document.querySelector('#studio-item'); select.value = a.id; select.dispatchEvent(new Event('change'));
      await until(() => !document.querySelector('#studio-editor').hidden && document.querySelector('#studio-title').value === a.title);
      assert(!document.querySelector('#studio-update-label').hidden && !document.querySelector('#studio-update').checked, 'Linked Stock confirmation is unreachable or preselected');
      const title = document.querySelector('#studio-title'); title.value = 'Edited listing'; title.dispatchEvent(new Event('input', { bubbles: true }));
      const notes = document.querySelector('#studio-notes'); notes.value = 'Working notes only'; notes.dispatchEvent(new Event('input', { bubbles: true }));
      await until(async () => (await draft('alpha')).notes === 'Working notes only');
      assert((await draft('alpha')).categoryId === 'clothes' && document.querySelector('#studio-category').value === 'clothes', 'Early text edit cleared category while inventory loaded');
      assert(document.querySelector('#studio-fill').disabled, 'Unsaved UI edit can fill');
      assert(plain(state().pages[0].properties.Notas.rich_text) === 'Accepted notes', 'Working edit wrote Stock automatically');
      document.querySelector('#studio-review').requestSubmit();
      await until(async () => { const record = await draft('alpha'); return record.saved.revision === record.revision && !record.pending; });
      await until(() => document.querySelector('#studio-saved-state').textContent.includes('left unchanged'));
      assert(plain(state().pages[0].properties.Notas.rich_text) === 'Accepted notes', 'Default linked save overwrote Stock notes');
      assert(document.querySelector('#studio-status').textContent.includes('Stock properties were left unchanged'), 'UI falsely claimed Stock fields synced');
    },
    async recoverAfterReopen() {
      const c = await draft('pending'); const before = state().calls.filter((call) => call === 'GET blocks/' + pageId(1) + '/children').length;
      change({ limited: null });
      const saved = await notion().recover(c.id);
      assert(saved.pageId && !saved.pending && state().creates === 2, 'Recovery duplicated create');
      const after = state().calls.filter((call) => call === 'GET blocks/' + pageId(1) + '/children').length;
      assert(before === after, 'Recovery restarted checked pages after a rate limit');
    },
    async racePrepare(lost) {
      const original = await draft('beta');
      const record = { ...original, id: crypto.randomUUID(), folderName: 'cross-tab-' + lost,
        pageId: null, sourceId: null, saved: null, pending: null };
      await store().write('drafts', record);
      change({ lost });
      return { id: record.id, revision: record.revision, creates: state().creates };
    },
    raceSave(id, revision) { return notion().save(id, revision, null); },
    async raceCheck(id, creates, lost) {
      let record = await store().read('drafts', id);
      if (lost) {
        assert(record.pending && !record.pageId, 'Uncertain cross-tab save is not pending');
        change({ lost: false });
        record = await notion().recover(id);
      }
      assert(record.pageId && !record.pending && record.saved.revision === record.revision, 'Cross-tab save did not settle');
      assert(state().creates === creates + 1, 'Cross-tab race created duplicate pages');
      const matches = Object.values(state().blocks).flat().filter((block) => block.type === 'code' &&
        JSON.parse(plain(block.code.rich_text)).salesStudio.groupId === id);
      assert(matches.length === 1, 'Group identity was not unique after cross-tab recovery');
    },
    async fill() {
      const tabs = await chrome.runtime.sendMessage({ type: 'sales-studio:list-vinted-tabs' });
      assert(tabs.ok && tabs.tabs.length === 1, 'Real worker did not find fixture tab');
      const a = await draft('alpha'); const tabId = tabs.tabs[0].id;
      const stale = await chrome.runtime.sendMessage({ type: 'sales-studio:fill', draftId: a.id, revision: a.revision - 1, tabId });
      assert(!stale.ok, 'Worker accepted stale saved revision');
      const result = await chrome.runtime.sendMessage({ type: 'sales-studio:fill', draftId: a.id, revision: a.revision, tabId });
      assert(result.ok && result.result.status === 'success', JSON.stringify(result));
      assert((await store().read('drafts', a.id)).lastFill.revision === a.revision, 'Fill result not persisted');
    },
    async fillLocks() {
      const a = await draft('alpha'); const b = await draft('beta');
      const attempt = await store().startFill(a.id, a.revision, 900);
      await rejects(() => store().startFill(b.id, b.revision, 900), /previous fill/);
      await rejects(() => store().startFill(a.id, a.revision, 901), /previous fill/);
      await store().finishFill(attempt, { status: 'success' });
      const newer = await store().startFill(b.id, b.revision, 900);
      await store().resetFill(a.id);
      assert((await store().read('operations', 'fill:900')).operationId === newer.operationId, 'Reset unlocked another draft');
      await rejects(() => store().startFill(a.id, a.revision, 900), /previous fill/);
      await store().resetFill(b.id);
      await rejects(() => store().finishFill(newer, { status: 'success' }), /operation changed/);
      const retry = await store().startFill(a.id, a.revision, 900);
      await store().finishFill(retry, { status: 'success' });
    },
  };
  globalThis.Test.metadata = async () => {
    const original = (await notion().inventory()).items.find((item) => item.pageId === pageId(1));
    const expectedBody = JSON.stringify(state().blocks[pageId(1)]);
    await notion().updateMetadata(pageId(1), original, { name: 'Renamed item', quantity: null, price: 0, notes: '' });
    let current = (await notion().inventory()).items.find((item) => item.pageId === pageId(1));
    assert(current.name === 'Renamed item' && current.quantity === null && current.price === 0 && current.notes === '', 'Metadata fields were not saved/cleared');
    assert(state().pages[0].properties.Estado.select.name === 'Preparar', 'Metadata save changed workflow state');
    assert(JSON.stringify(state().blocks[pageId(1)]) === expectedBody, 'Metadata save changed page body');
    await rejects(() => notion().updateMetadata(pageId(1), original, { name: 'Stale overwrite' }), /changed/);
    await rejects(() => notion().updateMetadata(pageId(1), current, { state: 'Publicado' }), /cannot be edited/);
    await rejects(() => notion().updateMetadata(pageId(1), current, { price: -1 }), /non-negative/);
    await rejects(() => notion().updateMetadata(pageId(1), current, { categoryId: 'unknown' }), /current category/);
    const published = (await notion().inventory()).items.find((item) => item.pageId === pageId(2));
    await rejects(() => notion().updateMetadata(pageId(2), published, { name: 'Wrong link' }, true), /Preparar/);
    const patches = state().calls.filter((call) => call === 'PATCH pages/' + pageId(1)).length;
    change({ lostMetadata: true });
    await rejects(() => notion().updateMetadata(pageId(1), current, { name: 'Recovered metadata' }), /did not confirm/);
    assert((await store().read('operations', 'metadata:' + pageId(1))).pending, 'Uncertain metadata save was not durable');
    await notion().recoverMetadata(pageId(1));
    assert(!(await store().read('operations', 'metadata:' + pageId(1))).pending, 'Metadata save did not recover');
    assert(state().calls.filter((call) => call === 'PATCH pages/' + pageId(1)).length === patches + 1, 'Recovery duplicated a confirmed metadata write');
    current = (await notion().inventory()).items.find((item) => item.pageId === pageId(1));
    const race = await Promise.allSettled([notion().updateMetadata(pageId(1), current, { quantity: 1 }), notion().updateMetadata(pageId(1), current, { quantity: 2 })]);
    assert(race.filter((result) => result.status === 'fulfilled').length === 1, 'Concurrent metadata updates overwrote each other');
    return true;
  };
  globalThis.Test.destinations = async () => {
    const original = (await store().read('drafts')).find((item) => item.photos.length);
    const items = [];
    for (const name of ['Destination A', 'Destination B']) {
      const record = { ...original, id: crypto.randomUUID(), product: name, pageId: undefined, saved: undefined, pending: null };
      await store().write('drafts', record); items.push(record);
    }
    document.querySelector('#studio-inbox-tab').click();
    await until(() => !document.querySelector('#studio-scan').disabled);
    document.querySelector('#studio-scan').click();
    await until(() => !document.querySelector('#studio-scan').disabled);
    const picker = document.querySelector('#studio-item');
    picker.value = items[0].id; picker.dispatchEvent(new Event('change'));
    await until(() => !picker.disabled);
    const target = document.querySelector('#studio-target');
    target.value = pageId(1); target.dispatchEvent(new Event('change'));
    picker.value = items[1].id; picker.dispatchEvent(new Event('change'));
    await until(() => !picker.disabled);
    assert(target.value === '', 'Save destination carried from one item to another');
  };
})();
