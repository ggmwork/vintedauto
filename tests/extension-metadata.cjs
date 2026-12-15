const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../extension/studio-notion.js'), 'utf8');
const sourceId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const pageId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

function fixture(confirmationFailure, writeStatus) {
  const operations = new Map();
  const page = { object: 'page', id: pageId, parent: { data_source_id: sourceId }, last_edited_time: 'before',
    properties: { Produto: { title: [{ text: { content: 'Original' } }] }, Estado: { select: { name: 'Preparar' } }, 'Preço Listado': { number: 8 } } };
  const schema = { Produto: { type: 'title' }, 'Preço Listado': { type: 'number' } };
  let patches = 0;
  let fail = confirmationFailure;
  const locks = new Map();
  const context = vm.createContext({
    URLSearchParams, AbortSignal,
    setTimeout: (resolve) => { resolve(); },
    navigator: { locks: { request(name, task) { const job = (locks.get(name) ?? Promise.resolve()).catch(() => {}).then(task); locks.set(name, job); return job; } } },
    chrome: { storage: { local: {
      setAccessLevel: async () => {},
      get: async () => ({ studioConfig: { sourceId }, studioNotionToken: 'synthetic-test-token' }),
    } } },
    SalesStudioStore: {
      read: async (table, id) => table === 'drafts' ? [] : operations.get(id),
      write: async (table, record) => { operations.set(record.id, structuredClone(record)); return record; },
    },
    fetch: async (target, options) => {
      const route = new URL(target).pathname;
      if (route === '/v1/data_sources/' + sourceId) return Response.json({ object: 'data_source', id: sourceId, properties: schema });
      assert.equal(route, '/v1/pages/' + pageId);
      if (options.method === 'PATCH') {
        patches++;
        if (writeStatus) return new Response('', { status: writeStatus });
        Object.assign(page.properties, JSON.parse(options.body).properties);
        page.last_edited_time = 'after';
      } else if (patches && fail) {
        if (fail === 'network') throw new Error('Synthetic offline response');
        if (fail === 'invalid') return new Response('{', { status: 200 });
        if (fail === 'mismatch') return Response.json({ ...page, properties: { ...page.properties, 'Preço Listado': { number: 99 } } });
        return new Response('', { status: fail, headers: fail === 429 ? { 'retry-after': '0' } : {} });
      }
      return Response.json(page);
    },
  });
  vm.runInContext(source, context);
  return { api: context.SalesStudioNotion, operations, page, patches: () => patches, repair: () => { fail = null; } };
}

(async () => {
  for (const failure of [403, 404, 429, 503, 'network', 'invalid', 'mismatch']) {
    const f = fixture(failure);
    await assert.rejects(f.api.updateMetadata(pageId, { price: 8, version: 'before' }, { price: 12 }));
    assert.equal(f.page.properties['Preço Listado'].number, 12, 'Write did not commit in fixture');
    assert.equal(f.operations.get('metadata:' + pageId).pending, true, 'Confirmation failure cleared durable recovery');
    await assert.rejects(f.api.updateMetadata(pageId, { price: 12 }, { price: 13 }), /awaits confirmation/);
    f.repair();
    await f.api.recoverMetadata(pageId);
    assert.equal(f.patches(), 1, 'Recovery repeated a committed write');
    assert.equal(f.operations.get('metadata:' + pageId).pending, false);
    assert.equal(f.page.properties.Estado.select.name, 'Preparar');
  }
  for (const status of [400, 401, 403, 404, 429]) {
    const f = fixture(null, status);
    await assert.rejects(f.api.updateMetadata(pageId, { price: 8 }, { price: 12 }));
    assert.equal(f.operations.get('metadata:' + pageId).pending, false, 'Definite write rejection retained a pending save');
    assert.equal(f.page.properties['Preço Listado'].number, 8);
  }
  console.log('PASS committed metadata survives 403/404/429/503/network/invalid/mismatch confirmation failures, recovery never repeats it, definite rejected writes clear pending');
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
