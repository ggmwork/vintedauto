import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import sharp from "sharp";

import { GET as getImage } from "@/app/api/drafts/[draftId]/images/[imageId]/route";
import { GET as launchHandoff } from "@/app/api/drafts/[draftId]/fill-on-vinted/route";
import { GET as getHandoff } from "@/app/api/drafts/[draftId]/vinted-handoff/route";
import { POST as postResult } from "@/app/api/drafts/[draftId]/vinted-fill-result/route";
import { POST as pilot } from "@/app/api/vinted/notion-stock/route";
import { POST as inboxPilot } from "@/app/api/vinted/inbox-stock/route";
import { draftRepository } from "@/lib/drafts";
import { appendDraftImages, generateListingForDraft } from "@/lib/drafts/draft-listing";
import { studioSessionRepository } from "@/lib/intake";
import { draftImageStorage } from "@/lib/storage";
import { VINTED_AUTO_EXTENSION_ORIGIN } from "@/lib/vinted/extension-cors";
import { stopInboxWatcher, updateInboxWatcherConfig } from "@/lib/watcher";

const origin = "http://127.0.0.1:3000";
const sourceId = "039f53e8-80de-4c26-9419-5454c9d1822f";
const eligible = "aa000000-1111-2222-3333-444444444444";
const later = "bb000000-1111-2222-3333-444444444444";
const sold = "cc000000-1111-2222-3333-444444444444";
const archived = "dd000000-1111-2222-3333-444444444444";
const other = "ee000000-1111-2222-3333-444444444444";
const headers = { host: "127.0.0.1:3000", origin: VINTED_AUTO_EXTENSION_ORIGIN };
const desiredCopy = { title: "Título revisto", description: "Descrição revista\ncom duas linhas." };

function stockPage(id: string, state: string, name: string, inTrash = false) {
  return {
    object: "page",
    id,
    in_trash: inTrash,
    properties: {
      Estado: { select: { name: state } },
      Produto: { title: [{ plain_text: name }, { plain_text: " · fixture" }] },
    },
  };
}

