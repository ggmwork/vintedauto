import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { studioSessionRepository } from "@/lib/intake";
import {
  importLooseAndGroupedFiles,
} from "@/lib/watcher/inbox-watcher";
import {
  readInboxWatcherState,
  updateInboxWatcherState,
} from "@/lib/watcher/local-inbox-watcher-store";

describe("inbox watcher import", () => {
  it("saves fingerprints before grouping so a grouping error does not import files twice", async () => {
    const previousRoot = process.env.VINTEDAUTO_DATA_DIR;
    const root = await mkdtemp(path.join(os.tmpdir(), "vintedauto-watcher-import-"));
    const database = path.join(root, "db");
    const folder = path.join(root, "inbox");

    process.env.VINTEDAUTO_DATA_DIR = database;

    try {
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, "front.jpg"), new Uint8Array([1, 2, 3]));
      await updateInboxWatcherState((current) => ({
        ...current,
        config: { ...current.config, folderPath: folder, enabled: true },
      }));

      const failingGrouping = async (): Promise<never> => {
        throw new Error("fixture grouping failure");
      };

      await assert.rejects(
        () => importLooseAndGroupedFiles(folder, undefined, { runGrouping: failingGrouping }),
        /fixture grouping failure/
      );

      const [summary] = await studioSessionRepository.list();
      assert(summary);
      const afterFailure = await studioSessionRepository.getById(summary.id);
      assert.equal(afterFailure?.photoAssets.length, 1);
      assert.equal((await readInboxWatcherState()).importedFileCount, 1);

      const second = await importLooseAndGroupedFiles(folder, undefined, { runGrouping: failingGrouping });
      const afterSecondScan = await studioSessionRepository.getById(summary.id);

      assert.equal(second.importedCount, 0);
      assert.equal(afterSecondScan?.photoAssets.length, 1);
    } finally {
      if (previousRoot === undefined) {
        delete process.env.VINTEDAUTO_DATA_DIR;
      } else {
        process.env.VINTEDAUTO_DATA_DIR = previousRoot;
      }
      await rm(root, { recursive: true, force: true });
    }
  });
});
