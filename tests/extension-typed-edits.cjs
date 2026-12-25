// A product field reaches Notion only when the user typed it or ticked the box, and it is
// checked against the Notion value the user saw. Nothing typed is lost, also when the page closes.
const { assert, draftId, draftRow, main, openStudio, pageId, sourceId, tick } = require('./extension-studio-harness.cjs');

const page = pageId(1);
const item = { name: 'Blue coat', categoryId: 'clothes', quantity: 2, price: 10, notes: 'Keep' };
const draftView = 'draft:' + draftId(1);
const link = { destination: { mode: 'existing', pageId: page } };
const setPrice = (studio, number, id = page) => studio.notion.editElsewhere(id, { 'Preço Listado': { number } });
const plain = (value) => JSON.parse(JSON.stringify(value));

async function open(options = {}) { return openStudio({ items: [item], drafts: [draftRow(1)], ...options }); }
async function linkByMenu(studio, typed) {
  await studio.select(draftView);
  await studio.type(link);
  if (typed) await studio.type(typed);
}
async function linkFromProduct(studio) {
  await studio.api.openPrepared(studio.row('drafts', draftId(1)), page);
  await tick(2);
}
async function save(studio, expected = 'saved') {
  await studio.save('full');
  assert.equal(studio.state.saveState, expected, studio.state.saveMessage);
}
/** Reopens the extension from every moment of the save, and finishes the work the way a user would. */
async function closeAtEachStep(first, check) {
  assert.ok(first.moments.length > 5);
  for (const [index, moment] of first.moments.entries()) {
    const studio = await openStudio({ reopen: moment });
    const step = 'closed at step ' + (index + 1) + ' of ' + first.moments.length + ': ';
    try {
      let product = studio.state.products.find((entry) => entry.draftId === draftId(1));
      await studio.select(product.id);
      if (studio.row('operations', 'metadata:' + page)?.pending) {
        await studio.select(page);
        await studio.act('save:recover');
        await studio.select(product.id);
      }
      if (product.pending) {
        await studio.act('save:recover');
        // The write had not reached Notion yet, so the user discards the save and repeats it.
        if (studio.state.saveState === 'pending') await studio.act('save:discard');
        assert.ok(['saved', 'idle'].includes(studio.state.saveState), studio.state.saveMessage);
      }
      product = studio.product;
      if (!product.pageId) { await save(studio); product = studio.product; }
      await check(studio, product);
    } catch (error) { error.message = step + error.message; throw error; }
  }
}

