// The side panel page loads every global its buttons use, in a working order.
const { assert, browser, draftId, draftRow, main, pageId, read, sourceId } = require('./extension-studio-harness.cjs');

const scripts = [...read('sidepanel.html').matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
const pending = { id: 'operation', sourceId, pageId: pageId(1), stage: 'append', updateFields: false, snapshot: {} };

main({
  async 'the panel page can discard a pending save'() {
    const env = browser({ items: [{ name: 'Blue coat' }], drafts: [draftRow(1, { pageId: pageId(1), sourceId, pending })], scripts });
    assert.ok(env.context.SalesStudioNotion, 'sidepanel.html does not load the Notion client');
    await env.context.SalesStudioNotion.discardPending(draftId(1));
    const row = env.row('drafts', draftId(1));
    assert.equal(row.pending, null);
    assert.equal(row.title, 'Saved title');
    assert.deepEqual(env.notion.calls, [], 'Discarding must not contact Notion');
  },
  async 'opening the panel page does not contact Notion'() {
    const env = browser({ scripts });
    assert.deepEqual(env.notion.calls, []);
  },
});
