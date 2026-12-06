import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixturePdf } from "./pdf-fixture";
import { tourStorageKey } from "../components/guided-tour";

const stock = "Should I invest in this stock?";
const website = "Can you review a website?";

async function openWorkspace(page: Page) {
  await page.addInitScript((key) => localStorage.setItem(key, "seen"), tourStorageKey);
  await page.goto("/");
}

async function chooseExample(page: Page, question: string) {
  await page.getByRole("region", { name: "Try an example" }).getByRole("button").filter({ hasText: question }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue(question);
}

test("the first-visit tour points to the two-persona flow", async ({ page }) => {
  await page.goto("/");
  const logo = page.getByRole("img", { name: "ChatGPT logo" });
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const tour = page.getByRole("region", { name: "Guided tour" });
  await expect(tour.getByRole("heading", { name: "Choose a role" })).toBeVisible();
  await expect(tour.getByText(/Financial Analyst and UX Designer/)).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByRole("heading", { name: "Give the answer a source" })).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByRole("heading", { name: "Try it with a sample" })).toBeVisible();
  await tour.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(tour).toHaveCount(0);
});

test("the role menu offers two built-in roles and restores the choice", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  const options = page.locator("#lens-menu .lens-options").getByRole("button");
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toContainText("Financial Analyst");
  await expect(options.nth(1)).toContainText("UX Designer");
  await expect(page.getByRole("button", { name: "Create persona" })).toBeVisible();
  await options.nth(1).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expert Mode lens: UX Designer" })).toBeVisible();
});