main({
  async '1 closing the page during a first link never sends folder values'() {
    const first = await open();
    await linkByMenu(first);
    first.moments.length = 0;
    await save(first);
    await closeAtEachStep(first, async (studio) => {
      assert.equal(studio.state.draft.name, 'Blue coat');
      assert.equal(studio.unsaved, false, 'Folder values look like edits');
      await studio.type({ title: 'Later title' });
      await save(studio);
      assert.deepEqual(studio.notion.fields(page), item);
    });
  },
  async '1 closing the page during a first link keeps the typed price'() {
    const first = await open();
    await linkByMenu(first, { price: '21' });
    first.moments.length = 0;
    await save(first);
    await closeAtEachStep(first, async (studio) => {
      assert.equal(studio.state.draft.price, '21');
      await save(studio);
      assert.deepEqual(studio.notion.fields(page), { ...item, price: 21 });
      assert.equal(studio.unsaved, false);
    });
  },
  async '1 closing the page keeps edits typed on both the product and the new listing'() {
    const first = await open();
    await first.select(page);
    await first.type({ price: '33', notes: 'Typed note' });
    await linkByMenu(first, { price: '21' });
    first.moments.length = 0;
    await save(first);
    await closeAtEachStep(first, async (studio) => {
      assert.deepEqual([studio.state.draft.price, studio.state.draft.notes], ['21', 'Typed note']);
      await studio.type({ quantity: '5' });
      await save(studio);
      assert.deepEqual(studio.notion.fields(page), { ...item, price: 21, quantity: 5, notes: 'Typed note' });
      assert.equal(studio.unsaved, false);
    });
  },
  async '1 closing the page during a first link with the box sends the form once'() {
    const first = await open();
    await linkByMenu(first, { name: 'Red coat', categoryId: 'shoes', quantity: '3', price: '21', notes: 'New', updateFields: true });
    first.moments.length = 0;
    await save(first);
    const sent = { name: 'Red coat', categoryId: 'shoes', quantity: 3, price: 21, notes: 'New' };
    await closeAtEachStep(first, async (studio) => {
      assert.equal(studio.unsaved, false);
      assert.deepEqual(studio.notion.fields(page), sent);
      setPrice(studio, 50);
      await studio.type({ title: 'Later title' });
      await save(studio);
      assert.deepEqual(studio.notion.fields(page), { ...sent, price: 50 });
    });
  },
  async '1 closing the page while a new product is created keeps its price'() {
    const first = await openStudio({ items: [], drafts: [draftRow(1)] });
    await first.select(draftView);
    await first.type({ price: '21' });
    first.moments.length = 0;
    await save(first);
    await closeAtEachStep(first, async (studio, product) => {
      assert.equal(studio.state.draft.price, '21');
      if (studio.row('operations', 'metadata:' + product.pageId)?.pending) await studio.act('save:recover');
      await save(studio);
      assert.equal(studio.notion.creates, 1);
      assert.equal(studio.notion.fields(product.pageId).price, 21);
      assert.equal(studio.unsaved, false);
    });
  },
  async '2 a new product whose answer was lost keeps the typed price'() {
    for (const offline of [false, true]) {
      const studio = await openStudio({ items: [], drafts: [draftRow(1)] });
      await studio.select(draftView);
      await studio.type({ price: '21' });
      const { fetch } = studio.context;
      studio.context.fetch = async (target, options) => {
        const response = await fetch(target, options);
        if (options.method === 'POST' && String(target).endsWith('/pages')) throw new Error('lost');
        return response;
      };
      await save(studio, 'pending');
      studio.context.fetch = fetch;
      let queries = 0;
      // The check itself reads the product list once. The refresh after it can still fail.
      if (offline) studio.notion.before = (method, route) => route.endsWith('/query') && ++queries > 1 ? 503 : null;
      await studio.act('save:recover');
      studio.notion.before = null;
      const created = pageId(101);
      assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
      assert.equal(studio.state.selectedId, created);
      assert.equal(studio.notion.fields(created).price, null);
      assert.equal(studio.state.draft.price, '21');
      assert.equal(studio.unsaved, true);
      assert.ok(/not in Notion/.test(studio.state.saveMessage), studio.state.saveMessage);
      await save(studio);
      assert.equal(studio.notion.creates, 1);
      assert.equal(studio.notion.fields(created).price, 21);
    }
  },
  async '3 values copied from the product are not edits'() {
    const studio = await open();
    await linkFromProduct(studio);
    assert.equal(studio.state.draft.price, '10');
    setPrice(studio, 40);
    await studio.act('load:retry');
    await save(studio);
    assert.equal(studio.unsaved, false, studio.state.saveMessage);
    assert.equal(studio.state.draft.price, '40');
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 40 });
  },
  async '3 values copied into a working copy are not edits'() {
    const studio = await open();
    await linkFromProduct(studio);
    await studio.type({ title: 'Working title' });
    await studio.save('quick');
    setPrice(studio, 40);
    await studio.act('load:retry');
    await studio.type(link);
    await save(studio);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 40 });
  },
  async '4 a price typed on the product before linking is still checked'() {
    for (const connect of [linkByMenu, linkFromProduct]) {
      for (const refresh of [false, true]) {
        const studio = await open();
        await studio.select(page);
        await studio.type({ price: '33' });
        setPrice(studio, 40);
        if (refresh) await studio.act('load:retry');
        await connect(studio);
        await save(studio);
        assert.equal(studio.state.draft.price, '33');
        await save(studio, 'stale');
        assert.equal(studio.notion.fields(page).price, 40);
        assert.equal(studio.state.draft.price, '33');
        await studio.act('conflict:keep');
        await save(studio);
        assert.deepEqual(studio.notion.fields(page), { ...item, price: 33 });
      }
    }
  },
  async '4 a price typed while linking is still checked'() {
    for (const connect of [linkByMenu, linkFromProduct]) {
      for (const refresh of [false, true]) {
        const studio = await open();
        await connect(studio);
        await studio.type({ price: '33' });
        setPrice(studio, 40);
        if (refresh) await studio.act('load:retry');
        await save(studio);
        assert.equal(studio.state.draft.price, '33');
        await save(studio, 'stale');
        assert.equal(studio.notion.fields(page).price, 40);
      }
    }
  },
  async '4 a price typed after linking is still checked'() {
    const studio = await open();
    await linkByMenu(studio);
    await save(studio);
    await studio.type({ price: '33' });
    setPrice(studio, 40);
    await studio.act('load:retry');
    assert.equal(studio.state.draft.price, '33');
    await save(studio, 'stale');
    assert.equal(studio.notion.fields(page).price, 40);
  },
  async '4 choosing the same photos again keeps a typed price and what was seen'() {
    const studio = await open();
    await linkFromProduct(studio);
    await studio.type({ price: '33', title: 'Typed title' });
    setPrice(studio, 40);
    studio.notion.editElsewhere(page, { 'Qtd Stock': { number: 7 } });
    await studio.act('load:retry');
    await linkFromProduct(studio);
    assert.deepEqual([studio.state.draft.price, studio.state.draft.quantity, studio.state.draft.title], ['33', '7', 'Typed title']);
    await save(studio);
    await save(studio, 'stale');
    assert.deepEqual([studio.notion.fields(page).price, studio.notion.fields(page).quantity], [40, 7]);
  },
  async '4 keeping the edits after a conflict does not send old copied values'() {
    const studio = await open();
    await linkFromProduct(studio);
    await studio.type({ price: '33', updateFields: true });
    studio.notion.editElsewhere(page, { 'Preço Listado': { number: 40 }, 'Qtd Stock': { number: 7 } });
    await save(studio, 'stale');
    await studio.act('conflict:keep');
    assert.deepEqual([studio.state.draft.price, studio.state.draft.quantity], ['33', '7']);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 33, quantity: 7 });
  },
  async 'a value typed for one product is checked against the product finally chosen'() {
    const other = { ...item, name: 'Other', price: 99 };
    const studio = await open({ items: [item, other] });
    await linkByMenu(studio, { price: '33' });
    await studio.type({ destination: { mode: 'existing', pageId: pageId(2) } });
    await save(studio);
    await save(studio);
    assert.deepEqual([studio.notion.fields(page).price, studio.notion.fields(pageId(2)).price], [10, 33]);
  },
  async 'a working copy remembers the chosen product'() {
    const studio = await open();
    await linkByMenu(studio);
    await studio.save('quick');
    assert.deepEqual(plain(studio.state.draft.destination), link.destination);
    await save(studio);
    assert.equal(studio.notion.creates, 0);
  },
  async '4 the box does not skip the check'() {
    for (const refresh of [false, true]) {
      const studio = await open();
      await studio.select(page);
      await studio.type({ price: '33' });
      setPrice(studio, 40);
      if (refresh) await studio.act('load:retry');
      await linkFromProduct(studio);
      await studio.type({ updateFields: true, title: 'Title', description: 'Description' });
      await save(studio, 'stale');
      assert.equal(studio.notion.fields(page).price, 40);
    }
  },
  async 'untouched fields follow Notion while another field is being edited'() {
    const studio = await open({ drafts: [draftRow(1, { pageId: page, sourceId })] });
    await studio.select(page);
    await studio.type({ notes: 'Typed note' });
    setPrice(studio, 40);
    await studio.act('load:retry');
    assert.deepEqual([studio.state.draft.price, studio.state.draft.notes], ['40', 'Typed note']);
  },
  async 'a typed price in a saved working copy survives a later link'() {
    const studio = await open();
    await studio.select(draftView);
    await studio.type({ price: '21' });
    await studio.save('quick');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    await linkByMenu(studio);
    await save(studio);
    assert.equal(studio.notion.fields(page).price, 10);
    assert.equal(studio.state.draft.price, '21');
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 21 });
  },

  // Edits stored by the released version hold the whole form, and do not say what was typed.
  async 'an old edit on a product needs one tick, and is still checked'() {
    for (const mode of ['quick', 'full']) {
      const studio = await open({ drafts: [linkedRow()], operations: [oldEdit(page, { ...text(item), price: '33' })] });
      await studio.select(page);
      assert.equal(studio.state.draft.price, '33');
      await studio.save(mode);
      assert.deepEqual(studio.notion.fields(page), item);
      assert.deepEqual([studio.state.draft.price, studio.unsaved], ['33', true]);
      assert.ok(/not in Notion/.test(studio.state.saveMessage) && !/details saved/.test(studio.state.saveMessage), studio.state.saveMessage);
    }
    for (const elsewhere of [false, true]) {
      const studio = await open({ drafts: [linkedRow()], operations: [oldEdit(page, { ...text(item), price: '33' })] });
      if (elsewhere) setPrice(studio, 40);
      await studio.select(page);
      await studio.type({ updateFields: true });
      await save(studio, elsewhere ? 'stale' : 'saved');
      assert.deepEqual(studio.notion.fields(page), { ...item, price: elsewhere ? 40 : 33 });
      assert.equal(studio.state.draft.price, '33');
    }
  },
  async 'an old copy that is behind Notion is not sent without a tick'() {
    // The old "Keep my edits" stored the whole form next to the newest Notion values.
    const kept = () => oldEdit(page, { ...text(item), notes: 'Typed note' }, { expected: { ...item, price: 40 }, targetPageId: undefined });
    const now = { ...item, price: 40 };
    const studio = await open({ items: [now], drafts: [linkedRow()], operations: [kept()] });
    await studio.select(page);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), now);
    assert.deepEqual(Object.keys(plain(studio.state.draft.unsure)).sort(), ['notes', 'price']);
    assert.equal(studio.state.draft.notes, 'Typed note');
    // Typing the note again sends only the note.
    await studio.type({ notes: 'Typed note again' });
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...now, notes: 'Typed note again' });
    assert.equal(studio.state.draft.price, '10');
  },
  async 'a new product that Notion does not list yet leaves no unsaved edits'() {
    for (const lost of [false, true]) {
      const studio = await openStudio({ items: [], drafts: [draftRow(1)] });
      await studio.select(draftView);
      await studio.type(lost ? { notes: 'Note' } : { price: '21' });
      const show = hideFromList(studio, lost);
      await save(studio, lost ? 'pending' : 'saved');
      if (lost) { show.answer(); await studio.act('save:recover'); }
      assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
      assert.equal(studio.unsaved, false);
      assert.deepEqual(stored(studio), []);
      assert.equal(await panelDirty(studio), false);
      show();
      await studio.act('load:retry');
      assert.equal(studio.notion.fields(pageId(101)).price, lost ? null : 21);
      assert.equal(studio.unsaved, false);
    }
  },
  async 'a new product that Notion does not list yet keeps a price that was not sent'() {
    const studio = await openStudio({ items: [], drafts: [draftRow(1)] });
    await studio.select(draftView);
    await studio.type({ price: '21' });
    const show = hideFromList(studio, true);
    await save(studio, 'pending');
    show.answer();
    await studio.act('save:recover');
    assert.deepEqual([studio.state.draft.price, studio.unsaved], ['21', true]);
    assert.ok(/not in Notion/.test(studio.state.saveMessage), studio.state.saveMessage);
    assert.equal(await panelDirty(studio), true);
    const reopened = await openStudio({ reopen: studio.moments.at(-1) });
    await reopened.select(pageId(101));
    assert.deepEqual([reopened.state.draft.price, reopened.unsaved], ['21', true]);
    await save(reopened);
    assert.equal(reopened.notion.fields(pageId(101)).price, 21);
    show();
    await save(studio);
    assert.equal(studio.notion.fields(pageId(101)).price, 21);
  },
  async 'the side panel blocks only for edits that are really unsaved'() {
    const start = async () => { const studio = await open({ drafts: [linkedRow()] }); await studio.select(page); return studio; };
    const back = await start();
    await back.type({ price: '21' });
    assert.equal(await panelDirty(back), true, 'typed price');
    await back.type({ price: '10' });
    assert.equal(await panelDirty(back), false, 'old value typed back');
    await back.type({ title: 'Typed title' });
    assert.equal(await panelDirty(back), true, 'typed title');

    const same = await start();
    await same.type({ price: '40' });
    setPrice(same, 40);
    await same.act('load:retry');
    assert.equal(same.unsaved, false);
    assert.equal(await panelDirty(same), false, 'Notion has the typed value');

    for (const title of [null, 'Typed title']) {
      const check = await start();
      await check.type({ price: '21' });
      if (title) await check.type({ title });
      const { fetch } = check.context;
      check.context.fetch = async (target, options) => { const answer = await fetch(target, options); if (options.method === 'PATCH') throw new Error('lost'); return answer; };
      await check.save('quick');
      assert.equal(check.state.saveState, 'pending', check.state.saveMessage);
      check.context.fetch = fetch;
      await check.act('save:recover');
      assert.equal(check.notion.fields(page).price, 21);
      assert.equal(await panelDirty(check), Boolean(title), 'after Check product save');
    }
    // An edit from an old version is visible as unsaved, so it blocks too.
    assert.equal(await panelDirty(await open({ drafts: [linkedRow()], operations: [oldEdit(page, { ...text(item), price: '33' })] })), true);
    // A finished first link with a typed price that is not in Notion yet.
    const first = await open();
    await linkByMenu(first, { price: '21' });
    await save(first);
    assert.equal(await panelDirty(first), true, 'typed price after a first link');
    await save(first);
    assert.equal(await panelDirty(first), false);
  },
  async 'a refresh does not remove an edit typed in another page at that moment'() {
    const studio = await open({ drafts: [linkedRow()] });
    await studio.select(page);
    await studio.type({ price: '40' });
    setPrice(studio, 40);
    const { read } = studio.context.SalesStudioStore;
    const newer = structuredClone(studio.row('operations', 'ui-edit:' + page));
    newer.form.price = '55';
    let written = false;
    studio.context.SalesStudioStore = { ...studio.context.SalesStudioStore, async read(name, id) {
      const result = await read(name, id);
      if (name === 'operations' && !id && !written) { written = true; await studio.context.SalesStudioStore.write('operations', newer); }
      return result;
    } };
    await studio.act('load:retry');
    assert.ok(written);
    assert.equal(studio.row('operations', 'ui-edit:' + page).form?.price, '55');
  },
  async 'typing the old value back after a conflict never says saved while Notion differs'() {
    for (const mode of ['quick', 'full']) {
      const studio = await open({ drafts: [linkedRow()] });
      await studio.select(page);
      await studio.type({ price: '21' });
      setPrice(studio, 40);
      await studio.save(mode);
      assert.equal(studio.state.saveState, 'stale');
      await studio.type({ price: '10' });
      await studio.save(mode);
      assert.equal(studio.state.saveState, 'stale', studio.state.saveMessage);
      assert.deepEqual([studio.state.draft.price, studio.notion.fields(page).price], ['10', 40]);
      await studio.act('conflict:keep');
      await studio.save(mode);
      assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
      assert.equal(studio.notion.fields(page).price, 10);
    }
  },
  async 'typing the old value back without a conflict writes nothing'() {
    // Notion can hold a quantity of 0, which cannot be typed as a new value.
    const studio = await open({ items: [{ ...item, quantity: 0 }], drafts: [linkedRow()] });
    await studio.select(page);
    await studio.type({ quantity: '1', price: '21' });
    await studio.type({ quantity: '0', price: '10' });
    await studio.save('quick');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.ok(!studio.notion.calls.some((call) => call.startsWith('PATCH pages/')));
  },
  async 'a page keeps its edits when another page made the item a product'() {
    // The other page can type before or after the save, and the save can change the text or not.
    for (const late of [false, true]) for (const newTitle of [null, 'Title from A']) for (const invalid of [false, true]) {
      const a = await openStudio({ items: [], drafts: [draftRow(1)] });
      const b = await openStudio({ beside: a });
      const typed = { price: '21', title: 'Title from B', notes: 'Note from B' };
      await b.select(draftView);
      await b.type(late ? { price: '20' } : typed);
      await a.select(draftView);
      if (newTitle) await a.type({ title: newTitle });
      await save(a);
      if (late) await b.type(typed);
      if (invalid) { await b.type({ quantity: 'x' }); await b.save('full'); assert.equal(b.state.saveState, 'failed'); }
      else await save(b, 'stale');
      const created = pageId(101);
      const visible = () => [b.state.selectedId, b.state.draft.price, b.state.draft.title, b.state.draft.notes];
      assert.deepEqual(visible(), [created, ...['21', 'Title from B', 'Note from B']]);
      assert.equal(b.unsaved, true);
      assert.deepEqual([a.notion.fields(created).price, a.notion.fields(created).notes, a.notion.creates], [null, '', 1]);
      if (invalid) await b.type({ quantity: '' });
      // The edits also survive a refresh and a closed page.
      await b.act('load:retry');
      assert.deepEqual(visible(), [created, ...['21', 'Title from B', 'Note from B']]);
      if (newTitle) await save(b, 'stale');
      await b.act('conflict:keep');
      a.moments.length = 0;
      await save(b);
      // An absorbed older record must not come back when the page closes during this save.
      for (const [index, moment] of a.moments.entries()) {
        const reopened = await openStudio({ reopen: moment });
        await reopened.select(created);
        const shown = reopened.state.draft;
        assert.deepEqual([shown.quantity, shown.price, shown.title, shown.notes], ['', '21', 'Title from B', 'Note from B'], 'closed at step ' + (index + 1));
      }
      assert.deepEqual([a.notion.fields(created).price, a.notion.fields(created).notes, a.notion.creates], [21, 'Note from B', 1]);
      assert.equal(a.row('drafts', draftId(1)).title, 'Title from B');
      assert.equal(b.unsaved, false);
    }
  },
  async 'notes typed back to the old text keep their formatting in Notion'() {
    for (const mode of ['quick', 'full']) for (const lost of [false, true]) {
      const studio = await open({ drafts: [linkedRow()] });
      const formatted = [{ type: 'text', text: { content: 'Ke' }, plain_text: 'Ke', annotations: { bold: true } }, { type: 'text', text: { content: 'ep', link: { url: 'https://example.com' } }, plain_text: 'ep' }];
      studio.notion.editElsewhere(page, { Notas: { rich_text: formatted } });
      await studio.act('load:retry');
      await studio.select(page);
      await studio.type({ notes: 'Keep this' });
      await studio.type({ notes: 'Keep', price: '21' });
      const { fetch } = studio.context;
      const written = [];
      studio.context.fetch = async (target, options = {}) => {
        const change = options.method === 'PATCH' && String(target).includes('/pages/');
        if (change) written.push(...Object.keys(JSON.parse(options.body).properties));
        if (change && lost) throw new Error('lost');
        return fetch(target, options);
      };
      await studio.save(mode);
      if (lost) {
        // The write never arrived, so the check sends the stored save again.
        assert.equal(studio.state.saveState, 'pending', studio.state.saveMessage);
        studio.context.fetch = fetch;
        await studio.act('save:recover');
      } else assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
      assert.deepEqual(written, ['Preço Listado']);
      assert.deepEqual(studio.notion.page(page).properties.Notas.rich_text, formatted);
      assert.equal(studio.notion.fields(page).price, 21);
      assert.equal(studio.unsaved, false);
    }
    // A field that was typed back is still checked when only another field differs.
    const studio = await open({ drafts: [linkedRow()] });
    await studio.select(page);
    await studio.type({ notes: 'Other', price: '21' });
    await studio.type({ notes: 'Keep' });
    studio.notion.editElsewhere(page, { Notas: { rich_text: [{ plain_text: 'Changed elsewhere' }] } });
    await save(studio, 'stale');
    assert.deepEqual([studio.notion.fields(page).price, studio.notion.fields(page).notes], [10, 'Changed elsewhere']);
  },
  async 'a save keeps the other fields of a product that Notion does not list yet'() {
    for (const mode of ['quick', 'full']) {
      const row = { ...linkedRow(), product: 'Blue coat', categoryId: 'clothes', quantity: 2, price: 10, notes: 'Keep' };
      const studio = await open({ drafts: [row], keepLoading: true });
      const show = hideFromList(studio, false);
      await studio.until(() => studio.state.loadState === 'ready' && !studio.state.savingId);
      await studio.select(page);
      await studio.type({ price: '21' });
      const visible = () => ['name', 'categoryId', 'quantity', 'price', 'notes'].map((key) => studio.state.draft[key]);
      for (const price of ['21', '22']) {
        await studio.type({ price });
        await studio.save(mode);
        assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
        assert.deepEqual(visible(), ['Blue coat', 'clothes', '2', price, 'Keep']);
        assert.deepEqual(studio.notion.fields(page), { ...item, price: Number(price) });
      }
      show();
      await studio.act('load:retry');
      assert.deepEqual(visible(), ['Blue coat', 'clothes', '2', '22', 'Keep']);
    }
  },
  async 'a price that Notion did not get is not lost while the list is behind'() {
    const created = pageId(101);
    const isPrice = (options) => options.method === 'PATCH' && options.body?.includes('Preço Listado');
    async function unsent() {
      const studio = await openStudio({ items: [], drafts: [draftRow(1)] });
      const show = hideFromList(studio, false);
      await studio.select(draftView);
      await studio.type({ price: '21' });
      const { fetch } = studio.context;
      studio.context.fetch = (target, options = {}) => isPrice(options) ? Promise.resolve(new Response('', { status: 400 })) : fetch(target, options);
      studio.moments.length = 0;
      await studio.save('full');
      studio.context.fetch = fetch;
      assert.equal(studio.state.saveState, 'failed', studio.state.saveMessage);
      assert.equal(studio.notion.fields(created).price, null);
      return { studio, show };
    }
    async function finish(studio, show) {
      await save(studio);
      assert.equal(studio.notion.fields(created).price, 21);
      show();
      await studio.act('load:retry');
      assert.deepEqual([studio.state.draft.price, studio.unsaved, studio.notion.creates], ['21', false, 1]);
    }
    const refused = await unsent();
    await refused.studio.act('load:retry');
    assert.equal(refused.studio.state.selectedId, created);
    await finish(refused.studio, refused.show);
    // The page closes at any moment after the product exists, and opens while the list is behind.
    let closed = 0;
    for (const moment of (await unsent()).studio.moments) {
      if (!moment.creates || moment.stored.drafts[0].pending || moment.stored.operations.some((row) => row.pending)) continue;
      closed++;
      const studio = await openStudio({ reopen: moment, keepLoading: true });
      const show = hideFromList(studio, false);
      await studio.until(() => studio.state.loadState === 'ready' && !studio.state.savingId);
      await studio.select(created);
      await finish(studio, show);
    }
    assert.ok(closed > 0);
    // Without another save, the price is visible as unsaved when the list is up to date.
    const later = await unsent();
    await later.studio.act('load:retry');
    later.show();
    await later.studio.act('load:retry');
    assert.deepEqual([later.studio.state.draft.price, later.studio.unsaved], ['21', true]);
  },
  async 'a page keeps its typed value when another page saves the same product'() {
    const other = { ...item, name: 'Other' };
    for (const way of ['refresh', 'other product']) for (const titleInB of [false, true]) {
      const b = await open({ items: [item, other], drafts: [linkedRow()] });
      const a = await openStudio({ beside: b });
      await b.select(page);
      await b.type({ price: '21', ...(titleInB ? { title: 'Title from B' } : {}) });
      await a.select(page);
      await a.type({ title: 'Title from A' });
      await save(a);
      if (way === 'refresh') await b.act('load:retry');
      else {
        await b.select(pageId(2));
        await b.type({ notes: 'Other note' });
        await b.save('quick');
        assert.equal(b.state.saveState, 'saved', b.state.saveMessage);
        await b.select(page);
      }
      const title = titleInB ? 'Title from B' : 'Title from A';
      assert.deepEqual([b.state.draft.price, b.state.draft.title, b.unsaved], ['21', title, true]);
      assert.equal(b.notion.fields(page).price, 10);
      // The other page changed the listing, so the normal check asks before it sends anything.
      await save(b, 'stale');
      assert.equal(b.notion.fields(page).price, 10);
      await b.act('conflict:keep');
      await save(b);
      assert.equal(b.notion.fields(page).price, 21);
      assert.equal(b.row('drafts', draftId(1)).title, title);
      assert.equal(b.unsaved, false);
    }
    // A product without photos, and the check against Notion.
    const b = await openStudio({ items: [item] });
    const a = await openStudio({ beside: b });
    await b.select(page);
    await b.type({ price: '21' });
    await a.select(page);
    await a.type({ price: '40' });
    await a.save('quick');
    await b.act('load:retry');
    assert.deepEqual([b.state.draft.price, b.unsaved], ['21', true]);
    await b.save('quick');
    assert.equal(b.state.saveState, 'stale');
    assert.equal(b.notion.fields(page).price, 40);
  },
  async 'a page keeps its edits of a working item that another page saved'() {
    const b = await openStudio({ items: [], drafts: [draftRow(1)] });
    const a = await openStudio({ beside: b });
    await b.select(draftView);
    await b.type({ price: '21' });
    await a.select(draftView);
    await a.type({ name: 'Name from A' });
    await a.save('quick');
    // A second save with nothing new clears the stored form of the item.
    await a.act('revert');
    await b.act('load:retry');
    assert.deepEqual([b.state.draft.price, b.state.draft.name, b.unsaved], ['21', 'Name from A', true]);
  },
  async 'a page does not bring back edits that were discarded or saved elsewhere'() {
    for (const how of ['discard', 'save']) for (const typeMore of [false, true]) {
      const b = await open({ drafts: [linkedRow()] });
      await b.select(page);
      await b.type({ price: '21', title: 'Title from B' });
      // The second page opens later, so it shows these edits.
      const a = await openStudio({ beside: b });
      await a.select(page);
      assert.deepEqual([a.state.draft.price, a.state.draft.title], ['21', 'Title from B']);
      if (typeMore) await a.type({ notes: 'Note from A' });
      if (how === 'discard') await a.act('revert');
      else await save(a);
      if (how === 'save') setPrice(b, 50);
      await b.act('load:retry');
      assert.deepEqual([b.state.draft.price, b.state.draft.title, b.unsaved], how === 'discard' ? ['10', 'Saved title', false] : ['50', 'Title from B', false]);
      assert.deepEqual(stored(b), []);
    }
    // Discarding in the page itself.
    const studio = await open({ drafts: [linkedRow()] });
    await studio.select(page);
    await studio.type({ price: '21' });
    await studio.act('revert');
    await studio.act('load:retry');
    assert.deepEqual([studio.state.draft.price, studio.unsaved], ['10', false]);
  },
  async 'values copied from one product do not follow to another choice'() {
    const other = { name: 'Other', categoryId: 'shoes', quantity: 9, price: 99, notes: 'Other notes' };
    for (const quick of [false, true]) for (const typedOnA of [false, true]) {
      const studio = await open({ items: [item, other] });
      if (typedOnA) { await studio.select(page); await studio.type({ price: '33' }); }
      await linkFromProduct(studio);
      await studio.type({ notes: 'Typed here' });
      if (quick) await studio.save('quick');
      await studio.type({ destination: { mode: 'existing', pageId: pageId(2) } });
      assert.deepEqual(['name', 'categoryId', 'quantity', 'price', 'notes'].map((key) => studio.state.draft[key]), ['Other', 'shoes', '9', '99', 'Typed here']);
      await save(studio);
      assert.deepEqual(Object.keys(plain(studio.state.draft.unsure ?? {})), []);
      await studio.type({ updateFields: true });
      await save(studio);
      assert.deepEqual(studio.notion.fields(pageId(2)), { ...other, notes: 'Typed here' });
      assert.deepEqual(studio.notion.fields(page), item);
      await studio.select(page);
      assert.equal(studio.state.draft.price, typedOnA ? '33' : '10');
    }
    // Back to a new item: the working item's own values return.
    const studio = await open({ items: [item, other] });
    await linkFromProduct(studio);
    await studio.type({ price: '21' });
    await studio.type({ destination: { mode: 'new' } });
    assert.deepEqual([studio.state.draft.name, studio.state.draft.quantity, studio.state.draft.price], ['Folder name', '', '21']);
  },
  async 'an old first link sends nothing by itself and keeps the typed price'() {
    const studio = await open({ operations: [oldEdit(draftView, { price: '21' })] });
    await studio.select(draftView);
    assert.deepEqual([studio.state.draft.name, studio.state.draft.price], ['Folder name', '21']);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), item);
    assert.deepEqual([studio.state.draft.name, studio.state.draft.price], ['Blue coat', '21']);
    assert.equal(studio.unsaved, true);
  },
  async 'an old first link that was cut off asks before it sends anything'() {
    const cut = { title: 'Saved title', description: 'Saved description' };
    const row = draftRow(1, { pageId: page, sourceId, price: 21, revision: 2 });
    row.saved = { revision: 2, ...cut, photos: row.photos };
    const studio = await open({ drafts: [row], operations: [oldEdit(draftView, { price: '21' }, { baseRevision: 2 })] });
    await studio.select(page);
    assert.deepEqual([studio.state.draft.name, studio.state.draft.price], ['Blue coat', '21']);
    assert.equal(studio.unsaved, true);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), item, 'An uncertain value was sent without asking');
    assert.equal(studio.state.draft.price, '21');
    assert.ok(/not in Notion/.test(studio.state.saveMessage), studio.state.saveMessage);
    assert.deepEqual(Object.keys(plain(studio.state.draft.unsure)), ['price']);
    await studio.type({ updateFields: true });
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 21 });
    assert.equal(studio.unsaved, false);
    assert.equal(studio.state.draft.updateFields, false);
  },
  async 'an old cleared field that may be deliberate stays visible and is not sent'() {
    // The form started from the product, so the empty quantity could be typed.
    const studio = await open({ operations: [oldEdit(draftView, { ...text(item), quantity: '' })] });
    await studio.select(draftView);
    await save(studio);
    assert.equal(studio.state.draft.quantity, '');
    assert.equal(studio.unsaved, true);
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), item);
    // Typing in the field makes the choice clear.
    await studio.type({ quantity: '' });
    await save(studio);
    assert.deepEqual(studio.notion.fields(page), { ...item, quantity: null });
  },
});

