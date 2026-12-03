import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// One teardown owns every handle for this temporary directory. Separate after
// hooks run in registration order, which can otherwise unlink a live SQLite DB.
export function temporaryResources(t, { prefix = "bchat-test-", remove = rm } = {}) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  const disposers = [];
  let cleaning;
  const resources = {
    directory,
    own(value, dispose = (resource) => resource.close()) {
      if (cleaning) throw new Error("Cannot add a resource during teardown");
      disposers.push(() => dispose(value));
      return value;
    },
    cleanup() {
      return (cleaning ??= (async () => {
        const failures = [];
        for (const dispose of disposers.reverse()) {
          try {
            await dispose();
          } catch (error) {
            failures.push(error);
          }
        }
        // Preserve the fixture for diagnosis if any handle could not close.
        if (failures.length) {
          throw new AggregateError(failures, "BChat test resources did not close");
        }
        // Windows scanners may briefly retain a file after all DB handles close.
        // Retries are bounded; a permanent cleanup failure still fails the test.
        await remove(directory, {
          recursive: true,
          force: true,
          maxRetries: 6,
          retryDelay: 100,
        });
      })());
    },
  };
  t?.after(() => resources.cleanup());
  return resources;
}

export function closeTestServer(server) {
  const closed = new Promise((resolve, reject) => {
    server.close((error) => {
      if (error && error.code !== "ERR_SERVER_NOT_RUNNING") reject(error);
      else resolve();
    });
  });
  // No requests may outlive their test's database connection.
  server.closeAllConnections();
  return closed;
}
