import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { GET, OPTIONS } from "@/app/api/vinted/inventory/route";
import { VINTED_AUTO_EXTENSION_ORIGIN } from "@/lib/vinted/extension-cors";

const sourceId = "039f53e8-80de-4c26-9419-5454c9d1822f";
const pageId = (digit: string) => `${digit.repeat(8)}-1111-2222-3333-444444444444`;
const localKey = "I".repeat(43);
const notionKey = "fixture-notion-read-token";
const origin = "http://127.0.0.1:3000";
const headers = { host: "127.0.0.1:3000", origin: VINTED_AUTO_EXTENSION_ORIGIN, authorization: `Bearer ${localKey}` };
const request = (extra = {}) => new Request(`${origin}/api/vinted/inventory`, { headers: { ...headers, ...extra } });

test("inventory reads all pages and states with schema fields, guarded access and safe upstream errors", async (t) => {
  Object.assign(process.env, {
    VINTEDAUTO_INBOX_EXTENSION_TOKEN: localKey,
    NOTION_STOCK_READ_TOKEN: notionKey,
    NOTION_STOCK_DATA_SOURCE_ID: sourceId,
  });
  let omitPrice = false;
  let failSecond = false;
  let empty = false;
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    requests.push(url.pathname);
    assert.equal(new Headers(init?.headers).get("authorization") === `Bearer ${notionKey}`, true);
    assert.equal(new Headers(init?.headers).get("notion-version"), "2026-03-11");
    assert.equal(init?.redirect, "error");
    if (!url.pathname.endsWith("/query")) {
      assert.equal(init?.method, "GET");
      return Response.json({ object: "data_source", id: sourceId, properties: {
        Produto: { type: "title" }, Estado: { type: "select" }, Categoria: { type: "select" },
        "Qtd Stock": { type: "number" }, ...(!omitPrice ? { "Preço Listado": { type: "number" } } : {}),
      } });
    }
    assert.equal(init?.method, "POST");
    const body = JSON.parse(String(init?.body));
    assert.equal(body.filter, undefined);
    assert.equal(body.page_size, 100);
    assert.deepEqual(url.searchParams.getAll("filter_properties"), [
      "Produto", "Estado", "Categoria", "Qtd Stock", ...(!omitPrice ? ["Preço Listado"] : []),
    ]);
    if (body.start_cursor) {
      assert.equal(body.start_cursor, "second-page");
      if (failSecond) return new Response(`Token echoed ${notionKey}`, { status: 403 });
      return Response.json({ results: [
        { object: "page", id: pageId("2"), properties: {} },
        { object: "page", id: pageId("3"), properties: { Estado: { select: { name: "Vendido" } } } },
        { object: "page", id: pageId("4"), archived: true },
        { object: "page", id: pageId("5"), in_trash: true },
        { object: "page", id: pageId("6"), is_archived: true },
        { object: "page", id: pageId("7"), url: "javascript:alert(1)", properties: { Estado: { select: { name: "Arquivado" } } } },
      ], has_more: false });
    }
    return Response.json({ results: empty ? [] : [{
      object: "page", id: pageId("1"), properties: {
        Produto: { title: [{ plain_text: "<img src=x onerror=alert(1)>" }, { plain_text: " Camisa" }] },
        Estado: { select: { name: "À venda" } }, Categoria: { select: { name: "Roupa" } },
        "Qtd Stock": { number: 0 }, "Preço Listado": { number: 0 },
      },
    }], has_more: !empty, next_cursor: empty ? null : "second-page" });
  });

  assert.equal((await GET(request({ authorization: "" }))).status, 401);
  assert.equal((await GET(request({ origin: "https://untrusted.example" }))).status, 403);
  assert.equal((await GET(request({ host: "untrusted.example" }))).status, 403);
  assert.equal(requests.length, 0);
  const preflight = OPTIONS();
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-headers"), "content-type, authorization");
  const response = await GET(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const inventory = await response.json();
  assert.deepEqual(inventory.fields, { state: true, category: true, quantity: true, price: true });
  assert.deepEqual(inventory.items, [
    { pageId: pageId("1"), name: "<img src=x onerror=alert(1)> Camisa", state: "À venda", category: "Roupa", quantity: 0, price: 0 },
    { pageId: pageId("2"), name: "", state: null, category: null, quantity: null, price: null },
    { pageId: pageId("3"), name: "", state: "Vendido", category: null, quantity: null, price: null },
    { pageId: pageId("7"), name: "", state: "Arquivado", category: null, quantity: null, price: null },
  ]);
  assert.equal(JSON.stringify(inventory).includes(notionKey), false);
  assert.equal(requests.length, 3);
  omitPrice = true;
  const noPrice = await (await GET(request())).json();
  assert.equal(noPrice.fields.price, false);
  assert.equal(noPrice.items[0].price, null);
  failSecond = true;
  const denied = await GET(request());
  assert.equal(denied.status, 403);
  const error = await denied.json();
  assert.equal(error.items, undefined);
  assert.equal(JSON.stringify(error).includes(notionKey), false);
  failSecond = false;
  empty = true;
  assert.deepEqual((await (await GET(request())).json()).items, []);
  delete process.env.NOTION_STOCK_READ_TOKEN;
  assert.equal((await GET(request())).status, 503);
});

test("inventory opener reuses and focuses a tab, including overlapping clicks", async () => {
  type Receiver = (message: object, sender: { url: string }, callback: (result: { ok: boolean }) => void) => boolean;
  let receive!: Receiver;
  const inventoryUrl = `${VINTED_AUTO_EXTENSION_ORIGIN}/inventory.html`;
  const panelUrl = `${VINTED_AUTO_EXTENSION_ORIGIN}/sidepanel.html`;
  const tabs: { id: number; windowId: number; url: string }[] = [];
  const focused: number[] = [];
  const activated: number[] = [];
  let creates = 0;
  runInNewContext(await readFile("extension/service-worker.js", "utf8"), {
    importScripts() {},
    chrome: {
      runtime: {
        getURL: (path: string) => `${VINTED_AUTO_EXTENSION_ORIGIN}/${path}`,
        onMessage: { addListener: (fn: Receiver) => { receive = fn; } },
        onMessageExternal: { addListener() {} }, onInstalled: { addListener() {} }, onStartup: { addListener() {} },
      },
      tabs: {
        query: async (query: { url: string }) => { assert.equal(query.url, inventoryUrl); return tabs; },
        create: async ({ url }: { url: string }) => { creates++; tabs.push({ url, id: 1, windowId: 2 }); },
        update: async (id: number, options: { active: boolean }) => { assert(options.active); activated.push(id); },
        onUpdated: { addListener() {} }, onRemoved: { addListener() {} },
      },
      windows: { update: async (id: number, options: { focused: boolean }) => { assert(options.focused); focused.push(id); } },
    },
  });
  const open = (url = panelUrl) => new Promise<{ ok: boolean }>((resolve) => {
    receive({ type: "vinted-auto:open-inventory" }, { url }, resolve);
  });
  assert.equal((await open("https://www.vinted.pt/items/new")).ok, false);
  assert.equal(creates, 0);
  const first = await Promise.all([open(), open()]);
  assert(first.every((result) => result.ok));
  assert.equal(creates, 1);
  assert.equal((await open()).ok, true);
  assert.equal(creates, 1);
  assert.deepEqual(activated, [1]);
  assert.deepEqual(focused, [2]);
});
