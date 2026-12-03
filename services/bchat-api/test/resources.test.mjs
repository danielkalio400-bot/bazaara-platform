import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { BChatStore } from "../src/core.mjs";
import { createServer } from "../src/server.mjs";
import { temporaryResources, closeTestServer } from "./resources.mjs";

test("after hook closes HTTP and every SQLite connection before Windows-style removal", async (t) => {
  let first, reopened, server, directory, removals = 0;
  await t.test("fixture with a later reopened database and server", async (inner) => {
    const resources = temporaryResources(inner, {
      remove: async (path, options) => {
        // Linux permits unlinking open SQLite files. Model the Windows constraint
        // here so this regression also detects the original bug on Linux CI.
        assert.equal(server.listening, false);
        assert.equal(first.db.isOpen, false);
        assert.equal(reopened.db.isOpen, false);
        assert.equal(path, directory);
        assert.equal(options.recursive, true);
        assert.ok(options.maxRetries > 0 && options.maxRetries <= 10);
        assert.ok(options.retryDelay > 0 && options.retryDelay <= 200);
        removals++;
        await rm(path, options);
      },
    });
    directory = resources.directory;
    first = resources.own(new BChatStore({ directory }));
    first.db.exec("CREATE TABLE cleanup_probe(value TEXT)");
    reopened = resources.own(new BChatStore({ directory }));
    assert.ok(reopened.db.prepare("SELECT * FROM cleanup_probe").all());
    server = resources.own(createServer({ store: first, env: {} }), closeTestServer);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/v1/capabilities`);
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  });
  assert.equal(removals, 1);
  assert.equal(existsSync(directory), false);
});

test("teardown awaits asynchronous close and a repeated cleanup does not close twice", async (t) => {
  const resources = temporaryResources(t);
  let finish, started, closes = 0;
  const waiting = new Promise((resolve) => (started = resolve));
  resources.own({}, async () => {
    closes++;
    started();
    await new Promise((resolve) => (finish = resolve));
  });
  const cleanup = resources.cleanup();
  await waiting;
  assert.equal(existsSync(resources.directory), true);
  finish();
  await cleanup;
  await resources.cleanup();
  assert.equal(closes, 1);
  assert.equal(existsSync(resources.directory), false);
});

test("a failed handle close still closes other resources and preserves diagnostic data", async (t) => {
  const resources = temporaryResources();
  t.after(() => rm(resources.directory, { recursive: true, force: true }));
  const store = resources.own(new BChatStore({ directory: resources.directory }));
  const note = join(resources.directory, "diagnostic.txt");
  writeFileSync(note, "fixture evidence");
  resources.own({}, () => { throw new Error("close failed"); });
  await assert.rejects(resources.cleanup(), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.errors[0].message, "close failed");
    return true;
  });
  assert.equal(store.db.isOpen, false);
  assert.equal(readFileSync(note, "utf8"), "fixture evidence");
});

test("a permanent EPERM remains a failing cleanup instead of being ignored", async (t) => {
  const locked = Object.assign(new Error("permanent lock"), { code: "EPERM" });
  const resources = temporaryResources(undefined, { remove: async () => { throw locked; } });
  t.after(() => rm(resources.directory, { recursive: true, force: true }));
  const store = resources.own(new BChatStore({ directory: resources.directory }));
  await assert.rejects(resources.cleanup(), { code: "EPERM" });
  assert.equal(store.db.isOpen, false);
  assert.equal(existsSync(resources.directory), true);
});
