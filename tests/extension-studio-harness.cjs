// Shared by the extension logic checks. Runs the real store, Notion client and UI state
// against in-memory storage and a fake Notion. No browser, network or real data is used.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');

const sourceId = '039f53e8-80de-4c26-9419-5454c9d1822f';
const pageId = (index) => 'aaaaaaaa-aaaa-aaaa-aaaa-' + String(index).padStart(12, '0');
const draftId = (index) => 'bbbbbbbb-bbbb-bbbb-bbbb-' + String(index).padStart(12, '0');
const rich = (text) => [{ type: 'text', text: { content: text }, plain_text: text }];
const plain = (parts) => (parts ?? []).map((part) => part.plain_text ?? part.text?.content ?? '').join('');
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** The extension folder to test. Pass another checkout as the first argument to compare versions. */
const extensionRoot = path.join(path.resolve(process.argv[2] || path.join(__dirname, '..')), 'extension');
const read = (file) => fs.readFileSync(path.join(extensionRoot, file), 'utf8');

function fakeIndexedDB(seed, written) {
  const tables = new Map();
  const clone = (value) => value === undefined ? undefined : structuredClone(value);
  const database = {
    createObjectStore(name) { tables.set(name, new Map((seed[name] ?? []).map((row) => [row.id, clone(row)]))); },
    transaction(names) {
      const transaction = { pending: 0, done: false };
      const before = new Map([names].flat().map((name) => [name, new Map(tables.get(name))]));
      const finish = () => { if (!transaction.done && !transaction.pending) { transaction.done = true; transaction.oncomplete?.(); } };
      const run = (action) => {
        const request = {};
        transaction.pending++;
        queueMicrotask(() => {
          transaction.pending--;
          if (transaction.done) return;
          request.result = action();
          request.onsuccess?.();
          queueMicrotask(finish);
        });
        return request;
      };
      transaction.abort = () => {
        transaction.done = true;
        for (const [name, rows] of before) tables.set(name, rows);
        queueMicrotask(() => transaction.onabort?.());
      };
      transaction.objectStore = (name) => ({
        get: (id) => run(() => clone(tables.get(name).get(id))),
        getAll: () => run(() => [...tables.get(name).values()].map(clone)),
        put: (row) => { const copy = clone(row); return run(() => { tables.get(name).set(copy.id, copy); written(); }); },
      });
      return transaction;
    },
  };
  return { tables, open() {
    const request = { result: database };
    queueMicrotask(() => { request.onupgradeneeded?.(); request.onsuccess?.(); });
    return request;
  } };
}

