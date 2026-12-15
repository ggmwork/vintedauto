/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node CommonJS browser fixture. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const evidence = path.resolve(root, '../evidence');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data));
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    const call = pending.get(message.id);
    if (call) {
      clearTimeout(call.timeout); pending.delete(message.id);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    }
  };
  return {
    errors,
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout ' + method)); }, 20000);
        pending.set(id, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { socket.close(); },
  };
}

(async () => {
  await fs.mkdir(evidence, { recursive: true });
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sales-studio-design-'));
  const chrome = spawn(process.env.STUDIO_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-sync', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let client;
  let browser;
  const results = [];
  try {
    let port;
    for (let attempt = 0; attempt < 100; attempt++) {
      try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
      catch { await pause(100); }
    }
    assert.ok(port, 'Disposable headless Chrome did not start');
    const version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
    browser = await connect(version.webSocketDebuggerUrl);
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    client = await connect(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });

    async function evaluate(expression) {
      const response = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
      return response.result.value;
    }
    async function wait(expression) {
      for (let attempt = 0; attempt < 80; attempt++) { if (await evaluate(expression)) return; await pause(75); }
      throw new Error('Timed out waiting for ' + expression);
    }
    async function state() { return evaluate('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state'); }
    async function clickExpression(expression) {
      const point = await evaluate(`(() => { const element = ${expression}; if (!element) throw new Error('Missing click target'); element.scrollIntoView({block:'center'}); const r = element.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
      await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await pause(140);
    }
    const click = (selector) => clickExpression(`document.querySelector(${JSON.stringify(selector)})`);
    const textButton = (text) => clickExpression(`Array.from(document.querySelectorAll('button,[role=menuitem]')).find(button => button.textContent.trim() === ${JSON.stringify(text)} && button.getBoundingClientRect().width > 0)`);
    async function input(label, value) {
      await evaluate(`(() => { const input = Array.from(document.querySelectorAll('input,textarea')).find(element => Array.from(element.labels ?? []).some(label => label.textContent.trim() === ${JSON.stringify(label)})); if (!input) throw new Error('Missing labelled input ' + ${JSON.stringify(label)}); const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,${JSON.stringify(value)}); input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
      await pause(120);
    }
    async function choose(label, option) {
      await click('[aria-label=' + JSON.stringify(label) + ']');
      await clickExpression(`Array.from(document.querySelectorAll('[role=option]')).find(option => option.textContent.trim() === ${JSON.stringify(option)})`);
    }
    async function shot(name, width, height = 1000) {
      await client.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await pause(180);
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Horizontal overflow at ' + width);
      assert.ok(await evaluate('Array.from(document.querySelectorAll("[role=dialog]")).filter(element => element.getBoundingClientRect().width > 0).every(element => element.scrollWidth <= element.clientWidth)'), 'Dialog overflow at ' + width);
      const screenshot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await fs.writeFile(path.join(evidence, name + '.png'), Buffer.from(screenshot.data, 'base64'));
    }
    function pass(text) { results.push(text); console.log('PASS ' + text); }

    await client.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await client.send('Page.navigate', { url: pathToFileURL(path.join(root, 'dist/index.html')).href });
    await wait('document.querySelectorAll("[data-card]").length > 0');
    const initial = await state();
    assert.ok(initial.products.length >= 6);
    const first = initial.products[0];
    const second = initial.products[1];
    await click('[data-card=' + JSON.stringify(first.id) + ']');
    await shot('inventory-desktop', 1440);
    await shot('inventory-1280', 1280);
    await input('Search products', 'no-such-product');
    assert.ok(await evaluate('document.body.textContent.includes("No products match your filters")'));
    await textButton('Clear filters');
    await choose('Filter by status', 'Publicado');
    assert.ok((await evaluate('document.querySelectorAll("[data-card]").length')) < initial.products.length);
    await textButton('Clear filters');
    await choose('Filter by category', 'Roupa');
    assert.ok((await state()).filters.categoryId === 'roupa');
    await textButton('Clear filters');
    pass('Search, status/category filters, clear filters and no-results state');

    await input('Product name', 'Edited fictional dress');
    await click('[data-card=' + JSON.stringify(second.id) + ']');
    await wait('document.querySelector("[role=dialog]") !== null');
    await textButton('Keep editing');
    assert.equal((await state()).selectedId, first.id);
    await click('[data-card=' + JSON.stringify(second.id) + ']');
    await textButton('Save & continue');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.selectedId === ' + JSON.stringify(second.id));
    const switched = await state();
    assert.equal(switched.products.find((item) => item.id === first.id).name, 'Edited fictional dress');
    assert.equal(switched.products.find((item) => item.id === second.id).name, second.name);
    assert.equal(switched.draft.destination.pageId, second.pageId);
    pass('Unsaved-change decisions, snapshot-safe save and per-product destination');

    await click('[data-card=' + JSON.stringify(first.id) + ']');
    await textButton('Open full details');
    await wait(`document.querySelector('[aria-label="Full product editor"]') !== null`);
    await click('[aria-label=' + JSON.stringify('Move ' + first.photos[0].name + ' later') + ']');
    await shot('photo-order', 1440);
    await evaluate(`document.querySelector('[aria-label="Full product editor"]').scrollTop = 0`);
    await shot('full-editor', 1440);
    await textButton('Save to Stock (simulated)');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    assert.equal((await state()).products.find((item) => item.id === first.id).photos[0].id, first.photos[1].id);
    await click('[aria-label="Back to Inventory"]');
    await client.send('Page.reload');
    await wait('document.querySelectorAll("[data-card]").length > 0');
    assert.equal((await state()).products.find((item) => item.id === first.id).name, 'Edited fictional dress');
    pass('Full editor, ordered-photo save and reopening persisted demo work');

    await click('[aria-label="Simulation controls"]');
    await textButton('Fail next save');
    await input('Listed price', '20,50');
    await textButton('Save changes');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "failed"');
    assert.equal((await state()).draft.price, '20,50');
    await shot('failed-save', 1440);
    await textButton('Retry save');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    assert.equal((await state()).products.find((item) => item.id === first.id).price, 20.5);
    pass('Failed save retains values and one-shot retry succeeds');

    await click('[aria-label="Simulation controls"]');
    await textButton('Pending confirmation on next save');
    await input('Quantity', '2');
    await textButton('Save changes');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "pending"');
    await client.send('Page.reload');
    await wait('document.querySelectorAll("[data-card]").length > 0');
    assert.equal((await state()).saveState, 'pending');
    await shot('pending-save', 1440);
    await textButton('Check saved listing');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    assert.equal((await state()).products.length, initial.products.length);
    pass('Pending-save confirmation preserves one product');

    const noPhoto = initial.products.find((product) => product.photos.length === 0);
    await click('[data-card=' + JSON.stringify(noPhoto.id) + ']');
    await input('Product name', 'Fictional backpack');
    await textButton('Save changes');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    assert.equal((await state()).products.find((product) => product.id === noPhoto.id).photos.length, 0);
    pass('Metadata-only editing works without listing photos');

    await click('[data-card=' + JSON.stringify(first.id) + ']');
    await click('[aria-label="Simulation controls"]');
    await textButton('Stale-edit conflict on next save');
    await input('Quantity', '3');
    await textButton('Save changes');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "stale"');
    await shot('stale-edit', 1440);
    await textButton('Keep my edits');
    assert.equal((await state()).draft.quantity, '3');
    await textButton('Save changes');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    pass('Stale-edit recovery retains the working form');

    await click('[aria-label="Simulation controls"]');
    await textButton('Empty inventory');
    assert.ok(await evaluate('document.body.textContent.includes("No products in Stock yet")'));
    await shot('empty-inventory', 1440);
    await click('[aria-label="Simulation controls"]');
    await textButton('Empty inventory');
    await click('[aria-label="Simulation controls"]');
    await textButton('Notion connection error');
    await shot('connection-error', 1440);
    await click('[aria-label="Simulation controls"]');
    await textButton('Notion connection error');
    pass('Empty inventory and connection-error scenarios');

    await click('[aria-label="Settings"]');
    await textButton('Forget saved token');
    assert.equal((await state()).tokenSaved, false);
    await textButton('Save token (simulated)');
    assert.equal((await state()).tokenSaved, true);
    await click('[aria-label="Simulation controls"]');
    await textButton('Photo folder permission lost');
    await textButton('Restore folder access');
    assert.equal((await state()).sim.folderPermissionLost, false);
    await shot('settings', 1440);
    pass('Saved-token/forget simulation and explicit folder repair');
    await click('[aria-label="Photos"]');
    await click('[aria-label="Select 01-frente.png"]');
    const photoSelection = (await state()).selectedPhotoIds;
    await click('[aria-label="Browse archived photo sources"]');
    assert.deepEqual((await state()).selectedPhotoIds, photoSelection);
    await shot('photos', 1440);
    await click('[aria-label="Select 01-frente.png"]');
    await click('[aria-label="Inventory"]');
    pass('Archive visibility preserves explicit photo selection');

    await textButton('New product');
    await wait(`document.querySelector('[aria-label="Select 01-frente.png"]') !== null`);
    const checkbox = await evaluate('Array.from(document.querySelectorAll("[role=checkbox]")).find(element => !element.hasAttribute("disabled") && element.getAttribute("aria-label")?.startsWith("Select "))?.getAttribute("aria-label")');
    await click('[aria-label=' + JSON.stringify(checkbox) + ']');
    await clickExpression('Array.from(document.querySelectorAll("button")).find(button => button.textContent.includes("Continue with"))');
    await shot('new-product', 1440);
    await input('Product name', 'Fictional scarf');
    await textButton('Create working item (local)');
    await wait(`document.querySelector('[aria-label="Full product editor"]') !== null`);
    assert.equal((await state()).products.length, initial.products.length + 1);
    assert.equal((await state()).draft.destination.mode, 'new');
    assert.equal((await state()).products.at(-1).pageId, null);
    pass('Explicit photo selection creates one local item with its own new destination');
    await input('Vinted title', 'Fictional scarf listing');
    await input('Vinted description', 'A fictional product description for the design preview.');
    await choose('Save destination', 'Link to existing · Fictional backpack');
    assert.equal((await state()).draft.destination.pageId, noPhoto.pageId);
    await textButton('Save to Stock (simulated)');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.saveState === "saved"');
    assert.equal((await state()).products.length, initial.products.length);
    assert.equal((await state()).selectedId, noPhoto.id);
    pass('Explicit linking uses the selected Notion item without a duplicate card');
    await click('[aria-label="Back to Inventory"]');
    await click('[aria-label="Close details"]');

    await shot('workspace-narrow', 390);
    await click('[data-card=' + JSON.stringify(first.id) + ']');
    await wait('document.querySelector("[role=dialog]") !== null');
    await shot('details-narrow', 390);
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', windowsVirtualKeyCode: 9 });
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', windowsVirtualKeyCode: 9 });
    assert.ok(await evaluate('document.querySelector("[role=dialog]").contains(document.activeElement)'));
    await textButton('Open full details');
    await shot('full-editor-narrow', 390);
    await evaluate(`document.querySelector('[aria-label="Full product editor"]').scrollTop = 900`);
    await shot('photo-order-narrow', 390);
    await click('[aria-label="Back to Inventory"]');
    await click('[aria-label="Close details"]');
    await shot('workspace-tablet', 768);
    pass('390/768 layouts, detail-sheet keyboard focus and close');

    await evaluate('location.hash = "#/sidepanel"');
    await wait('document.body.textContent.includes("Prepare & fill")');
    await evaluate('location.hash = "#/sidepanel?clean=1"');
    await pause(120);
    await shot('chrome-sidepanel', 360);
    await textButton('Open Vinted');
    await textButton('Fill saved listing');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.fill.state === "filled"');
    assert.equal((await state()).fillUnlocked, false);
    await shot('chrome-sidepanel-filled', 360);
    pass('360px side panel, explicit tab readiness and one-shot simulated fill');
    await evaluate('location.hash = "#/sidepanel"');
    await pause(120);
    await click('[aria-label="Simulation controls"]');
    await textButton('Interrupt next Vinted fill');
    await textButton('I checked Vinted · allow another fill');
    await textButton('Fill saved listing');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.fill.state === "interrupted"');
    await shot('interrupted-fill', 360);
    assert.equal((await state()).fillUnlocked, false);
    await textButton('I checked Vinted · allow another fill');
    await textButton('Fill saved listing');
    await wait('JSON.parse(localStorage.getItem("sales-studio-design-v1")).state.fill.state === "filled"');
    pass('Interrupted fill requires acknowledgement before a successful retry');
    assert.deepEqual(client.errors, [], 'Browser exceptions');
    await fs.writeFile(path.join(evidence, 'browser-checks.json'), JSON.stringify({ checkedAt: new Date().toISOString(), viewportWidths: [1440, 1280, 768, 390, 360], results, browserExceptions: client.errors }, null, 2));
  } finally {
    if (browser) await browser.send('Browser.close').catch(() => {});
    client?.close(); browser?.close(); chrome.kill();
    await pause(500);
    if (path.resolve(profile).startsWith(path.resolve(os.tmpdir()) + path.sep)) await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
