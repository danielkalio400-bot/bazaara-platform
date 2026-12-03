import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  randomBytes,
  randomUUID,
  randomInt,
  createHmac,
  createHash,
  timingSafeEqual,
  createPublicKey,
  verify,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";

export const RELEASE = "bchat-unified-2026-v17";
export const DELETE_WINDOW_MS = 600_000;
export const TYPES = [
  "text",
  "photo",
  "video",
  "gif",
  "sticker",
  "animated-sticker",
  "video-sticker",
  "voice",
  "quick-video",
  "file",
  "pdf",
  "contact",
  "location",
  "live-location",
  "bmap-place",
  "poll",
  "event",
  "payment",
  "cloud-file",
  "game-card",
  "reaction",
  "checklist",
  "call",
];
export const bad = (message, status = 400) =>
  Object.assign(new Error(message), { status });
const id = (prefix) => `${prefix}_${randomUUID()}`;
const hash = (value) => createHash("sha256").update(value).digest("base64url");
const equal = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const phone = (value) => {
  if (typeof value !== "string" || !/^\+[1-9]\d{7,14}$/.test(value))
    throw bad("Use a complete phone number including + and its country code.");
  return value;
};
const text = (value, max = 80) => {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u001f]/.test(value)
  )
    throw bad("The supplied name is invalid.");
  return value.trim();
};
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const encoded = (value, bytes, max = 2_000_000) =>
  typeof value === "string" &&
  value.length <= max &&
  /^[a-zA-Z0-9_-]+$/.test(value) &&
  Buffer.from(value, "base64url").toString("base64url") === value &&
  (bytes === undefined || Buffer.from(value, "base64url").length === bytes);
const publicKey = (value) => {
  if (
    !object(value) ||
    value.kty !== "EC" ||
    value.crv !== "P-256" ||
    value.d !== undefined ||
    !encoded(value.x, 32, 43) ||
    !encoded(value.y, 32, 43)
  )
    throw bad("A P-256 public device key is required.");
  const key = { kty: "EC", crv: "P-256", x: value.x, y: value.y };
  try {
    createPublicKey({ key, format: "jwk" });
  } catch {
    throw bad("Invalid public device key.");
  }
  return key;
};
const clientId = (value) => {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{16,96}$/.test(value))
    throw bad("A unique client ID is required.");
  return value;
};
const onlyFields = (input, fields) => {
  if (
    !object(input) ||
    Object.keys(input).some((field) => !fields.includes(field))
  )
    throw bad(
      "Unsupported request field. Private content must be encrypted on the device.",
    );
};
export function verifySignature(key, data, signature) {
  try {
    if (!encoded(signature, 64, 86)) return false;
    const raw = Buffer.from(signature || "", "base64url");
    return (
      raw.length === 64 &&
      verify(
        "sha256",
        Buffer.from(data),
        {
          key: createPublicKey({ key, format: "jwk" }),
          dsaEncoding: "ieee-p1363",
        },
        raw,
      )
    );
  } catch {
    return false;
  }
}
export const registrationProof = (challengeId, input) =>
  `bchat-registration-v1\n${challengeId}\n${JSON.stringify({ code: input.code, publicName: input.publicName, signingKey: input.signingKey, encryptionKey: input.encryptionKey })}`;
export const requestProof = (method, path, raw, time, nonce) =>
  `bchat-device-v1\n${method}\n${path}\n${hash(raw)}\n${time}\n${nonce}`;
export const linkProof = (input) =>
  `bchat-link-activate-v1\n${input.linkId}\n${input.approvalSecret}`;
export const deviceFingerprint = (signingKey, encryptionKey) =>
  hash(
    JSON.stringify({
      signingKey: publicKey(signingKey),
      encryptionKey: publicKey(encryptionKey),
    }),
  );

