import "server-only";

import type { NotionStockAttempt } from "@/types/draft";

const NOTION_VERSION = "2026-03-11";

function notionRequest(endpoint: string | URL, token: string, body?: object) {
  return fetch(endpoint instanceof URL ? endpoint : `https://api.notion.com/v1/${endpoint}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${token}`,
      "notion-version": NOTION_VERSION,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
}

export function isNotionId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

interface StockPage {
  object?: string;
  id?: string;
  in_trash?: boolean;
  is_archived?: boolean;
  properties?: {
    Produto?: { title?: { plain_text?: string }[] };
    Estado?: { select?: { name?: string } | null };
  };
}

function getStockReadConnection() {
  const token = process.env.NOTION_STOCK_READ_TOKEN?.trim();
  const sourceId = process.env.NOTION_STOCK_DATA_SOURCE_ID?.trim();
  if (!token || !isNotionId(sourceId)) {
    throw new Error("Set NOTION_STOCK_READ_TOKEN and NOTION_STOCK_DATA_SOURCE_ID in the local app.");
  }
  return { token, sourceId };
}

export async function readNotionStock(selectedPageId?: string) {
  const { token, sourceId } = getStockReadConnection();
  const url = new URL(`https://api.notion.com/v1/data_sources/${sourceId}/query`);
  url.searchParams.append("filter_properties", "Produto");
  url.searchParams.append("filter_properties", "Estado");

  const items: { pageId: string; name: string }[] = [];
  let cursor: string | undefined;
  do {
    const response = await notionRequest(url, token, {
        filter: { property: "Estado", select: { equals: "Preparar" } },
        sorts: [{ property: "Data Publicação", direction: "descending" }],
        start_cursor: cursor,
    }).catch(() => {
      throw new Error("Could not reach Notion. Check the connection and try again.");
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new Error("Notion denied Stock access. Check the local token, source ID and database connection.");
    }
    if (!response.ok) {
      throw new Error(`Could not read the Notion Stock queue (HTTP ${response.status}).`);
    }

    const data = await response.json().catch(() => null) as {
      results?: StockPage[];
      has_more?: boolean;
      next_cursor?: string | null;
    } | null;
    if (!Array.isArray(data?.results) ||
        (data.has_more && (typeof data.next_cursor !== "string" || !data.next_cursor || data.next_cursor === cursor))) {
      throw new Error("Notion returned an invalid Stock queue response.");
    }

    for (const page of data.results) {
      if (page?.object !== "page" || !isNotionId(page.id) || page.in_trash || page.is_archived ||
          page.properties?.Estado?.select?.name !== "Preparar") {
        continue;
      }
      const title = page.properties.Produto?.title;
      const name = Array.isArray(title) ? title.map((part) => part?.plain_text).join("").trim() : "";
      if (!name) continue;
      const pageId = page.id.toLowerCase();
      if (selectedPageId === pageId) return [{ pageId, name }];
      if (!selectedPageId) items.push({ pageId, name });
    }
    cursor = data.has_more ? data.next_cursor ?? undefined : undefined;
  } while (cursor);

  return items;
}

export class NotionStockError extends Error {
  constructor(message: string, readonly status = 502, readonly rejectedWrite = false) {
    super(message);
  }
}

export function getStockWriteConnection() {
  const token = process.env.NOTION_STOCK_WRITE_TOKEN?.trim();
  const sourceId = process.env.NOTION_STOCK_DATA_SOURCE_ID?.trim();
  if (!token || !isNotionId(sourceId)) {
    throw new NotionStockError("Set NOTION_STOCK_WRITE_TOKEN and NOTION_STOCK_DATA_SOURCE_ID in the local app.", 503);
  }
  return { token, sourceId: sourceId.toLowerCase() };
}

type Connection = ReturnType<typeof getStockWriteConnection>;
type Option = { id: string; name: string };

export interface NotionInventoryItem {
  pageId: string;
  name: string;
  state: string | null;
  category: string | null;
  quantity: number | null;
  price: number | null;
}

export async function readNotionInventory() {
  const connection = getStockReadConnection();
  const schema = await stockRequest(connection, `data_sources/${connection.sourceId}`);
  if (schema?.object !== "data_source" || !isNotionId(schema.id) || schema.id.toLowerCase() !== connection.sourceId.toLowerCase() ||
      schema.properties?.Produto?.type !== "title") {
    throw new NotionStockError("Notion Stock is missing its product title field.");
  }
  const properties = schema.properties;
  const fields = {
    state: properties.Estado?.type === "select",
    category: properties.Categoria?.type === "select",
    quantity: properties["Qtd Stock"]?.type === "number",
    price: properties["Preço Listado"]?.type === "number",
  };
  const query = new URL(`https://api.notion.com/v1/data_sources/${connection.sourceId}/query`);
  for (const name of [
    "Produto", ...(fields.state ? ["Estado"] : []), ...(fields.category ? ["Categoria"] : []),
    ...(fields.quantity ? ["Qtd Stock"] : []), ...(fields.price ? ["Preço Listado"] : []),
  ]) query.searchParams.append("filter_properties", name);

  const items = new Map<string, NotionInventoryItem>();
  const selection = (value: unknown) => typeof value === "string" && value.trim() ? value : null;
  const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
  let cursor: string | undefined;
  const cursors = new Set<string>();
  do {
    const page = await stockRequest(connection, query.toString().replace("https://api.notion.com/v1/", ""), {
      page_size: 100, ...(cursor ? { start_cursor: cursor } : {}),
    });
    if (!Array.isArray(page?.results) || typeof page.has_more !== "boolean" ||
        (page.has_more && (typeof page.next_cursor !== "string" || !page.next_cursor || cursors.has(page.next_cursor)))) {
      throw new NotionStockError("Notion returned an incomplete inventory response. Reload to try again.");
    }
    for (const entry of page.results) {
      if (entry?.object !== "page" || !isNotionId(entry.id)) {
        throw new NotionStockError("Notion returned an invalid inventory item. Reload to try again.");
      }
      if (entry.archived || entry.is_archived || entry.in_trash) continue;
      const props = entry.properties ?? {};
      const title = props.Produto?.title;
      const name = Array.isArray(title)
        ? title.map((part: { plain_text?: unknown }) => typeof part?.plain_text === "string" ? part.plain_text : "").join("").trim()
        : "";
      const pageId = entry.id.toLowerCase();
      items.set(pageId, {
        pageId, name,
        state: fields.state ? selection(props.Estado?.select?.name) : null,
        category: fields.category ? selection(props.Categoria?.select?.name) : null,
        quantity: fields.quantity ? number(props["Qtd Stock"]?.number) : null,
        price: fields.price ? number(props["Preço Listado"]?.number) : null,
      });
    }
    cursor = page.has_more ? page.next_cursor : undefined;
    if (cursor) cursors.add(cursor);
  } while (cursor);
  return { items: [...items.values()], fields };
}

async function stockRequest(connection: Connection, endpoint: string, body?: object, create = false) {
  const response = await notionRequest(endpoint, connection.token, body).catch(() => {
    throw new NotionStockError(create
      ? "Notion did not confirm the create. Use Check Stock save to look for the page."
      : "Could not reach Notion. Check the connection and try again.");
  });
  if (response.status === 401 || response.status === 403 || response.status === 404) {
    throw new NotionStockError(
      create
        ? "Notion denied Stock access. Check the connection, database sharing, and Read and Insert content permissions."
        : "Notion denied Stock read access. Check the connection, database sharing, and Read content permission.",
      403,
      create
    );
  }
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));
    const wait = Number.isInteger(seconds) && seconds > 0 ? ` ${seconds} seconds` : " a moment";
    throw new NotionStockError(`Notion is rate limiting Stock. Wait${wait} and try again.`, 429, create);
  }
  if (response.status === 400 && create) {
    throw new NotionStockError("Notion rejected the Stock fields. Reload Stock fields and check the selections.", 422, true);
  }
  if (!response.ok) {
    throw new NotionStockError(create
      ? "Notion did not confirm the create. Use Check Stock save to look for the page."
      : `Could not read Notion Stock (HTTP ${response.status}).`);
  }
  return response.json().catch(() => null);
}

