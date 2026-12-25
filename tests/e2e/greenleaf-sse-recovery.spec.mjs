import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const CAREBASKET_URL = "http://localhost:5173";
const CIVICRX_URL = "http://127.0.0.1:5174";
const GREENLEAF_URL = "http://[::1]:5175";

async function assertNoSeriousA11yViolations(page, label) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(blocking, `${label} axe violations: ${JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`).toEqual([]);
}

test("CivicRx Commons live catalog and GreenLeaf storefront pass WCAG 2.2 AA", async ({ page }) => {
  await page.goto(CIVICRX_URL);
  await expect(page.getByRole("heading", { name: /Public Generic Price/i })).toBeVisible();
  await page.getByRole("button", { name: /Medicare Part D/i }).click();
  await page.getByRole("button", { name: /Ask CivicRx Guide/i }).click();
  await expect(page.getByText(/Found \d+ therapeutically equivalent/i)).toBeVisible();
  await page.getByLabel(/Ask CivicRx Guide/i).fill("Call me at 555-234-5678 about this drug");
  await page.getByRole("button", { name: /^Send$/i }).click();
  await expect(page.getByText(/Personal Info Protected/i)).toBeVisible();
  await assertNoSeriousA11yViolations(page, "CivicRx Desktop 1440px");

  await page.goto(GREENLEAF_URL);
  await expect(page.getByRole("heading", { name: /Transparent Cost-Plus Pricing/i })).toBeVisible();
  await page.getByRole("button", { name: /Reserve Pickup/i }).first().click();
  const holdDialog = page.getByRole("dialog", { name: /Confirm Your Pickup Hold/i });
  await expect(holdDialog).toBeVisible();
  await holdDialog.locator('input[inputmode="numeric"]').fill("4821");
  await holdDialog.getByRole("button", { name: /Confirm Pickup Hold/i }).click();
  const receiptDialog = page.getByRole("dialog", { name: /Pickup Hold Confirmed/i });
  await expect(receiptDialog).toBeVisible();
  await expect(receiptDialog).toContainText(/Total at Pickup: \$\d+\.\d{2}/);
  await receiptDialog.getByRole("button", { name: /Back to Storefront/i }).click();
  await assertNoSeriousA11yViolations(page, "GreenLeaf Storefront Desktop 1440px");
});

test("Dual-origin Path B WriteWindow popup -> masked SSE board -> OCC stage-ready -> PIN completion + ISO-05 iframe block", async ({ browser }) => {
  const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const staffPage = await staffCtx.newPage();
  const cbPage = await userCtx.newPage();
  try {
    await staffPage.goto(`${GREENLEAF_URL}/staff`);
    await expect(staffPage.getByText(/Live Updates On/i)).toBeVisible();

    await cbPage.goto(CAREBASKET_URL);
    await expect(cbPage.getByRole("button", { name: /Reserve Pickup at GreenLeaf/i })).toBeEnabled();

    const popupPromise = cbPage.waitForEvent("popup");
    await cbPage.getByRole("button", { name: /Reserve Pickup at GreenLeaf/i }).click();
    const popup = await popupPromise;
    await popup.waitForLoadState("domcontentloaded");
    expect(popup.url()).toContain("/bridge/reserve-popup.html");

    await expect(popup.getByRole("heading", { name: /Confirm 24-Hour Pickup Hold/i })).toBeVisible();
    await popup.locator('input[data-field="pin"]').fill("4821");
    await popup.locator('input[data-field="initials"]').fill("RB");
    const submitStart = Date.now();
    await popup.getByRole("button", { name: /Confirm 24-Hour Hold/i }).click();

    await expect(popup.getByRole("heading", { name: /24-Hour Pickup Hold Confirmed/i })).toBeVisible();
    const codeLine = await popup.getByText(/Full Claim Code:/i).textContent();
    const fullCode = (codeLine?.match(/GL-[0-9A-HJKMNP-TV-Z]{8}/) ?? [])[0];
    expect(fullCode).toBeTruthy();
    const maskedCode = `GL-****${fullCode.slice(-2)}`;

    // Live SSE update reaches GreenLeaf Staff board with MASKED code only
    await expect(staffPage.getByText(`Ticket ${maskedCode}`)).toBeVisible();
    const sseLatencyMs = Date.now() - submitStart;
    expect(sseLatencyMs).toBeLessThan(5000);
    expect(await staffPage.content()).not.toContain(fullCode);

    // CareBasket receives BRIDGE_COMPLETE and displays full claim code on Doctor Print Sheet
    await expect(cbPage.getByRole("alertdialog", { name: /Create Print Sheet Confirmation/i })).toBeVisible();
    await cbPage.getByRole("button", { name: /^Create Print Sheet$/i }).click();
    await expect(cbPage.getByText(fullCode)).toBeVisible();

    // Staff OCC stage-ready -> customer PIN completion on the exact masked ticket card
    const ticketCard = staffPage.locator("div.cb-card", { hasText: `Ticket ${maskedCode}` });
    await ticketCard.getByRole("button", { name: /Mark Ready for Pickup/i }).click();
    await expect(ticketCard.getByRole("button", { name: /^Complete Pickup$/i })).toBeVisible();
    await ticketCard.getByRole("button", { name: /^Complete Pickup$/i }).click();
    await staffPage.getByPlaceholder("GL-XXXXXXXX").fill(fullCode);
    await staffPage.locator('input[type="password"]').first().fill("4821");
    await staffPage.getByRole("button", { name: /Confirm Pickup Complete/i }).click();
    await expect(ticketCard).toHaveCount(0);

    // ISO-05 anti-clickjacking: framed /bridge/reserve-popup.html must fail closed
    const framePage = await userCtx.newPage();
    await framePage.goto(CAREBASKET_URL);
    await framePage.setContent(`<iframe id="f" src="${GREENLEAF_URL}/bridge/reserve-popup.html"></iframe>`);
    const framed = framePage.frameLocator("#f");
    await expect(framed.getByText(/Blocked Framed Context/i)).toBeVisible();
  } finally {
    await staffCtx.close();
    await userCtx.close();
  }
});
