// Isolated integration harness. It never connects to a production SMS provider,
// and captures OTPs only in this test process. No test OTP route ships with BChat.
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BChatStore } from "../src/core.mjs";
import { createServer, otpAdapter } from "../src/server.mjs";
const modulePath = process.env.BCHAT_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(modulePath).catch(() => {
  throw new Error(
    "Browser verification needs Playwright. Install it in your test environment or set BCHAT_PLAYWRIGHT_MODULE to its module path.",
  );
});
const root = resolve(fileURLToPath(new URL("../../../", import.meta.url))),
  directory = mkdtempSync(join(tmpdir(), "bchat-browser-")),
  artifacts = process.env.BCHAT_TEST_ARTIFACTS || join(directory, "artifacts");
mkdirSync(artifacts, { recursive: true });
const codes = new Map(),
  mockSms = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const input = JSON.parse(raw);
    codes.set(input.phone, input.code);
    res.writeHead(204);
    res.end();
  });
await new Promise((resolve) => mockSms.listen(0, "127.0.0.1", resolve));
const store = new BChatStore({
    directory,
    deliverCode: otpAdapter({
      BCHAT_OTP_ADAPTER_URL: `http://127.0.0.1:${mockSms.address().port}`,
    }),
  }),
  api = createServer({ store, env: {} });
