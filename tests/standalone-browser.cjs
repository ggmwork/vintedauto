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
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'sales-studio-browser-'));
  const executable = process.env.STUDIO_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const processHandle = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--enable-unsafe-extension-debugging',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const clients = [];
  let browser;
  try {
    let port;
    for (let i = 0; i < 120; i++) {
      try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; }
      catch { await pause(100); }
    }
    assert.ok(port, 'Chrome did not expose its test debugger');
    const version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
    browser = await connect(version.webSocketDebuggerUrl);
    const { id: extensionId } = await browser.send('Extensions.loadUnpacked', { path: path.join(root, 'extension') });
    assert.equal(extensionId, 'jjlanfbmjhiodmoamflpjclhfcjhcemb');
    const base = 'chrome-extension://' + extensionId + '/';
    const fixture = await fs.readFile(path.join(__dirname, 'standalone-fixture.cjs'), 'utf8');
    async function tab(url, bootstrap = fixture) {
      const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      const client = await connect(targets.find((target) => target.id === targetId).webSocketDebuggerUrl);
      clients.push(client);
      await client.send('Page.enable');
      if (bootstrap) await client.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrap });
      await client.send('Page.navigate', { url });
      await waitFor(client, 'document.readyState === "complete"');
      return { client, targetId };
    }
    const first = await tab(base + 'inventory-legacy.html');
    await evaluate(first.client, 'Test.configure()');
    await first.client.send('Page.reload');
    await waitFor(first.client, 'globalThis.SalesStudioInventory?.items.length === 2');
    await evaluate(first.client, 'Test.credentials()');
    await first.client.send('Page.reload');
    await waitFor(first.client, 'globalThis.SalesStudioInventory?.items.length === 2');
    console.log('PASS persistent local Notion token, session migration/clear, blank save, forget and page reopen');
    await evaluate(first.client, 'Test.photos()');
    console.log('PASS project discovery, loose Inbox and 1368 nested Stock files indexed without decoding; legacy identity/pending preserved');
    await evaluate(first.client, 'Test.sourcesUI()');
    console.log('PASS loose-photo tray/manual selection, archive browsing, explicit reauthorization and empty/missing/cloud diagnostics');
    const second = await tab(base + 'inventory-legacy.html');
    await Promise.all([first, second].map(({ client }) => evaluate(client, 'Test.rescan()')));
    const grouped = await Promise.all([first, second].map(({ client }) => evaluate(client, 'Test.regroup()')));
    assert.deepEqual(grouped[0], grouped[1], 'Concurrent grouping duplicated a working draft');
    await evaluate(second.client, 'Test.checkScan()');
    console.log('PASS concurrent workspace scan keeps stable groups, photo IDs and reviewed order');
    await evaluate(first.client, 'Test.saves()');
    console.log('PASS direct Notion create/edit, unrelated content preservation, uncertain response and late-block recovery');
    await browser.send('Target.closeTarget', { targetId: first.targetId });
    const reopened = await tab(base + 'inventory-legacy.html');
    await evaluate(reopened.client, 'Test.reopen()');
    console.log('PASS reopened workspace retains working text, prepared blobs, folder handle and pending save');
    await evaluate(reopened.client, 'Test.recoverAfterReopen()');
    console.log('PASS explicit recovery resumes after rate limiting without duplicate create');
    for (const lost of [false, true]) {
      const race = await evaluate(reopened.client, 'Test.racePrepare(' + lost + ')');
      const expression = 'Test.raceSave(' + JSON.stringify(race.id) + ',' + race.revision + ')';
      const results = await Promise.allSettled([evaluate(reopened.client, expression), evaluate(second.client, expression)]);
      const succeeded = results.filter((result) => result.status === 'fulfilled').length;
      // A later caller may reuse the newly linked page after the first save completes.
      assert.ok(lost ? succeeded === 0 : succeeded >= 1);
      await evaluate(second.client, 'Test.raceCheck(' + JSON.stringify(race.id) + ',' + race.creates + ',' + lost + ')');
    }
    console.log('PASS two loaded workspace tabs race one create, including lost-response recovery');
    const proofDirectory = path.join(os.tmpdir(), 'sales-studio-standalone-proof');
    await fs.mkdir(proofDirectory, { recursive: true });
    for (const width of [1280, 390]) {
      await reopened.client.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      assert.ok(await evaluate(reopened.client, 'document.documentElement.scrollWidth <= innerWidth'), 'Workspace overflows at ' + width);
      const shot = await reopened.client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      await fs.writeFile(path.join(proofDirectory, 'workspace-' + width + '.png'), Buffer.from(shot.data, 'base64'));
    }

    const vinted = await tab('about:blank', '');
    const html = '<!doctype html><title>Vinted fixture</title><form><input name="title"><textarea name="description"></textarea><input type="file" multiple accept="image/*"><input name="price" value="19"><input name="category" value="manual"><button type="submit">Publish</button></form>';
    let intercepted = 0;
    vinted.client.on('Fetch.requestPaused', ({ requestId }) => {
      intercepted++;
      vinted.client.send('Fetch.fulfillRequest', { requestId, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(html).toString('base64') }).catch(() => {});
    });
    await vinted.client.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await vinted.client.send('Page.navigate', { url: 'https://www.vinted.pt/items/new' });
    await waitFor(vinted.client, 'document.querySelector("input[type=file]") !== null');
    await evaluate(vinted.client, 'globalThis.testClicks=0; globalThis.testSubmits=0; document.addEventListener("click",()=>testClicks++); document.querySelector("form").addEventListener("submit",e=>{e.preventDefault();testSubmits++})');
    await pause(500);
    await evaluate(reopened.client, 'Test.fill()');
    const actual = await evaluate(vinted.client, '({title:document.querySelector("input[name=title]").value,description:document.querySelector("textarea").value,files:[...document.querySelector("input[type=file]").files].map(f=>({name:f.name,type:f.type,size:f.size})),price:document.querySelector("input[name=price]").value,category:document.querySelector("input[name=category]").value,clicks:testClicks,submits:testSubmits})');
    assert.equal(actual.title, 'Edited listing');
    assert.equal(actual.description, 'Updated description');
    assert.equal(actual.files.length, 2);
    assert.deepEqual(actual.files.map((file) => file.name), ['02-back-vinted.jpg', '01-front-vinted.jpg']);
    assert.ok(actual.files.every((file) => file.type === 'image/jpeg' && file.size > 0));
    assert.equal(actual.price, '19'); assert.equal(actual.category, 'manual');
    assert.equal(actual.clicks, 0); assert.equal(actual.submits, 0); assert.ok(intercepted);
    console.log('PASS real extension worker → content script → adapter: ordered JPEGs and saved text, zero submit/click');
    const panel = await tab(base + 'sidepanel.html');
    await waitFor(panel.client, `document.querySelector('[aria-label="Saved listing"]') !== null`);
    await evaluate(panel.client, 'Array.from(document.querySelectorAll("button")).find(button=>button.textContent.includes("Open workspace")).click()');
    await pause(300);
    const tabs = await browser.send('Target.getTargets');
    assert.ok(tabs.targetInfos.some((target) => target.url === base + 'inventory.html'));
    await evaluate(reopened.client, 'Test.fillLocks()');
    console.log('PASS normal side-panel entry and durable stale/interrupted/cross-draft fill locks');
    await reopened.client.send('Page.reload');
    await waitFor(reopened.client, 'globalThis.SalesStudioInventory?.items.length > 0');
    await evaluate(reopened.client, 'Test.destinations()');
    console.log('PASS per-item destination reset in the previous workspace');
    console.log('Synthetic workspace screenshots: ' + proofDirectory);
  } finally {
    if (browser) await browser.send('Browser.close').catch(() => {});
    clients.forEach((client) => client.close());
    browser?.close();
    await Promise.race([new Promise((resolve) => processHandle.once('exit', resolve)), pause(2000)]);
    processHandle.kill();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
