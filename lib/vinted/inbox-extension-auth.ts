import "server-only";

import { timingSafeEqual } from "node:crypto";

import {
  buildVintedExtensionCorsHeaders, isLocalVintedExtensionRequest,
} from "@/lib/vinted/extension-cors";
import type { Draft } from "@/types/draft";

export function isInboxPilotRequest(request: Request, draft: Draft) {
  return Boolean(draft.inboxStockItemId) && (
    !draft.inboxStockAdopted || new URL(request.url).searchParams.get("scope") === "photos-and-copy"
  );
}

export function inboxAccessStatus(request: Request) {
  if (!isLocalVintedExtensionRequest(request, { allowOmittedOrigin: request.method === "GET" })) return 403;
  const token = process.env.VINTEDAUTO_INBOX_EXTENSION_TOKEN?.trim();
  if (!token || !/^[A-Za-z0-9_-]{43,}$/.test(token)) return 503;
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return sent.length === expected.length && timingSafeEqual(sent, expected) ? 200 : 401;
}

export function inboxExtensionHeaders() {
  const headers = buildVintedExtensionCorsHeaders({ "cache-control": "no-store" });
  headers.set("access-control-allow-headers", "content-type, authorization");
  return headers;
}

export function inboxAccessError(status: number) {
  const error = status === 503 ? "Configure VINTEDAUTO_INBOX_EXTENSION_TOKEN in the local app."
    : status === 401 ? "Enter the local Inbox access key to continue."
    : "Open the local Chrome extension.";
  return Response.json({ error }, { status, headers: inboxExtensionHeaders() });
}
