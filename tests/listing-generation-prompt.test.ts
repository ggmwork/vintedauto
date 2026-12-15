import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildListingPrompt,
  selectRepresentativeImages,
} from "@/lib/ai/listing-generation-shared";

describe("listing generation prompt", () => {
  it("asks for Portuguese buyer-ready Vinted copy without fake research", () => {
    const prompt = buildListingPrompt({
      draftId: "draft_1",
      images: [
        {
          originalFilename: "front.jpg",
          contentType: "image/jpeg",
          bytes: new Uint8Array(),
        },
      ],
      metadata: {
        brand: null,
        category: null,
        size: null,
        condition: null,
        color: null,
        material: null,
        notes: null,
      },
      preferredLanguage: "pt",
      currency: "EUR",
      marketplace: "vinted",
    });

    assert.match(prompt, /Return only JSON/);
    assert.match(prompt, /Portuguese from Portugal \(PT-PT\)/);
    assert.match(prompt, /Title: one line/);
    assert.match(prompt, /Description: 3-5 sentences maximum/);
    assert.match(prompt, /End the description with 5-7 relevant hashtags/);
    assert.match(prompt, /Keywords: return the same search concepts as plain terms without #, 5-8 items/);
    assert.match(prompt, /Do not invent web research, URLs, citations/);
    assert.match(prompt, /Do not cite fake sources/);
  });
});

describe("representative image selection", () => {
  it("returns the first image when the limit is one", () => {
    assert.deepEqual(selectRepresentativeImages(["a", "b", "c"], 1), ["a"]);
  });

  it("returns all images when the limit covers them", () => {
    assert.deepEqual(selectRepresentativeImages(["a", "b"], 4), ["a", "b"]);
    assert.deepEqual(selectRepresentativeImages([], 4), []);
  });

  it("spreads the selection across the list for higher limits", () => {
    assert.deepEqual(selectRepresentativeImages(["a", "b", "c"], 2), ["a", "c"]);
    assert.deepEqual(selectRepresentativeImages(["a", "b", "c", "d", "e"], 3), ["a", "c", "e"]);
  });
});
