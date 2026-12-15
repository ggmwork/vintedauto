import type {
  ListingGenerationInput,
  ListingGenerationService,
} from "@/lib/ai/listing-generation-service";
import {
  buildCanonicalGenerationResult,
  buildListingPrompt,
  listingGenerationSchema,
  parseStructuredPayload,
  resolveGeneratedAt,
  selectRepresentativeImages,
} from "@/lib/ai/listing-generation-shared";
import { requestOpenAiVision } from "@/lib/ai/openai-vision";
import { getListingMaxImages, requireProviderModel } from "@/lib/ai/provider-config";
import { toDataUrl } from "@/lib/ai/vision-input";

class OpenAiListingGenerationService implements ListingGenerationService {
  async generate(input: ListingGenerationInput) {
    if (input.images.length === 0) {
      throw new Error("At least one image is required for generation.");
    }

    const model = input.modelOverride ?? requireProviderModel("listing", "openai");
    const images = selectRepresentativeImages(input.images, getListingMaxImages());
    const result = await requestOpenAiVision({
      task: "listing",
      model,
      system: "You generate Vinted listing drafts from product photos and must return structured data only.",
      prompt: buildListingPrompt({ ...input, images }, input.images.length),
      images: images.map((image) => toDataUrl(image.originalFilename, image.contentType, image.bytes)),
      schemaName: "listing_generation",
      schema: listingGenerationSchema,
    });

    let content: ReturnType<typeof parseStructuredPayload>;
    try {
      content = parseStructuredPayload(result.text);
    } catch {
      throw new Error("OpenAI returned invalid listing JSON.");
    }
    return buildCanonicalGenerationResult(
      "openai",
      result.model,
      resolveGeneratedAt(result.createdAt),
      content,
      input.metadata
    );
  }
}

export const openAiListingGenerationService =
  new OpenAiListingGenerationService();
