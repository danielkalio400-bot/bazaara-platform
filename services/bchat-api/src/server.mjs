import http from "node:http";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { BChatStore, RELEASE, bad } from "./core.mjs";

const json = (res, status, data) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(JSON.stringify(data));
};
async function rawBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4_000_000)
      throw bad("Encrypted payload exceeds the 4 MB request limit.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export function otpAdapter(env) {
  if (!env.BCHAT_OTP_ADAPTER_URL) return null;
  const endpoint = new URL(env.BCHAT_OTP_ADAPTER_URL);
  if (
    endpoint.protocol !== "https:" &&
    !(
      endpoint.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
    )
  )
    throw new Error("OTP adapters require HTTPS or loopback HTTP.");
  return async (input) => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(env.BCHAT_OTP_ADAPTER_TOKEN
          ? { authorization: `Bearer ${env.BCHAT_OTP_ADAPTER_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Delivery failed.");
  };
}
export function createServer({
  env = process.env,
  store = new BChatStore({ deliverCode: otpAdapter(env) }),
} = {}) {
  let ice = [];
  try {
    ice = JSON.parse(env.BCHAT_RTC_ICE_SERVERS_JSON || "[]");
    if (!Array.isArray(ice)) throw new Error();
  } catch {
    throw new Error("Invalid RTC ICE server configuration.");
  }
  const windows = new Map();
  const throttle = (key, limit) => {
    const now = Date.now();
    let window = windows.get(key);
    if (!window || window.expire < now) {
      window = { expire: now + 60_000, count: 0 };
      windows.set(key, window);
    }
    if (++window.count > limit)
      throw bad("Too many requests. Try again shortly.", 429);
    if (windows.size > 10_000)
      for (const [item, value] of windows)
        if (value.expire < now) windows.delete(item);
  };
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://localhost"),
        path = url.pathname;
      if (
        req.method === "GET" &&
        ["/health/live", "/health/ready", "/v1/capabilities"].includes(path)
      )
        return json(res, 200, {
          ok: true,
          service: "bchat-api",
          release: RELEASE,
          identity: "verified-phone-and-device",
          bazidIdentity: false,
          handles: false,
          phoneVerification: !!store.deliverCode,
          storage: "sqlite-ciphertext-envelopes",
          privatePayloadLogging: false,
          deleteForEveryoneSeconds: 600,
          freeCoreSecurity: true,
          mediaQualityDefault: "2K",
          upscaling: false,
          cryptography: {
            transport: "signed-device-requests",
            messages: "WebCrypto-P256-ECDH-AES256GCM-envelope-v2-prototype",
            authenticatedMetadata: [
              "conversationId",
              "clientId",
              "senderDeviceId",
              "recipientDeviceId",
              "kind",
              "replyTo",
            ],
            serverTimestampsTrusted: true,
            keyDirectoryTrusted: true,
            browserOriginTrusted: true,
            peerAuthentication: "manual-device-fingerprints",
            signalRatchet: false,
            forwardSecrecy: false,
            publicDeploymentReviewed:
              env.BCHAT_PUBLIC_DEPLOYMENT_REVIEWED === "true",
          },
          calls: {
            directWebRTC: true,
            iceConfigured: ice.length > 0,
            groupSFU: false,
            adaptiveLayers: false,
          },
          stickerStudio: {
            localPhotoEditor: true,
            aiCutout: false,
            videoTracking: false,
          },
          games: {
            authoritative: ["tic-tac-toe"],
            stateEncrypted: false,
            phaserRuntime: false,
            unityRuntime: false,
            tournaments: false,
          },
          cloudBackup: {
            optional: true,
            endToEndEncrypted: true,
            bazidRequired: false,
            connected: false,
          },
          nova: false,
          translation: false,
        });
      const publicRoute =
        req.method === "POST" &&
        [
          "/v1/auth/challenges",
          "/v1/auth/verify",
          "/v1/devices/link/request",
          "/v1/devices/link/poll",
        ].includes(path);
      if (publicRoute)
        throttle("public:" + (req.socket.remoteAddress || "local"), 60);
      if (
        !["GET", "HEAD"].includes(req.method) &&
        !/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")
      )
        throw bad("Use an application/json request.", 415);
      const raw = await rawBody(req);
      let input = {};
      try {
        if (raw) input = JSON.parse(raw);
      } catch {
        throw bad("Invalid JSON.");
      }
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw bad("A JSON object is required.");
      if (req.method === "POST" && path === "/v1/auth/challenges")
        return json(res, 201, await store.challenge(input));
      if (req.method === "POST" && path === "/v1/auth/verify")
        return json(res, 201, store.verifyRegistration(input));
      if (req.method === "POST" && path === "/v1/devices/link/request")
        return json(res, 201, store.beginLink(input));
      if (req.method === "POST" && path === "/v1/devices/link/poll")
        return json(res, 200, store.pollLink(input));
      const actor = store.authenticate(
        req.headers,
        req.method,
        url.pathname + url.search,
        raw,
      );
      throttle("device:" + actor.deviceId, 240);
      if (req.method === "GET" && path === "/v1/me")
        return json(res, 200, store.me(actor));
      if (req.method === "PATCH" && path === "/v1/profile")
        return json(res, 200, store.profile(actor, input));
      if (req.method === "PATCH" && path === "/v1/preferences")
        return json(res, 200, store.preferences(actor, input));
      if (req.method === "POST" && path === "/v1/devices/link/approve")
        return json(res, 200, store.approveLink(actor, input));
      const device = path.match(/^\/v1\/devices\/([^/]+)$/);
      if (req.method === "DELETE" && device)
        return json(res, 200, store.revoke(actor, device[1]));
      if (req.method === "POST" && path === "/v1/contacts/discover")
        return json(res, 200, store.discover(actor, input));
      if (path === "/v1/contacts" && req.method === "GET")
        return json(res, 200, { contacts: store.contacts(actor) });
      if (path === "/v1/contacts" && req.method === "POST")
        return json(res, 201, store.contact(actor, input));
      if (path === "/v1/conversations" && req.method === "GET")
        return json(res, 200, { conversations: store.conversations(actor) });
      if (path === "/v1/conversations" && req.method === "POST")
        return json(res, 201, store.conversation(actor, input));
      const recipients = path.match(
        /^\/v1\/conversations\/([^/]+)\/recipients$/,
      );
      if (recipients && req.method === "GET")
        return json(res, 200, {
          recipients: store.recipients(actor, recipients[1]),
        });
      const preference = path.match(
        /^\/v1\/conversations\/([^/]+)\/preferences$/,
      );
      if (preference && req.method === "PATCH")
        return json(
          res,
          200,
          store.chatPreferences(actor, preference[1], input),
        );
      const disappearing = path.match(
        /^\/v1\/conversations\/([^/]+)\/disappearing$/,
      );
      if (disappearing && req.method === "PATCH")
        return json(
          res,
          200,
          store.disappear(actor, disappearing[1], input.seconds),
        );
      const message = path.match(/^\/v1\/conversations\/([^/]+)\/messages$/);
      if (message && req.method === "GET")
        return json(res, 200, { messages: store.messages(actor, message[1]) });
      if (message && req.method === "POST")
        return json(res, 201, {
          message: store.message(actor, message[1], input),
        });
      const action = path.match(/^\/v1\/messages\/([^/]+)$/);
      if (action && req.method === "PATCH")
        return json(res, 200, store.messageAction(actor, action[1], input));
      const games = path.match(/^\/v1\/conversations\/([^/]+)\/games$/);
      if (games && req.method === "GET")
        return json(res, 200, { games: store.games(actor, games[1]) });
      if (games && req.method === "POST")
        return json(res, 201, { game: store.newGame(actor, games[1], input) });
      const move = path.match(/^\/v1\/games\/([^/]+)\/move$/);
      if (move && req.method === "POST")
        return json(res, 200, {
          game: store.move(actor, move[1], input.index),
        });
      if (path === "/v1/rtc" && req.method === "GET")
        return json(res, 200, { iceServers: ice, groupSFU: false });
      if (path === "/v1/updates" && req.method === "GET")
        return json(res, 200, { updates: store.updates(actor) });
      if (path === "/v1/updates" && req.method === "POST")
        return json(res, 201, store.publishUpdate(actor, input));
      if (path === "/v1/updates/recipients" && req.method === "GET") {
        const permitted = new Set(
          store.updateRecipients(actor).map((v) => v.deviceId),
        );
        return json(res, 200, {
          recipients: store.db
            .prepare(
              "SELECT id AS deviceId,user_id AS userId,enc_key AS encryptionKey FROM devices WHERE active=1",
            )
            .all()
            .filter((row) => permitted.has(row.deviceId))
            .map((row) => ({
              ...row,
              encryptionKey: JSON.parse(row.encryptionKey),
            })),
        });
      }
      return json(res, 404, { error: "BChat route not found." });
    } catch (error) {
      json(res, Number(error?.status) || 500, {
        error: Number(error?.status)
          ? error.message
          : "BChat could not complete this request.",
      });
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const server = createServer();
  server.listen(Number(process.env.PORT || 4060), "127.0.0.1", () =>
    console.log(
      JSON.stringify({
        service: "bchat-api",
        release: RELEASE,
        port: Number(process.env.PORT || 4060),
        privatePayloadLogging: false,
      }),
    ),
  );
}
