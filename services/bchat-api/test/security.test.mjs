import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  generateKeyPairSync,
  sign,
  randomBytes,
  createHash,
} from "node:crypto";
import {
  BChatStore,
  registrationProof,
  requestProof,
  DELETE_WINDOW_MS,
} from "../src/core.mjs";
import { createServer, otpAdapter } from "../src/server.mjs";
import { temporaryResources, closeTestServer } from "./resources.mjs";

const signature = (privateKey, data) =>
  sign("sha256", Buffer.from(data), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
const keys = () => {
  const signing = generateKeyPairSync("ec", { namedCurve: "prime256v1" }),
    encryption = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return {
    signingPrivate: signing.privateKey,
    signingKey: signing.publicKey.export({ format: "jwk" }),
    encryptionKey: encryption.publicKey.export({ format: "jwk" }),
  };
};
const envelope = () => ({
  version: 2,
  iv: randomBytes(12).toString("base64url"),
  ciphertext: randomBytes(64).toString("base64url"),
});
function fixture(t) {
  let now = Date.now();
  const resources = temporaryResources(t),
    directory = resources.directory,
    codes = new Map(),
    store = resources.own(new BChatStore({
      directory,
      now: () => now,
      deliverCode: async (input) => codes.set(input.challengeId, input.code),
    }));
  return {
    store,
    directory,
    own: resources.own,
    advance: (ms) => (now += ms),
    now: () => now,
    async register(phone, name) {
      const key = keys(),
        { challengeId } = await store.challenge({ phone }),
        input = {
          challengeId,
          code: codes.get(challengeId),
          publicName: name,
          deviceLabel: name,
          signingKey: key.signingKey,
          encryptionKey: key.encryptionKey,
        };
      input.proof = signature(
        key.signingPrivate,
        registrationProof(challengeId, input),
      );
      const actor = store.verifyRegistration(input);
      return { ...actor, ...key };
    },
    signed(
      actor,
      method,
      path,
      raw = "",
      nonce = randomBytes(24).toString("base64url"),
    ) {
      const time = String(now);
      return {
        "x-bchat-device": actor.deviceId,
        "x-bchat-time": time,
        "x-bchat-nonce": nonce,
        "x-bchat-signature": signature(
          actor.signingPrivate,
          requestProof(method, path, raw, time, nonce),
        ),
      };
    },
  };
}
function envelopes(store, actor, id) {
  return Object.fromEntries(
    store
      .recipients(actor, id)
      .map((recipient) => [recipient.deviceId, envelope()]),
  );
}
async function chat(f, a, b) {
  f.store.contact(a, { userId: b.userId, alias: "Friend" });
  return f.store.conversation(a, {
    kind: "private",
    members: [b.userId],
    title: "Hello",
  }).conversation.id;
}

test("OTP fails closed, phone possession cannot replace existing device identity", async (t) => {
  const f = fixture(t);
  const unavailableResources = temporaryResources(t, { prefix: "bchat-no-otp-" }),
    unavailable = unavailableResources.own(
      new BChatStore({ directory: unavailableResources.directory }),
    );
  await assert.rejects(unavailable.challenge({ phone: "+15551234567" }), {
    status: 503,
  });
  const a = await f.register("+15551234567", "Alice");
  const challenge = await f.store.challenge({ phone: "+15551234567" });
  assert.ok(a.deviceId);
  assert.equal(f.store.db.prepare("SELECT count(*) n FROM users").get().n, 1);
  assert.equal(challenge.expiresInSeconds, 300);
  assert.equal(otpAdapter({}), null);
  assert.throws(() =>
    otpAdapter({ BCHAT_OTP_ADAPTER_URL: "http://untrusted.example/send" }),
  );
});

test("signed requests bind method, path, payload and are replay resistant", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice");
  const headers = f.signed(
    a,
    "PATCH",
    "/v1/preferences",
    '{"readReceipts":false}',
  );
  assert.throws(
    () =>
      f.store.authenticate(
        headers,
        "PATCH",
        "/v1/preferences",
        '{"readReceipts":true}',
      ),
    { status: 401 },
  );
  assert.throws(
    () =>
      f.store.authenticate(
        headers,
        "POST",
        "/v1/preferences",
        '{"readReceipts":false}',
      ),
    { status: 401 },
  );
  assert.deepEqual(
    f.store.authenticate(
      headers,
      "PATCH",
      "/v1/preferences",
      '{"readReceipts":false}',
    ),
    { userId: a.userId, deviceId: a.deviceId },
  );
  assert.throws(
    () =>
      f.store.authenticate(
        headers,
        "PATCH",
        "/v1/preferences",
        '{"readReceipts":false}',
      ),
    { status: 409 },
  );
  f.advance(31_000);
  assert.throws(
    () =>
      f.store.authenticate(
        headers,
        "PATCH",
        "/v1/preferences",
        '{"readReceipts":false}',
      ),
    { status: 401 },
  );
});

