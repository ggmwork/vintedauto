import sharp from "sharp";

import { draftRepository } from "@/lib/drafts";
import { appendDraftImages, generateListingForDraft } from "@/lib/drafts/draft-listing";
import {
  buildVintedExtensionCorsHeaders,
  createVintedExtensionCorsOptionsResponse,
  isLocalVintedExtensionRequest,
} from "@/lib/vinted/extension-cors";
import { prepareVintedUploadImage } from "@/lib/vinted/image-upload.server";
import { hasPendingStockMarker, isNotionId, NotionStockError, readNotionStock } from "@/lib/vinted/notion-stock";
import type { Draft } from "@/types/draft";

const MB = 1024 * 1024;
const MAX_PHOTO_BYTES = 12 * MB;
const MAX_TOTAL_PHOTO_BYTES = 24 * MB;
const MAX_PHOTOS = 4;
const supportedFormats = new Map([
  ["image/jpeg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const generating = new Set<string>();

class PilotError extends Error {
  constructor(message: string, readonly status = 400, readonly draft?: Draft) {
    super(message);
  }
}

function json(payload: unknown, status = 200) {
  return Response.json(payload, {
    status,
    headers: buildVintedExtensionCorsHeaders({ "cache-control": "no-store" }),
  });
}

function draftView(draft: Draft) {
  return {
    id: draft.id,
    imageCount: draft.imageCount,
    generated: Boolean(draft.generation),
    reviewed: draft.status === "ready",
    title: draft.title ?? "",
    description: draft.description ?? "",
  };
}

function parseBody(request: Request, contentType: string, limit: number, multipart: boolean) {
  let size = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > limit) {
        throw new PilotError(
          multipart ? "Choose up to 24 MB of photos in total." : "The request is too large.",
          413
        );
      }
      controller.enqueue(chunk);
    },
  }));
  return new Response(body, { headers: { "content-type": contentType } });
}

async function preparePhotos(entries: FormDataEntryValue[]) {
  if (entries.length > MAX_PHOTOS) {
    throw new PilotError(`Choose up to ${MAX_PHOTOS} photos.`);
  }
  const files = entries.map((entry) => {
    if (typeof entry === "string" || entry.size === 0 || !supportedFormats.has(entry.type)) {
      throw new PilotError("Choose non-empty JPEG, PNG or WebP photos.");
    }
    if (entry.size > MAX_PHOTO_BYTES) {
      throw new PilotError("Each photo must be 12 MB or smaller.", 413);
    }
    return entry;
  });
  if (files.reduce((size, file) => size + file.size, 0) > MAX_TOTAL_PHOTO_BYTES) {
    throw new PilotError("Choose up to 24 MB of photos in total.", 413);
  }

  const prepared: File[] = [];
  for (const [index, file] of files.entries()) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      const info = await sharp(bytes, { limitInputPixels: 50_000_000 }).metadata();
      if (info.format !== supportedFormats.get(file.type) || (info.pages ?? 1) > 1) {
        throw new Error("Wrong image format or animated image.");
      }
      const image = await prepareVintedUploadImage({
        bytes,
        contentType: file.type,
        originalFilename: file.name,
        imageId: `photo-${index + 1}`,
        strict: true,
      });
      prepared.push(new File(
        [new Uint8Array(image.bytes)],
        image.filename.replace(/-vinted\.jpg$/, ".jpg"),
        { type: image.contentType }
      ));
    } catch {
      throw new PilotError(`Photo ${index + 1} could not be read. Choose a valid JPEG, PNG or WebP photo.`);
    }
  }
  return prepared;
}

async function loadStock(pageId?: string) {
  try {
    return await readNotionStock(pageId);
  } catch (error) {
    throw new PilotError(error instanceof Error ? error.message : "Could not load Notion Stock.", 503);
  }
}

function pendingInboxGroups(drafts: Draft[]) {
  return drafts.flatMap((draft) =>
    draft.inboxStockItemId && draft.notionStockAttempt && !draft.notionStockPageId
      ? [{ itemId: draft.inboxStockItemId, title: draft.notionStockAttempt.product }]
      : []
  );
}

