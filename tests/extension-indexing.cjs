// Products stay usable while photos are indexed, and a late index changes only the photo list.
const { assert, draftId, draftRow, main, openStudio, pageId, sourceId, tick } = require('./extension-studio-harness.cjs');

const page = pageId(1);
const file = (id) => ({ id, name: id + '.jpg', supported: true });
const folder = (id, ...files) => ({ id, path: id, archived: false, mixed: false, files: files.map(file) });
const connection = (...folders) => ({ project: { id: 'project', name: 'Vendas_Online' }, sources: [{ id: 'root', name: '01_Inbox', index: folders }], needsPermission: false, issues: [] });

async function slowIndex(options = {}) {
  const runs = [];
  const studio = await openStudio({
    items: [{ name: 'Blue coat', price: 5, quantity: 1 }, { name: 'Red coat', price: 6, quantity: 1 }],
    drafts: [draftRow(1, { product: 'Blue coat', pageId: page, sourceId })], keepLoading: true,
    globals: { SalesStudioPhotos: { restore: (progress) => new Promise((resolve, reject) => { runs.push({ progress, resolve, reject }); }) } }, ...options,
  });
  await studio.until(() => studio.state.loadState === 'ready', 'inventory');
  await studio.until(() => runs.length === 1, 'indexing');
  return { studio, runs };
}

main({
  async 'products open while photos are indexed, and the page can say so'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    await studio.select(page);
    assert.equal(studio.state.savingId, null);
    assert.equal(studio.state.indexing, true);
    runs[0].progress('01_Inbox · indexed 20 files in 2 folders…');
    await tick(1);
    assert.ok(studio.state.sourceMessage.includes('20 files'));
    runs[0].resolve(connection(folder('a', 'a1')));
    await tick(2);
    assert.equal(studio.state.indexing, false);
    assert.equal(studio.state.connection.sources.length, 1);
    assert.equal(studio.state.sourceMessage, 'Photo index is ready. Choose photos for one product.');
  },
  async 'a late index keeps the open product, its form and its message'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    await studio.select(page);
    await studio.type({ price: '21', title: 'Typed' });
    await studio.save('quick');
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
    assert.equal(studio.notion.fields(page).price, 21);
    const { saveMessage } = studio.state;
    await studio.api.dispatch({ type: 'editor:open' });
    runs[0].resolve(connection(folder('a', 'a1')));
    await tick(2);
    assert.deepEqual([studio.state.saveState, studio.state.saveMessage, studio.state.selectedId, studio.state.editorOpen], ['saved', saveMessage, page, true]);
    await studio.type({ price: '22' });
    assert.equal(studio.state.draft.price, '22');
  },
  async 'a double save during indexing runs once, and the index does not end it'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    await studio.select(page);
    await studio.type({ price: '21' });
    let release;
    let writes = 0;
    studio.notion.before = async (method, route) => {
      if (method === 'PATCH' && route === 'pages/' + page) { writes++; await new Promise((resolve) => { release = resolve; }); }
      return null;
    };
    const first = studio.api.save('quick');
    await studio.until(() => release, 'the write to start');
    runs[0].resolve(connection(folder('a', 'a1')));
    await tick(2);
    assert.equal(studio.state.savingId, page, 'The finished index unlocked a running save');
    assert.equal(studio.state.saveState, 'saving');
    await studio.api.save('quick');
    release();
    await first;
    await tick(2);
    assert.equal(writes, 1);
    assert.equal(studio.state.saveState, 'saved', studio.state.saveMessage);
  },
  async 'an index that fails does not mark a save as failed'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    await studio.select(page);
    runs[0].reject(new Error('Folder or drive is missing.'));
    await tick(2);
    assert.equal(studio.state.indexing, false);
    assert.equal(studio.state.saveState, 'idle');
    assert.equal(studio.state.sourceMessage, 'Folder or drive is missing.');
  },
  async 'a refreshed index keeps the chosen photos and their folder'() {
    const { studio, runs } = await slowIndex();
    runs[0].resolve(connection(folder('b', 'b1', 'b2')));
    await tick(2);
    await studio.api.task('Refreshing photo index…', studio.api.refreshSources);
    await tick(2);
    assert.equal(studio.state.savingId, null);
    assert.equal(studio.state.indexing, true);
    studio.api.setState((value) => ({ ...value, selectedPhotoIds: ['b2'] }));
    await tick(1);
    runs[1].resolve(connection(folder('a', 'a1'), folder('b', 'b1', 'b2')));
    await tick(2);
    assert.deepEqual([...studio.state.selectedPhotoIds], ['b2']);
    assert.equal(studio.state.selectedFolderId, 'b', 'The page now shows another folder than the chosen photos');
  },
  async 'photo progress of a running task is not overwritten'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    let finish;
    const running = studio.api.task('Preparing your selected photos…', async () => {
      studio.api.setState((value) => ({ ...value, sourceMessage: 'Preparing 1 / 3' }));
      await new Promise((resolve) => { finish = resolve; });
    });
    await tick(1);
    runs[0].resolve(connection(folder('a', 'a1')));
    await tick(2);
    assert.equal(studio.state.sourceMessage, 'Preparing 1 / 3');
    finish();
    await running;
    await tick(2);
    assert.equal(studio.state.sourceMessage, 'Photo index is ready. Choose photos for one product.');
  },
  async 'a refresh during indexing runs once more and only the last result is shown'() {
    const { studio, runs } = await slowIndex();
    await tick(5);
    for (let i = 0; i < 3; i++) await studio.api.refreshSources();
    assert.equal(runs.length, 1);
    runs[0].resolve(connection(folder('old', 'o1')));
    await studio.until(() => runs.length === 2, 'the second run');
    assert.equal(studio.state.indexing, true);
    assert.equal(studio.state.connection?.sources.length ?? 0, 0);
    runs[1].resolve(connection(folder('new', 'n1')));
    await tick(5);
    assert.equal(runs.length, 2);
    assert.equal(studio.state.indexing, false);
    assert.equal(studio.state.connection.sources[0].index[0].id, 'new');
  },
});
