// "Save listing to Notion": product fields the user changed are saved or kept, never dropped.
const { assert, draftId, draftRow, main, openStudio, pageId, sourceId, tick } = require('./extension-studio-harness.cjs');

const page = pageId(1);
const item = { name: 'Blue coat', categoryId: 'clothes', quantity: 1, price: 0, notes: 'Keep' };
const linked = (patch = {}) => draftRow(1, { product: 'Blue coat', pageId: page, sourceId, ...patch });
const linkedStudio = (patch) => openStudio({ items: [item], drafts: [linked(patch)] });
const draftView = 'draft:' + draftId(1);
const link = { destination: { mode: 'existing', pageId: page } };
const pagePatches = (studio, id = page) => studio.notion.calls.filter((call) => call === 'PATCH pages/' + id).length;

async function firstLink(typed = {}, options = {}) {
  const studio = await openStudio({ items: [item], drafts: [draftRow(1)], ...options });
  await studio.select(draftView);
  await studio.type(link);
  if (Object.keys(typed).length) await studio.type(typed);
  return studio;
}

main({
  async 'a linked product saves its changed fields with the listing'() {
    const studio = await linkedStudio();
    await studio.select(page);
    await studio.type({ name: 'Red coat', categoryId: 'shoes', quantity: '3', price: '21', notes: 'New', title: 'New title' });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.deepEqual(studio.notion.fields(page), { name: 'Red coat', categoryId: 'shoes', quantity: 3, price: 21, notes: 'New' });
    assert.equal(studio.state.draft.price, '21');
    assert.equal(studio.row('drafts', draftId(1)).saved.title, 'New title');
    assert.equal(studio.unsaved, false);
    assert.equal(studio.row('operations', 'ui-edit:' + page).form, null);
  },
  async 'a listing-only save does not write product fields'() {
    const studio = await linkedStudio();
    await studio.select(page);
    await studio.type({ title: 'Only the text' });
    studio.notion.editElsewhere(page, { 'Preço Listado': { number: 44 } });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(pagePatches(studio), 0);
    assert.equal(studio.notion.fields(page).price, 44);
  },
  async 'a product changed in Notion stops the save and keeps the edits'() {
    const studio = await linkedStudio();
    await studio.select(page);
    await studio.type({ price: '21', title: 'New title' });
    studio.notion.editElsewhere(page, { 'Preço Listado': { number: 30 } });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'stale');
    assert.equal(studio.notion.fields(page).price, 30);
    assert.equal(studio.row('drafts', draftId(1)).saved, null, 'The listing was saved despite the conflict');
    assert.deepEqual([studio.state.draft.price, studio.state.draft.title], ['21', 'New title']);
    await studio.act('conflict:keep');
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).price, 21);
  },
  async 'a refused listing after saved fields can be edited and saved again'() {
    const studio = await linkedStudio();
    await studio.select(page);
    await studio.type({ price: '21' });
    studio.notion.before = (method, route) => method === 'PATCH' && route.endsWith('/children') ? 400 : null;
    await studio.save('full');
    assert.equal(studio.state.saveState, 'failed');
    assert.equal(studio.state.draft.price, '21');
    assert.equal(studio.notion.fields(page).price, 21);
    studio.notion.before = null;
    await studio.type({ price: '22' });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).price, 22);
  },
  async 'a first link without the box keeps the product and the typed edits'() {
    const studio = await firstLink({ price: '21', quantity: '4' });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.deepEqual(studio.notion.fields(page), item, 'The product was changed without the explicit choice');
    assert.equal(pagePatches(studio), 0);
    assert.equal(studio.state.selectedId, page);
    assert.deepEqual([studio.state.draft.price, studio.state.draft.quantity], ['21', '4']);
    assert.equal(studio.state.draft.name, 'Blue coat', 'The folder name was kept as if it had been typed');
    assert.equal(studio.unsaved, true);
    assert.ok(/not in Notion/.test(studio.state.saveMessage), studio.state.saveMessage);
    assert.equal(studio.row('operations', 'ui-edit:' + page).form.price, '21');
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.deepEqual(studio.notion.fields(page), { ...item, price: 21, quantity: 4 });
    assert.equal(studio.unsaved, false);
  },
  async 'a first link with nothing typed leaves no unsaved edits'() {
    const studio = await firstLink();
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.deepEqual(studio.notion.fields(page), item);
    assert.equal(studio.unsaved, false);
    assert.equal(studio.state.draft.name, 'Blue coat');
  },
  async 'a field cleared by hand is kept as an unsaved edit'() {
    const studio = await openStudio({ items: [item], drafts: [draftRow(1)] });
    await studio.api.openPrepared(studio.row('drafts', draftId(1)), page);
    await tick(2);
    assert.equal(studio.state.draft.quantity, '1');
    await studio.type({ quantity: '' });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).quantity, 1);
    assert.equal(studio.state.draft.quantity, '');
    assert.equal(studio.unsaved, true);
  },
  async 'a first link with the box saves the fields'() {
    const studio = await firstLink({ name: 'Red coat', categoryId: 'shoes', quantity: '2', price: '21', notes: 'New', updateFields: true });
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.deepEqual(studio.notion.fields(page), { name: 'Red coat', categoryId: 'shoes', quantity: 2, price: 21, notes: 'New' });
    assert.equal(studio.unsaved, false);
  },
  async 'edits already typed on the product survive a first link'() {
    const studio = await openStudio({ items: [item], drafts: [draftRow(1)] });
    await studio.select(page);
    await studio.type({ price: '33' });
    await studio.select(draftView);
    await studio.type(link);
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).price, 0);
    assert.equal(studio.state.draft.price, '33');
    assert.equal(studio.unsaved, true);
  },
  async 'a recovered first link keeps the typed edits'() {
    const studio = await firstLink({ price: '21' });
    let lost = true;
    studio.notion.before = (method, route) => {
      if (lost && method === 'PATCH' && route.endsWith('/children')) { lost = false; return 500; }
      return null;
    };
    await studio.save('full');
    assert.equal(studio.state.saveState, 'pending');
    studio.notion.before = null;
    // The write reached Notion although its answer was lost.
    const row = studio.row('drafts', draftId(1));
    await studio.notion.fetch('https://api.notion.com/v1/blocks/' + page + '/children', { method: 'PATCH', body: JSON.stringify({ children: managed(row) }) });
    await studio.act('save:recover');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.state.selectedId, page);
    assert.equal(studio.notion.fields(page).price, 0);
    assert.equal(studio.state.draft.price, '21');
    assert.equal(studio.unsaved, true);
  },
  async 'discarding a pending first link keeps the edits and the chosen product'() {
    const studio = await firstLink({ price: '21' });
    studio.notion.before = (method, route) => method === 'PATCH' && route.endsWith('/children') ? 500 : null;
    await studio.save('full');
    assert.equal(studio.state.saveState, 'pending');
    studio.notion.before = null;
    await studio.act('save:discard');
    assert.equal(studio.state.saveState, 'idle', studio.state.saveMessage);
    assert.equal(studio.state.draft.price, '21');
    assert.deepEqual({ ...studio.state.draft.destination }, link.destination, 'A retry would create a second product');
    await studio.save('full');
    assert.equal(studio.notion.creates, 0);
    assert.equal(studio.state.selectedId, page);
  },
  async 'a new product whose price was refused keeps the typed price'() {
    const studio = await openStudio({ items: [], drafts: [draftRow(1)] });
    await studio.select(draftView);
    await studio.type({ price: '21' });
    studio.notion.before = (method, route) => method === 'PATCH' && route.startsWith('pages/') ? 400 : null;
    await studio.save('full');
    assert.equal(studio.notion.creates, 1);
    assert.equal(studio.state.saveState, 'failed');
    const created = pageId(101);
    assert.equal(studio.state.selectedId, created);
    assert.equal(studio.state.draft.price, '21');
    studio.notion.before = null;
    await studio.save('full');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.creates, 1);
    assert.equal(studio.notion.fields(created).price, 21);
  },
  async 'a quick save keeps listing text that has no place to be saved'() {
    const studio = await openStudio({ items: [item] });
    await studio.select(page);
    await studio.type({ price: '21', title: 'Typed title', description: 'Typed description' });
    await studio.save('quick');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).price, 21);
    assert.deepEqual([studio.state.draft.title, studio.state.draft.description], ['Typed title', 'Typed description']);
    assert.equal(studio.unsaved, true);
  },
});

function managed(row) {
  const { snapshot } = row.pending;
  const rich = (text) => [{ type: 'text', text: { content: text } }];
  const paragraph = (text) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: rich(text) } });
  return [{ object: 'block', type: 'toggle', toggle: { rich_text: rich('Listing for Vinted'), children: [
    paragraph('Vinted title\n' + snapshot.title), paragraph('Vinted description\n' + snapshot.description),
    paragraph('Photos\n' + snapshot.rootName + ' / ' + snapshot.folderName + '\n' + snapshot.photos.map((photo, index) => (index + 1) + '. ' + photo.name).join('\n')),
    { object: 'block', type: 'code', code: { language: 'json', rich_text: rich(JSON.stringify({ salesStudio: { version: 1, groupId: row.id }, listing: snapshot })) } },
  ] } }];
}
