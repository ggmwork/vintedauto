// A fill is a success only when the page confirms title, description and photos.
const { assert, browser, draftId, draftRow, main, pageId, read, sourceId } = require('./extension-studio-harness.cjs');
const vm = require('node:vm');

const id = draftId(1);
const photos = draftRow(1).photos;
const listing = { revision: 1, title: 'Saved title', description: 'Saved description', photos };
const answer = (patch) => ({ status: 'failure', filledFields: [], skippedFields: [], failedFields: [], message: '',
  debug: { pageReason: null, debugLog: [], fieldDiagnostics: {} }, ...patch });
const good = {
  photos: () => answer({ status: 'success', filledFields: ['images'], message: 'Filled the supported Vinted listing page.' }),
  fields: () => answer({ status: 'success', filledFields: ['title', 'description'], skippedFields: ['price', 'category'], message: 'Filled the supported Vinted listing page.' }),
};
const reason = 'Open a supported Vinted create-listing page first.';

async function worker(page) {
  let receive;
  const env = browser({ drafts: [draftRow(1, { pageId: pageId(1), sourceId, saved: listing })], scripts: ['studio-store.js'], globals: { importScripts() {} } });
  const sent = [];
  let staged = 0;
  Object.assign(env.context.chrome, {
    runtime: { getURL: (file) => 'chrome-extension://test/' + file, onMessage: { addListener: (run) => { receive = run; } },
      onMessageExternal: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} } },
    tabs: { get: async (tabId) => ({ id: tabId, url: 'https://www.vinted.pt/items/new' }), onUpdated: { addListener() {} }, onRemoved: { addListener() {} },
      sendMessage: async (tabId, message) => {
        sent.push(message.type);
        if (message.type === 'vinted-auto:get-page-state') return { supported: true };
        if (message.type === 'vinted-auto:fill-page-fields') return (page.fields ?? good.fields)();
        staged = (message.reset ? 0 : staged) + 1;
        if (!message.commit) return page.staged ? page.staged() : { ok: true, stagedImageCount: staged };
        return (page.photos ?? good.photos)();
      } },
  });
  vm.runInContext(read('service-worker.js'), env.context);
  for (const photo of photos) await env.context.SalesStudioStore.write('photos', { id: photo.id, blob: new Blob(['jpeg'], { type: 'image/jpeg' }) });
  const response = await new Promise((resolve) => {
    receive({ type: 'sales-studio:fill', draftId: id, revision: 1, tabId: 7 }, { url: 'chrome-extension://test/sidepanel.html' }, resolve);
  });
  return { response, result: response.result, stored: env.row('drafts', id).lastFill, sent, context: env.context };
}

main({
  async 'a confirmed title, description and photos is a success'() {
    const { result, stored } = await worker({});
    assert.equal(result.status, 'success');
    assert.equal(result.message, 'Filled the supported Vinted listing page.');
    assert.equal(stored.status, 'success');
  },
  async 'a page that is not recognised stays a failure and keeps its message'() {
    const failure = () => answer({ message: reason });
    const { result, stored } = await worker({ photos: failure, fields: failure });
    assert.equal(result.status, 'failure');
    assert.ok(result.message.includes(reason), result.message);
    assert.equal(stored.status, 'failure');
  },
  async 'a page script that stops after the photos is not a success'() {
    const { result } = await worker({ fields: () => answer({ message: 'Vinted form adapter is not loaded.' }) });
    assert.equal(result.status, 'partial_success');
    assert.ok(result.message.includes('Vinted form adapter is not loaded.'), result.message);
    assert.ok(result.message.includes('title') && result.message.includes('description'), result.message);
  },
  async 'photos that fail after a good text fill are not a success'() {
    const { result } = await worker({ photos: () => answer({ message: reason }) });
    assert.equal(result.status, 'partial_success');
    assert.ok(result.message.includes(reason) && result.message.includes('photos'), result.message);
  },
  async 'no answer from the page is a failure'() {
    const nothing = await worker({ photos: () => undefined, fields: () => undefined });
    assert.equal(nothing.result.status, 'failure');
    assert.ok(/did not answer/.test(nothing.result.message), nothing.result.message);
    for (const page of [{ photos: () => undefined }, { fields: () => null }]) {
      const { result } = await worker(page);
      assert.equal(result.status, 'partial_success');
      assert.ok(/did not answer/.test(result.message), result.message);
    }
  },
  async 'an answer without a required field is not a success'() {
    const { result } = await worker({ fields: () => answer({ status: 'success', filledFields: ['title'], skippedFields: ['description'], message: 'Filled the supported Vinted listing page.' }) });
    assert.equal(result.status, 'partial_success');
    assert.ok(result.message.includes('description'), result.message);
  },
  async 'a failed field keeps its diagnostic'() {
    const { result } = await worker({ fields: () => answer({ status: 'partial_success', filledFields: ['title'], failedFields: ['description'], message: 'Filled some fields.',
      debug: { pageReason: null, debugLog: [], fieldDiagnostics: { description: { detail: 'No description control.', matchedBy: null } } } }) });
    assert.equal(result.status, 'partial_success');
    assert.ok(result.message.includes('No description control.'), result.message);
  },
  async 'a page that loses staged photos stops before anything is filled'() {
    for (const staged of [() => undefined, () => ({ ok: true, stagedImageCount: 0 })]) {
      const { response, stored, sent } = await worker({ staged });
      assert.equal(response.ok, false);
      assert.equal(stored.status, 'failure');
      assert.ok(!sent.includes('vinted-auto:fill-page-fields'));
    }
  },
  async 'the previous app keeps its results'() {
    const { context } = await worker({});
    const merge = (...parts) => JSON.parse(JSON.stringify(context.mergeFillResults(...parts)));
    const success = merge(good.fields(), good.photos());
    assert.equal(success.status, 'success');
    assert.equal(success.message, 'Filled the supported Vinted listing page.');
    assert.deepEqual(success.failedFields, []);
    const failed = merge(good.fields(), answer({ status: 'failure', failedFields: ['images'], message: 'Upload failed. Diagnostics: images: x',
      debug: { pageReason: 'x', debugLog: [], fieldDiagnostics: { images: { detail: 'x', matchedBy: null } } } }));
    assert.equal(failed.status, 'partial_success');
    assert.equal(failed.message, 'Filled some fields, but images still need manual work. Diagnostics: images: x');
  },
});