test("ciphertext-only storage enforces exact membership and separates recipient copies", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    c = await f.register("+15551234569", "Carol"),
    id = await chat(f, a, b),
    input = {
      kind: "text",
      clientId: randomBytes(18).toString("base64url"),
      envelopes: envelopes(f.store, a, id),
    };
  const message = f.store.message(a, id, input);
  assert.throws(() => f.store.messages(c, id), { status: 404 });
  assert.throws(() => f.store.recipients(c, id), { status: 404 });
  assert.equal(
    f.store.messages(b, id)[0].envelope.ciphertext,
    input.envelopes[b.deviceId].ciphertext,
  );
  assert.notEqual(
    f.store.messages(b, id)[0].envelope.ciphertext,
    input.envelopes[a.deviceId].ciphertext,
  );
  assert.equal(f.store.message(a, id, input).id, message.id);
  assert.throws(() => f.store.message(a, id, { ...input, kind: "photo" }), {
    status: 409,
  });
  assert.throws(() =>
    f.store.message(a, id, {
      ...input,
      clientId: randomBytes(18).toString("base64url"),
      envelopes: { ...input.envelopes, [c.deviceId]: envelope() },
    }),
  );
  assert.throws(() =>
    f.store.message(a, id, {
      kind: "text",
      clientId: randomBytes(18).toString("base64url"),
      body: "DO NOT STORE PLAINTEXT",
      envelopes: { [a.deviceId]: envelope() },
    }),
  );
  assert.equal(
    readFileSync(join(f.directory, "bchat.sqlite")).includes(
      Buffer.from("DO NOT STORE PLAINTEXT"),
    ),
    false,
  );
  assert.equal("envelopes" in f.store.messages(b, id)[0], false);
});

test("Delete for Everyone leaves tombstones across devices and enforces exactly ten minutes", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    id = await chat(f, a, b),
    make = () =>
      f.store.message(a, id, {
        kind: "text",
        clientId: randomBytes(18).toString("base64url"),
        envelopes: envelopes(f.store, a, id),
      });
  const early = make();
  assert.throws(
    () => f.store.messageAction(b, early.id, { action: "delete-everyone" }),
    { status: 403 },
  );
  f.advance(DELETE_WINDOW_MS);
  f.store.messageAction(a, early.id, { action: "delete-everyone" });
  assert.equal(f.store.messages(b, id)[0].deleted, true);
  assert.equal(f.store.messages(b, id)[0].envelope, null);
  const late = make();
  f.advance(DELETE_WINDOW_MS + 1);
  assert.throws(
    () => f.store.messageAction(a, late.id, { action: "delete-everyone" }),
    { status: 409 },
  );
  f.store.messageAction(a, late.id, { action: "delete-me" });
  assert.equal(
    f.store.messages(a, id).some((m) => m.id === late.id),
    false,
  );
  assert.equal(
    f.store.messages(b, id).some((m) => m.id === late.id),
    true,
  );
});

test("disappearing messages destroy stored ciphertext and channels reject member publishing", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob");
  f.store.contact(a, { userId: b.userId, alias: "Bob" });
  const id = f.store.conversation(a, {
    kind: "channel",
    members: [b.userId],
    title: "Announcements",
  }).conversation.id;
  assert.throws(
    () =>
      f.store.message(b, id, {
        kind: "text",
        clientId: randomBytes(18).toString("base64url"),
        envelopes: envelopes(f.store, a, id),
      }),
    { status: 403 },
  );
  f.store.disappear(a, id, 86400);
  const message = f.store.message(a, id, {
    kind: "text",
    clientId: randomBytes(18).toString("base64url"),
    envelopes: envelopes(f.store, a, id),
  });
  f.advance(86400_001);
  assert.equal(f.store.messages(b, id)[0].deleted, true);
  assert.equal(
    f.store.db
      .prepare("SELECT envelopes FROM messages WHERE id=?")
      .get(message.id).envelopes,
    null,
  );
});

test("game service validates turns and winners and does not disclose phone or encryption keys", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    id = await chat(f, a, b),
    game = f.store.newGame(a, id, { opponent: b.userId });
  assert.throws(() => f.store.move(b, game.id, 0), { status: 409 });
  for (const [actor, index] of [
    [a, 0],
    [b, 3],
    [a, 1],
    [b, 4],
    [a, 2],
  ])
    f.store.move(actor, game.id, index);
  const final = f.store.games(a, id)[0];
  assert.equal(final.winner, game.players[0].playerId);
  assert.throws(() => f.store.move(b, game.id, 5), { status: 409 });
  assert.equal(
    /phone|encryption|userId|BazID/i.test(JSON.stringify(final.players)),
    false,
  );
});

test("HTTP rejects malformed bodies and unsigned protected reads while dependencies are explicit", async (t) => {
  const f = fixture(t),
    server = f.own(createServer({ store: f.store, env: {} }), closeTestServer);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(origin + "/v1/me")).status, 401);
  assert.equal(
    (
      await fetch(origin + "/v1/auth/challenges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "[",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await fetch(origin + "/v1/auth/challenges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "null",
      })
    ).status,
    400,
  );
  const caps = await (await fetch(origin + "/v1/capabilities")).json();
  assert.equal(caps.bazidIdentity, false);
  assert.equal(caps.handles, false);
  assert.equal(caps.cryptography.signalRatchet, false);
  assert.equal(caps.calls.groupSFU, false);
});