function request(body: object | FormData, requestHeaders = headers, base = origin) {
  return new Request(`${base}/api/vinted/notion-stock`, {
    method: "POST",
    headers: body instanceof FormData
      ? requestHeaders
      : { ...requestHeaders, "content-type": "application/json" },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
}

function photos(pageId: string, ...files: File[]) {
  const form = new FormData();
  form.set("pageId", pageId);
  for (const file of files) form.append("photos", file);
  return request(form);
}

type Receiver = (message: object, sender: { url?: string }, reply: (value: unknown) => void) => boolean;

function send(receiver: Receiver, message: object, url?: string): Promise<unknown> {
  return new Promise((resolve) => {
    assert.equal(receiver(message, { url }, resolve), true);
  });
}

const vintedUrl = "https://www.vinted.pt/items/new";
const sidePanelUrl = `${VINTED_AUTO_EXTENSION_ORIGIN}/sidepanel.html`;
const quietConsole = { info() {}, warn() {} };

async function startWorker(
  fetchRequest: (input: string, init?: RequestInit) => Promise<Response>,
  sendMessage: (id: number, message: Record<string, unknown>) => Promise<unknown>,
  inboxKey?: string
) {
  const storage: Record<string, unknown> = {};
  let receiver!: Receiver;
  runInNewContext(await readFile("extension/service-worker.js", "utf8"), {
    URL, btoa, console: quietConsole, setTimeout: queueMicrotask, importScripts() {},
    fetch: fetchRequest,
    chrome: {
      runtime: {
        getURL: (name: string) => `${VINTED_AUTO_EXTENSION_ORIGIN}/${name}`,
        onMessage: { addListener: (fn: Receiver) => { receiver = fn; } },
        onMessageExternal: { addListener() {} },
        onInstalled: { addListener() {} },
        onStartup: { addListener() {} },
      },
      storage: {
        local: {
          get: async (key: string) => ({ [key]: storage[key] }),
          set: async (value: object) => Object.assign(storage, value),
        },
        session: { get: async () => ({ inboxAccess: { origin, key: inboxKey } }) },
      },
      tabs: {
        onUpdated: { addListener() {} },
        onRemoved: { addListener() {} },
        query: async () => [{ id: 1, url: vintedUrl }],
        get: async (id: number) => ({ id, url: vintedUrl }),
        sendMessage,
      },
    },
  });
  return receiver;
}

async function fillFixture(draftId: string, inboxKey?: string) {
  const sideEffects: string[] = [];
  const resolved: string[] = [];
  const requests: string[] = [];
  const publish = { click: () => sideEffects.push("click:Carregar") };
  const form = {
    submit: () => sideEffects.push("submit"),
    requestSubmit: () => sideEffects.push("requestSubmit"),
  };
  const pageState = { supported: true, reason: "Fixture create-listing form" };

  class Input {
    files: File[] = [];
    events: string[] = [];
    constructor(public value = "") {}
    dispatchEvent(event: Event) { this.events.push(event.type); }
  }
  class Transfer {
    files: File[] = [];
    items = { add: (file: File) => this.files.push(file) };
  }
  const fields = {
    title: new Input(),
    description: new Input(),
    price: new Input("27"),
    category: new Input("Camisas"),
    images: new Input(),
  };
  let contentReceiver!: Receiver;
  runInNewContext(await readFile("extension/vinted-content-script.js", "utf8"), {
    URL, console: quietConsole, File, Event, HTMLInputElement: Input, HTMLTextAreaElement: Input,
    DataTransfer: Transfer,
    window: { atob, location: { href: vintedUrl } },
    chrome: { runtime: { onMessage: { addListener: (fn: Receiver) => { contentReceiver = fn; } } } },
    VintedAutoFormAdapter: {
      getPageState: () => pageState,
      waitForSupportedPage: () => pageState,
      resolveImageInput: () => ({ control: fields.images }),
      resolveField: (field: keyof typeof fields) => {
        resolved.push(field);
        return { control: fields[field] ?? publish };
      },
      setControlValue: (control: Input, value: string) => { control.value = value; },
      openChoice: () => publish.click(),
      selectChoice: () => form.submit(),
    },
  });
  const workerReceiver = await startWorker(
    async (input, init) => {
      const url = new URL(input);
      assert.equal(url.origin, origin);
      requests.push(url.pathname);
      if (inboxKey) assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${inboxKey}`);
      const req = new Request(url, { ...init, headers: { ...init?.headers, ...headers } });
      const params = Promise.resolve({ draftId });
      if (url.pathname.endsWith("/vinted-handoff")) return getHandoff(req, { params });
      if (url.pathname.endsWith("/vinted-fill-result")) return postResult(req, { params });
      const imageId = url.pathname.split("/").pop() ?? "";
      assert.match(url.pathname, /\/images\//);
      return getImage(req, { params: Promise.resolve({ draftId, imageId }) });
    },
    (_id, message) => {
      assert.equal(JSON.stringify(message).includes(inboxKey ?? "fixture-unset-key"), false);
      return send(contentReceiver, message);
    },
    inboxKey
  );

  const context = { draftId, appOrigin: origin, pilot: true, inbox: Boolean(inboxKey) };
  const type = "vinted-auto:fill-current-page";
  assert.equal((await send(workerReceiver, { type, context }, vintedUrl) as { ok: boolean }).ok, false);
  assert.deepEqual(requests, []);
  const result = await send(workerReceiver, { type, context }, sidePanelUrl);
  return { result, fields, resolved, sideEffects, requests };
}

test("Notion pilot uses the queue, retries one local draft and fills only saved copy and ordered photos", async (t) => {
  const temp = await mkdtemp(path.join(tmpdir(), "vinted-notion-pilot-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  process.env.VINTEDAUTO_DATA_DIR = temp;
  process.env.NOTION_STOCK_READ_TOKEN = "";
  process.env.NOTION_STOCK_DATA_SOURCE_ID = sourceId;
  process.env.AI_LISTING_PROVIDER = "ollama";
  process.env.AI_LISTING_MODEL = "fixture-model";
  process.env.AI_LISTING_MAX_IMAGES = "4";
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";

  const disabled = await pilot(request({ action: "list" }));
  assert.equal(disabled.status, 503);
  assert.match((await disabled.json()).error, /NOTION_STOCK_READ_TOKEN/);
  process.env.NOTION_STOCK_READ_TOKEN = "fixture-token";

  let emptyQueue = true;
  let failProvider = true;
  let chatCalls = 0;
  const modelImages: Buffer[][] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "api.notion.com") {
      assert.equal(url.pathname, `/v1/data_sources/${sourceId}/query`);
      assert.deepEqual(url.searchParams.getAll("filter_properties"), ["Produto", "Estado"]);
      assert.equal(new Headers(init?.headers).get("notion-version"), "2026-03-11");
      assert.equal(init?.method, "POST");
      const query = JSON.parse(String(init?.body));
      assert.deepEqual(query.filter, { property: "Estado", select: { equals: "Preparar" } });
      assert.deepEqual(query.sorts, [{ property: "Data Publicação", direction: "descending" }]);
      const results = emptyQueue ? [] : query.start_cursor === "next"
        ? [stockPage(later, "Preparar", "Later")]
        : [
            stockPage(eligible, "Preparar", "Camisa"),
            stockPage(sold, "Vendido", "Sold"),
            stockPage(other, "Publicado", "Published"),
            stockPage(archived, "Preparar", "Archived", true),
          ];
      const hasMore = !emptyQueue && !query.start_cursor;
      return Response.json({ results, has_more: hasMore, next_cursor: hasMore ? "next" : null });
    }
    assert.equal(url.origin, "http://127.0.0.1:11434");
    if (url.pathname === "/api/tags") return Response.json({ models: [{ name: "fixture-model" }] });
    assert.equal(url.pathname, "/api/chat");
    chatCalls++;
    const message = JSON.parse(String(init?.body)).messages[0];
    assert.match(message.content, /Camisa · fixture/);
    modelImages.push(message.images.map((image: string) => Buffer.from(image, "base64")));
    if (failProvider) return new Response("private fixture detail", { status: 503 });
    return Response.json({ message: { content: JSON.stringify({
      title: "Generated title",
      description: "Generated description",
      keywords: [],
      suggestedMetadata: { brand: "Carregar", condition: "Publish", category: "Camisas" },
    }) } });
  });

  assert.equal((await pilot(request({ action: "list" }, { ...headers, origin: "https://other.example" }))).status, 403);
  assert.equal((await pilot(request({ action: "list" }, headers, "http://other.example"))).status, 403);
  assert.equal((await pilot(request({ action: "list", extra: "x".repeat(40_000) }))).status, 413);
  assert.deepEqual(await (await pilot(request({ action: "list" }))).json(), { items: [] });
  emptyQueue = false;
  const queue = await (await pilot(request({ action: "list" }))).json();
  assert.deepEqual(queue.items, [
    { pageId: eligible, name: "Camisa · fixture", draft: null },
    { pageId: later, name: "Later · fixture", draft: null },
  ]);

  async function photo(name: string, background: string) {
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background } }).png().toBuffer();
    return new File([new Uint8Array(image)], name, { type: "image/png" });
  }
  const cover = await photo("01-cover.png", "red");
  const detail = await photo("02-detail.png", "blue");
  assert.equal((await pilot(photos("invalid", cover))).status, 400);
  assert.equal((await pilot(photos(sold, cover))).status, 409);
  assert.equal((await pilot(photos(eligible))).status, 400);
  assert.equal((await pilot(photos(eligible, cover, cover, cover, cover, cover))).status, 400);
  assert.equal((await pilot(photos(eligible, new File(["bad"], "bad.png", { type: "image/png" })))).status, 400);
  assert.equal((await pilot(photos(eligible, new File(["bad"], "bad.svg", { type: "image/svg+xml" })))).status, 400);
  const wrongMime = new File([await cover.arrayBuffer()], "wrong.jpg", { type: "image/jpeg" });
  assert.equal((await pilot(photos(eligible, wrongMime))).status, 400);
  const oversized = new File([new Uint8Array(12 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
  assert.equal((await pilot(photos(eligible, oversized))).status, 413);
  assert.deepEqual(await draftRepository.list(), []);

  const failAttach = t.mock.method(draftRepository, "attachImages", async () => {
    throw new Error("fixture photo attach error");
  });
  const attachFailure = await pilot(photos(eligible, cover, detail));
  assert.equal(attachFailure.status, 500);
  const incomplete = (await attachFailure.json()).draft;
  assert.equal(incomplete.imageCount, 0);
  assert.deepEqual(await draftImageStorage.listPaths(incomplete.id), []);
  failAttach.mock.restore();

  const failed = await pilot(photos(eligible, cover, detail));
  assert.equal(failed.status, 502);
  const failure = await failed.json();
  assert.match(failure.error, /configured listing AI/);
  assert.equal(failure.error.includes("private fixture detail"), false);
  assert.equal(failure.draft.imageCount, 2);
  assert.equal(failure.draft.generated, false);
  const draftId = failure.draft.id as string;
  assert.equal(draftId, incomplete.id);
  const params = { params: Promise.resolve({ draftId }) };
  assert.equal((await draftRepository.getById(draftId))?.notionStockPageId, eligible);

  failProvider = false;
  const generated = await pilot(photos(eligible));
  assert.equal(generated.status, 200);
  assert.equal((await generated.json()).draft.id, draftId);
  assert.equal((await (await pilot(photos(eligible))).json()).draft.id, draftId);
  assert.equal(chatCalls, 2);
  assert.deepEqual(modelImages[0], modelImages[1]);
  const first = await sharp(modelImages[1][0]).stats();
  const second = await sharp(modelImages[1][1]).stats();
  assert(first.channels[0].mean > first.channels[2].mean);
  assert(second.channels[2].mean > second.channels[0].mean);
  assert.equal((await draftRepository.list()).length, 1);

  const handoffBefore = await (await getHandoff(new Request(origin), params)).json();
  assert.equal(handoffBefore.handoff.ready, false);
  assert.deepEqual(handoffBefore.handoff.missingFields, ["saved review"]);
  const blocked = await fillFixture(draftId);
  assert.equal((blocked.result as { ok: boolean }).ok, false);
  assert.equal(blocked.fields.images.files.length, 0);
  assert.deepEqual(blocked.requests, [`/api/drafts/${draftId}/vinted-handoff`]);

  const review = { action: "save", draftId, pageId: eligible, ...desiredCopy };
  assert.equal((await pilot(request({ ...review, pageId: later }))).status, 409);
  assert.equal((await pilot(request({ ...review, description: " " }))).status, 400);
  const failSave = t.mock.method(draftRepository, "update", async () => { throw new Error("fixture disk error"); });
  assert.equal((await pilot(request(review))).status, 500);
  failSave.mock.restore();
  assert.equal((await draftRepository.getById(draftId))?.title, "Generated title");
  assert.equal((await pilot(request(review))).status, 200);
  assert.equal((await pilot(request(review))).status, 200);
  assert.equal((await draftRepository.getById(draftId))?.description, desiredCopy.description);
  const handoff = await (await getHandoff(new Request(origin), params)).json();
  assert.equal(handoff.handoff.ready, true);
  assert.equal(handoff.handoff.manualSubmitRequired, true);
  assert.equal(handoff.listing.price, null);
  assert.equal(handoff.listing.profile, null);
  assert.equal(handoff.listing.metadata.brand, "Carregar");
  assert.equal(await (await launchHandoff(new Request(origin), params)).status, 409);
  assert.equal((await postResult(new Request(origin, { method: "POST" }), params)).status, 403);

  const filled = await fillFixture(draftId);
  assert.equal((filled.result as { ok: boolean }).ok, true);
  assert.equal(filled.fields.title.value, desiredCopy.title);
  assert.equal(filled.fields.description.value, desiredCopy.description);
  assert.equal(filled.fields.price.value, "27");
  assert.equal(filled.fields.category.value, "Camisas");
  assert.deepEqual(filled.fields.images.files.map((file) => file.name), [
    "01-cover-vinted.jpg", "02-detail-vinted.jpg",
  ]);
  assert.deepEqual(filled.resolved, ["title", "description"]);
  assert.deepEqual(filled.sideEffects, []);
  const recorded = await draftRepository.getById(draftId);
  assert.equal(recorded?.vintedHandoff.status, "filled_on_vinted");
  assert.deepEqual(recorded?.vintedHandoff.lastResult?.skippedFields, ["price", "category"]);
  assert.equal(recorded?.status, "ready");
});

test("fills serialize per tab across the Notion pilot and ordinary stock", { timeout: 5000 }, async () => {
  let staged!: () => void;
  let release!: () => void;
  const photoStaged = new Promise<void>((resolve) => { staged = resolve; });
  const waitForRelease = new Promise<void>((resolve) => { release = resolve; });
  const photoNamesByTab = new Map<number, string[]>();
  const handoffs: string[] = [];
  const worker = await startWorker(async (input, init) => {
    const url = new URL(input);
    const [, , , draftId, endpoint] = url.pathname.split("/");
    if (endpoint === "vinted-handoff") {
      handoffs.push(draftId);
      return Response.json({
        source: { draftId },
        handoff: draftId === "beta" ? { ready: true } : { scope: "photos-and-copy", ready: true },
        listing: {},
        images: ["front", "back"].map((side) => ({
          id: side,
          apiPath: `/api/drafts/${draftId}/images/${side}`,
          filename: `${draftId}-${side}.jpg`,
        })),
      });
    }
    if (init?.method === "POST") return Response.json({ ok: true });
    return new Response("fixture image");
  }, async (tabId, message) => {
    const stageResult = (field: string) => ({
      status: "success", filledFields: [field], skippedFields: [], failedFields: [],
    });
    if (message.type === "vinted-auto:get-page-state") return { supported: true };
    if (message.type === "vinted-auto:fill-page-fields") return stageResult("title");
    assert.equal(message.type, "vinted-auto:upload-images");
    const [photo] = message.preparedImages as { filename: string }[];
    if (message.reset) photoNamesByTab.set(tabId, []);
    photoNamesByTab.get(tabId)?.push(photo.filename);
    if (tabId === 1 && photo.filename === "alfa-front.jpg") {
      staged();
      await waitForRelease;
    }
    return stageResult("images");
  });
  const fill = async (draftId: string, tabId: number, pilotFill = false) => (
    await send(worker, {
      type: "vinted-auto:fill-current-page",
      tabId,
      context: { draftId, appOrigin: origin, pilot: pilotFill },
    }, sidePanelUrl)
  ) as { ok: boolean; message?: string };
  const alfa = fill("alfa", 1, true);
  await photoStaged;
  try {
    for (const [draftId, pilotFill] of [["gamma", true], ["beta", false]] as const) {
      const busy = await fill(draftId, 1, pilotFill);
      assert.equal(busy.ok, false);
      assert.match(busy.message ?? "", /already running on this tab/);
    }
    assert.deepEqual(handoffs, ["alfa"]);
    assert.equal((await fill("beta", 2)).ok, true);
    assert.deepEqual(photoNamesByTab.get(2), ["beta-front.jpg", "beta-back.jpg"]);
  } finally {
    release();
  }
  assert.equal((await alfa).ok, true);
  assert.deepEqual(photoNamesByTab.get(1), ["alfa-front.jpg", "alfa-back.jpg"]);
  assert.equal((await fill("beta", 1, true)).ok, false);
  assert.equal((await fill("beta", 1)).ok, true);
  assert.deepEqual(photoNamesByTab.get(1), ["beta-front.jpg", "beta-back.jpg"]);
});

test("folder-first Inbox imports groups, creates Stock once and fills the authorized saved revision", { timeout: 20000 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "vinted-folder-pilot-"));
  t.after(async () => {
    await stopInboxWatcher();
    await rm(root, { recursive: true, force: true });
  });
  const folder = path.join(root, "01_Inbox");
  const firstFolder = "01-Blue_Top";
  const secondFolder = "01-Blue-Top";
  const key = "A".repeat(43);
  process.env.VINTEDAUTO_DATA_DIR = path.join(root, "db");
  process.env.VINTEDAUTO_INBOX_EXTENSION_TOKEN = key;
  process.env.NOTION_STOCK_READ_TOKEN = "fixture-read";
  process.env.NOTION_STOCK_WRITE_TOKEN = "fixture-write";
  process.env.NOTION_STOCK_DATA_SOURCE_ID = sourceId;
  process.env.AI_LISTING_PROVIDER = "ollama";
  process.env.AI_LISTING_MODEL = "fixture-model";
  process.env.AI_LISTING_MAX_IMAGES = "4";
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434";
  await updateInboxWatcherConfig({ folderPath: folder, enabled: true });

  const png = (background: string) => sharp({ create: { width: 8, height: 8, channels: 3, background } }).png().toBuffer();
  const red = await png("red");
  const blue = await png("blue");
  for (const item of [firstFolder, secondFolder]) {
    await mkdir(path.join(folder, item), { recursive: true });
    await writeFile(path.join(folder, item, "02-back.png"), blue);
    await writeFile(path.join(folder, item, "01-front.png"), red);
  }

  const pages = new Map<string, { product: string; marker: string }>();
  const creates: Record<string, unknown>[] = [];
  const readMarkerPageIds: string[] = [];
  const modelImages: Buffer[][] = [];
  let mode = "lost";
  let hideStockPages = false;
  let entered!: () => void;
  let release!: () => void;
  const sentCreate = new Promise<void>((resolve) => { entered = resolve; });
  const allowResponse = new Promise<void>((resolve) => { release = resolve; });
  t.mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "api.notion.com") {
      if (url.pathname === `/v1/data_sources/${sourceId}`) {
        assert.equal(init?.method, "GET");
        return Response.json({
          object: "data_source", id: sourceId,
          properties: {
            Produto: { type: "title" },
            Notas: { type: "rich_text" },
            "Qtd Stock": { type: "number" },
            Estado: { type: "select", select: { options: [{ id: "prepare", name: "Preparar" }] } },
            "Estado Anúncio": { type: "select", select: { options: [{ id: "none", name: "Sem anúncio" }] } },
            Categoria: { type: "select", select: { options: [{ id: "clothes", name: "Roupa" }] } },
          },
        });
      }
      if (url.pathname === "/v1/pages") {
        assert.equal(new Headers(init?.headers).get("authorization") === "Bearer fixture-write", true);
        const input = JSON.parse(String(init?.body));
        creates.push(input);
        if (mode === "denied") return new Response(null, { status: 403 });
        if (mode === "limited") return new Response(null, { status: 429, headers: { "retry-after": "9" } });
        const pageId = mode === "lost" ? eligible : later;
        pages.set(pageId, {
          product: input.properties.Produto.title[0].text.content,
          marker: input.children[0].paragraph.rich_text[0].text.content,
        });
        if (mode === "lost") {
          entered();
          await allowResponse;
          throw new Error("Fixture lost the response after Notion committed");
        }
        if (mode === "unsupported") return Response.json({ object: "unsupported", id: pageId });
        return Response.json({ object: "page", id: pageId, parent: { data_source_id: sourceId } });
      }
      if (url.pathname === `/v1/data_sources/${sourceId}/query`) {
        const query = JSON.parse(String(init?.body));
        const title = query.filter.title?.equals;
        if (title) assert.deepEqual(url.searchParams.getAll("filter_properties"), ["Produto"]);
        const results = (hideStockPages ? [] : [...pages])
          .filter(([, page]) => !title || title === page.product)
          .map(([id, page]) => stockPage(id, "Preparar", page.product.replace(/ · fixture$/, "")));
        return Response.json({ results, has_more: false });
      }
      const pageId = url.pathname.match(/^\/v1\/blocks\/([^/]+)\/children$/)?.[1];
      assert(pageId);
      if (new Headers(init?.headers).get("authorization") === "Bearer fixture-read") {
        readMarkerPageIds.push(pageId);
      }
      return Response.json({
        results: [{ type: "paragraph", paragraph: { rich_text: [{ plain_text: pages.get(pageId)?.marker }] } }],
        has_more: false,
      });
    }
    assert.equal(url.origin, "http://127.0.0.1:11434");
    if (url.pathname === "/api/tags") return Response.json({ models: [{ name: "fixture-model" }] });
    assert.equal(url.pathname, "/api/chat");
    const message = JSON.parse(String(init?.body)).messages[0];
    modelImages.push(message.images.map((image: string) => Buffer.from(image, "base64")));
    return Response.json({ message: { content: JSON.stringify({
      title: "Generated jacket",
      description: "Generated text",
      suggestedMetadata: { brand: "Carregar", condition: "Publish", category: "Camisas" },
    }) } });
  });

  const authorized = { ...headers, authorization: `Bearer ${key}`, "content-type": "application/json" };
  function inbox(body: object, token = true) {
    return inboxPilot(new Request(`${origin}/api/vinted/inbox-stock`, {
      method: "POST", headers: token ? authorized : headers, body: JSON.stringify(body),
    }));
  }
  assert.equal((await inbox({ action: "list" }, false)).status, 401);
  assert.equal((await inbox({ action: "save" }, false)).status, 401);
  assert.equal(creates.length, 0);
  const watched = await (await inbox({ action: "list" })).json();
  assert.equal(watched.warning, "");
  assert.equal(watched.items.length, 2);
  const first = watched.items.find((item: { folder: string }) => item.folder === firstFolder);
  const second = watched.items.find((item: { folder: string }) => item.folder === secondFolder);
  assert(first && second);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(first.photos, ["01-front.png", "02-back.png"]);
  assert.deepEqual((await (await inbox({ action: "choices" })).json()).categories, [{ id: "clothes", name: "Roupa" }]);

  const generated = (await (await inbox({ action: "generate", itemId: first.id })).json()).draft;
  assert.equal(generated.title, "Generated jacket");
  assert.equal(generated.canFill, false);
  assert.equal(creates.length, 0);
  assert.equal(modelImages.length, 1);
  const firstColor = await sharp(modelImages[0][0]).stats();
  const secondColor = await sharp(modelImages[0][1]).stats();
  assert(firstColor.channels[0].mean > firstColor.channels[2].mean);
  assert(secondColor.channels[2].mean > secondColor.channels[0].mean);

  const confirmed = {
    action: "save", itemId: first.id, draftId: generated.id, ...desiredCopy,
    product: "Camisa azul · fixture", categoryId: "clothes", quantity: 2, notes: "Tem um botão extra.",
  };
  assert.equal((await inbox({ ...confirmed, categoryId: "made-up" })).status, 400);
  const firstSave = inbox(confirmed);
  await sentCreate;
  try {
    assert.equal((await inbox(confirmed)).status, 409);
    assert.equal(creates.length, 1);
  } finally {
    release();
  }
  const lost = await firstSave;
  assert.equal(lost.status, 502);
  assert.equal((await lost.json()).draft.pending, true);
  const payload = creates[0];
  assert.deepEqual(payload.parent, { type: "data_source_id", data_source_id: sourceId });
  assert.deepEqual(payload.properties, {
    Produto: { title: [{ type: "text", text: { content: confirmed.product } }] },
    Categoria: { select: { id: "clothes" } }, Estado: { select: { id: "prepare" } },
    "Estado Anúncio": { select: { id: "none" } }, "Qtd Stock": { number: 2 },
    Notas: { rich_text: [{ type: "text", text: { content: confirmed.notes } }] },
  });
  const pendingPage = pages.get(eligible);
  assert(pendingPage);
  pages.set(sold, { product: confirmed.product, marker: `${pendingPage.marker} extra text` });
  const pendingQueue = (await (await pilot(request({ action: "list" }))).json()).items;
  assert.equal(pendingQueue.find((item: { pageId: string }) => item.pageId === eligible).fromInbox, true);
  assert.equal(pendingQueue.find((item: { pageId: string }) => item.pageId === sold).fromInbox, undefined);
  assert.deepEqual(readMarkerPageIds, [eligible, sold]);
  assert.equal((await pilot(photos(eligible))).status, 409);
  pages.set(eligible, { ...pendingPage, product: "Renamed pending page" });
  assert.equal((await pilot(photos(eligible))).status, 409);
  pages.set(eligible, pendingPage);
  const ordinarySameTitle = await pilot(photos(sold, new File([new Uint8Array(red)], "front.png", { type: "image/png" })));
  assert.equal(ordinarySameTitle.status, 200);
  assert.equal((await ordinarySameTitle.json()).draft.generated, true);
  const params = { params: Promise.resolve({ draftId: generated.id }) };
  const draftUrl = `${origin}/api/drafts/${generated.id}/vinted-handoff?scope=photos-and-copy`;
  const pendingPayload = await (await getHandoff(new Request(draftUrl, { headers: authorized }), params)).json();
  assert.equal(pendingPayload.handoff.ready, false);

  // The next check reads the attempt and links the already-created page.
  assert.equal((await draftRepository.getById(generated.id))?.notionStockAttempt?.product, confirmed.product);
  await stopInboxWatcher();
  const reopened = await (await inbox({ action: "list" })).json();
  assert.equal(reopened.items.find((item: { id: string }) => item.id === first.id).draft.pending, true);
  const [session] = await studioSessionRepository.list();
  await studioSessionRepository.removeStockItem({ sessionId: session.id, stockItemId: first.id });
  hideStockPages = true;
  const notVisible = await inbox({ action: "save", itemId: first.id, draftId: generated.id });
  assert.equal(notVisible.status, 409);
  assert.equal((await notVisible.json()).draft.pending, true);
  assert.equal(creates.length, 1);
  hideStockPages = false;
  const invalidRecovery = await inbox({ action: "save", itemId: first.id, draftId: generated.id, title: " " });
  assert.equal(invalidRecovery.status, 400);
  assert.match((await invalidRecovery.json()).error, /Vinted title/);
  assert.equal((await draftRepository.getById(generated.id))?.notionStockPageId, undefined);
  const recovered = await inbox({
    action: "save", itemId: first.id, draftId: generated.id,
    title: "Recovered title", description: "Recovered description",
  });
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json()).draft.pageId, eligible);
  assert.equal((await draftRepository.getById(generated.id))?.title, "Recovered title");
  assert.equal((await draftRepository.getById(generated.id))?.description, "Recovered description");
  assert.equal((await inbox(confirmed)).status, 200);
  assert.equal(creates.length, 1);

  const legacyQueue = (await (await pilot(request({ action: "list" }))).json()).items;
  assert.equal(legacyQueue.find((item: { pageId: string }) => item.pageId === eligible).fromInbox, true);
  assert.equal((await pilot(photos(eligible))).status, 409);
  assert.equal((await pilot(request({ ...confirmed, pageId: eligible, title: "Bypass" }))).status, 409);
  assert.equal((await getHandoff(new Request(draftUrl, { headers }), params)).status, 401);
  const localPhotoId = (await draftRepository.getById(generated.id))?.images[0].id;
  assert(localPhotoId);
  assert.equal((await getImage(new Request(origin, { headers }), {
    params: Promise.resolve({ draftId: generated.id, imageId: localPhotoId }),
  })).status, 401);
  assert.equal((await postResult(new Request(draftUrl, { method: "POST", headers }), params)).status, 401);
  assert.equal((await launchHandoff(new Request(origin), params)).status, 409);
  const latestTitle = "Título revisto novamente";
  assert.equal((await inbox({ ...confirmed, title: latestTitle })).status, 200);
  assert.equal(creates.length, 1);
  const fill = await fillFixture(generated.id, key);
  assert.equal((fill.result as { ok: boolean }).ok, true);
  assert.equal(fill.fields.title.value, latestTitle);
  assert.equal(fill.fields.description.value, confirmed.description);
  assert.deepEqual(fill.fields.images.files.map((file) => file.name), ["01-front-vinted.jpg", "02-back-vinted.jpg"]);
  assert.deepEqual(fill.resolved, ["title", "description"]);
  assert.deepEqual(fill.sideEffects, []);
  assert.equal(fill.fields.price.value, "27");
  assert.equal(fill.fields.category.value, "Camisas");
  assert.equal((await draftRepository.getById(generated.id))?.vintedHandoff.status, "filled_on_vinted");

  // A byte-identical app draft keeps its identity and can still use the ordinary handoff.
  const ordinary = await draftRepository.create({});
  const detail = await draftRepository.getById(ordinary.id);
  assert(detail);
  const withPhotos = await appendDraftImages(detail, [
    new File([new Uint8Array(red)], "01-front.png", { type: "image/png" }),
    new File([new Uint8Array(blue)], "02-back.png", { type: "image/png" }),
  ]);
  await generateListingForDraft(withPhotos);
  await studioSessionRepository.attachDraftToStockItem({ sessionId: session.id, stockItemId: second.id, draftId: ordinary.id });
  const reused = (await (await inbox({ action: "generate", itemId: second.id })).json()).draft;
  assert.equal(reused.id, ordinary.id);
  assert.equal(modelImages.length, 3);
  const ordinaryHandoff = await getHandoff(new Request(origin), { params: Promise.resolve({ draftId: ordinary.id }) });
  assert.equal(ordinaryHandoff.status, 200);
  assert.equal((await ordinaryHandoff.json()).handoff.scope, undefined);

  const minimal = { action: "save", itemId: second.id, draftId: reused.id, ...desiredCopy, product: "Outro · fixture" };
  await studioSessionRepository.attachDraftToStockItem({ sessionId: session.id, stockItemId: second.id, draftId: generated.id });
  const relinked = await inbox(minimal);
  assert.equal(relinked.status, 409);
  assert.match((await relinked.json()).error, /draft link changed/);
  assert.equal(creates.length, 1);
  await studioSessionRepository.attachDraftToStockItem({ sessionId: session.id, stockItemId: second.id, draftId: ordinary.id });
  mode = "denied";
  assert.equal((await inbox(minimal)).status, 403);
  assert.equal((await draftRepository.getById(reused.id))?.notionStockAttempt, undefined);
  mode = "limited";
  const limited = await inbox(minimal);
  assert.equal(limited.status, 429);
  assert.match((await limited.json()).error, /9 seconds/);
  mode = "unsupported";
  const uncertain = await inbox(minimal);
  assert.equal(uncertain.status, 502);
  assert.equal((await uncertain.json()).draft.pending, true);
  assert.deepEqual(Object.keys(creates.at(-1)?.properties ?? {}).sort(), ["Estado", "Estado Anúncio", "Produto"]);
  const saved = await inbox({ action: "save", itemId: second.id, draftId: reused.id });
  assert.equal((await saved.json()).draft.pageId, later);
  assert.equal(creates.length, 4);

  await updateInboxWatcherConfig({ enabled: false });
  await mkdir(path.join(folder, "Paused group"), { recursive: true });
  await writeFile(path.join(folder, "Paused group", "front.png"), red);
  const paused = await (await inbox({ action: "list" })).json();
  assert.match(paused.warning, /paused/);
  assert.equal(paused.items.length, 1);

  await updateInboxWatcherConfig({ enabled: true });
  const resumed = await (await inbox({ action: "list" })).json();
  const stale = resumed.items.find((item: { folder: string }) => item.folder === "Paused group");
  assert(stale);
  const staleDraft = (await (await inbox({ action: "generate", itemId: stale.id })).json()).draft;
  await studioSessionRepository.removeStockItem({ sessionId: session.id, stockItemId: stale.id });
  const removed = await inbox({ ...minimal, itemId: stale.id, draftId: staleDraft.id });
  assert.equal(removed.status, 409);
  assert.match((await removed.json()).error, /Inbox group is no longer available/);
  assert.equal((await draftRepository.getById(staleDraft.id))?.notionStockAttempt, undefined);
  assert.equal(creates.length, 4);
});
