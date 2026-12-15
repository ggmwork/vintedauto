import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";

import { getListingGenerationService, getPhotoDescriptorService } from "@/lib/ai";
import type { ListingGenerationInput } from "@/lib/ai/listing-generation-service";
import { listingGenerationSchema } from "@/lib/ai/listing-generation-shared";
import {
  getGroupingProviderConfig, getListingProviderConfig, getOpenAiApiMode, getOpenAiBaseUrl,
} from "@/lib/ai/provider-config";
import { testAiProviderConnection } from "@/lib/ai/provider-health";
import type { PhotoDescriptorImageInput } from "@/lib/grouping/photo-descriptor-service";
import { photoDescriptorSchema } from "@/lib/grouping/photo-descriptor-shared";
import { updateStoredAiSettings } from "@/lib/settings/ai-settings";
import { getAiSettingsViewModel } from "@/lib/settings/ai-settings-view";

const key = "fixture-unified-key-for-provider-test";
const storedKey = "fixture-stored-server-only-key";
const gateway = "http://127.0.0.1:3001/v1";
const listingModel = "catalog/listing-vision";
const groupingModel = "catalog/grouping-vision";
const listing: ListingGenerationInput = {
  draftId: "fixture",
  metadata: { brand: null, category: null, size: null, condition: null, color: null, material: null, notes: null },
  preferredLanguage: "pt",
  currency: "EUR",
  marketplace: "vinted",
  images: [
    { originalFilename: "front.png", contentType: null, bytes: Uint8Array.of(1) },
    { originalFilename: "middle.jpg", contentType: "image/jpeg", bytes: Uint8Array.of(2) },
    { originalFilename: "back.webp", contentType: "image/webp", bytes: Uint8Array.of(3) },
  ],
};
const grouping: PhotoDescriptorImageInput = {
  photoAsset: {
    id: "photo", sessionId: "session", storagePath: "fixture", originalFilename: "red-shirt.png",
    relativePath: "fixture/red-shirt.png", sourceFingerprint: null, sortOrder: 0,
    contentType: "image/png", sizeBytes: 1, width: null, height: null,
    organizationStatus: "unassigned", stockItemId: null, candidateClusterId: null,
    descriptor: null, createdAt: "2026-01-01",
  },
  bytes: Uint8Array.of(4),
};

async function configure(t: TestContext) {
  const root = await mkdtemp(path.join(tmpdir(), "vinted-openai-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  Object.assign(process.env, {
    VINTEDAUTO_DATA_DIR: root,
    OPENAI_API_KEY: key,
    OPENAI_BASE_URL: `${gateway}/`,
    OPENAI_API_MODE: "chat-completions",
    AI_LISTING_PROVIDER: "openai",
    AI_GROUPING_PROVIDER: "openai",
    AI_LISTING_MODEL: listingModel,
    AI_GROUPING_MODEL: groupingModel,
    AI_LISTING_MAX_IMAGES: "2",
    OPENAI_MODEL: "legacy-listing",
    OPENAI_GROUPING_MODEL: "legacy-grouping",
  });
  return root;
}