await new Promise((resolve) => api.listen(4060, "127.0.0.1", resolve));
const web = spawn(
  process.execPath,
  [
    join(root, "node_modules/next/dist/bin/next"),
    "start",
    "-p",
    "3060",
    "-H",
    "127.0.0.1",
  ],
  {
    cwd: join(root, "apps/bchat-web"),
    env: { ...process.env, BCHAT_API_ORIGIN: "http://127.0.0.1:4060" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let serverOutput = "";
web.stdout.on("data", (chunk) => (serverOutput += chunk));
web.stderr.on("data", (chunk) => (serverOutput += chunk));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function ready() {
  for (let i = 0; i < 100; i++) {
    if (web.exitCode !== null) throw new Error(serverOutput);
    try {
      if ((await fetch("http://127.0.0.1:3060")).ok) return;
    } catch {}
    await pause(100);
  }
  throw new Error("BChat test web server did not start.");
}
let browser;
const errors = [],
  requests = [];
try {
  await ready();
  browser = await chromium.launch({
    executablePath: process.env.BCHAT_TEST_CHROMIUM || "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  });
  const aliceContext = await browser.newContext({
      viewport: { width: 1440, height: 950 },
    }),
    bobContext = await browser.newContext({
      viewport: { width: 1440, height: 950 },
    }),
    alice = await aliceContext.newPage(),
    bob = await bobContext.newPage();
  for (const page of [alice, bob]) {
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", async (response) => {
      if (response.status() >= 400 && response.url().includes("/api/bchat")) {
        try {
          console.error(
            JSON.stringify({
              url: response.url(),
              status: response.status(),
              error: (await response.json()).error,
            }),
          );
        } catch {}
      }
    });
    page.on("request", (request) => {
      if (
        request.url().includes("/api/bchat/v1/conversations/") &&
        request.method() === "POST"
      )
        requests.push(request.postData() || "");
    });
  }
  async function register(page, phone, name) {
    await page.goto("http://127.0.0.1:3060");
    await page
      .getByRole("button", { name: "Connect your phone", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Phone number").fill(phone);
    await dialog.getByLabel("Public name").fill(name);
    await dialog
      .getByRole("button", { name: "Send verification code", exact: true })
      .click();
    await dialog.getByLabel("Verification code").waitFor();
    await dialog.getByLabel("Verification code").fill(codes.get(phone));
    await dialog
      .getByRole("button", { name: "Verify and create device" })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page
      .getByText("Your phone and this device are ready.", { exact: false })
      .waitFor();
  }
  await register(alice, "+15550000001", "Alice");
  await register(bob, "+15550000002", "Bob");
  async function addContact(page, phone, name) {
    await page.getByRole("button", { name: "New chat", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Phone number").fill(phone);
    await dialog
      .getByRole("button", { name: "Add contact", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Contacts", exact: true }).click();
    await page
      .locator(".bc-contact-item .bc-chat-row")
      .filter({ hasText: name })
      .click();
    await page.locator(".bc-chat-title").filter({ hasText: name }).waitFor();
  }
  await addContact(alice, "+15550000002", "Bob");
  await addContact(bob, "+15550000001", "Alice");
  async function send(page, body) {
    await page
      .getByRole("textbox", { name: "Message", exact: true })
      .fill(body);
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await page.locator(".bc-message-text").filter({ hasText: body }).waitFor();
  }
  const secret = "BChat browser private verification phrase";
  await send(alice, secret);
  await bob.locator(".bc-message-text").filter({ hasText: secret }).waitFor();
  const aliceMessage = alice.locator(".bc-message").filter({ hasText: secret });
  await aliceMessage.getByRole("button", { name: "Message actions" }).click();
  await aliceMessage.getByRole("button", { name: "Edit", exact: true }).click();
  await send(alice, secret + " edited");
  await bob
    .locator(".bc-message")
    .filter({ hasText: secret + " edited" })
    .waitFor();
  assert.equal(
    requests.some((raw) => raw.includes(secret)),
    false,
    "private message plaintext appeared in the HTTP envelope",
  );
  await alice
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("private encrypted local draft");
  await pause(250);
  const draftStorage = await alice.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("bchat-devices-v1");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return await new Promise((resolve) => {
      const request = db
        .transaction("drafts", "readonly")
        .objectStore("drafts")
        .getAll();
      request.onsuccess = () => {
        db.close();
        resolve(JSON.stringify(request.result));
      };
    });
  });
  assert.equal(draftStorage.includes("private encrypted local draft"), false);
  assert.ok(draftStorage.includes("ciphertext"));
  await alice.reload();
  await alice.locator(".bc-chat-row").filter({ hasText: "Bob" }).click();
  await alice.getByRole("textbox", { name: "Message", exact: true }).waitFor();
  await pause(250);
  assert.equal(
    await alice
      .getByRole("textbox", { name: "Message", exact: true })
      .inputValue(),
    "private encrypted local draft",
  );
  await alice.getByRole("textbox", { name: "Message", exact: true }).fill("");
  async function makeList(mode, title, entries) {
    await alice
      .getByRole("button", { name: "Attachments", exact: true })
      .click();
    await alice
      .getByRole("button", { name: "Poll / checklist", exact: true })
      .click();
    const dialog = alice.getByRole("dialog");
    await dialog.getByLabel("Type").selectOption(mode);
    await dialog
      .getByLabel(mode === "poll" ? "Question" : "Checklist title", {
        exact: true,
      })
      .fill(title);
    await dialog.locator("textarea").fill(entries.join("\n"));
    await dialog
      .getByRole("button", { name: "Send " + mode, exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
  }
  await makeList("poll", "Pick a day", ["Friday", "Saturday"]);
  await bob
    .locator(".bc-poll-message")
    .filter({ hasText: "Pick a day" })
    .getByRole("button", { name: /Friday/ })
    .click();
  await alice
    .locator(".bc-poll-message")
    .getByText("1 encrypted vote", { exact: true })
    .waitFor();
  await makeList("checklist", "Shared packing", ["Water", "Snacks"]);
  await bob
    .locator(".bc-checklist-message")
    .filter({ hasText: "Shared packing" })
    .getByRole("checkbox", { name: "Water" })
    .click();
  await alice
    .locator(".bc-checklist-message")
    .getByRole("checkbox", { name: "Water" })
    .waitFor();
  for (
    let i = 0;
    i < 50 &&
    !(await alice
      .locator(".bc-checklist-message")
      .getByRole("checkbox", { name: "Water" })
      .isChecked());
    i++
  )
    await pause(100);
  assert.equal(
    await alice
      .locator(".bc-checklist-message")
      .getByRole("checkbox", { name: "Water" })
      .isChecked(),
    true,
  );
  await alice
    .getByRole("button", { name: "Play together", exact: true })
    .click();
  await bob.locator(".bc-game-board").waitFor();
  for (const [page, index] of [
    [alice, 1],
    [bob, 4],
    [alice, 2],
    [bob, 5],
    [alice, 3],
  ]) {
    const marker = page === alice ? "Alice’s turn" : "Bob’s turn";
    await page.getByText(marker, { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Square " + index, exact: true })
      .click();
  }
  await bob.getByText("Alice wins", { exact: true }).waitFor();
  const editedMessage = alice
    .locator(".bc-message")
    .filter({ hasText: secret + " edited" });
  await editedMessage.getByRole("button", { name: "Message actions" }).click();
  await editedMessage
    .getByRole("button", { name: "Delete for everyone", exact: true })
    .click();
  await bob.getByText("This message was deleted.", { exact: true }).waitFor();
  await alice.screenshot({
    path: join(artifacts, "desktop-chat.png"),
    fullPage: true,
  });
  await alice.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await alice.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await alice.screenshot({
    path: join(artifacts, "mobile-chat.png"),
    fullPage: true,
  });
  await alice
    .getByRole("button", { name: "Back to chats", exact: true })
    .click();
  await alice.getByRole("button", { name: "New chat", exact: true }).click();
  assert.equal(await alice.getByRole("dialog").isVisible(), true);
  await alice.keyboard.press("Escape");
  assert.equal(await alice.getByRole("dialog").count(), 0);
  await alice.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await alice.evaluate(
      () =>
        getComputedStyle(document.querySelector(".bc-chat-row"))
          .transitionDuration,
    ),
    "0s",
  );
  await aliceContext.setOffline(true);
  await alice.getByRole("button", { name: "New chat", exact: true }).click();
  await alice
    .getByRole("dialog")
    .getByLabel("Phone number")
    .fill("+15550000003");
  await alice
    .getByRole("dialog")
    .getByRole("button", { name: "Add contact", exact: true })
    .click();
  await alice
    .getByText("Offline · Your drafts stay encrypted on this device.", {
      exact: true,
    })
    .waitFor();
  await aliceContext.setOffline(false);
  await alice.keyboard.press("Escape");
  await alice.getByRole("button", { name: "Retry", exact: true }).click();
  assert.deepEqual(errors, []);
  const dbFiles = ["bchat.sqlite", "bchat.sqlite-wal"].filter((name) => {
    try {
      readFileSync(join(directory, name));
      return true;
    } catch {
      return false;
    }
  });
  for (const name of dbFiles)
    assert.equal(
      readFileSync(join(directory, name)).includes(Buffer.from(secret)),
      false,
    );
  console.log(
    JSON.stringify({
      ok: true,
      browser: "Chromium",
      webPort: 3060,
      apiPort: 4060,
      checks: [
        "phone registration through isolated OTP adapter",
        "contact discovery",
        "cross-client encryption",
        "message editing",
        "draft ciphertext and reload",
        "encrypted poll vote",
        "encrypted checklist update",
        "authoritative game winner",
        "Delete for Everyone tombstone",
        "mobile overflow",
        "modal Escape",
        "reduced motion",
        "offline and retry",
        "no plaintext in HTTP/SQLite",
        "no browser errors",
      ],
      artifacts,
    }),
  );
} catch (error) {
  for (const [index, context] of (browser?.contexts() || []).entries()) {
    const page = context.pages()[0];
    if (page) {
      console.error(
        JSON.stringify({
          context: index,
          visibleText: (await page.locator("body").innerText()).slice(-3000),
        }),
      );
      await page.screenshot({
        path: join(artifacts, `failure-${index}.png`),
        fullPage: true,
      });
    }
  }
  throw error;
} finally {
  await browser?.close();
  web.kill("SIGTERM");
  await new Promise((resolve) => api.close(resolve));
  await new Promise((resolve) => mockSms.close(resolve));
  store.close();
  rmSync(directory, { recursive: true, force: true });
}
