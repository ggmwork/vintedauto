import { NextResponse } from "next/server";

import { draftRepository } from "@/lib/drafts";
import {
  applyVintedExtensionCors,
  createVintedExtensionCorsOptionsResponse,
} from "@/lib/vinted/extension-cors";
import { createVintedHandoffPayload } from "@/lib/vinted/handoff";
import { inboxAccessError, inboxAccessStatus, inboxExtensionHeaders, isInboxPilotRequest } from "@/lib/vinted/inbox-extension-auth";

export function OPTIONS(request: Request) {
  if (new URL(request.url).searchParams.get("scope") === "photos-and-copy") {
    return new Response(null, { status: 204, headers: inboxExtensionHeaders() });
  }
  return createVintedExtensionCorsOptionsResponse();
}

export async function GET(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ draftId: string }>;
  }
) {
  const { draftId } = await params;
  const draft = await draftRepository.getById(draftId);

  if (!draft) {
    return applyVintedExtensionCors(
      NextResponse.json(
        {
          error: "Draft not found.",
        },
        {
          status: 404,
          headers: {
            "cache-control": "no-store",
          },
        }
      )
    );
  }

  const url = new URL(request.url);
  const inbox = isInboxPilotRequest(request, draft);
  if (inbox) {
    const status = inboxAccessStatus(request);
    if (status !== 200) return inboxAccessError(status);
  }
  const payload = createVintedHandoffPayload(draft, {
    origin: url.origin,
    photosAndCopy: url.searchParams.get("scope") === "photos-and-copy",
  });

  return applyVintedExtensionCors(
    NextResponse.json(payload, {
      headers: {
        "cache-control": "no-store",
      },
    })
  );
}
