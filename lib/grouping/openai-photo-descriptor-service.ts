import { resolveGeneratedAt } from "@/lib/ai/listing-generation-shared";
import { requestOpenAiVision } from "@/lib/ai/openai-vision";
import { requireProviderModel } from "@/lib/ai/provider-config";
import { toDataUrl } from "@/lib/ai/vision-input";
import type {
  PhotoDescriptorImageInput,
  PhotoDescriptorService,
} from "@/lib/grouping/photo-descriptor-service";
import {
  buildFallbackDescriptorResult,
  buildPhotoDescriptorPrompt,
  parseDescriptorFromText,
  photoDescriptorSchema,
} from "@/lib/grouping/photo-descriptor-shared";

class OpenAiPhotoDescriptorService implements PhotoDescriptorService {
  async extract(input: PhotoDescriptorImageInput) {
    try {
      const result = await requestOpenAiVision({
        task: "grouping",
        model: requireProviderModel("grouping", "openai"),
        system: "You extract compact grouping descriptors from clothing photos and must return structured data only.",
        prompt: buildPhotoDescriptorPrompt(input),
        images: [toDataUrl(input.photoAsset.originalFilename, input.photoAsset.contentType, input.bytes)],
        schemaName: "photo_descriptor",
        schema: photoDescriptorSchema,
      });

      return {
        descriptor: parseDescriptorFromText(
          result.text,
          resolveGeneratedAt(result.createdAt),
          "openai",
          result.model
        ),
        provider: "openai",
        model: result.model,
      };
    } catch {
      return buildFallbackDescriptorResult(input);
    }
  }
}

export const openAiPhotoDescriptorService = new OpenAiPhotoDescriptorService();
