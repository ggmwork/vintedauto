const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../extension/studio-notion.js'), 'utf8');
const sourceId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

async function race(action) {
  const local = { studioConfig: { sourceId } };
  const session = { studioNotionToken: 'synthetic-old' };
  let release, entered;
  const gate = new Promise((resolve) => { release = resolve; });
  const started = new Promise((resolve) => { entered = resolve; });
  const pick = (object, keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, object[key]]));
  const storage = (values) => ({ setAccessLevel: async () => {}, get: async (keys) => pick(values, keys), set: async (patch) => Object.assign(values, patch), remove: async (key) => { delete values[key]; } });
  const chrome = { storage: { local: storage(local), session: storage(session) } };
  chrome.storage.session.get = async (keys) => { const snapshot = pick(session, keys); entered(); await gate; return snapshot; };
  const locks = new Map();
  const navigator = { locks: { request(name, task) { const job = (locks.get(name) ?? Promise.resolve()).catch(() => {}).then(task); locks.set(name, job); return job; } } };
  const pages = [1, 2].map(() => {
    const context = vm.createContext({ chrome, navigator });
    vm.runInContext(source, context);
    return context.SalesStudioNotion;
  });
  const migrating = pages[0].connection();
  await started;
  const mutation = action === 'forget' ? pages[1].forgetToken() : pages[1].saveConnection(sourceId, 'synthetic-new');
  release();
  await Promise.all([migrating, mutation]);
  assert.equal(Boolean(session.studioNotionToken), false);
  assert.equal(local.studioNotionToken, action === 'forget' ? undefined : 'synthetic-new');
  if (action === 'save') {
    await pages[0].saveConnection(sourceId, '');
    assert.equal(local.studioNotionToken, 'synthetic-new');
  }
}
(async () => {
  await race('forget'); await race('save');
  console.log('PASS coordinated migration, Forget and replacement across extension contexts, blank preserves token');
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