export async function getStockChoices(connection: Connection) {
  const schema = await stockRequest(connection, `data_sources/${connection.sourceId}`);
  const properties = schema?.properties;
  if (schema?.object !== "data_source" || !isNotionId(schema.id) ||
      schema.id.toLowerCase() !== connection.sourceId ||
      properties?.Produto?.type !== "title" ||
      properties?.Notas?.type !== "rich_text" ||
      properties?.["Qtd Stock"]?.type !== "number") {
    throw new NotionStockError("The Notion Stock schema is missing an expected property.");
  }
  function options(name: string): Option[] {
    const property = properties[name];
    if (property?.type !== "select" || !Array.isArray(property.select?.options)) {
      throw new NotionStockError(`Notion Stock is missing the ${name} select field.`);
    }
    return property.select.options.filter((option: Partial<Option> | null) =>
      typeof option?.id === "string" && Boolean(option.id) && typeof option.name === "string"
    );
  }
  const categories = options("Categoria");
  const state = options("Estado").find((option) => option.name === "Preparar");
  const listingState = options("Estado Anúncio").find((option) => option.name === "Sem anúncio");
  if (!state || !listingState) {
    throw new NotionStockError("Notion Stock must include Preparar and Sem anúncio in its state fields.");
  }
  return { categories, state, listingState };
}

