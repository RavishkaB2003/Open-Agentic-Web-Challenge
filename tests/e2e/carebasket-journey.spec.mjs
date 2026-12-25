import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const CAREBASKET_URL = "http://localhost:5173";

async function assertNoSeriousA11yViolations(page, label) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(blocking, `${label} axe violations: ${JSON.stringify(blocking.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`).toEqual([]);
}

test("CareBasket zero-login journey: live catalog, ephemeral note redactor, permission modal, print receipt, and WCAG 2.2 AA", async ({ page }) => {
  await page.goto(CAREBASKET_URL);
  await expect(page.getByRole("heading", { name: /Lower your monthly prescriptions/i })).toBeVisible();
  await expect(page.getByText(/Verified Brand → Generic Savings/i)).toBeVisible();
  await assertNoSeriousA11yViolations(page, "CareBasket Desktop 1440px");

  // Ephemeral clinical note redactor strips phone and email locally without persisting PII
  await page.getByRole("button", { name: /Paste Doctor Note/i }).click();
  await page.getByLabel(/Paste doctor note privately/i).fill("Call 555-234-5678 or mail patient@test.local about Lipitor 20 mg");
  await page.getByRole("button", { name: /Find Medicines Privately/i }).click();
  const statusText = await page.getByText(/Cleaned locally:/i).textContent();
  expect(statusText).toContain("[removed privately]");
  expect(statusText).not.toContain("555-234-5678");
  expect(statusText).not.toContain("patient@test.local");
  const stored = await page.evaluate(() => JSON.stringify({ ls: localStorage, ss: sessionStorage }));
  expect(stored).not.toContain("555-234-5678");
  expect(stored).not.toContain("patient@test.local");

  // Edit Household & Allergies live editor updates private FPL badge locally
  await page.getByRole("button", { name: /Edit Household & Allergies/i }).click();
  await page.getByLabel(/Annual Income/i).fill("20000");
  await page.getByRole("button", { name: /^Sulfa$/i }).click();
  await page.getByRole("button", { name: /Save Private Profile/i }).click();
  await expect(page.getByText(/Under 135% Poverty Level/i)).toBeVisible();

  // Savings Helper Ask input blocks raw PII locally via privacy firewall before sending
  await page.getByLabel(/Ask Savings Helper/i).fill("My phone is 555-234-5678 and income is $20000");
  await page.getByRole("button", { name: /^Ask$/i }).click();
  await expect(page.getByText(/Personal Info Protected/i)).toBeVisible();

  // Permission prompt (<= 140 chars plain English) -> live backend subsidy match
  await page.getByRole("button", { name: /Find My Lowest-Cost Safe Plan/i }).click();
  await expect(page.getByRole("dialog", { name: /Site Permission Request/i })).toBeVisible();
  await assertNoSeriousA11yViolations(page, "CareBasket Permission Modal");
  await page.getByRole("button", { name: /Allow Once/i }).click();
  await expect(page.getByRole("dialog", { name: /Site Permission Request/i })).toBeHidden();

  // Doctor Print Sheet confirmation + dynamic profile allergies + SHA-256 Privacy Receipt check
  await page.getByRole("button", { name: /Create Doctor Print Sheet/i }).click();
  await page.getByRole("button", { name: /^Create Print Sheet$/i }).click();
  const printDialog = page.getByRole("dialog", { name: /Doctor & Pharmacy Print Sheet/i });
  await expect(printDialog).toBeVisible();
  await expect(printDialog).toContainText(/Under 135% Poverty Level/i);
  await expect(printDialog).toContainText(/Sulfa/i);
  await page.getByRole("button", { name: /Check Privacy Receipt/i }).click();
  await expect(page.getByText(/Privacy check passed/i)).toBeVisible();
  await page.getByRole("button", { name: /^Close$/i }).click();

  // Clear Everything wipes saved household profile, allergies, and doctor note from DOM
  await page.getByRole("button", { name: /Clear Saved Info/i }).click();
  await page.getByRole("button", { name: /Clear Everything/i }).click();
  await expect(page.getByText(/Not set \(enter to check assistance\)/i)).toBeVisible();
  await expect(page.getByText(/Allergies: None/i)).toBeVisible();
  await expect(page.getByText(/Cleaned locally:/i)).toHaveCount(0);
});

test("CareBasket mobile 375px reflow has zero horizontal overflow and zero serious axe violations", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  try {
    await page.goto(CAREBASKET_URL);
    await expect(page.getByRole("heading", { name: /Lower your monthly prescriptions/i })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await assertNoSeriousA11yViolations(page, "CareBasket Mobile 375px");
  } finally {
    await ctx.close();
  }
});
