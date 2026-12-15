import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { getDatabasePath } from "@/lib/data/database-root";
import { writeJsonFile } from "@/lib/data/json-store";
import {
  STALE_LISTING_GENERATION_JOB_MS,
  createListingGenerationJob,
  expireStaleListingGenerationJobs,
  findActiveListingGenerationJob,
  listListingGenerationJobs,
  normalizeListingGenerationJob,
} from "@/lib/listing-generation-jobs";
import type { ListingGenerationJob } from "@/types/listing-generation-job";

async function withTempDatabase<T>(callback: () => Promise<T>) {
  const previousRoot = process.env.VINTEDAUTO_DATA_DIR;
  process.env.VINTEDAUTO_DATA_DIR = await mkdtemp(
    path.join(os.tmpdir(), "vintedauto-jobs-")
  );

  try {
    return await callback();
  } finally {
    if (previousRoot === undefined) {
      delete process.env.VINTEDAUTO_DATA_DIR;
    } else {
      process.env.VINTEDAUTO_DATA_DIR = previousRoot;
    }
  }
}

describe("listing generation jobs", () => {
  it("normalizes a running stock item job", () => {
    const job = normalizeListingGenerationJob({
      id: "job-1",
      targetType: "stock-item",
      sessionId: "session-1",
      stockItemId: "stock-1",
      label: "Item 1",
      status: "running",
      message: "Generating.",
      createdAt: "2026-05-19T10:00:00.000Z",
      startedAt: "2026-05-19T10:00:00.000Z",
      updatedAt: "2026-05-19T10:00:00.000Z",
    });

    assert.equal(job?.id, "job-1");
    assert.equal(job?.targetType, "stock-item");
    assert.equal(job?.status, "running");
    assert.equal(job?.error, null);
  });

  it("rejects jobs without a valid target", () => {
    assert.equal(
      normalizeListingGenerationJob({
        id: "job-1",
        targetType: "bad",
      }),
      null
    );
  });

  it("marks old running jobs as failed and keeps fresh running jobs", () => {
    const now = Date.parse("2026-12-15T12:00:00.000Z");
    const base: ListingGenerationJob = {
      id: "job-1",
      targetType: "stock-item",
      sessionId: "session-1",
      stockItemId: "stock-1",
      draftId: null,
      resultDraftId: null,
      label: "Item 1",
      status: "running",
      message: "Generating.",
      error: null,
      provider: null,
      model: null,
      createdAt: "2026-12-15T11:00:00.000Z",
      startedAt: "2026-12-15T11:00:00.000Z",
      updatedAt: "2026-12-15T11:00:00.000Z",
      finishedAt: null,
    };
    const stale = expireStaleListingGenerationJobs([base], now)[0];
    const fresh = expireStaleListingGenerationJobs([
      { ...base, updatedAt: new Date(now - 1000).toISOString() },
    ], now)[0];

    assert.equal(stale.status, "failed");
    assert.match(stale.error ?? "", /Start it again/);
    assert.equal(stale.finishedAt, new Date(now).toISOString());
    assert.equal(fresh.status, "running");
  });

  it("does not let a stale running job block a new generation", async () => {
    await withTempDatabase(async () => {
      const staleTime = new Date(
        Date.now() - STALE_LISTING_GENERATION_JOB_MS - 60_000
      ).toISOString();

      await writeJsonFile(getDatabasePath("listing-generation-jobs.json"), {
        jobs: [
          {
            id: "old-job",
            targetType: "stock-item",
            sessionId: "session-1",
            stockItemId: "stock-1",
            label: "Old item",
            status: "running",
            message: "Generating.",
            createdAt: staleTime,
            startedAt: staleTime,
            updatedAt: staleTime,
            finishedAt: null,
          },
        ],
      });

      const active = await findActiveListingGenerationJob({
        targetType: "stock-item",
        sessionId: "session-1",
        stockItemId: "stock-1",
      });
      const jobs = await listListingGenerationJobs();
      const next = await createListingGenerationJob({
        targetType: "stock-item",
        sessionId: "session-1",
        stockItemId: "stock-1",
        label: "New item",
      });

      assert.equal(active, null);
      assert.equal(jobs[0].status, "failed");
      assert.match(jobs[0].error ?? "", /Start it again/);
      assert.equal(next.created, true);
      assert.notEqual(next.job.id, "old-job");
    });
  });

  it("deduplicates concurrent active jobs for the same target", async () => {
    await withTempDatabase(async () => {
      const [first, second] = await Promise.all([
        createListingGenerationJob({
          targetType: "stock-item",
          sessionId: "session-1",
          stockItemId: "stock-1",
          label: "Stock 1",
        }),
        createListingGenerationJob({
          targetType: "stock-item",
          sessionId: "session-1",
          stockItemId: "stock-1",
          label: "Stock 1",
        }),
      ]);
      const jobs = await listListingGenerationJobs();

      assert.equal(first.created, true);
      assert.equal(second.created, false);
      assert.equal(first.job.id, second.job.id);
      assert.equal(jobs.length, 1);
      assert.equal(jobs[0].status, "running");
    });
  });
});