function linkedRow() { return draftRow(1, { pageId: page, sourceId }); }
/** Stored edits that still hold a form. */
function stored(studio) { return studio.rows('operations').filter((row) => row.id.startsWith('ui-edit:') && row.form).map((row) => row.id); }
async function panelDirty(studio) {
  const panel = await openStudio({ beside: studio, mode: 'panel' });
  return Boolean(panel.state.products.find((product) => product.draftId === draftId(1)).uiDirty);
}
/** Notion's list can be behind: it leaves out the new page until the returned function runs. */
function hideFromList(studio, loseAnswer) {
  const { fetch } = studio.context;
  let hidden = true;
  let recovering = false;
  studio.context.fetch = async (target, options = {}) => {
    const answer = await fetch(target, options);
    if (loseAnswer && options.method === 'POST' && String(target).endsWith('/pages')) throw new Error('lost');
    // The check of an uncertain save finds the page. The refresh right after it does not.
    if (hidden && String(target).includes('/query?')) { if (recovering) recovering = false; else return Response.json({ results: [], has_more: false }); }
    return answer;
  };
  return Object.assign(() => { hidden = false; }, { answer() { loseAnswer = false; recovering = true; } });
}
function text({ name, categoryId, quantity, price, notes }) { return { name, categoryId, quantity: String(quantity), price: String(price), notes }; }
function oldEdit(productId, fields, record = {}) {
  const row = draftRow(1);
  return { id: 'ui-edit:' + productId, targetPageId: page, baseRevision: 1, expected: { ...item, version: undefined }, ...record,
    form: { productId, name: 'Folder name', categoryId: '', quantity: '', price: '', notes: '', title: row.title, description: row.description,
      photos: row.photos, ...link, acknowledged: false, updateFields: false, ...fields } };
}