function fakeNotion(items, written) {
  let clock = Date.now();
  let next = clock;
  const stamp = () => 'edit-' + ++clock;
  const notion = { blocks: new Map(), calls: [], creates: 0, before: null };
  notion.pages = items.map((item, index) => ({ object: 'page', id: pageId(index + 1), parent: { data_source_id: sourceId }, last_edited_time: stamp(),
    properties: { Produto: { title: rich(item.name) }, Estado: { select: { name: item.state ?? 'Preparar' } }, Categoria: { select: item.categoryId ? { id: item.categoryId } : null },
      'Qtd Stock': { number: item.quantity ?? null }, 'Preço Listado': { number: item.price ?? null }, Notas: { rich_text: rich(item.notes ?? '') } } }));
  const select = (...options) => ({ type: 'select', select: { options: options.map(([id, name]) => ({ id, name })) } });
  const properties = { Produto: { type: 'title' }, Estado: select(['prep', 'Preparar']), 'Estado Anúncio': select(['none', 'Sem anúncio']),
    Categoria: select(['clothes', 'Roupa'], ['shoes', 'Sapatos']), 'Qtd Stock': { type: 'number' }, 'Preço Listado': { type: 'number' }, Notas: { type: 'rich_text' } };
  const append = (parent, children) => {
    for (const original of children) {
      const block = structuredClone(original);
      block.id = 'block-' + next++;
      const nested = block[block.type].children;
      delete block[block.type].children;
      notion.blocks.set(parent, [...notion.blocks.get(parent) ?? [], block]);
      if (nested) append(block.id, nested);
    }
  };
  notion.page = (id) => notion.pages.find((page) => page.id === id);
  notion.fields = (id) => {
    const found = notion.page(id).properties;
    return { name: plain(found.Produto.title), categoryId: found.Categoria?.select?.id ?? null, quantity: found['Qtd Stock']?.number ?? null,
      price: found['Preço Listado']?.number ?? null, notes: plain(found.Notas?.rich_text) };
  };
  /** An edit made by someone else, directly in Notion. */
  notion.editElsewhere = (id, patch) => { Object.assign(notion.page(id).properties, patch); notion.page(id).last_edited_time = stamp(); };
  notion.fetch = async (target, options = {}) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://api.notion.com', 'Only the fake Notion may be called');
    const method = options.method ?? 'GET';
    const route = url.pathname.slice('/v1/'.length);
    const body = options.body && JSON.parse(options.body);
    notion.calls.push(method + ' ' + route);
    const status = await notion.before?.(method, route, body);
    if (status) return new Response('', { status });
    if (route === 'data_sources/' + sourceId) return Response.json({ object: 'data_source', id: sourceId, properties });
    if (route.endsWith('/query')) return Response.json({ results: notion.pages, has_more: false });
    if (route === 'pages') {
      notion.creates++;
      const page = { object: 'page', id: pageId(100 + notion.creates), parent: { data_source_id: sourceId }, last_edited_time: stamp(),
        properties: { ...structuredClone(body.properties), Estado: { select: { name: 'Preparar' } } } };
      notion.pages.push(page);
      append(page.id, body.children);
      written();
      return Response.json(page);
    }
    const [kind, id, children] = route.split('/');
    if (kind === 'pages') {
      if (method === 'PATCH') { Object.assign(notion.page(id).properties, structuredClone(body.properties)); notion.page(id).last_edited_time = stamp(); written(); }
      return Response.json(notion.page(id));
    }
    if (children) {
      if (method === 'PATCH') { append(id, body.children); if (notion.page(id)) notion.page(id).last_edited_time = stamp(); written(); }
      return Response.json({ results: notion.blocks.get(id) ?? [], has_more: false });
    }
    Object.assign([...notion.blocks.values()].flat().find((block) => block.id === id), body);
    written();
    return Response.json({ object: 'block', id });
  };
  return notion;
}

function draftRow(index, patch = {}) {
  return { id: draftId(index), updatedAt: '2026-01-01T00:00:00.000Z', revision: 1, title: 'Saved title', description: 'Saved description', product: 'Folder name',
    categoryId: '', quantity: null, notes: '', rootId: 'root', rootName: '01_Inbox', folderName: 'items/Folder name',
    photos: [{ id: 'photo-1', name: 'one.jpg', hash: 'hash-1' }, { id: 'photo-2', name: 'two.jpg', hash: 'hash-2' }],
    issues: [], acknowledged: false, history: [], pageId: null, pending: null, saved: null, ...patch };
}

/** A context with the real studio-store.js and any other classic extension scripts. */
function browser({ items = [], drafts = [], operations = [], scripts = ['studio-store.js', 'studio-notion.js'], globals = {}, reopen } = {}) {
  // Every stored write is a moment at which the page can be closed. `reopen` starts from one of them.
  const moments = [];
  const written = () => { moments.push(structuredClone({ stored: Object.fromEntries([...database.tables].map(([name, rows]) => [name, [...rows.values()]])),
    pages: notion.pages, blocks: notion.blocks, creates: notion.creates })); };
  const notion = fakeNotion(items, written);
  const database = fakeIndexedDB(reopen ? reopen.stored : { drafts, operations }, written);
  if (reopen) Object.assign(notion, structuredClone({ pages: reopen.pages, blocks: reopen.blocks, creates: reopen.creates }));
  const locks = new Map();
  const local = { studioConfig: { sourceId }, studioNotionToken: 'synthetic-test-token' };
  const context = vm.createContext({
    Error, URL, URLSearchParams, Response, AbortSignal, structuredClone, crypto, console, queueMicrotask, Blob, btoa,
    setTimeout: (run) => setTimeout(run, 0), indexedDB: database, fetch: notion.fetch,
    navigator: { locks: { request(name, run) { const job = (locks.get(name) ?? Promise.resolve()).catch(() => {}).then(run); locks.set(name, job); return job; } } },
    chrome: { storage: { local: { setAccessLevel: async () => {}, get: async () => local, set: async () => {}, remove: async () => {} },
      session: { setAccessLevel: async () => {}, get: async () => ({}), remove: async () => {} } },
      runtime: { sendMessage: async () => ({ ok: true, tabs: [] }) } },
    ...globals,
  });
  context.globalThis = context;
  for (const script of scripts) vm.runInContext(read(script), context, { filename: script });
  return { context, notion, moments, row: (table, id) => structuredClone(database.tables.get(table)?.get(id)), rows: (table) => [...database.tables.get(table)?.values() ?? []].map((row) => structuredClone(row)) };
}

