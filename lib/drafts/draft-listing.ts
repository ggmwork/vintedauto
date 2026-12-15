import { randomUUID } from "node:crypto";

import { getListingGenerationService } from "@/lib/ai";
import { draftRepository } from "@/lib/drafts";
import { draftImageStorage } from "@/lib/storage";
import type { DraftDetail, DraftImage } from "@/types/draft";

export async function appendDraftImages(draft: DraftDetail, files: File[]) {
  const uploads = await Promise.allSettled(
    files.map(async (file, index): Promise<DraftImage> => {
      const imageId = randomUUID();
      const storedImage = await draftImageStorage.upload({
        draftId: draft.id,
        imageId,
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        bytes: await file.arrayBuffer(),
      });

      return {
        id: imageId,
        draftId: draft.id,
        storagePath: storedImage.storagePath,
        originalFilename: file.name || `image-${index + 1}`,
        sortOrder: draft.images.length + index,
        contentType: file.type || null,
        sizeBytes: storedImage.sizeBytes,
        width: storedImage.width,
        height: storedImage.height,
      };
    })
  );

  const uploadedImages = uploads.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const failedUpload = uploads.find((result) => result.status === "rejected");
  try {
    if (failedUpload) throw failedUpload.reason;
    return await draftRepository.attachImages({
      draftId: draft.id,
      images: [...draft.images, ...uploadedImages],
    });
  } catch (error) {
    await Promise.allSettled(uploadedImages.map((image) => draftImageStorage.remove(image.storagePath)));
    throw error;
  }
}

export async function generateListingForDraft(draft: DraftDetail, metadata = draft.metadata) {
  const images = await Promise.all(
    draft.images.map(async (image) => ({
      originalFilename: image.originalFilename,
      contentType: image.contentType,
      bytes: await draftImageStorage.read(image.storagePath),
    }))
  );
  const generation = await getListingGenerationService().generate({
    draftId: draft.id,
    images,
    metadata,
    preferredLanguage: "pt",
    currency: "EUR",
    marketplace: "vinted",
  });

  const updatedDraft = await draftRepository.saveGeneration({ draftId: draft.id, generation });
  return { generation, draft: updatedDraft };
}