test("a custom persona can be created, used, edited and deleted", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  await page.getByRole("button", { name: "Create persona" }).click();
  const create = page.getByRole("dialog", { name: "Create persona" });
  await create.getByRole("button", { name: /Use Market Researcher example/ }).click();
  await create.getByRole("button", { name: "Save and select" }).click();
  const chosen = page.getByRole("button", { name: "Expert Mode lens: Market Researcher" });
  await expect(chosen).toBeVisible();
  await page.getByRole("textbox", { name: "Message" }).fill("Which competitors should we shortlist?");
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByRole("button", { name: "View checklist" }).click();
  await expect(page.getByText("Research gaps", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await page.reload();
  await chosen.click();
  await page.getByRole("button", { name: "Edit Market Researcher" }).click();
  const edit = page.getByRole("dialog", { name: "Edit persona" });
  await edit.getByLabel("Persona name").fill("Competitive Analyst");
  await edit.getByRole("button", { name: "Save and select" }).click();
  await page.getByRole("button", { name: "Expert Mode lens: Competitive Analyst" }).click();
  await page.getByRole("button", { name: "Edit Competitive Analyst" }).click();
  await edit.getByRole("button", { name: "Delete persona" }).click();
  await edit.getByRole("button", { name: "Delete persona" }).click();
  await expect(page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" })).toBeVisible();
  await page.getByRole("button", { name: "View checklist" }).click();
  await expect(page.getByText("Research gaps", { exact: true })).toBeVisible();
});

test("the two examples in the library preserve an existing draft", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("textbox", { name: "Message" }).fill("My existing audit notes");
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Expert Mode examples" });
  await expect(library.locator(".example-library-item")).toHaveCount(2);
  await library.getByRole("button").filter({ hasText: website }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue(website);
  await expect(page.locator(".composer-source")).toContainText("BrightPath website review brief");
  await page.getByRole("button", { name: "My existing audit notes", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("My existing audit notes");
  await expect(page.locator(".composer-source")).toHaveCount(0);
});

test("the stock walkthrough shows its workflow, evidence and investment rubric on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkspace(page);
  await expect(page.getByRole("region", { name: "Try an example" }).getByRole("button")).toHaveCount(2);
  await page.screenshot({ path: "test-results/desktop.png", caret: "initial" });
  await chooseExample(page, stock);
  await expect(page.getByRole("heading", { name: "Example ready to send" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send message" })).toBeFocused();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Investment view" })).toBeVisible();
  await expect(page.getByText("Weigh growth, valuation and downside")).toBeVisible();
  const review = page.getByRole("complementary", { name: "Answer review" });
  await expect(review.getByRole("heading", { name: /ROLE RUBRIC/ })).toBeVisible();
  await expect(review.getByText("Evidence grounding", { exact: true })).toBeVisible();
  await expect(review.getByText("Investment relevance", { exact: true })).toBeVisible();
  await expect(review.getByText(/Watchlist stance ties the illustrative valuation to cash generation/)).toBeVisible();
  await expect(review.getByText("Supported", { exact: true })).toHaveCount(4);
  await review.locator(".claim summary").filter({ hasText: "operating cash flow less capex" }).click();
  await expect(review.getByText("= $28M", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/stock-review.png", caret: "initial" });
  await review.getByRole("button", { name: /Evidence/ }).click();
  await review.getByText("Page 3", { exact: true }).click();
  await expect(review.getByText(/largest customers accounted for 38%/)).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await expect(page.getByRole("complementary", { name: "Answer review" })).toHaveCount(0);
  await page.getByRole("button", { name: /^View checks/ }).click();
  await expect(review.getByText("Investment relevance", { exact: true })).toBeVisible();
});

test("the website walkthrough makes its UX evidence and rubric available on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  await expect(page.getByRole("button").filter({ hasText: stock })).toBeInViewport();
  await expect(page.getByRole("button").filter({ hasText: website })).toBeInViewport();
  await chooseExample(page, website);
  await expect(page.getByRole("button", { name: "Expert Mode lens: UX Designer" })).toBeVisible();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Website review" })).toBeVisible();
  await expect(page.getByText("Prioritize friction in the main user journey")).toBeVisible();
  await page.getByRole("button", { name: /^View checks/ }).click();
  const review = page.getByRole("dialog", { name: "Answer review" });
  await expect(review.getByText("UX relevance", { exact: true })).toBeVisible();
  await expect(review.getByText(/booking as the goal/)).toBeVisible();
  await expect(review.getByText("Accessibility", { exact: true })).toBeVisible();
  await expect(review.locator(".claim summary").filter({ hasText: /selected time slot had no visible focus indicator/ })).toBeVisible();
  await page.screenshot({ path: "test-results/website-review-mobile.png", caret: "initial" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("switching roles keeps the chat history and review tied to its original turn", async ({ page }) => {
  await openWorkspace(page);
  await chooseExample(page, stock);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Investment view" })).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  await page.locator("#lens-menu").getByRole("button", { name: /UX Designer/ }).click();
  const followUp = "How would you review the company's site?";
  const submission = page.waitForRequest((request) => request.url().endsWith("/api/workflow")
    && request.postDataJSON().action === "answer" && request.postDataJSON().task.prompt === followUp);
  await page.getByRole("textbox", { name: "Message" }).fill(followUp);
  await page.getByRole("textbox", { name: "Message" }).press("Enter");
  const { task } = (await submission).postDataJSON();
  expect(task.mode).toBe("design");
  expect(task.history[0]).toEqual({ role: "user", content: stock });
  expect(task.document.id).toBe("stock-investment");
  await expect(page.getByRole("heading", { name: "Source preview" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Investment view" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Expert Mode lens: UX Designer" })).toBeVisible();
  await page.getByRole("button", { name: /^View checks/ }).first().click();
  await expect(page.getByText("Investment relevance", { exact: true })).toBeVisible();
});

test("a pending answer and its source stay scoped to the originating chat", async ({ page }) => {
  await openWorkspace(page);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/workflow", async (route) => {
    const { action, task } = route.request().postDataJSON();
    if (action === "answer" && task.prompt === stock) await hold;
    if (action === "answer" && task.prompt === "Independent follow-up") {
      expect(task.history).toEqual([]);
      expect(task.document).toBeNull();
    }
    await route.continue();
  });
  await chooseExample(page, stock);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: "Stop response" })).toBeVisible();
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message" }).fill("Independent follow-up");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Financial Analyst" })).toBeVisible();
  release();
  await page.getByRole("button", { name: stock, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Investment view" })).toBeVisible();
  await expect(page.locator(".composer-source")).toContainText("HarborGrid stock briefing");
  await expect(page.locator(".conversation").getByText("Independent follow-up", { exact: true })).toHaveCount(0);
});

test("answer and checks fail independently and expose retries", async ({ page }) => {
  await openWorkspace(page);
  let failAnswer = true;
  let failCheck = true;
  let releaseCheck!: () => void;
  const pause = new Promise<void>((resolve) => { releaseCheck = resolve; });
  await page.route("**/api/workflow", async (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "answer" && failAnswer) {
      failAnswer = false;
      await route.fulfill({ status: 502, json: { error: "Synthetic provider failure" } });
      return;
    }
    if (action === "check" && failCheck) {
      failCheck = false;
      await pause;
      await route.fulfill({ status: 504, json: { error: "Synthetic check timeout" } });
      return;
    }
    await route.continue();
  });
  await page.getByRole("textbox", { name: "Message" }).fill("Review the projected cash flow");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Synthetic provider failure")).toBeVisible();
  await page.getByRole("button", { name: "Retry answer" }).click();
  await expect(page.getByRole("heading", { name: "Financial Analyst" })).toBeVisible();
  await page.getByRole("button", { name: /Checking answer/ }).click();
  await expect(page.getByRole("heading", { name: "Checking the answer" })).toBeVisible();
  releaseCheck();
  await page.getByRole("button", { name: "Retry checks" }).click();
  await expect(page.getByRole("heading", { name: /ROLE RUBRIC/ })).toBeVisible();
});

test("pasted notes and PDFs can be attached and removed on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  await page.getByRole("button", { name: "Add a source" }).click();
  await page.getByLabel("Or paste text").fill("FY2024 revenue was $120M.");
  await page.getByRole("button", { name: "Attach text" }).click();
  await page.locator(".composer-source").getByRole("button", { name: "Pasted text", exact: true }).click();
  await page.getByText("Page 1", { exact: true }).click();
  await expect(page.getByText("FY2024 revenue was $120M.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete source" }).click();
  await expect(page.getByRole("heading", { name: "No sources attached" })).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await page.getByRole("button", { name: "Add a source" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "test.pdf", mimeType: "application/pdf", buffer: Buffer.from(fixturePdf(["A PDF passage."])) });
  await expect(page.locator(".composer-source")).toContainText("test.pdf", { timeout: 15_000 });
  await page.getByRole("button", { name: "Remove attached source" }).click();
  await expect(page.locator(".composer-source")).toHaveCount(0);
});

test("keyboard controls and automated accessibility scan", async ({ page }) => {
  await openWorkspace(page);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to message composer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Message" })).toBeFocused();
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#lens-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#lens-menu")).toHaveCount(0);
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});