function load(file, context, modules) {
  const code = ts.transpileModule(read(file), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  vm.runInContext('(function (exports, module, require) {' + code + '\n})', context, { filename: file })(module.exports, module, (name) => {
    if (!(name in modules)) throw new Error('Unexpected module ' + name);
    return modules[name];
  });
  return module.exports;
}

/** Mounts the real StudioProvider and gives tests its current value. `beside` opens a second page on the same storage. */
async function openStudio(options = {}) {
  const env = options.beside ?? browser(options);
  const hooks = [];
  const effects = [];
  let cursor = 0;
  let current;
  let queued = false;
  const slot = (create) => { const index = cursor++; if (!(index in hooks)) hooks[index] = create(); return index; };
  const react = {
    createContext: () => ({ Provider: 'provider' }), useContext: () => null,
    useState(value) {
      const index = slot(() => value);
      return [hooks[index], (next) => {
        hooks[index] = typeof next === 'function' ? next(hooks[index]) : next;
        if (!queued) { queued = true; queueMicrotask(() => { queued = false; render(); }); }
      }];
    },
    useRef: (value) => hooks[slot(() => ({ current: value }))],
    useEffect(run) { slot(() => { effects.push(run); return true; }); },
  };
  const model = load('ui/src/lib/model.ts', env.context, {});
  const services = load('ui/src/services.ts', env.context, {});
  const store = load('ui/src/store/studio.tsx', env.context, { react, 'react/jsx-runtime': { jsx: (type, props) => props }, '../lib/model': model, '../services': services });
  function render() { cursor = 0; current = store.StudioProvider({ mode: options.mode ?? 'workspace', children: null }).value; }
  render();
  for (const run of effects.splice(0)) run();
  const studio = { ...env, store, get api() { return current; }, get state() { return current.state; },
    get product() { return current.state.products.find((product) => product.id === current.state.selectedId) ?? null; },
    get unsaved() { return Boolean(this.product && store.hasDraftChanges(this.product, current.state.draft)); },
    async until(check, label = String(check)) { for (let i = 0; i < 400; i++) { if (check()) return; await tick(1); } throw new Error('Timed out: ' + label + ' ' + JSON.stringify({ save: current.state.saveState, message: current.state.saveMessage })); },
    async idle() { await tick(1); await this.until(() => !current.state.savingId, 'idle'); await tick(1); },
    async select(id) { current.dispatch({ type: 'select', id }); await tick(1); assert.equal(current.state.selectedId, id, 'The product did not open'); },
    async type(patch) { current.dispatch({ type: 'draft:update', patch }); await tick(2); },
    async save(mode) { await current.save(mode); await tick(2); },
    async act(type) { current.dispatch({ type }); await this.idle(); },
  };
  if (!options.keepLoading) await studio.until(() => studio.state.loadState === 'ready' && !studio.state.savingId, 'load');
  return studio;
}

async function main(checks) {
  // A check that never finishes ends the process early. That must not count as a pass.
  process.exitCode = 1;
  let failed = 0;
  for (const [name, check] of Object.entries(checks)) {
    try { await check(); console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name + '\n  ' + (error.stack ?? error)); }
  }
  if (failed) console.error(failed + ' of ' + Object.keys(checks).length + ' checks failed');
  else process.exitCode = 0;
}

module.exports = { assert, browser, draftId, draftRow, main, openStudio, pageId, read, rich, sourceId, tick };
