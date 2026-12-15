import { draftRepository } from "@/lib/drafts";
import { appendDraftImages, generateListingForDraft } from "@/lib/drafts/draft-listing";
import { getWatchedSessionDetail } from "@/lib/inbox/inbox-service";
import { photoAssetStorage } from "@/lib/intake";
import { draftImageStorage } from "@/lib/storage";
import { inboxAccessError, inboxAccessStatus, inboxExtensionHeaders } from "@/lib/vinted/inbox-extension-auth";
import { prepareVintedUploadImage } from "@/lib/vinted/image-upload.server";
import {
  createStockPage, findCreatedStockPage, getStockChoices, getStockWriteConnection, isNotionId, NotionStockError,
} from "@/lib/vinted/notion-stock";
import { ensureInboxWatcherRunning, getInboxWatcherSnapshot, scanInboxWatcherNow } from "@/lib/watcher";
import type { Draft, NotionStockAttempt } from "@/types/draft";
import type { PhotoAsset, StudioSessionDetail } from "@/types/intake";

declare global {
  var __vintedautoInboxStockOperations: Set<string> | undefined;
}
const operations = globalThis.__vintedautoInboxStockOperations ??= new Set();

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: inboxExtensionHeaders() });
}

class InboxError extends Error {
  constructor(message: string, readonly status = 400, readonly draft?: Draft) {
    super(message);
  }
}

function draftView(draft: Draft) {
  return {
    id: draft.id,
    title: draft.title ?? "",
    description: draft.description ?? "",
    generated: Boolean(draft.generation),
    pageId: draft.notionStockPageId ?? null,
    canFill: Boolean(draft.notionStockPageId && draft.status === "ready"),
    pending: Boolean(draft.notionStockAttempt && !draft.notionStockPageId),
    stock: draft.notionStockAttempt && {
      product: draft.notionStockAttempt.product,
      categoryId: draft.notionStockAttempt.categoryId,
      quantity: draft.notionStockAttempt.quantity,
      notes: draft.notionStockAttempt.notes,
    },
  };
}

function groupPhotos(session: StudioSessionDetail, itemId: string) {
  return session.photoAssets
    .filter((photo) => photo.stockItemId === itemId)
    .sort((left, right) => left.sortOrder - right.sortOrder);
}

async function loadInbox() {
  const watcher = await getInboxWatcherSnapshot();
  let warning = watcher.config.enabled ? "" : "The Inbox watcher is paused. Previously imported groups are available.";
  if (watcher.config.enabled) {
    try {
      await ensureInboxWatcherRunning();
      await scanInboxWatcherNow({ respectPause: true });
      if ((await getInboxWatcherSnapshot()).health === "scanning") {
        warning = "Inbox is still scanning. Reload shortly for new groups.";
      }
    } catch {
      warning = "Could not scan the watched Inbox. Check that the folder is available, then reload.";
    }
  }

  const session = await getWatchedSessionDetail(watcher.config.folderPath);
  const drafts = (await draftRepository.list()).filter((draft) => draft.inboxStockItemId);
  const byGroup = new Map(drafts.map((draft) => [draft.inboxStockItemId, draft]));
  return {
    warning,
    items: session?.stockItems.flatMap((item) => {
      if (item.sourceMethod !== "folder_rule") return [];
      const photos = groupPhotos(session, item.id);
      const draft = byGroup.get(item.id);
      const folder = photos[0]?.relativePath?.split("/")[0] ?? item.name;
      return photos.length ? [{
        id: item.id,
        name: item.name,
        folder,
        photos: photos.map((photo) => photo.originalFilename),
        draft: draft ? draftView(draft) : null,
      }] : [];
    }) ?? [],
  };
}

async function readSourcePhotos(photos: PhotoAsset[]) {
  try {
    return await Promise.all(photos.map((photo) => photoAssetStorage.read(photo.storagePath)));
  } catch {
    throw new InboxError("The local photos for this Inbox group could not be read. Check the app database and retry.", 422);
  }
}

async function getInboxGroup(itemId: string) {
  const watcher = await getInboxWatcherSnapshot();
  const session = await getWatchedSessionDetail(watcher.config.folderPath);
  const item = session?.stockItems.find((entry) => entry.id === itemId && entry.sourceMethod === "folder_rule");
  return session && item ? { session, item } : null;
}