export class BChatStore {
  constructor({
    directory = process.env.BCHAT_DATA_DIR || "./data",
    now = () => Date.now(),
    deliverCode = null,
  } = {}) {
    this.now = now;
    this.deliverCode = deliverCode;
    mkdirSync(resolve(directory), { recursive: true, mode: 0o700 });
    const keyPath = resolve(directory, "auth-secret");
    if (!existsSync(keyPath))
      writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: "wx" });
    this.secret = readFileSync(keyPath);
    if (this.secret.length !== 32)
      throw new Error("Invalid persisted BChat auth secret.");
    this.db = new DatabaseSync(resolve(directory, "bchat.sqlite"));
    this.db
      .exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,phone_hash TEXT NOT NULL UNIQUE,phone_sealed TEXT NOT NULL,name TEXT NOT NULL,prefs TEXT NOT NULL,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),sign_key TEXT NOT NULL,enc_key TEXT NOT NULL,label TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,last_seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY,phone_hash TEXT NOT NULL,phone_sealed TEXT NOT NULL,code_hash TEXT NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,used INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS nonces(device_id TEXT NOT NULL,nonce TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(device_id,nonce));
      CREATE TABLE IF NOT EXISTS contacts(owner TEXT NOT NULL,target TEXT NOT NULL,alias TEXT NOT NULL,blocked INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,target));
      CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,created INTEGER NOT NULL,disappear INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS members(conversation_id TEXT NOT NULL REFERENCES conversations(id),user_id TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL,joined INTEGER NOT NULL,PRIMARY KEY(conversation_id,user_id));
      CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id),author TEXT NOT NULL,device_id TEXT NOT NULL,kind TEXT NOT NULL,reply_to TEXT,envelopes TEXT,created INTEGER NOT NULL,edited INTEGER,expires INTEGER,deleted INTEGER NOT NULL DEFAULT 0,client_id TEXT NOT NULL,UNIQUE(device_id,client_id));
      CREATE INDEX IF NOT EXISTS message_conversation_time ON messages(conversation_id,created);
      CREATE TABLE IF NOT EXISTS message_preferences(message_id TEXT NOT NULL,user_id TEXT NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,starred INTEGER NOT NULL DEFAULT 0,pinned INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(message_id,user_id));
      CREATE TABLE IF NOT EXISTS chat_preferences(conversation_id TEXT NOT NULL,user_id TEXT NOT NULL,folder TEXT NOT NULL DEFAULT 'All',pinned INTEGER NOT NULL DEFAULT 0,muted INTEGER NOT NULL DEFAULT 0,read_at INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(conversation_id,user_id));
      CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY,secret_hash TEXT NOT NULL,sign_key TEXT NOT NULL,enc_key TEXT NOT NULL,label TEXT NOT NULL,expires INTEGER NOT NULL,approved_by TEXT,device_id TEXT);
      CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL,players TEXT NOT NULL,board TEXT NOT NULL,turn TEXT NOT NULL,winner TEXT,created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS updates(id TEXT PRIMARY KEY,author TEXT NOT NULL,device_id TEXT NOT NULL,envelopes TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS update_replays(device_id TEXT NOT NULL,client_id TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(device_id,client_id));
    `);
    if (
      !this.db
        .prepare("PRAGMA table_info(links)")
        .all()
        .some((column) => column.name === "activated")
    ) {
      this.db.exec(
        "ALTER TABLE links ADD COLUMN activated INTEGER NOT NULL DEFAULT 0",
      );
      this.db.exec("UPDATE links SET activated=1 WHERE device_id IS NOT NULL");
    }
    if (
      !this.db
        .prepare("PRAGMA table_info(updates)")
        .all()
        .some((column) => column.name === "client_id")
    )
      this.db.exec("ALTER TABLE updates ADD COLUMN client_id TEXT");
    this.db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS update_device_client ON updates(device_id,client_id)",
    );
  }
  close() {
    this.db.close();
  }
  hmac(value) {
    return createHmac("sha256", this.secret).update(value).digest("base64url");
  }
  seal(value) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", this.secret, iv);
    const encrypted = Buffer.concat([
      cipher.update(value, "utf8"),
      cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), encrypted]
      .map((v) => v.toString("base64url"))
      .join(".");
  }
  unseal(value) {
    const [iv, tag, data] = value
      .split(".")
      .map((v) => Buffer.from(v, "base64url"));
    const cipher = createDecipheriv("aes-256-gcm", this.secret, iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(data), cipher.final()]).toString(
      "utf8",
    );
  }
  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  defaults() {
    return {
      readReceipts: true,
      lastSeen: "contacts",
      discoverable: true,
      maximumProtection: true,
      mediaQuality: "2K",
      theme: "system",
      unknownCalls: "silence",
      folders: ["All", "Unread", "Favorites", "Groups"],
      autoDownload: false,
    };
  }
  async challenge(input) {
    onlyFields(input, ["phone"]);
    if (!this.deliverCode)
      throw bad(
        "Phone verification is not connected yet. An approved SMS or voice delivery service is required.",
        503,
      );
    const normalized = phone(input.phone),
      fingerprint = this.hmac(normalized),
      now = this.now();
    const recent = this.db
      .prepare(
        "SELECT count(*) AS n FROM challenges WHERE phone_hash=? AND created>?",
      )
      .get(fingerprint, now - 60 * 60_000).n;
    if (recent >= 5)
      throw bad("Too many verification requests. Try again later.", 429);
    this.db
      .prepare("DELETE FROM challenges WHERE expires<?")
      .run(now - 60 * 60_000);
    const challengeId = id("otp"),
      code = String(randomInt(1_000_000)).padStart(6, "0");
    this.db
      .prepare(
        "INSERT INTO challenges(id,phone_hash,phone_sealed,code_hash,expires,created) VALUES(?,?,?,?,?,?)",
      )
      .run(
        challengeId,
        fingerprint,
        this.seal(normalized),
        this.hmac(`${challengeId}:${code}`),
        now + 300_000,
        now,
      );
    try {
      await this.deliverCode({
        phone: normalized,
        code,
        expiresInSeconds: 300,
        challengeId,
      });
    } catch {
      this.db.prepare("DELETE FROM challenges WHERE id=?").run(challengeId);
      throw bad(
        "The phone verification service could not deliver a code. Try again later.",
        503,
      );
    }
    return { challengeId, expiresInSeconds: 300 };
  }
  verifyRegistration(input) {
    onlyFields(input, [
      "challengeId",
      "code",
      "publicName",
      "signingKey",
      "encryptionKey",
      "deviceLabel",
      "proof",
    ]);
    const challengeId = String(input.challengeId || ""),
      found = this.db
        .prepare("SELECT * FROM challenges WHERE id=?")
        .get(challengeId),
      now = this.now();
    if (!found || found.used || found.expires <= now || found.attempts >= 5)
      throw bad(
        "This verification request has expired or cannot be used.",
        401,
      );
    this.db
      .prepare("UPDATE challenges SET attempts=attempts+1 WHERE id=?")
      .run(challengeId);
    if (
      !/^\d{6}$/.test(input.code || "") ||
      !equal(found.code_hash, this.hmac(`${challengeId}:${input.code}`))
    )
      throw bad("The verification code is incorrect.", 401);
    const name = text(input.publicName),
      signingKey = publicKey(input.signingKey),
      encryptionKey = publicKey(input.encryptionKey);
    if (
      !verifySignature(
        signingKey,
        registrationProof(challengeId, input),
        input.proof,
      )
    )
      throw bad(
        "The new device must prove possession of its private key.",
        401,
      );
    return this.transaction(() => {
      let account = this.db
        .prepare("SELECT * FROM users WHERE phone_hash=?")
        .get(found.phone_hash);
      if (account)
        throw bad(
          "This phone already has an account. Approve this device from a linked device. Phone possession alone cannot replace its keys.",
          409,
        );
      const userId = id("usr"),
        deviceId = id("dev");
      this.db
        .prepare("INSERT INTO users VALUES(?,?,?,?,?,?)")
        .run(
          userId,
          found.phone_hash,
          found.phone_sealed,
          name,
          JSON.stringify(this.defaults()),
          now,
        );
      this.db
        .prepare("INSERT INTO devices VALUES(?,?,?,?,?,?,?,?)")
        .run(
          deviceId,
          userId,
          JSON.stringify(signingKey),
          JSON.stringify(encryptionKey),
          text(input.deviceLabel || "This device", 60),
          1,
          now,
          now,
        );
      this.db
        .prepare("UPDATE challenges SET used=1 WHERE id=?")
        .run(challengeId);
      return { deviceId, userId, publicName: name };
    });
  }
  authenticate(headers, method, path, raw = "") {
    const deviceId = headers["x-bchat-device"],
      time = headers["x-bchat-time"],
      nonce = headers["x-bchat-nonce"],
      signature = headers["x-bchat-signature"];
    if (
      typeof deviceId !== "string" ||
      typeof nonce !== "string" ||
      !/^[a-zA-Z0-9_-]{20,96}$/.test(nonce) ||
      typeof time !== "string" ||
      !/^\d{13}$/.test(time) ||
      Math.abs(this.now() - Number(time)) > 30_000
    )
      throw bad("A current signed BChat device request is required.", 401);
    const device = this.db
      .prepare("SELECT * FROM devices WHERE id=? AND active=1")
      .get(deviceId);
    if (
      !device ||
      !verifySignature(
        JSON.parse(device.sign_key),
        requestProof(method, path, raw, time, nonce),
        signature,
      )
    )
      throw bad("This linked device could not be verified.", 401);
    this.db.prepare("DELETE FROM nonces WHERE expires<?").run(this.now());
    try {
      this.db
        .prepare("INSERT INTO nonces VALUES(?,?,?)")
        .run(deviceId, nonce, this.now() + 60_000);
    } catch {
      throw bad("This signed request has already been used.", 409);
    }
    this.db
      .prepare("UPDATE devices SET last_seen=? WHERE id=?")
      .run(this.now(), deviceId);
    return { userId: device.user_id, deviceId };
  }
  account(userId) {
    if (typeof userId !== "string" || userId.length > 96)
      throw bad("Invalid account ID.");
    const account = this.db
      .prepare("SELECT * FROM users WHERE id=?")
      .get(userId);
    if (!account) throw bad("Account not found.", 404);
    return account;
  }
  me(actor) {
    const account = this.account(actor.userId);
    return {
      userId: account.id,
      publicName: account.name,
      phone: this.unseal(account.phone_sealed),
      preferences: JSON.parse(account.prefs),
      devices: this.devices(actor),
    };
  }
  profile(actor, input) {
    const account = this.account(actor.userId),
      preferences = JSON.parse(account.prefs);
    if (input.photo !== undefined) {
      if (
        input.photo !== null &&
        (typeof input.photo !== "string" ||
          !/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(
            input.photo,
          ) ||
          input.photo.length > 150_000)
      )
        throw bad("Use a PNG, JPEG, or WebP profile photo under 100 KB.");
      preferences.profilePhoto = input.photo;
    }
    this.db
      .prepare("UPDATE users SET name=?,prefs=? WHERE id=?")
      .run(
        input.publicName === undefined ? account.name : text(input.publicName),
        JSON.stringify(preferences),
        actor.userId,
      );
    return this.me(actor);
  }
  devices(actor) {
    return this.db
      .prepare(
        "SELECT id,label,active,created,last_seen AS lastSeen FROM devices WHERE user_id=? ORDER BY created",
      )
      .all(actor.userId);
  }
  revoke(actor, deviceId) {
    const device = this.db
      .prepare("SELECT * FROM devices WHERE id=? AND user_id=? AND active=1")
      .get(deviceId, actor.userId);
    if (!device) throw bad("Linked device not found.", 404);
    const count = this.db
      .prepare("SELECT count(*) AS n FROM devices WHERE user_id=? AND active=1")
      .get(actor.userId).n;
    if (count === 1)
      throw bad(
        "Keep one active device. Deleting an account is a separate reviewed action.",
      );
    this.transaction(() => {
      this.db.prepare("UPDATE devices SET active=0 WHERE id=?").run(deviceId);
      this.db
        .prepare(
          "UPDATE links SET expires=0 WHERE approved_by=? AND activated=0",
        )
        .run(deviceId);
    });
    return { revoked: true };
  }
  preferences(actor, input) {
    const previous = JSON.parse(this.account(actor.userId).prefs),
      next = { ...previous };
    for (const key of [
      "readReceipts",
      "discoverable",
      "maximumProtection",
      "autoDownload",
    ])
      if (input[key] !== undefined) {
        if (typeof input[key] !== "boolean")
          throw bad("Preference must be true or false.");
        next[key] = input[key];
      }
    for (const [key, options] of [
      ["lastSeen", ["everyone", "contacts", "nobody"]],
      ["mediaQuality", ["Data Saver", "1K", "2K", "4K", "Original"]],
      ["theme", ["system", "light", "dark"]],
      ["unknownCalls", ["silence", "allow"]],
    ])
      if (input[key] !== undefined) {
        if (!options.includes(input[key])) throw bad("Unsupported preference.");
        next[key] = input[key];
      }
    if (input.folders !== undefined) {
      if (!Array.isArray(input.folders) || input.folders.length > 12)
        throw bad("Use up to 12 folders.");
      next.folders = [
        ...new Set(["All", ...input.folders.map((v) => text(v, 24))]),
      ];
    }
    if (next.maximumProtection) {
      next.autoDownload = false;
      next.unknownCalls = "silence";
    }
    this.db
      .prepare("UPDATE users SET prefs=? WHERE id=?")
      .run(JSON.stringify(next), actor.userId);
    return { preferences: next };
  }
  discover(actor, input) {
    const requested = phone(input.phone),
      found = this.db
        .prepare("SELECT * FROM users WHERE phone_hash=?")
        .get(this.hmac(requested));
    if (
      !found ||
      found.id === actor.userId ||
      !JSON.parse(found.prefs).discoverable ||
      this.blocked(actor.userId, found.id)
    )
      return { contact: null };
    return {
      contact: { userId: found.id, publicName: found.name, phone: requested },
    };
  }
  blocked(a, b) {
    return Boolean(
      this.db
        .prepare(
          "SELECT 1 FROM contacts WHERE ((owner=? AND target=?) OR (owner=? AND target=?)) AND blocked=1",
        )
        .get(a, b, b, a),
    );
  }
  contacts(actor) {
    return this.db
      .prepare(
        "SELECT c.target AS userId,c.alias,c.blocked,u.name AS publicName FROM contacts c JOIN users u ON u.id=c.target WHERE c.owner=? ORDER BY c.alias",
      )
      .all(actor.userId);
  }
  contact(actor, input) {
    const target = this.account(String(input.userId || ""));
    if (target.id === actor.userId) throw bad("Choose another contact.");
    const alias = text(input.alias || target.name);
    this.db
      .prepare(
        "INSERT INTO contacts(owner,target,alias,blocked) VALUES(?,?,?,?) ON CONFLICT(owner,target) DO UPDATE SET alias=excluded.alias,blocked=excluded.blocked",
      )
      .run(actor.userId, target.id, alias, input.blocked === true ? 1 : 0);
    return {
      contact: { userId: target.id, alias, blocked: input.blocked === true },
    };
  }
  member(actor, conversationId, write = false) {
    const conversation = this.db
      .prepare(
        "SELECT c.*,m.role,m.joined FROM conversations c JOIN members m ON m.conversation_id=c.id WHERE c.id=? AND m.user_id=?",
      )
      .get(conversationId, actor.userId);
    if (!conversation) throw bad("Conversation not found.", 404);
    if (
      write &&
      conversation.kind === "channel" &&
      conversation.role !== "admin"
    )
      throw bad("Only channel administrators can publish.", 403);
    return conversation;
  }
  conversation(actor, input) {
    const kind = input.kind || "private";
    if (
      !["private", "group", "community", "channel"].includes(kind) ||
      !Array.isArray(input.members) ||
      input.members.length > 63 ||
      input.members.some(
        (member) => typeof member !== "string" || member.length > 96,
      )
    )
      throw bad("Choose a valid conversation and at most 64 members.");
    const members = [...new Set([actor.userId, ...input.members])];
    if (kind === "private" && members.length !== 2)
      throw bad("A private chat has two members.");
    for (const member of members) {
      this.account(member);
      if (this.blocked(actor.userId, member))
        throw bad("A blocked contact cannot be added.", 403);
      if (
        member !== actor.userId &&
        !this.db
          .prepare(
            "SELECT 1 FROM contacts WHERE owner=? AND target=? AND blocked=0",
          )
          .get(actor.userId, member)
      )
        throw bad(
          "Add this person to your contacts before starting a chat.",
          403,
        );
    }
    if (kind === "private") {
      const existing = this.db
        .prepare(
          `SELECT c.id FROM conversations c JOIN members a ON a.conversation_id=c.id JOIN members b ON b.conversation_id=c.id WHERE c.kind='private' AND a.user_id=? AND b.user_id=?`,
        )
        .get(members[0], members[1]);
      if (existing)
        return { conversation: this.conversationView(actor, existing.id) };
    }
    const conversationId = id("chat"),
      now = this.now(),
      title = text(input.title || "Private chat");
    this.transaction(() => {
      this.db
        .prepare(
          "INSERT INTO conversations(id,kind,title,created) VALUES(?,?,?,?)",
        )
        .run(conversationId, kind, title, now);
      for (const member of members)
        this.db
          .prepare("INSERT INTO members VALUES(?,?,?,?)")
          .run(
            conversationId,
            member,
            member === actor.userId ? "admin" : "member",
            now,
          );
    });
    return { conversation: this.conversationView(actor, conversationId) };
  }
  conversationView(actor, conversationId) {
    const c = this.member(actor, conversationId);
    const members = this.db
      .prepare(
        "SELECT m.user_id AS userId,m.role,u.name AS publicName FROM members m JOIN users u ON u.id=m.user_id WHERE m.conversation_id=?",
      )
      .all(conversationId);
    const preference = this.db
      .prepare(
        "SELECT folder,pinned,muted,read_at AS readAt FROM chat_preferences WHERE conversation_id=? AND user_id=?",
      )
      .get(conversationId, actor.userId) || {
      folder: "All",
      pinned: 0,
      muted: 0,
      readAt: 0,
    };
    const unread = this.db
      .prepare(
        "SELECT count(*) AS n FROM messages WHERE conversation_id=? AND created>? AND author<>? AND deleted=0 AND (expires IS NULL OR expires>?) AND created>=? AND NOT EXISTS(SELECT 1 FROM message_preferences p WHERE p.message_id=messages.id AND p.user_id=? AND p.hidden=1)",
      )
      .get(
        conversationId,
        preference.readAt,
        actor.userId,
        this.now(),
        c.joined,
        actor.userId,
      ).n;
    return {
      id: c.id,
      kind: c.kind,
      title: c.title,
      role: c.role,
      disappearingSeconds: c.disappear,
      members,
      preference,
      unread,
    };
  }
  conversations(actor) {
    return this.db
      .prepare("SELECT conversation_id FROM members WHERE user_id=?")
      .all(actor.userId)
      .map((row) => this.conversationView(actor, row.conversation_id));
  }
  chatPreferences(actor, conversationId, input) {
    this.member(actor, conversationId);
    const previous = this.conversationView(actor, conversationId).preference;
    const folder =
        input.folder === undefined ? previous.folder : text(input.folder, 24),
      pinned =
        input.pinned === undefined
          ? previous.pinned
          : input.pinned === true
            ? 1
            : 0,
      muted =
        input.muted === undefined
          ? previous.muted
          : input.muted === true
            ? 1
            : 0,
      readAt = input.markRead === true ? this.now() : previous.readAt;
    this.db
      .prepare(
        "INSERT INTO chat_preferences VALUES(?,?,?,?,?,?) ON CONFLICT(conversation_id,user_id) DO UPDATE SET folder=excluded.folder,pinned=excluded.pinned,muted=excluded.muted,read_at=excluded.read_at",
      )
      .run(conversationId, actor.userId, folder, pinned, muted, readAt);
    return this.conversationView(actor, conversationId);
  }
  disappear(actor, conversationId, seconds) {
    const c = this.member(actor, conversationId);
    if (c.role !== "admin")
      throw bad(
        "Only the administrator can change disappearing messages.",
        403,
      );
    if (![0, 86400, 604800, 7776000].includes(seconds))
      throw bad("Use Off, 24 hours, 7 days, or 90 days.");
    this.db
      .prepare("UPDATE conversations SET disappear=? WHERE id=?")
      .run(seconds, conversationId);
    return this.conversationView(actor, conversationId);
  }
  recipients(actor, conversationId) {
    this.member(actor, conversationId);
    return this.db
      .prepare(
        "SELECT d.id AS deviceId,d.user_id AS userId,d.sign_key AS signingKey,d.enc_key AS encryptionKey,u.name AS publicName FROM devices d JOIN members m ON m.user_id=d.user_id JOIN users u ON u.id=d.user_id WHERE m.conversation_id=? AND d.active=1",
      )
      .all(conversationId)
      .map((row) => ({
        ...row,
        signingKey: JSON.parse(row.signingKey),
        encryptionKey: JSON.parse(row.encryptionKey),
      }));
  }
  validateEnvelopes(input, recipients) {
    if (
      !object(input) ||
      !recipients.length ||
      Object.keys(input).length !== recipients.length ||
      recipients.length > 128 ||
      new Set(recipients.map((recipient) => recipient.deviceId)).size !==
        recipients.length
    )
      throw bad(
        "Include an encrypted envelope for every active recipient device.",
      );
    if (Buffer.byteLength(JSON.stringify(input)) > 3_700_000)
      throw bad("Encrypted envelopes exceed the aggregate message limit.", 413);
    const normalized = {};
    for (const recipient of recipients) {
      const envelope = input[recipient.deviceId];
      if (
        !object(envelope) ||
        envelope.version !== 2 ||
        !encoded(envelope.iv, 12, 16) ||
        !encoded(envelope.ciphertext) ||
        Buffer.from(envelope.ciphertext, "base64url").length < 16 ||
        Object.keys(envelope).some(
          (key) => !["version", "iv", "ciphertext"].includes(key),
        )
      )
        throw bad("Only authenticated ciphertext envelopes may be stored.");
      normalized[recipient.deviceId] = {
        version: 2,
        iv: envelope.iv,
        ciphertext: envelope.ciphertext,
      };
    }
    return normalized;
  }
  message(actor, conversationId, input) {
    onlyFields(input, ["kind", "clientId", "envelopes", "replyTo"]);
    const c = this.member(actor, conversationId, true);
    if (c.kind === "private") {
      for (const member of this.conversationView(actor, conversationId).members)
        if (this.blocked(actor.userId, member.userId))
          throw bad("This contact is blocked.", 403);
    }
    if (!TYPES.includes(input.kind))
      throw bad("A supported message type is required.");
    clientId(input.clientId);
    if (
      input.replyTo !== undefined &&
      input.replyTo !== null &&
      (typeof input.replyTo !== "string" || input.replyTo.length > 96)
    )
      throw bad("Invalid reply target.");
    if (input.replyTo) {
      const reply = this.db
        .prepare(
          "SELECT * FROM messages WHERE id=? AND conversation_id=? AND created>=? AND deleted=0 AND (expires IS NULL OR expires>?) AND NOT EXISTS(SELECT 1 FROM message_preferences p WHERE p.message_id=messages.id AND p.user_id=? AND p.hidden=1)",
        )
        .get(input.replyTo, conversationId, c.joined, this.now(), actor.userId);
      if (!reply)
        throw bad("Reply target is not visible in this conversation.");
    }
    const envelopes = this.validateEnvelopes(
        input.envelopes,
        this.recipients(actor, conversationId),
      ),
      serialized = JSON.stringify(envelopes),
      existing = this.db
        .prepare("SELECT * FROM messages WHERE device_id=? AND client_id=?")
        .get(actor.deviceId, input.clientId);
    if (existing) {
      if (
        existing.conversation_id !== conversationId ||
        existing.envelopes !== serialized ||
        existing.kind !== input.kind ||
        existing.reply_to !== (input.replyTo || null)
      )
        throw bad("Client ID already belongs to another message.", 409);
      return this.messageView(actor, existing);
    }
    const messageId = id("msg"),
      now = this.now();
    this.db
      .prepare(
        "INSERT INTO messages(id,conversation_id,author,device_id,kind,reply_to,envelopes,created,expires,client_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        messageId,
        conversationId,
        actor.userId,
        actor.deviceId,
        input.kind,
        input.replyTo || null,
        serialized,
        now,
        c.disappear ? now + c.disappear * 1000 : null,
        input.clientId,
      );
    return this.messageView(
      actor,
      this.db.prepare("SELECT * FROM messages WHERE id=?").get(messageId),
    );
  }
  messageView(actor, row) {
    const preference = this.db
      .prepare(
        "SELECT starred,pinned FROM message_preferences WHERE message_id=? AND user_id=?",
      )
      .get(row.id, actor.userId) || { starred: 0, pinned: 0 };
    const device = this.db
      .prepare("SELECT sign_key,enc_key FROM devices WHERE id=?")
      .get(row.device_id);
    return {
      id: row.id,
      clientId: row.client_id,
      conversationId: row.conversation_id,
      author: row.author,
      deviceId: row.device_id,
      kind: row.kind,
      replyTo: row.reply_to,
      created: row.created,
      edited: row.edited,
      expires: row.expires,
      deleted: Boolean(row.deleted),
      envelope: row.envelopes
        ? JSON.parse(row.envelopes)[actor.deviceId] || null
        : null,
      authorEncryptionKey: device ? JSON.parse(device.enc_key) : null,
      preference,
    };
  }
  expire() {
    this.db
      .prepare(
        "UPDATE messages SET deleted=1,envelopes=NULL WHERE expires IS NOT NULL AND expires<=? AND deleted=0",
      )
      .run(this.now());
    this.db.prepare("DELETE FROM updates WHERE expires<=?").run(this.now());
  }
  messages(actor, conversationId) {
    const c = this.member(actor, conversationId);
    this.expire();
    return this.db
      .prepare(
        "SELECT * FROM (SELECT m.* FROM messages m WHERE m.conversation_id=? AND m.created>=? AND NOT EXISTS(SELECT 1 FROM message_preferences p WHERE p.message_id=m.id AND p.user_id=? AND p.hidden=1) ORDER BY m.created DESC,m.id DESC LIMIT 500) ORDER BY created,id",
      )
      .all(conversationId, c.joined, actor.userId)
      .map((row) => this.messageView(actor, row));
  }
  messageAction(actor, messageId, input) {
    onlyFields(input, ["action", "envelopes", "value"]);
    if (input.value !== undefined && typeof input.value !== "boolean")
      throw bad("Message preference must be true or false.");
    const row = this.db
      .prepare("SELECT * FROM messages WHERE id=?")
      .get(messageId);
    if (!row) throw bad("Message not found.", 404);
    const c = this.member(actor, row.conversation_id);
    if (row.created < c.joined) throw bad("Message not found.", 404);
    this.expire();
    if (input.action === "delete-everyone") {
      if (row.author !== actor.userId)
        throw bad("Only the sender can delete this message for everyone.", 403);
      if (this.now() - row.created > DELETE_WINDOW_MS)
        throw bad(
          "Delete for Everyone is available for 10 minutes after sending. You can still delete it for yourself.",
          409,
        );
      this.db
        .prepare("UPDATE messages SET deleted=1,envelopes=NULL WHERE id=?")
        .run(messageId);
    } else if (input.action === "edit") {
      this.member(actor, row.conversation_id, true);
      if (row.author !== actor.userId || row.device_id !== actor.deviceId)
        throw bad(
          "Only the original sending device can edit this message.",
          403,
        );
      if (row.deleted || (row.expires && row.expires <= this.now()))
        throw bad("A deleted or expired message cannot be edited.", 409);
      this.db
        .prepare("UPDATE messages SET envelopes=?,edited=? WHERE id=?")
        .run(
          JSON.stringify(
            this.validateEnvelopes(
              input.envelopes,
              this.recipients(actor, row.conversation_id),
            ),
          ),
          this.now(),
          messageId,
        );
    } else if (["delete-me", "star", "pin"].includes(input.action)) {
      const old = this.db
        .prepare(
          "SELECT * FROM message_preferences WHERE message_id=? AND user_id=?",
        )
        .get(messageId, actor.userId) || { hidden: 0, starred: 0, pinned: 0 };
      this.db
        .prepare(
          "INSERT INTO message_preferences VALUES(?,?,?,?,?) ON CONFLICT(message_id,user_id) DO UPDATE SET hidden=excluded.hidden,starred=excluded.starred,pinned=excluded.pinned",
        )
        .run(
          messageId,
          actor.userId,
          input.action === "delete-me" ? 1 : old.hidden,
          input.action === "star" ? (input.value ? 1 : 0) : old.starred,
          input.action === "pin" ? (input.value ? 1 : 0) : old.pinned,
        );
    } else throw bad("Unsupported message action.");
    return { ok: true };
  }
  beginLink(input) {
    onlyFields(input, ["signingKey", "encryptionKey", "deviceLabel"]);
    const signingKey = publicKey(input.signingKey),
      encryptionKey = publicKey(input.encryptionKey),
      linkId = id("link"),
      secret = randomBytes(32).toString("base64url");
    this.db.prepare("DELETE FROM links WHERE expires<=?").run(this.now());
    this.db
      .prepare(
        "INSERT INTO links(id,secret_hash,sign_key,enc_key,label,expires) VALUES(?,?,?,?,?,?)",
      )
      .run(
        linkId,
        this.hmac(secret),
        JSON.stringify(signingKey),
        JSON.stringify(encryptionKey),
        text(input.deviceLabel || "Linked device", 60),
        this.now() + 300_000,
      );
    return {
      linkId,
      approvalSecret: secret,
      expiresInSeconds: 300,
      fingerprint: deviceFingerprint(signingKey, encryptionKey),
    };
  }
  approveLink(actor, input) {
    onlyFields(input, [
      "linkId",
      "approvalSecret",
      "confirmFingerprint",
      "fingerprint",
      "expiresInSeconds",
      "signingKey",
      "encryptionKey",
    ]);
    const link = this.db
      .prepare("SELECT * FROM links WHERE id=?")
      .get(typeof input.linkId === "string" ? input.linkId : "");
    if (
      !link ||
      link.expires <= this.now() ||
      link.device_id ||
      !encoded(input.approvalSecret, 32, 43) ||
      !equal(link.secret_hash, this.hmac(input.approvalSecret))
    )
      throw bad("The device link is invalid or expired.", 401);
    const fingerprint = deviceFingerprint(
      JSON.parse(link.sign_key),
      JSON.parse(link.enc_key),
    );
    if (input.confirmFingerprint !== fingerprint)
      throw bad(
        "Compare and confirm both device key fingerprints before linking.",
      );
    if (
      (input.signingKey !== undefined &&
        JSON.stringify(publicKey(input.signingKey)) !== link.sign_key) ||
      (input.encryptionKey !== undefined &&
        JSON.stringify(publicKey(input.encryptionKey)) !== link.enc_key)
    )
      throw bad("The supplied link keys do not match the confirmed device.");
    if (
      this.db
        .prepare(
          "SELECT count(*) AS n FROM devices d WHERE d.user_id=? AND (d.active=1 OR EXISTS(SELECT 1 FROM links l WHERE l.device_id=d.id AND l.activated=0 AND l.expires>?))",
        )
        .get(actor.userId, this.now()).n >= 16
    )
      throw bad("Revoke an unused device before linking another.");
    const deviceId = id("dev");
    this.transaction(() => {
      this.db
        .prepare("INSERT INTO devices VALUES(?,?,?,?,?,?,?,?)")
        .run(
          deviceId,
          actor.userId,
          link.sign_key,
          link.enc_key,
          link.label,
          0,
          this.now(),
          this.now(),
        );
      this.db
        .prepare("UPDATE links SET approved_by=?,device_id=? WHERE id=?")
        .run(actor.deviceId, deviceId, link.id);
    });
    return { deviceId, fingerprint, activationRequired: true };
  }
  pollLink(input) {
    onlyFields(input, [
      "linkId",
      "approvalSecret",
      "proof",
      "fingerprint",
      "expiresInSeconds",
    ]);
    const link = this.db
      .prepare("SELECT * FROM links WHERE id=?")
      .get(typeof input.linkId === "string" ? input.linkId : "");
    if (
      !link ||
      link.expires <= this.now() ||
      !encoded(input.approvalSecret, 32, 43) ||
      !equal(link.secret_hash, this.hmac(input.approvalSecret))
    )
      throw bad("The device link is invalid or expired.", 401);
    if (
      !verifySignature(JSON.parse(link.sign_key), linkProof(input), input.proof)
    )
      throw bad(
        "The linked device must prove possession of its private key.",
        401,
      );
    if (!link.device_id)
      return { approved: false, deviceId: null, userId: null };
    const device = this.db
      .prepare("SELECT * FROM devices WHERE id=?")
      .get(link.device_id);
    if (!link.activated) {
      const approving = this.db
        .prepare("SELECT active FROM devices WHERE id=?")
        .get(link.approved_by);
      if (!approving?.active)
        throw bad("The approving device was revoked.", 401);
      this.transaction(() => {
        this.db
          .prepare("UPDATE devices SET active=1 WHERE id=?")
          .run(device.id);
        this.db.prepare("UPDATE links SET activated=1 WHERE id=?").run(link.id);
      });
    } else if (!device.active)
      throw bad("This linked device was revoked.", 401);
    return { approved: true, deviceId: device.id, userId: device.user_id };
  }
  gameView(game) {
    const players = JSON.parse(game.players);
    return {
      id: game.id,
      conversationId: game.conversation_id,
      title: "Tic-Tac-Toe",
      players: players.map((p) => ({
        playerId: p.playerId,
        publicName: p.publicName,
        symbol: p.symbol,
      })),
      board: JSON.parse(game.board),
      turn: game.turn,
      winner: game.winner,
    };
  }
  newGame(actor, conversationId, input) {
    this.member(actor, conversationId);
    const opponent = String(input.opponent || ""),
      members = this.conversationView(actor, conversationId).members;
    if (
      opponent === actor.userId ||
      !members.some((p) => p.userId === opponent)
    )
      throw bad("Choose another conversation member.");
    const players = [
        {
          userId: actor.userId,
          playerId: id("player"),
          publicName: this.account(actor.userId).name,
          symbol: "X",
        },
        {
          userId: opponent,
          playerId: id("player"),
          publicName: this.account(opponent).name,
          symbol: "O",
        },
      ],
      gameId = id("game");
    this.db
      .prepare("INSERT INTO games VALUES(?,?,?,?,?,?,?)")
      .run(
        gameId,
        conversationId,
        JSON.stringify(players),
        JSON.stringify(Array(9).fill(null)),
        players[0].playerId,
        null,
        this.now(),
      );
    return this.gameView(
      this.db.prepare("SELECT * FROM games WHERE id=?").get(gameId),
    );
  }
  games(actor, conversationId) {
    this.member(actor, conversationId);
    return this.db
      .prepare(
        "SELECT * FROM games WHERE conversation_id=? ORDER BY created DESC LIMIT 20",
      )
      .all(conversationId)
      .map((game) => this.gameView(game));
  }
  move(actor, gameId, index) {
    return this.transaction(() => {
      const game = this.db
        .prepare("SELECT * FROM games WHERE id=?")
        .get(gameId);
      if (!game) throw bad("Game not found.", 404);
      this.member(actor, game.conversation_id);
      const players = JSON.parse(game.players),
        player = players.find((p) => p.userId === actor.userId);
      if (!player || player.playerId !== game.turn || game.winner)
        throw bad("It is not your turn.", 409);
      const board = JSON.parse(game.board);
      if (!Number.isInteger(index) || index < 0 || index > 8 || board[index])
        throw bad("Choose an empty square.");
      board[index] = player.symbol;
      const winning = [
          [0, 1, 2],
          [3, 4, 5],
          [6, 7, 8],
          [0, 3, 6],
          [1, 4, 7],
          [2, 5, 8],
          [0, 4, 8],
          [2, 4, 6],
        ].some((line) => line.every((i) => board[i] === player.symbol)),
        winner = winning
          ? player.playerId
          : board.every(Boolean)
            ? "draw"
            : null,
        next = players.find((p) => p.playerId !== player.playerId).playerId;
      this.db
        .prepare("UPDATE games SET board=?,turn=?,winner=? WHERE id=?")
        .run(JSON.stringify(board), next, winner, gameId);
      return this.gameView(
        this.db.prepare("SELECT * FROM games WHERE id=?").get(gameId),
      );
    });
  }
  updateRecipients(actor) {
    const own = this.db
      .prepare(
        "SELECT id AS deviceId FROM devices WHERE user_id=? AND active=1",
      )
      .all(actor.userId);
    const contacts = this.contacts(actor)
      .filter((c) => !c.blocked && !this.blocked(actor.userId, c.userId))
      .map((c) => c.userId);
    return [
      ...own,
      ...contacts.flatMap((userId) =>
        this.db
          .prepare(
            "SELECT id AS deviceId FROM devices WHERE user_id=? AND active=1",
          )
          .all(userId),
      ),
    ];
  }
  publishUpdate(actor, input) {
    onlyFields(input, ["clientId", "envelopes"]);
    clientId(input.clientId);
    const recipients = this.updateRecipients(actor),
      envelopes = this.validateEnvelopes(input.envelopes, recipients),
      serialized = JSON.stringify(envelopes),
      existing = this.db
        .prepare("SELECT * FROM updates WHERE device_id=? AND client_id=?")
        .get(actor.deviceId, input.clientId);
    if (existing) {
      if (existing.envelopes !== serialized || existing.expires <= this.now())
        throw bad("This update client ID has already been used.", 409);
      return {
        id: existing.id,
        clientId: existing.client_id,
        expires: existing.expires,
      };
    }
    if (
      this.db
        .prepare(
          "SELECT 1 FROM update_replays WHERE device_id=? AND client_id=?",
        )
        .get(actor.deviceId, input.clientId)
    )
      throw bad("This update client ID has already been used.", 409);
    const updateId = id("update"),
      now = this.now(),
      expires = now + 86400_000;
    this.transaction(() => {
      this.db
        .prepare("INSERT INTO update_replays VALUES(?,?,?)")
        .run(actor.deviceId, input.clientId, now);
      this.db
        .prepare(
          "INSERT INTO updates(id,author,device_id,envelopes,created,expires,client_id) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          updateId,
          actor.userId,
          actor.deviceId,
          serialized,
          now,
          expires,
          input.clientId,
        );
    });
    return { id: updateId, clientId: input.clientId, expires };
  }
  updates(actor) {
    this.expire();
    return this.db
      .prepare(
        `SELECT u.*,d.enc_key FROM updates u JOIN devices d ON d.id=u.device_id WHERE u.expires>? AND u.client_id IS NOT NULL AND json_extract(u.envelopes,?) IS NOT NULL AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.blocked=1 AND ((c.owner=? AND c.target=u.author) OR (c.owner=u.author AND c.target=?))) ORDER BY u.created DESC,u.id DESC LIMIT 100`,
      )
      .all(
        this.now(),
        "$." + JSON.stringify(actor.deviceId),
        actor.userId,
        actor.userId,
      )
      .map((u) => ({
        id: u.id,
        clientId: u.client_id,
        conversationId: "updates",
        kind: "update",
        replyTo: null,
        author: u.author,
        publicName: this.account(u.author).name,
        deviceId: u.device_id,
        envelope: JSON.parse(u.envelopes)[actor.deviceId],
        authorEncryptionKey: JSON.parse(u.enc_key),
        created: u.created,
        expires: u.expires,
      }));
  }
}