function inboxMarker(itemId: string) {
  return `Sales Studio inbox group ${itemId}`;
}

export async function createStockPage(
  connection: Connection,
  itemId: string,
  attempt: NotionStockAttempt,
  choices: Awaited<ReturnType<typeof getStockChoices>>
) {
  const richText = (content: string) => [{ type: "text", text: { content } }];
  const data = await stockRequest(connection, "pages", {
    parent: { type: "data_source_id", data_source_id: attempt.sourceId },
    properties: {
      Produto: { title: richText(attempt.product) },
      Estado: { select: { id: choices.state.id } },
      "Estado Anúncio": { select: { id: choices.listingState.id } },
      ...(attempt.categoryId ? { Categoria: { select: { id: attempt.categoryId } } } : {}),
      ...(attempt.quantity !== null ? { "Qtd Stock": { number: attempt.quantity } } : {}),
      ...(attempt.notes ? { Notas: { rich_text: richText(attempt.notes) } } : {}),
    },
    children: [{ type: "paragraph", paragraph: { rich_text: richText(inboxMarker(itemId)) } }],
  }, true);
  if (data?.object !== "page" || !isNotionId(data.id) || !isNotionId(data.parent?.data_source_id) ||
      data.parent.data_source_id.toLowerCase() !== attempt.sourceId) {
    throw new NotionStockError("Notion returned an unconfirmed page response. Use Check Stock save to look for the page.");
  }
  return data.id.toLowerCase();
}

async function* stockResults<T>(connection: Connection, endpoint: string, query?: object) {
  let cursor: string | undefined;
  do {
    const page = await stockRequest(
      connection,
      query || !cursor ? endpoint : `${endpoint}?start_cursor=${encodeURIComponent(cursor)}`,
      query ? { ...query, start_cursor: cursor } : undefined
    );
    if (!Array.isArray(page?.results) ||
        (page.has_more && (typeof page.next_cursor !== "string" || !page.next_cursor || page.next_cursor === cursor))) {
      throw new NotionStockError("Notion returned an invalid response while checking the Stock save.");
    }
    yield* page.results as T[];
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
}

async function pageHasInboxMarker(connection: Connection, pageId: string, markers: ReadonlySet<string>) {
  for await (const block of stockResults<{ type?: string; paragraph?: { rich_text?: { plain_text?: string }[] } }>(
    connection, `blocks/${pageId}/children`
  )) {
    const text = block?.paragraph?.rich_text;
    if (block?.type === "paragraph" && Array.isArray(text) &&
        markers.has(text.map((entry) => entry?.plain_text).join(""))) return true;
  }
  return false;
}

export async function hasPendingStockMarker(pageId: string, itemIds: string[]) {
  return itemIds.length > 0 && pageHasInboxMarker(
    getStockReadConnection(), pageId, new Set(itemIds.map(inboxMarker))
  );
}

export async function findCreatedStockPage(connection: Connection, itemId: string, attempt: NotionStockAttempt) {
  if (connection.sourceId !== attempt.sourceId) {
    throw new NotionStockError("Use the original Stock data source to check this save.", 409);
  }
  const matches: string[] = [];
  const markers = new Set([inboxMarker(itemId)]);
  for await (const page of stockResults<StockPage>(connection, `data_sources/${attempt.sourceId}/query?filter_properties=Produto`, {
    filter: { property: "Produto", title: { equals: attempt.product } },
  })) {
    if (page?.object !== "page" || !isNotionId(page.id)) continue;
    if (await pageHasInboxMarker(connection, page.id, markers)) matches.push(page.id.toLowerCase());
  }
  if (matches.length !== 1) {
    throw new NotionStockError(
      matches.length
        ? "Multiple Stock pages match this group. Review the duplicates in Notion."
        : "No matching Stock page is visible yet. Check again later or review the original title in Notion.",
      409
    );
  }
  return matches[0];
}