async function generate(itemId: string) {
  const group = await getInboxGroup(itemId);
  if (!group) throw new InboxError("Reload Inbox and select an imported photo group.", 404);
  const { session, item } = group;

  let linked = (await draftRepository.list()).find((draft) => draft.inboxStockItemId === itemId);
  if (linked?.generation) return linked;
  const photos = groupPhotos(session, itemId);
  if (!photos.length) throw new InboxError("The Inbox group has no stored photos.", 422);

  const candidate = !linked && item.draftId ? await draftRepository.getById(item.draftId) : null;
  if (candidate?.status === "listed" || candidate?.status === "sold") {
    throw new InboxError("This Inbox group already has a draft marked listed or sold.", 409);
  }
  if (candidate?.notionStockPageId) {
    throw new InboxError("This Inbox group already has a draft linked to Notion. Open that item in Preparar.", 409);
  }
  if (candidate && !candidate.inboxStockItemId && candidate.imageCount === photos.length &&
      candidate.images.every((image, index) => image.originalFilename === photos[index].originalFilename)) {
    const originals = await readSourcePhotos(photos);
    const matches = await Promise.all(candidate.images.map(async (image, index) => {
      const bytes = await draftImageStorage.read(image.storagePath).catch(() => null);
      return bytes !== null && Buffer.from(bytes).equals(originals[index]);
    }));
    if (matches.every(Boolean)) {
      linked = await draftRepository.update(candidate.id, { inboxStockItemId: itemId, inboxStockAdopted: true });
      if (linked.generation) return linked;
    }
  }

  linked ??= await draftRepository.create({ inboxStockItemId: itemId });
  let draft = await draftRepository.getById(linked.id);
  if (!draft) throw new InboxError("The local draft is missing. Reload Inbox and retry.", 409);
  if (!draft.imageCount) {
    const originals = await readSourcePhotos(photos);
    const prepared: File[] = [];
    for (const [index, photo] of photos.entries()) {
      try {
        const image = await prepareVintedUploadImage({
          bytes: originals[index], contentType: photo.contentType,
          originalFilename: photo.originalFilename, imageId: photo.id, strict: true,
        });
        prepared.push(new File([new Uint8Array(image.bytes)], image.filename.replace(/-vinted\.jpg$/, ".jpg"), {
          type: image.contentType,
        }));
      } catch {
        throw new InboxError(`Could not prepare ${photo.originalFilename}. Use a decodable image in this Inbox group.`, 422, draft);
      }
    }
    try {
      draft = await appendDraftImages(draft, prepared);
    } catch {
      throw new InboxError("Could not save the draft photos locally. Check app storage and retry.", 500, draft);
    }
  }
  try {
    return (await generateListingForDraft(draft)).draft;
  } catch {
    throw new InboxError("Generation could not finish. Check the configured listing AI and retry.", 502, draft);
  }
}

function textField(value: unknown, limit: number, label: string, required = true) {
  const text = typeof value === "string" ? value.trim() : "";
  if ((required && !text) || text.length > limit) {
    throw new InboxError(`${label} must be ${required ? "1" : "0"}–${limit} characters.`);
  }
  return text;
}

