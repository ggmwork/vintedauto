// Node 22+, installed Chrome/Chromium. Only an isolated temporary profile is used.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const task = pending.get(message.id);
      if (!task) return;
      pending.delete(message.id);
      clearTimeout(task.timeout);
      if (message.error) task.reject(new Error(JSON.stringify(message.error)));
      else task.resolve(message.result);
    } else for (const listener of listeners.get(message.method) || []) listener(message.params);
  };
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 90000);
        pending.set(id, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    on(method, listener) { listeners.set(method, [...(listeners.get(method) || []), listener]); },
    close() { socket.close(); },
  };
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function waitFor(client, expression) {
  for (let i = 0; i < 120; i++) {
    if (await evaluate(client, expression)) return;
    await pause(100);
  }
  throw new Error('Condition timed out: ' + expression);
}


(async () => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sales-studio-production-ui-'));
  const executable = process.env.STUDIO_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const processHandle = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--enable-unsafe-extension-debugging',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let browser;
  let ui;
  let companion;
  const clients = [];
  const errors = [];
  const evidence = path.join(root, 'docs/ui/production-evidence');
  await fs.mkdir(evidence, { recursive: true });
  const run = (client, fn, ...args) => evaluate(client, '(' + fn.toString() + ')(' + args.map((arg) => JSON.stringify(arg)).join(',') + ')');
  async function until(client, fn, ...args) {
    for (let attempt = 0; attempt < 120; attempt++) { if (await run(client, fn, ...args)) return; await pause(100); }
    throw new Error('UI condition timed out ' + fn.toString());
  }
  try {
    let port;
    for (let attempt = 0; attempt < 120; attempt++) {
      try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
      catch { await pause(100); }
    }
    assert.ok(port, 'Chrome test profile did not start');
    const version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
    browser = await connect(version.webSocketDebuggerUrl);
    const { id } = await browser.send('Extensions.loadUnpacked', { path: path.join(root, 'extension') });
    assert.equal(id, 'jjlanfbmjhiodmoamflpjclhfcjhcemb');
    const base = 'chrome-extension://' + id + '/';
    const fixture = await fs.readFile(path.join(__dirname, 'standalone-fixture.cjs'), 'utf8');
    async function tab(url, bootstrap = fixture) {
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      const client = await connect(targets.find((target) => target.id === targetId).webSocketDebuggerUrl);
      clients.push(client);
      client.on('Runtime.exceptionThrown', (event) => errors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text));
      await client.send('Runtime.enable');
      await client.send('Page.enable');
      if (bootstrap) await client.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrap });
      await client.send('Page.navigate', { url });
      await waitFor(client, 'document.readyState === "complete"');
      return client;
    }
    async function press(client, selector, text = null) {
      const point = await run(client, (selector, text) => {
        const elements = Array.from(document.querySelectorAll(selector)).filter((element) => element.getBoundingClientRect().width > 0);
        const element = text === null ? elements[0] : elements.find((element) => element.textContent.trim().replace(/\s+/g, ' ') === text);
        if (!element) throw new Error('Missing UI target ' + selector + ' ' + text);
        element.scrollIntoView({ block: 'center' });
        const rect = element.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, selector, text);
      await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await pause(150);
    }
    const click = (selector, client = ui) => press(client, selector);
    const button = (text, client = ui) => press(client, 'button', text);
    async function input(label, value) {
      await run(ui, (label, value) => {
        const dialogs = Array.from(document.querySelectorAll('[role=dialog]')).filter((element) => element.getBoundingClientRect().width > 0);
        const scope = dialogs.at(-1) ?? document;
        const element = Array.from(scope.querySelectorAll('input,textarea')).find((element) => Array.from(element.labels ?? []).some((item) => item.textContent.trim() === label));
        if (!element) throw new Error('Missing labelled input ' + label);
        const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }, label, value);
      await pause(120);
    }
    async function choose(label, text, client = ui) {
      await click('[aria-label=' + JSON.stringify(label) + ']', client);
      // Base UI keeps hidden, zero-size options in the DOM, so wait for a visible one.
      await until(client, (text) => Array.from(document.querySelectorAll('[role=option]')).some((element) => element.getBoundingClientRect().width > 0 && element.textContent.trim().replace(/\s+/g, ' ') === text), text);
      await press(client, '[role=option]', text);
    }
    async function shot(name, width, client = ui) {
      await client.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await pause(200);
      assert.ok(await run(client, () => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
      const image = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await fs.writeFile(path.join(evidence, name + '.png'), Buffer.from(image.data, 'base64'));
    }
    const ready = () => Array.from(document.querySelectorAll('button')).some((button) => button.getAttribute('aria-label') === 'Photos' && !button.disabled);
    const mockState = () => JSON.parse(localStorage.getItem('standalone-fixture'));
    ui = await tab(base + 'inventory.html');
    await until(ui, () => Boolean(globalThis.SalesStudioStore && globalThis.SalesStudioNotion));
    await evaluate(ui, 'Test.configure()');
    await ui.send('Page.reload');
    await until(ui, () => document.querySelectorAll('[data-card]').length === 2);
    await until(ui, ready);
    await input('Search products', 'does-not-match');
    assert.equal(await run(ui, () => document.querySelectorAll('[data-card]').length), 0);
    await button('Clear filters');
    await click('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000001"]');
    await input('Product name', 'UI metadata edit');
    await input('Listed price', '15,50');
    await button('Save changes');
    await until(ui, () => document.body.textContent.includes('Product details saved to Notion.'));
    assert.equal((await run(ui, mockState)).pages[0].properties['Preço Listado'].number, 15.5);
    console.log('PASS production entry, no-photo metadata save, price and inventory refresh');
    await evaluate(ui, 'Test.metadata()');
    console.log('PASS metadata validation, preserved content, uncertain recovery and concurrent edit guard');
    await evaluate(ui, 'Test.photos()');
    await ui.send('Page.reload');
    await until(ui, () => document.querySelectorAll('[data-card]').length > 2);
    await until(ui, ready);
    await shot('inventory', 1440);
    await click('[aria-label="Photos"]');
    await until(ui, () => document.querySelectorAll('[role=checkbox]').length > 1);
    const labels = await run(ui, () => Array.from(document.querySelectorAll('[role=checkbox]')).map((element) => element.getAttribute('aria-label')).filter((label) => label?.startsWith('Select ')));
    assert.ok(labels.length >= 2);
    await click('[aria-label=' + JSON.stringify(labels[0]) + ']');
    await click('[aria-label=' + JSON.stringify(labels[1]) + ']');
    await button('Prepare 2 selected photos');
    await until(ui, () => Boolean(document.querySelector('[aria-label="Full product editor"]')));
    await input('Product name', 'Browser UI listing');
    await input('Vinted title', 'Reviewed UI listing');
    await input('Vinted description', 'Synthetic product prepared through the real extension UI.');
    await choose('Save destination', 'Link to existing · Recovered metadata');
    const later = await run(ui, () => document.querySelector('[aria-label^="Move "][aria-label$=" later"]')?.getAttribute('aria-label'));
    await click('[aria-label=' + JSON.stringify(later) + ']');
    await button('Save listing to Notion');
    await until(ui, () => document.body.textContent.includes('Listing and photo order saved to Notion.'));
    assert.equal((await run(ui, mockState)).creates, 0);
    assert.equal((await run(ui, mockState)).pages[0].properties.Estado.select.name, 'Preparar');
    await shot('full-editor', 1280);
    console.log('PASS selected photos, reviewed order, explicit link and preserved workflow state');
    await click('[aria-label="Back to Inventory"]');
    await input('Product name', 'Unfinished edit survives reopen');
    await pause(250);
    await ui.send('Page.reload');
    await until(ui, () => document.querySelectorAll('[data-card]').length > 2);
    await until(ui, ready);
    await click('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000001"]');
    assert.equal(await run(ui, () => Array.from(document.querySelectorAll('input')).find((element) => Array.from(element.labels ?? []).some((label) => label.textContent.trim() === 'Product name')).value), 'Unfinished edit survives reopen');
    await click('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000002"]');
    await until(ui, () => Boolean(document.querySelector('[role=dialog]')));
    await button('Keep editing');
    await until(ui, () => !document.querySelector('[role=dialog]'));
    await run(ui, () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await click('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000002"]');
    await until(ui, () => Boolean(document.querySelector('[role=dialog]')));
    await button('Discard changes');
    await until(ui, () => document.querySelector('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000002"]').getAttribute('aria-pressed') === 'true');
    console.log('PASS persisted unsaved form, guarded switching and per-item destination');
    await click('[aria-label="Close details"]');
    await shot('workspace-narrow', 390);
    await click('[data-card="aaaaaaaa-aaaa-aaaa-aaaa-000000000001"]');
    await shot('details-narrow', 390);
    await ui.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', windowsVirtualKeyCode: 9 });
    await ui.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', windowsVirtualKeyCode: 9 });
    assert.ok(await run(ui, () => document.querySelector('[role=dialog]').contains(document.activeElement)));
    console.log('PASS narrow production layout and sheet keyboard focus');

    const vinted = await tab('about:blank', '');
    const html = '<!doctype html><title>Vinted fixture</title><form><input name="title"><textarea name="description"></textarea><input type="file" multiple accept="image/*"><input name="price" value="19"><input name="category" value="manual"><button type="submit">Publish</button></form>';
    vinted.on('Fetch.requestPaused', ({ requestId }) => { void vinted.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(html).toString('base64') }); });
    await vinted.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await vinted.send('Page.navigate', { url: 'https://www.vinted.pt/items/new' });
    await until(vinted, () => document.querySelector('input[type=file]') !== null);
    await run(vinted, () => {
      globalThis.testClicks = 0; globalThis.testSubmits = 0;
      document.addEventListener('click', () => testClicks++);
      document.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); testSubmits++; });
    });
    const panel = await tab(base + 'sidepanel.html');
    companion = panel;
    // The select exists before the panel has loaded; wait for the saved listing and the end of loading.
    await until(panel, () => Boolean(document.querySelector('[aria-label="Saved listing"]'))
      && document.body.textContent.includes('Saved listing ·')
      && !document.body.textContent.includes('Loading your workspace'));
    await choose('Saved listing', 'Browser UI listing', panel);
    await until(panel, () => document.body.textContent.includes('Reviewed UI listing'));
    await choose('Vinted new-listing tab', 'Vinted fixture', panel);
    await button('Fill saved listing', panel);
    await until(vinted, () => document.querySelector('input[name=title]').value === 'Reviewed UI listing');
    assert.equal(await run(vinted, () => document.querySelector('input[type=file]').files.length), 2);
    assert.equal(await run(vinted, () => document.querySelector('input[name=price]').value), '19');
    assert.equal(await run(vinted, () => document.querySelector('input[name=category]').value), 'manual');
    assert.equal(await run(vinted, () => testClicks + testSubmits), 0);
    await shot('sidepanel', 360, panel);
    assert.equal(await run(panel, async () => Boolean((await chrome.storage.local.get('studioNotionToken')).studioNotionToken)), true);
    console.log('PASS actual companion → worker → adapter, saved text/ordered JPEGs, zero publication');
    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(evidence, 'result.json'), JSON.stringify({ checkedAt: new Date().toISOString(), status: 'passed', widths: [1440, 1280, 390, 360], browserExceptions: errors, liveServices: false }, null, 2));
  } catch (error) {
    if (companion) {
      console.error('Synthetic companion state:', await run(companion, () => document.body.innerText).catch(() => 'unavailable'));
      const capture = await companion.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }).catch(() => null);
      if (capture) await fs.writeFile(path.join(evidence, 'failure-companion.png'), Buffer.from(capture.data, 'base64'));
    }
    if (ui) {
      const image = await ui.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }).catch(() => null);
      if (image) await fs.writeFile(path.join(evidence, 'failure.png'), Buffer.from(image.data, 'base64'));
    }
    if (errors.length) console.error(errors);
    throw error;
  } finally {
    if (browser) await browser.send('Browser.close').catch(() => {});
    clients.forEach((client) => client.close()); browser?.close(); processHandle.kill();
    if (path.resolve(profile).startsWith(path.resolve(os.tmpdir()) + path.sep)) await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
