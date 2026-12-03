import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
async function sourceModule(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8"),
    compiled = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText;
  return import(
    "data:text/javascript;base64," + Buffer.from(compiled).toString("base64")
  );
}
const security = await sourceModule("../../../apps/bchat-web/lib/crypto.ts"),
  media = await sourceModule("../../../apps/bchat-web/lib/media.ts");
async function device(name) {
  const signing = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"],
    ),
    encryption = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveBits"],
    );
  return {
    localId: name,
    deviceId: "dev_" + name,
    userId: "user_" + name,
    signingPrivate: signing.privateKey,
    encryptionPrivate: encryption.privateKey,
    signingKey: security.canonicalKey(
      await crypto.subtle.exportKey("jwk", signing.publicKey),
    ),
    encryptionKey: security.canonicalKey(
      await crypto.subtle.exportKey("jwk", encryption.publicKey),
    ),
  };
}

test("WebCrypto envelopes decrypt only for intended devices and authenticate routing/type/reply metadata", async () => {
  const alice = await device("alice"),
    bob = await device("bob"),
    carol = await device("carol"),
    recipients = [alice, bob].map((d) => ({
      deviceId: d.deviceId,
      userId: d.userId,
      encryptionKey: d.encryptionKey,
    })),
    envelopes = await security.encrypt(
      alice,
      recipients,
      "chat_private",
      "client_id_123456789",
      { body: "Private message" },
      { kind: "text", replyTo: null },
    ),
    message = {
      clientId: "client_id_123456789",
      conversationId: "chat_private",
      deviceId: alice.deviceId,
      kind: "text",
      replyTo: null,
      envelope: envelopes[bob.deviceId],
      authorEncryptionKey: alice.encryptionKey,
    };
  assert.deepEqual(await security.decrypt(bob, message), {
    body: "Private message",
  });
  await assert.rejects(security.decrypt(carol, message));
  for (const change of [
    { clientId: "client_id_other_123" },
    { conversationId: "another_chat" },
    { deviceId: bob.deviceId },
    { kind: "photo" },
    { replyTo: "msg_another" },
  ])
    await assert.rejects(security.decrypt(bob, { ...message, ...change }));
  assert.notEqual(
    envelopes[alice.deviceId].ciphertext,
    envelopes[bob.deviceId].ciphertext,
  );
  assert.equal(JSON.stringify(envelopes).includes("Private message"), false);
  await assert.rejects(crypto.subtle.exportKey("jwk", alice.encryptionPrivate));
  await assert.rejects(crypto.subtle.exportKey("jwk", alice.signingPrivate));
});

test("malformed encrypted payloads cannot crash rendering or inject unsupported metadata", async () => {
  assert.throws(() =>
    security.validatePayload({ body: "Pick", options: "not an array" }, "poll"),
  );
  assert.throws(() =>
    security.validatePayload({ latitude: Infinity, longitude: 0 }, "location"),
  );
  assert.throws(() =>
    security.validatePayload({ target: "msg", checked: [1, 1] }, "reaction"),
  );
  assert.throws(() =>
    security.validatePayload({ body: { unsafe: true } }, "text"),
  );
  assert.throws(() =>
    security.validatePayload({ body: "hello", unexpected: "field" }, "text"),
  );
  assert.throws(() =>
    security.validatePayload({ body: "image", upscaled: true }, "photo"),
  );
  assert.throws(() =>
    security.validatePayload(
      {
        callId: "call",
        signal: "offer",
        description: { type: "answer", sdp: "x" },
      },
      "call",
    ),
  );
  assert.throws(() => security.unb64("SGVsbG8="));
  assert.deepEqual(
    security.validatePayload(
      { body: "Which?", options: ["One", "Two"] },
      "poll",
    ),
    { body: "Which?", options: ["One", "Two"] },
  );
});

test("encrypted local backup requires recovery passphrase and detects tampering", async () => {
  const archive = await security.backup(
    { messages: [{ body: "Private archive" }] },
    "this is a strong recovery passphrase",
  );
  assert.equal(JSON.stringify(archive).includes("Private archive"), false);
  assert.deepEqual(
    await security.restore(archive, "this is a strong recovery passphrase"),
    { messages: [{ body: "Private archive" }] },
  );
  await assert.rejects(
    security.restore(archive, "a different recovery passphrase"),
  );
  await assert.rejects(
    security.restore(
      { ...archive, iterations: 1 },
      "this is a strong recovery passphrase",
    ),
  );
  await assert.rejects(
    security.restore(
      { ...archive, ciphertext: archive.ciphertext.slice(0, -2) + "AA" },
      "this is a strong recovery passphrase",
    ),
  );
});

test("quality targets preserve aspect ratio and never upscale low-resolution sources", () => {
  assert.equal(media.rendition(1920, 1080, "2K").actual, "Source quality");
  assert.deepEqual(
    [
      media.rendition(1920, 1080, "4K").width,
      media.rendition(1920, 1080, "4K").height,
    ],
    [1920, 1080],
  );
  assert.deepEqual(
    [
      media.rendition(4000, 3000, "2K").width,
      media.rendition(4000, 3000, "2K").height,
    ],
    [1920, 1440],
  );
  assert.equal(media.rendition(4000, 3000, "Original").upscaled, false);
  assert.deepEqual(
    [
      media.rendition(4000, 3000, "Original").width,
      media.rendition(4000, 3000, "Original").height,
    ],
    [4000, 3000],
  );
  assert.throws(() => media.rendition(0, 3000, "2K"));
  assert.throws(() => media.rendition(Infinity, 3000, "2K"));
});