async function save(itemId: string, input: Record<string, unknown>) {
  const draft = isNotionId(input.draftId) ? await draftRepository.getById(input.draftId) : null;
  if (!draft || draft.inboxStockItemId !== itemId || !draft.generation || !draft.imageCount) {
    throw new InboxError("Generate a draft for this Inbox group before saving.", 409);
  }
  if (draft.status === "listed" || draft.status === "sold") {
    throw new InboxError("This draft is already marked listed or sold.", 409);
  }
  if (draft.notionStockPageId) {
    if (input.title === undefined && input.description === undefined) return draft;
    const title = textField(input.title, 100, "Vinted title");
    const description = textField(input.description, 2000, "Vinted description");
    return draftRepository.update(draft.id, { title, description, status: "ready" });
  }

  const connection = getStockWriteConnection();
  if (draft.notionStockAttempt) {
    // Validate copy before the Notion lookup so bad input gives a clear 400 error.
    const title = input.title === undefined ? undefined : textField(input.title, 100, "Vinted title");
    const description = input.description === undefined ? undefined : textField(input.description, 2000, "Vinted description");
    try {
      const pageId = await findCreatedStockPage(connection, itemId, draft.notionStockAttempt);
      return await draftRepository.update(draft.id, {
        notionStockPageId: pageId,
        status: "ready",
        ...(title === undefined ? {} : { title }),
        ...(description === undefined ? {} : { description }),
      });
    } catch (error) {
      throw new InboxError(
        error instanceof NotionStockError ? error.message : "A Stock page was found. Try Check Stock save again to finish linking it locally.",
        error instanceof NotionStockError ? error.status : 500,
        draft
      );
    }
  }

  const title = textField(input.title, 100, "Vinted title");
  const description = textField(input.description, 2000, "Vinted description");
  const product = textField(input.product, 2000, "Stock product name");
  const notes = textField(input.notes, 2000, "Stock notes", false);
  const quantity = input.quantity ?? null;
  if (quantity !== null && (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1)) {
    throw new InboxError("Enter a positive whole-number quantity or leave it blank.");
  }
  const choices = await getStockChoices(connection);
  const categoryId = input.categoryId === "" || input.categoryId == null ? null : input.categoryId;
  if (categoryId !== null && (typeof categoryId !== "string" || !choices.categories.some((option) => option.id === categoryId))) {
    throw new InboxError("Choose a current Stock category or leave it blank.");
  }
  const group = await getInboxGroup(itemId);
  if (!group || !groupPhotos(group.session, itemId).length) {
    throw new InboxError("This Inbox group is no longer available. Reload Inbox and select an imported group.", 409);
  }
  if (draft.inboxStockAdopted && group.item.draftId !== draft.id) {
    throw new InboxError("The Inbox group's draft link changed. Reload Inbox before saving.", 409);
  }
  const attempt: NotionStockAttempt = { sourceId: connection.sourceId, product, categoryId, quantity, notes };
  const pending = await draftRepository.update(draft.id, { title, description, notionStockAttempt: attempt });
  try {
    const pageId = await createStockPage(connection, itemId, attempt, choices);
    return await draftRepository.update(draft.id, { notionStockPageId: pageId, status: "ready" });
  } catch (error) {
    if (error instanceof NotionStockError && error.rejectedWrite) {
      const retry = await draftRepository.update(draft.id, { notionStockAttempt: null });
      throw new InboxError(error.message, error.status, retry);
    }
    throw new InboxError(
      error instanceof NotionStockError ? error.message : "Stock may have saved. Use Check Stock save to finish linking it locally.",
      error instanceof NotionStockError ? error.status : 500,
      pending
    );
  }
}

async function discard(itemId: string, input: Record<string, unknown>) {
  const draft = isNotionId(input.draftId) ? await draftRepository.getById(input.draftId) : null;
  if (!draft || draft.inboxStockItemId !== itemId) {
    throw new InboxError("Generate a draft for this Inbox group before saving.", 409);
  }
  if (draft.notionStockPageId || !draft.notionStockAttempt) return draft;
  return draftRepository.update(draft.id, { notionStockAttempt: null });
}

async function readInput(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new InboxError("Expected an Inbox JSON request.", 415);
  }
  let size = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > 32 * 1024) throw new InboxError("The Inbox request is too large.", 413);
      controller.enqueue(chunk);
    },
  }));
  const input = await new Response(body).json().catch((error: unknown) => {
    throw error instanceof InboxError ? error : new InboxError("Invalid Inbox request.");
  });
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new InboxError("Invalid Inbox request.");
  return input as Record<string, unknown>;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: inboxExtensionHeaders() });
}

export async function POST(request: Request) {
  const status = inboxAccessStatus(request);
  if (status !== 200) return inboxAccessError(status);

  try {
    const input = await readInput(request);
    if (input.action === "list") return json(await loadInbox());
    if (input.action === "choices") {
      const { categories } = await getStockChoices(getStockWriteConnection());
      return json({ categories });
    }
    if (!isNotionId(input.itemId) || (input.action !== "generate" && input.action !== "save" && input.action !== "discard")) {
      throw new InboxError("Select a valid Inbox group.");
    }
    const itemId = input.itemId.toLowerCase();
    if (operations.has(itemId)) throw new InboxError("This Inbox group is busy. Wait and retry.", 409);
    operations.add(itemId);
    try {
      const draft = input.action === "generate"
        ? await generate(itemId)
        : input.action === "discard"
          ? await discard(itemId, input)
          : await save(itemId, input);
      return json({ draft: draftView(draft) });
    } finally {
      operations.delete(itemId);
    }
  } catch (error) {
    if (error instanceof InboxError || error instanceof NotionStockError) {
      return json({ error: error.message, draft: error instanceof InboxError && error.draft ? draftView(error.draft) : undefined }, error.status);
    }
    return json({ error: "Could not read or write local Inbox storage. Check the app and retry." }, 500);
  }
}
