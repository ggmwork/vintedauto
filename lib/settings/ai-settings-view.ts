import "server-only";

import {
  getAiRouterMode,
  getAnthropicBaseUrl,
  getGroupingProviderConfig,
  getListingMaxImages,
  getListingProviderConfig,
  getLocalCliEnabled,
  getLocalCliEngine,
  getLocalCliModel,
  getOllamaBaseUrl,
  getOpenAiBaseUrl,
  getProviderTimeoutMs,
  getStoredAiSettingsSnapshot,
} from "@/lib/ai/provider-config";
import { readLocalModelDiscoveryCacheSync } from "@/lib/ai/local-model-discovery";

export function getAiSettingsViewModel() {
  const stored = getStoredAiSettingsSnapshot();
  const listing = getListingProviderConfig();
  const grouping = getGroupingProviderConfig();
  const localModels = readLocalModelDiscoveryCacheSync();
  const openAiKeys = [stored.openAiApiKey, process.env.OPENAI_API_KEY?.trim()];
  const redactOpenAiKeys = (message: string) => openAiKeys.reduce<string>(
    (redacted, key) => key ? redacted.replaceAll(key, "[redacted]") : redacted,
    message
  );
  const openAiTest = stored.lastTests.openai;
  const visionTest = stored.lastVisionTest;

  return {
    routerMode: getAiRouterMode(),
    tasks: {
      listing,
      grouping,
    },
    providers: {
      ollama: {
        baseUrl: getOllamaBaseUrl(),
        timeoutMs: getProviderTimeoutMs("ollama", "listing"),
        listingMaxImages: getListingMaxImages(),
      },
      openai: {
        baseUrl: getOpenAiBaseUrl(),
        apiMode: stored.openAiApiMode,
        timeoutMs: getProviderTimeoutMs("openai", "listing"),
        hasApiKey:
          Boolean(stored.openAiApiKey) || Boolean(process.env.OPENAI_API_KEY?.trim()),
      },
      anthropic: {
        baseUrl: getAnthropicBaseUrl(),
        timeoutMs: getProviderTimeoutMs("anthropic", "listing"),
        hasApiKey:
          Boolean(stored.anthropicApiKey) || Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      },
      localCli: {
        enabled: getLocalCliEnabled(),
        engine: getLocalCliEngine(),
        model: getLocalCliModel(),
        timeoutMs: getProviderTimeoutMs("local-cli", "listing"),
      },
    },
    lastTests: openAiTest ? {
      ...stored.lastTests,
      openai: { ...openAiTest, message: redactOpenAiKeys(openAiTest.message) },
    } : stored.lastTests,
    lastVisionTest: visionTest ? { ...visionTest, message: redactOpenAiKeys(visionTest.message) } : null,
    localModels,
    updatedAt: stored.updatedAt,
    storedFlags: {
      openAiApiKey: Boolean(stored.openAiApiKey),
      anthropicApiKey: Boolean(stored.anthropicApiKey),
    },
  };
}
