// Node 22+, installed Chrome/Chromium. Real extension pages in a temporary profile, with fake Notion and Vinted.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) { listeners.get(message.method)?.(message.params); return; }
    const task = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) task?.reject(new Error(JSON.stringify(message.error)));
    else task?.resolve(message.result);
  };
  return {
    send: (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    }),
    on: (method, listener) => listeners.set(method, listener),
    close: () => socket.close(),
  };
}
async function run(client, fn, ...args) {
  const expression = '(' + fn.toString() + ')(' + args.map((arg) => JSON.stringify(arg)).join(',') + ')';
  const result = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function until(client, fn, ...args) {
  for (let attempt = 0; attempt < 150; attempt++) { if (await run(client, fn, ...args)) return; await pause(100); }
  throw new Error('Timed out: ' + fn + ' ' + JSON.stringify(args) + '\n' + await run(client, () => document.body.innerText.slice(0, 1500)));
}
const shows = (text) => document.body.textContent.includes(text);
/** Holds photo indexing open until the test sets releaseIndex. */
const slowIndex = `(() => { let photos; Object.defineProperty(globalThis, 'SalesStudioPhotos', { configurable: true, get: () => photos, set(value) {
  photos = { ...value, async restore(progress) { while (!globalThis.releaseIndex) await new Promise((resolve) => setTimeout(resolve, 50)); return globalThis.fakeConnection ?? value.restore(progress); } }; } }); })();`;

(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sales-studio-fixes-'));
  const chrome = spawn(process.env.STUDIO_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--enable-unsafe-extension-debugging', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const clients = [];
  const errors = [];
  let browser;
  let failed = 0;
  async function check(name, task) {
    try { await task(); console.log('PASS ' + name); }
    catch (error) { failed++; console.error('FAIL ' + name + '\n  ' + error.message); }
  }
  try {
    let port;
    for (let attempt = 0; attempt < 150 && !port; attempt++) {
      try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await pause(100); }
    }
    assert.ok(port, 'Chrome did not start');
    browser = await connect((await (await fetch('http://127.0.0.1:' + port + '/json/version')).json()).webSocketDebuggerUrl);
    const { id } = await browser.send('Extensions.loadUnpacked', { path: path.join(root, 'extension') });
    const base = 'chrome-extension://' + id + '/';
    const fixture = await fs.readFile(path.join(__dirname, 'standalone-fixture.cjs'), 'utf8');
    async function tab(url, ...scripts) {
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      const client = await connect(targets.find((target) => target.id === targetId).webSocketDebuggerUrl);
      clients.push(client);
      client.on('Runtime.exceptionThrown', (event) => errors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text));
      await client.send('Runtime.enable');
      await client.send('Page.enable');
      for (const source of scripts) await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
      await client.send('Page.navigate', { url });
      await until(client, () => document.readyState === 'complete');
      return client;
    }
    async function click(client, selector, text = null) {
      const point = await run(client, (selector, text) => {
        const visible = [...document.querySelectorAll(selector)].filter((element) => element.getBoundingClientRect().width > 0 && !element.disabled);
        const element = text === null ? visible[0] : visible.find((entry) => entry.textContent.trim().replace(/\s+/g, ' ') === text);
        if (!element) throw new Error('Missing ' + selector + ' ' + text);
        element.scrollIntoView({ block: 'center' });
        const box = element.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      }, selector, text);
      for (const type of ['mousePressed', 'mouseReleased']) await client.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      await pause(150);
    }
    async function type(client, label, value) {
      await run(client, (label, value) => {
        const scope = [...document.querySelectorAll('[role=dialog]')].at(-1) ?? document;
        const element = [...scope.querySelectorAll('input,textarea')].find((entry) => [...entry.labels ?? []].some((item) => item.textContent.trim().startsWith(label)));
        if (!element) throw new Error('Missing input ' + label);
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }, label, value);
      await pause(150);
    }

    const setup = await tab(base + 'inventory.html', fixture);
    await until(setup, () => Boolean(globalThis.SalesStudioStore && globalThis.SalesStudioNotion));
    const draft = 'cccccccc-cccc-cccc-cccc-000000000001';
    const pageId = 'aaaaaaaa-aaaa-aaaa-aaaa-000000000001';
    await run(setup, async (draft, pageId) => {
      await Test.configure();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 40;
      canvas.getContext('2d').fillRect(0, 0, 40, 40);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'));
      const photos = ['one', 'two'].map((name) => ({ id: 'photo-' + name, name: name + '.jpg', hash: name }));
      for (const photo of photos) await SalesStudioStore.write('photos', { id: photo.id, blob, width: 40, height: 40 });
      await SalesStudioStore.write('drafts', { id: draft, revision: 1, title: 'First title', description: 'First description', product: 'Existing Stock',
        categoryId: '', quantity: 7, notes: 'Keep notes', rootId: 'none', rootName: '01_Inbox', folderName: 'Existing Stock', photos, issues: [], acknowledged: false,
        history: [], pageId, sourceId: '039f53e8-80de-4c26-9419-5454c9d1822f', pending: null, saved: null });
    }, draft, pageId);

    const ui = await tab(base + 'inventory.html', fixture, slowIndex);
    const card = '[data-card="' + pageId + '"]';
    await until(ui, (card) => Boolean(document.querySelector(card)), card);
    await pause(500);
    await check('B4 a product opens while photos are indexed, and the page says so', async () => {
      assert.ok(await run(ui, shows, 'Photos are being indexed.'), 'No indexing message');
      await click(ui, card);
      assert.equal(await run(ui, (card) => document.querySelector(card).getAttribute('aria-pressed'), card), 'true');
      await type(ui, 'Listed price', '20');
      await run(ui, () => { globalThis.releaseIndex = true; });
      await until(ui, () => !document.body.textContent.includes('Photos are being indexed.'));
      assert.equal(await run(ui, () => [...document.querySelectorAll('input')].find((entry) => [...entry.labels ?? []].some((item) => item.textContent.trim() === 'Listed price')).value), '20');
    });
    await run(ui, () => { globalThis.releaseIndex = true; });
    await pause(500);
    await check('B2 the full editor saves the changed price with the listing', async () => {
      if (await run(ui, (card) => document.querySelector(card).getAttribute('aria-pressed'), card) !== 'true') await click(ui, card);
      await click(ui, 'button', 'Open full details');
      await until(ui, () => Boolean(document.querySelector('[aria-label="Full product editor"]')));
      await type(ui, 'Listed price', '21,50');
      await type(ui, 'Vinted title', 'Browser title');
      await click(ui, 'button', 'Save listing to Notion');
      await until(ui, shows, 'Listing and photo order saved to Notion.');
      const saved = await run(ui, () => JSON.parse(localStorage.getItem('standalone-fixture')).pages[0].properties);
      assert.equal(saved['Preço Listado']?.number, 21.5);
      assert.equal(saved.Estado.select.name, 'Preparar');
      assert.equal(await run(ui, () => document.querySelector('[aria-label="Save destination"]')), null);
    });

    await check('F5 photos cannot be prepared during an index, and the page says why', async () => {
      const page = await tab(base + 'inventory.html', fixture, slowIndex);
      const prepare = () => { const button = [...document.querySelectorAll('button')].find((entry) => /^Prepare .*selected photos/.test(entry.textContent.trim())); return button && !button.disabled; };
      const reason = 'You can prepare the selected photos when that ends.';
      await run(page, () => {
        const file = { id: 'file-1', name: 'one.jpg', supported: true, handle: { getFile: async () => new File([], 'one.jpg') } };
        globalThis.fakeConnection = { sources: [{ id: 'root-1', name: '01_Inbox', index: [{ id: 'folder-1', path: 'Coat', archived: false, mixed: false, files: [file] }] }], needsPermission: false, issues: [] };
        globalThis.releaseIndex = true;
      });
      await until(page, () => Boolean(document.querySelector('[data-card]')) && !document.body.textContent.includes('Photos are being indexed.'));
      await click(page, '[aria-label="Photos"]');
      await until(page, () => Boolean(document.querySelector('[aria-label="Select one.jpg"]')));
      await click(page, '[aria-label="Select one.jpg"]');
      await until(page, prepare);
      assert.ok(!await run(page, shows, reason));
      await run(page, () => { globalThis.releaseIndex = false; });
      await click(page, 'button', 'Refresh index');
      await until(page, shows, reason);
      assert.equal(await run(page, prepare), false);
      await run(page, () => { globalThis.releaseIndex = true; });
      await until(page, prepare);
      assert.ok(!await run(page, shows, reason));
    });

    async function vinted(title, form) {
      const client = await tab('about:blank');
      const html = '<!doctype html><title>' + title + '</title>' + form;
      client.on('Fetch.requestPaused', ({ requestId }) => { void client.send('Fetch.fulfillRequest', { requestId, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(html).toString('base64') }); });
      await client.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
      await client.send('Page.navigate', { url: 'https://www.vinted.pt/items/new' });
      await until(client, () => Boolean(document.querySelector('form')));
      await run(client, () => { globalThis.touched = 0; for (const name of ['click', 'submit']) document.addEventListener(name, () => touched++, true); });
      return client;
    }
    const complete = '<form><input name="title"><textarea name="description"></textarea><input type="file" multiple accept="image/*"><button type="submit">Publish</button></form>';
    const good = await vinted('Good form', complete);
    const broken = await vinted('Broken form', complete);
    const panel = await tab(base + 'sidepanel.html', fixture);
    const enabled = (text) => [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === text && !button.disabled);
    async function fill(name) {
      await until(panel, (text) => !document.querySelector('.studio-spinner') && document.body.textContent.includes(text), 'Vinted new-listing tab');
      await click(panel, '[aria-label="Vinted new-listing tab"]');
      await until(panel, (name) => [...document.querySelectorAll('[role=option]')].some((entry) => entry.textContent.trim() === name), name);
      await click(panel, '[role=option]', name);
      await until(panel, enabled, 'Fill saved listing');
      await click(panel, 'button', 'Fill saved listing');
      await until(panel, enabled, 'I checked Vinted · allow another fill');
    }
    await until(panel, shows, 'Existing Stock');
    await pause(500);
    await check('B1 a page that stops being a listing form is not reported as filled', async () => {
      // The form is recognised first, and disappears once the photos are on the page.
      await run(broken, () => { document.querySelector('input[type=file]').addEventListener('change', () => { document.querySelector('form').remove(); }); });
      await fill('Broken form');
      const text = await run(panel, () => document.body.innerText);
      assert.ok(!text.includes('Filled the supported Vinted listing page.'), text);
      assert.ok(/Not filled: .*title/.test(text), text);
      await click(panel, 'button', 'I checked Vinted · allow another fill');
    });
    await check('B1 a complete fill is reported as filled, with nothing clicked or submitted', async () => {
      await fill('Good form');
      await until(panel, shows, 'Filled the supported Vinted listing page.');
      assert.deepEqual(await run(good, () => [document.querySelector('input[name=title]').value, document.querySelector('input[type=file]').files.length, touched]), ['Browser title', 2, 0]);
    });
    await check('B3 the side panel discards a pending save', async () => {
      await run(panel, (draft) => SalesStudioStore.mutate(draft, (row) => ({ ...row, pending: { id: 'stuck', sourceId: row.sourceId, pageId: row.pageId, stage: 'append', updateFields: false, snapshot: SalesStudioStore.snapshot(row) } })), draft);
      await panel.send('Page.reload');
      await until(panel, enabled, 'Discard pending save');
      await pause(500);
      await click(panel, 'button', 'Discard pending save');
      await until(panel, () => !document.body.textContent.includes('Discard pending save'));
      assert.equal(await run(panel, async (draft) => (await SalesStudioStore.read('drafts', draft)).pending, draft), null);
    });
    await check('F1 values from an old version are listed with their Notion values, and need a tick', async () => {
      const fields = () => JSON.parse(localStorage.getItem('standalone-fixture')).pages[0].properties;
      const before = await run(ui, fields);
      assert.equal(before['Preço Listado'].number, 21.5);
      await run(ui, async (draft, pageId) => {
        const row = await SalesStudioStore.read('drafts', draft);
        const fresh = (await SalesStudioNotion.inventory()).items.find((entry) => entry.pageId === pageId);
        const form = { productId: pageId, name: fresh.name, categoryId: fresh.categoryId ?? '', quantity: String(fresh.quantity ?? ''), price: '10', notes: 'Old note',
          title: row.title, description: row.description, photos: row.photos, destination: { mode: 'existing', pageId }, acknowledged: false, updateFields: false };
        await SalesStudioStore.write('operations', { id: 'ui-edit:' + pageId, form, expected: fresh, baseRevision: row.revision });
      }, draft, pageId);
      const page = await tab(base + 'inventory.html', fixture);
      await until(page, (card) => Boolean(document.querySelector(card)), card);
      await pause(500);
      await click(page, card);
      await click(page, 'button', 'Open full details');
      await until(page, shows, 'price: "10" (Notion has "21.5")');
      assert.ok(await run(page, shows, 'notes: "Old note" (Notion has '));
      await click(page, 'button', 'Save listing to Notion');
      await until(page, shows, 'Some values from an earlier session are not in Notion yet.');
      assert.equal((await run(page, fields))['Preço Listado'].number, 21.5);
      await click(page, '[aria-label="Send values from an earlier session"]');
      await click(page, 'button', 'Save listing to Notion');
      await until(page, shows, 'Product field changes were saved too.');
      assert.equal((await run(page, fields))['Preço Listado'].number, 10);
      assert.ok(!await run(page, shows, 'from an earlier session'));
    });
    await check('no page errors', async () => assert.deepEqual(errors, []));
  } finally {
    if (browser) await browser.send('Browser.close').catch(() => {});
    clients.forEach((client) => client.close());
    browser?.close();
    chrome.kill();
    await pause(500);
    if (path.resolve(profile).startsWith(path.resolve(os.tmpdir()) + path.sep)) await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
  if (failed) throw new Error(failed + ' browser checks failed');
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