test("linked devices require both-key fingerprint confirmation and signing-key possession; revocation persists", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    id = await chat(f, a, b),
    key = keys();
  const link = f.store.beginLink({
    signingKey: key.signingKey,
    encryptionKey: key.encryptionKey,
    deviceLabel: "Alice tablet",
  });
  assert.throws(() =>
    f.store.approveLink(a, {
      ...link,
      confirmFingerprint: createHash("sha256")
        .update(JSON.stringify(key.signingKey))
        .digest("base64url"),
    }),
  );
  const approved = f.store.approveLink(a, {
    ...link,
    confirmFingerprint: link.fingerprint,
  });
  assert.equal(
    f.store.recipients(a, id).some((r) => r.deviceId === approved.deviceId),
    false,
  );
  assert.throws(
    () =>
      f.store.pollLink({
        ...link,
        proof: signature(
          a.signingPrivate,
          `bchat-link-activate-v1\n${link.linkId}\n${link.approvalSecret}`,
        ),
      }),
    { status: 401 },
  );
  const activation = {
      ...link,
      proof: signature(
        key.signingPrivate,
        `bchat-link-activate-v1\n${link.linkId}\n${link.approvalSecret}`,
      ),
    },
    linked = { ...f.store.pollLink(activation), ...key };
  assert.equal(linked.approved, true);
  assert.equal(
    f.store.recipients(a, id).some((r) => r.deviceId === linked.deviceId),
    true,
  );
  const message = f.store.message(a, id, {
    kind: "text",
    clientId: randomBytes(18).toString("base64url"),
    envelopes: envelopes(f.store, a, id),
  });
  assert.equal(f.store.messages(linked, id)[0].id, message.id);
  f.store.messageAction(linked, message.id, { action: "delete-everyone" });
  assert.equal(f.store.messages(b, id)[0].deleted, true);
  f.store.revoke(a, linked.deviceId);
  assert.throws(
    () =>
      f.store.authenticate(f.signed(linked, "GET", "/v1/me"), "GET", "/v1/me"),
    { status: 401 },
  );
  assert.throws(() => f.store.pollLink(activation), { status: 401 });
  assert.equal(
    f.store.recipients(a, id).some((r) => r.deviceId === linked.deviceId),
    false,
  );
  assert.throws(() => f.store.revoke(a, a.deviceId));
  await assert.rejects(f.register("+15551234567", "Replace keys"), {
    status: 409,
  });
});

test("encrypted Updates are scoped before pagination and cannot be replayed after expiry", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    c = await f.register("+15551234569", "Carol");
  f.store.contact(a, { userId: b.userId, alias: "Bob" });
  const make = (actor) => ({
    clientId: randomBytes(18).toString("base64url"),
    envelopes: Object.fromEntries(
      f.store.updateRecipients(actor).map((r) => [r.deviceId, envelope()]),
    ),
  });
  const input = make(a),
    published = f.store.publishUpdate(a, input);
  assert.equal(f.store.publishUpdate(a, input).id, published.id);
  for (let index = 0; index < 105; index++) {
    f.advance(1);
    f.store.publishUpdate(c, make(c));
  }
  assert.equal(f.store.updates(b).length, 1);
  assert.equal(f.store.updates(b)[0].clientId, input.clientId);
  f.advance(86400_001);
  assert.equal(f.store.updates(b).length, 0);
  assert.throws(() => f.store.publishUpdate(a, input), { status: 409 });
});

test("durable SQLite data, original edit authority and contact blocking survive reconnect", async (t) => {
  const f = fixture(t),
    a = await f.register("+15551234567", "Alice"),
    b = await f.register("+15551234568", "Bob"),
    id = await chat(f, a, b),
    message = f.store.message(a, id, {
      kind: "text",
      clientId: randomBytes(18).toString("base64url"),
      envelopes: envelopes(f.store, a, id),
    });
  assert.throws(
    () =>
      f.store.messageAction(b, message.id, {
        action: "edit",
        envelopes: envelopes(f.store, a, id),
      }),
    { status: 403 },
  );
  f.advance(1000);
  f.store.messageAction(a, message.id, {
    action: "edit",
    envelopes: envelopes(f.store, a, id),
  });
  assert.ok(f.store.messages(b, id)[0].edited);
  const reopened = f.own(new BChatStore({ directory: f.directory, now: f.now }));
  assert.equal(reopened.messages(b, id)[0].id, message.id);
  assert.equal(reopened.me(a).phone, "+15551234567");
  f.store.contact(b, { userId: a.userId, alias: "Alice", blocked: true });
  assert.equal(f.store.discover(a, { phone: "+15551234568" }).contact, null);
  assert.throws(
    () =>
      f.store.message(a, id, {
        kind: "text",
        clientId: randomBytes(18).toString("base64url"),
        envelopes: envelopes(f.store, a, id),
      }),
    { status: 403 },
  );
});