test("OpenAI mode, base URL and task models respect stored settings and legacy defaults", async (t) => {
  const root = await configure(t);
  await writeFile(path.join(root, "ai-settings.json"), JSON.stringify({ openAiApiKey: storedKey }));
  assert.equal(getOpenAiApiMode(), "chat-completions");
  assert.equal(getOpenAiBaseUrl(), gateway);
  assert.deepEqual(getListingProviderConfig(), { provider: "openai", model: listingModel });
  assert.deepEqual(getGroupingProviderConfig(), { provider: "openai", model: groupingModel });

  process.env.OPENAI_API_MODE = "unknown";
  process.env.OPENAI_BASE_URL = " ";
  assert.equal(getOpenAiApiMode(), "responses");
  assert.equal(getOpenAiBaseUrl(), "https://api.openai.com/v1");
  process.env.AI_LISTING_MODEL = "";
  process.env.AI_GROUPING_MODEL = "";
  assert.equal(getListingProviderConfig().model, "legacy-listing");
  assert.equal(getGroupingProviderConfig().model, "legacy-grouping");

  await updateStoredAiSettings((settings) => ({
    ...settings,
    openAiApiMode: "chat-completions",
    openAiBaseUrl: `${gateway}///`,
    listingModel: "saved/listing",
    groupingModel: "saved/grouping",
    lastTests: {
      openai: { provider: "openai", status: "failed", message: `Old error ${storedKey}`, testedAt: "2026-01-01" },
    },
  }));
  process.env.OPENAI_API_MODE = "responses";
  process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
  process.env.AI_LISTING_MODEL = listingModel;
  process.env.AI_GROUPING_MODEL = groupingModel;
  assert.equal(getOpenAiApiMode(), "chat-completions");
  assert.equal(getOpenAiBaseUrl(), gateway);
  const view = getAiSettingsViewModel();
  assert.equal(view.providers.openai.apiMode, "chat-completions");
  assert.equal(view.providers.openai.hasApiKey, true);
  assert.equal(JSON.stringify(view).includes(storedKey), false);
  assert.equal(view.lastTests.openai?.message, "Old error [redacted]");
  assert.equal(view.tasks.listing.model, "saved/listing");
  assert.equal(view.tasks.grouping.model, "saved/grouping");
  await updateStoredAiSettings((settings) => ({ ...settings, openAiApiMode: null }));
  assert.equal(getOpenAiApiMode(), "responses");
});

test("Both OpenAI vision routes send ordered images and strict schemas in either API mode", async (t) => {
  await configure(t);
  await updateStoredAiSettings((settings) => ({ ...settings, openAiApiKey: storedKey }));
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("authorization") === `Bearer ${storedKey}`, true);
    assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
    assert(init?.signal instanceof AbortSignal);
    assert.equal(init.redirect, "error");
    const body = JSON.parse(String(init.body));
    assert.equal(JSON.stringify(body).includes(storedKey), false);
    calls.push({ url: input, body });
    const structured = body.model === groupingModel
      ? { garmentType: "shirt", primaryColor: "red", confidence: "high" }
      : { title: "Updated shirt", description: "A reviewed item." };
    const text = JSON.stringify(structured);
    return Response.json(input.endsWith("/chat/completions")
      ? { model: "routed-vision", created: 1_700_000_000, choices: [{ message: { content: text } }] }
      : body.model === groupingModel
        ? { model: groupingModel, created_at: 1_700_000_000, output_text: text }
        : { model: body.model, output: [{ content: [{ type: "output_text", text }] }] });
  });

  const generate = getListingGenerationService();
  const describe = getPhotoDescriptorService();
  const chatListing = await generate.generate(listing);
  const chatGrouping = await describe.extract(grouping);
  assert.equal(chatListing.model, "routed-vision");
  assert.equal(chatListing.content.title, "Updated shirt");
  assert.equal(chatListing.generatedAt, "2023-11-14T22:13:20.000Z");
  assert.equal(chatGrouping.descriptor.garmentType, "shirt");
  assert.equal(chatGrouping.descriptor.extractedAt, chatListing.generatedAt);
  assert.equal(chatGrouping.provider, "openai");

  const chatBodies = [
    [listingModel, "listing_generation", listingGenerationSchema, ["data:image/png;base64,AQ==", "data:image/webp;base64,Aw=="]],
    [groupingModel, "photo_descriptor", photoDescriptorSchema, ["data:image/png;base64,BA=="]],
  ] as const;
  for (const [index, [model, name, schema, images]] of chatBodies.entries()) {
    const { url, body } = calls[index];
    assert.equal(url, `${gateway}/chat/completions`);
    assert.equal(body.model, model);
    assert.deepEqual(body.response_format, { type: "json_schema", json_schema: { name, schema, strict: true } });
    const messages = body.messages as [{ role: string }, { role: string; content: { type: string }[] }];
    assert.equal(messages[0].role, "system");
    assert.equal(messages[1].role, "user");
    assert.equal(messages[1].content[0].type, "text");
    assert.deepEqual(messages[1].content.slice(1), images.map((url) => ({ type: "image_url", image_url: { url } })));
  }

  delete process.env.OPENAI_API_MODE;
  const responseListing = await generate.generate({ ...listing, modelOverride: "vision/override" });
  const responseGrouping = await describe.extract(grouping);
  assert.equal(responseListing.model, "vision/override");
  assert.equal(responseListing.content.description, "A reviewed item.");
  assert.equal(responseGrouping.descriptor.primaryColor, "red");
  assert.equal(responseGrouping.descriptor.extractedAt, chatListing.generatedAt);
  for (const [index, [, name, schema, images]] of chatBodies.entries()) {
    const { url, body } = calls[index + 2];
    assert.equal(url, `${gateway}/responses`);
    assert.equal(body.model, index === 0 ? "vision/override" : groupingModel);
    assert.deepEqual(body.text, { format: { type: "json_schema", name, schema, strict: true } });
    const input = body.input as [{ role: string }, { content: { type: string }[] }];
    assert.equal(input[1].content[0].type, "input_text");
    assert.deepEqual(input[1].content.slice(1), images.map((url) => ({ type: "input_image", image_url: url })));
  }
  assert.equal(calls.length, 4);
});

