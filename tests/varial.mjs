import { chromium } from "playwright";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { server } from "../stellar.mjs";
import { deployment } from "../operator.mjs";
assert.equal(
  process.env.VARIAL_TERMS_ACCEPTED,
  "yes",
  "Review Varial terms before using this opt-in test",
);
assert(
  process.env.VARIAL_EXTENSION_PATH,
  "Supply the official unpacked Varial extension",
);
const folder = resolve(process.env.VARIAL_EXTENSION_PATH);
const manifest = JSON.parse(readFileSync(resolve(folder, "manifest.json")));
assert.equal(manifest.name, "Varial Wallet");
assert.equal(manifest.version, "5.55.0");
mkdirSync(".private", { recursive: true, mode: 0o700 });
const ctx = await chromium.launchPersistentContext("", {
  executablePath: process.env.CHROMIUM_PATH,
  channel: "chromium",
  headless: true,
  args: ["--disable-extensions-except=" + folder, "--load-extension=" + folder],
});
try {
  const sw =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  const ext = sw.url().split("/").slice(0, 3).join("/") + "/index.html";
  const ui = await ctx.newPage();
  await ui.goto(ext, { waitUntil: "domcontentloaded", timeout: 90000 });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const click = async (p, name) =>
    p.getByText(name, { exact: true }).first().click({ timeout: 60000 });
  const pass = randomBytes(24).toString("base64") + "aA1!";
  await click(ui, "Create new wallet");
  await wait(2700);
  const form =
    ctx.pages().find((p) => p.url().includes("account-creator")) || ui;

  await form.getByTestId("account-creator-password-input").fill(pass);
  await form.getByTestId("account-creator-confirm-password-input").fill(pass);
  await form
    .getByText("I have read and agree to", { exact: false })
    .first()
    .click({ position: { x: 4, y: 6 } });
  await form.getByTestId("account-creator-submit").click({ timeout: 3500 });
  await click(form, "Do this later");
  await wait(2100);
  const popup = await ctx.newPage();
  await popup.goto(ext + "#/manage-network/network-settings", {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await popup.getByText("Current Network").waitFor({ timeout: 75000 });

  await popup
    .locator("select")
    .selectOption({ label: "Test Net" }, { timeout: 60000 });
  await wait(700);
  const app = await ctx.newPage();
  await app.goto("http://localhost:4319/relay-stellar/", {
    waitUntil: "networkidle",
  });
  await click(app, "Wallet");
  const access = ctx.waitForEvent("page");
  await click(app, "Connect Varial");
  const grant = await access;
  await grant
    .getByTestId("grant-access-connect-button")
    .waitFor({ timeout: 95000 });
  assert(grant.url().startsWith(ext));
  await grant
    .getByTestId("grant-access-connect-button")
    .click({ timeout: 95000 });
  const address = await app
    .locator("button[title^=G]")
    .first()
    .getAttribute("title", { timeout: 45000 });
  if (!/^G[A-Z2-7]{55}$/.test(address)) throw Error("Not connected");

  for (let i = 0; i < 5; i++) {
    try {
      await server.getAccount(address);
      break;
    } catch (e) {
      if (i === 4) throw e;
    }
    try {
      const res = await fetch(
        "https://friendbot.stellar.org/?addr=" + address,
        { signal: AbortSignal.timeout(25000) },
      );
      if (res.ok) break;
      console.log("Friendbot", res.status);
    } catch (e) {
      console.log("Faucet", e.cause?.code || e.name);
    }
    await wait(3000);
  }
  console.log("funded");
  const dest = "GA7WODAZT5KGLTHWL5TL7UUGQJQ6OAKHJUJVHLIXN37ITHNCJ7H4BWUQ";
  await app
    .getByLabel("Recipient CSV")
    .fill(["recipient,amount", dest + ",1"].join(String.fromCharCode(10)));
  await click(app, "Review destinations");
  const sign = ctx.waitForEvent("page", { timeout: 85000 });
  await click(app, "Sign and pay 1 test XLM");
  const auth = await Promise.race([
    sign,
    app
      .locator("p[role=alert]")
      .waitFor({ timeout: 90000 })
      .then(async () => {
        throw Error(await app.locator("p[role=alert]").innerText());
      }),
  ]);
  await auth.getByTestId("sign-transaction-sign").waitFor({ timeout: 60000 });

  if (
    !auth.url().startsWith(ext) ||
    !(await popup
      .locator("select")
      .evaluate((s) => s.selectedOptions[0].textContent === "Test Net"))
  )
    throw Error("Bad network");
  await auth.getByTestId("sign-transaction-sign").click({ timeout: 45000 });
  await wait(1200);
  if (
    !auth.isClosed() &&
    (await auth.getByTestId("enter-password-input").count())
  ) {
    await auth.getByTestId("enter-password-input").fill(pass);
    await auth.getByTestId("enter-password-submit").click();
  }
  await app
    .getByText("Reconciled on Stellar")
    .or(app.locator("p[role=alert]"))
    .first()
    .waitFor({ timeout: 100000 });
  assert.equal(
    await app.locator("p[role=alert]").count(),
    0,
    "Wallet flow interrupted",
  );
  const dl = app.waitForEvent("download");
  await click(app, "JSON");
  await (await dl).saveAs(".private/varial-result.json");
  const b = JSON.parse(readFileSync(".private/varial-result.json"));
  assert.equal(b.network, "stellar:testnet");
  assert.equal(b.contract, deployment.contract);
  assert.equal(b.owner, address);
  assert.equal(b.remaining, "0");
  assert.equal(b.refunded, "0");
  assert.deepEqual(b.rows, [
    { recipient: dest, amount: "10000000", paid: true },
  ]);
  assert.match(b.funding, /^[a-f0-9]{64}$/);
  console.log("Varial testnet payment reconciled", b.funding);
} finally {
  await ctx.close();
}