async function generate(form: FormData) {
  const selection = form.get("pageId");
  if (!isNotionId(selection)) throw new PilotError("Select an item from the Notion queue.");
  const pageId = selection.toLowerCase();
  if (generating.has(pageId)) {
    throw new PilotError("Generation is already running for this item. Try again shortly.", 409);
  }

  generating.add(pageId);
  try {
    const [stockItem] = await loadStock(pageId);
    if (!stockItem) {
      throw new PilotError("This item is no longer in Preparar. Reload the queue and select another item.", 409);
    }
    const drafts = await draftRepository.list();
    const existing = drafts.find((draft) => draft.notionStockPageId === pageId);
    // A pending Inbox page can be renamed before it is linked locally.
    if (existing?.inboxStockItemId || await hasPendingStockMarker(
      pageId, pendingInboxGroups(drafts).map((group) => group.itemId)
    )) {
      throw new PilotError("Open this draft from New from Inbox.", 409);
    }
    if (existing?.generation) return existing;

    const photos = await preparePhotos(form.getAll("photos"));
    if (existing?.imageCount && photos.length) {
      throw new PilotError("Photos are already attached. Retry with the saved photos.", 409, existing);
    }
    if (!existing?.imageCount && !photos.length) {
      throw new PilotError("Choose at least one photo before generating.");
    }

    const linked = existing ?? await draftRepository.create({ notionStockPageId: pageId });
    let draft = await draftRepository.getById(linked.id);
    if (!draft) throw new PilotError("The local draft was removed. Reload the queue.", 409);
    if (draft.generation) return draft;
    if (!draft.imageCount) {
      try {
        draft = await appendDraftImages(draft, photos);
      } catch {
        throw new PilotError("Could not save the photos locally. Check app storage and retry.", 500, draft);
      }
    }
    try {
      return (await generateListingForDraft(draft, { ...draft.metadata, notes: stockItem.name })).draft;
    } catch {
      throw new PilotError("Generation could not finish. Check the configured listing AI and local storage, then retry.", 502, draft);
    }
  } finally {
    generating.delete(pageId);
  }
}

async function save(input: { pageId?: unknown; draftId?: unknown; title?: unknown; description?: unknown }) {
  if (!isNotionId(input.pageId) || !isNotionId(input.draftId)) {
    throw new PilotError("Select a Notion item with a generated draft.");
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!title || title.length > 100 || !description || description.length > 2000) {
    throw new PilotError("Enter a title of 1–100 characters and a description of 1–2,000 characters.");
  }

  const draft = await draftRepository.getById(input.draftId);
  if (draft?.inboxStockItemId) {
    throw new PilotError("Open this draft from New from Inbox to save edits.", 409);
  }
  if (draft?.notionStockPageId !== input.pageId || !draft.generation || !draft.imageCount) {
    throw new PilotError("Generate the draft for this item before saving.", 409);
  }
  if (draft.status === "listed" || draft.status === "sold") {
    throw new PilotError("This draft has already been marked listed or sold in the local app.", 409);
  }
  try {
    return await draftRepository.update(draft.id, { title, description, status: "ready" });
  } catch {
    throw new PilotError("Could not save the edits locally. Check app storage and retry.", 500);
  }
}

export function OPTIONS() {
  return createVintedExtensionCorsOptionsResponse();
}

export async function POST(request: Request) {
  if (!isLocalVintedExtensionRequest(request)) {
    return json({ error: "Open the local Chrome extension to use the Notion queue." }, 403);
  }
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  const multipart = mediaType === "multipart/form-data";
  if (!multipart && mediaType !== "application/json") {
    return json({ error: "Invalid Notion queue request type." }, 415);
  }
  const limit = multipart ? MAX_TOTAL_PHOTO_BYTES + 64 * 1024 : 32 * 1024;
  if (Number(request.headers.get("content-length")) > limit) {
    return json({ error: multipart ? "Choose up to 24 MB of photos in total." : "The request is too large." }, 413);
  }

  try {
    const body = parseBody(request, contentType, limit, multipart);
    if (multipart) {
      const form = await body.formData().catch((error: unknown) => {
        throw error instanceof PilotError ? error : new PilotError("Could not read the uploaded photos.");
      });
      return json({ draft: draftView(await generate(form)) });
    }
    const input = await body.json().catch((error: unknown) => {
      throw error instanceof PilotError ? error : new PilotError("Invalid Notion queue request.");
    });
    if (input?.action === "list") {
      const [items, drafts] = await Promise.all([loadStock(), draftRepository.list()]);
      const linked = new Map(drafts.map((draft) => [draft.notionStockPageId, draft]));
      const pending = pendingInboxGroups(drafts);
      const queue = [];
      for (const item of items) {
        const draft = linked.get(item.pageId);
        const candidates = pending.filter((group) => group.title === item.name);
        if (draft?.inboxStockItemId || await hasPendingStockMarker(item.pageId, candidates.map((group) => group.itemId))) {
          queue.push({ ...item, fromInbox: true, draft: null });
        } else {
          queue.push({ ...item, draft: draft ? draftView(draft) : null });
        }
      }
      return json({ items: queue });
    }
    if (input?.action === "save") return json({ draft: draftView(await save(input)) });
    throw new PilotError("Invalid Notion queue action.");
  } catch (error) {
    if (error instanceof PilotError) {
      return json({ error: error.message, draft: error.draft && draftView(error.draft) }, error.status);
    }
    if (error instanceof NotionStockError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Could not read or write local draft storage. Check the local app and retry." }, 500);
  }
}