test("Catalog checks encode slash IDs and provider failures keep the key out of messages", async (t) => {
  await configure(t);
  const calls: string[] = [];
  let response = () => Response.json({ id: "catalog/vision" });
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("authorization") === `Bearer ${key}`, true);
    calls.push(input);
    return response();
  });

  const catalog = await testAiProviderConnection("openai");
  assert.equal(catalog.status, "success");
  assert.match(catalog.message, /Catalog check passed for listing and grouping/);
  assert.match(catalog.message, /vision test/);
  assert.deepEqual(calls, [`${gateway}/models/catalog%2Flisting-vision`, `${gateway}/models/catalog%2Fgrouping-vision`]);
  response = () => Response.json({ id: listingModel, execution_status: "needsKey" });
  assert.match((await testAiProviderConnection("openai")).message, /listed as unavailable/);
  process.env.AI_LISTING_MODEL = "auto:vision";
  response = () => Response.json({ id: "auto:vision", available: false });
  const unavailableChain = await testAiProviderConnection("openai");
  assert.equal(unavailableChain.status, "failed");
  assert.match(unavailableChain.message, /listed as unavailable/);
  assert.equal(calls.at(-1), `${gateway}/models/auto%3Avision`);
  process.env.AI_LISTING_MODEL = listingModel;
  response = () => new Response("<html>sign in</html>");
  assert.match((await testAiProviderConnection("openai")).message, /invalid catalog response/);

  response = () => new Response(`Echoed authorization: ${key}`, { status: 401 });
  const failed = await testAiProviderConnection("openai");
  assert.equal(failed.status, "failed");
  assert.match(failed.message, /HTTP 401/);
  assert.equal(failed.message.includes(key), false);
  const generate = getListingGenerationService();
  const describe = getPhotoDescriptorService();
  await assert.rejects(generate.generate(listing), { message: "OpenAI vision request failed (HTTP 401)." });
  const fallback = await describe.extract(grouping);
  assert.equal(fallback.provider, null);
  assert.equal(fallback.descriptor.primaryColor, "red");
  assert.deepEqual(calls.slice(-2), [`${gateway}/chat/completions`, `${gateway}/chat/completions`]);

  response = () => Response.json({ choices: [{ message: { content: "invalid listing JSON" } }] });
  await assert.rejects(generate.generate(listing), { message: "OpenAI returned invalid listing JSON." });
  response = () => Response.json({ model: key, choices: [{ message: { content: "{}" } }] });
  await assert.rejects(generate.generate(listing), { message: "OpenAI returned unsafe response data." });
  response = () => { throw new Error(`Transport error includes ${key}`); };
  assert.equal((await testAiProviderConnection("openai")).message, "Could not reach the OpenAI API.");
  await assert.rejects(generate.generate(listing), { message: "Could not reach the OpenAI API." });

  delete process.env.OPENAI_API_KEY;
  const callCount = calls.length;
  await assert.rejects(generate.generate(listing), /OPENAI_API_KEY is required/);
  assert.match((await testAiProviderConnection("openai")).message, /OPENAI_API_KEY is required/);
  assert.equal((await describe.extract(grouping)).provider, null);
  assert.equal(calls.length, callCount);
});
