import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixturePdf } from "./pdf-fixture";
import { tourStorageKey } from "../components/guided-tour";
import { storageKey } from "../components/chat-session";
import type { Task } from "../lib/contracts";

const businessCase = "Is our second-store business case ready for the board?";
const website = "Can you review a website?";
const checkout = "Should we redesign our checkout experience?";

async function openWorkspace(page: Page) {
  await page.addInitScript((key) => localStorage.setItem(key, "seen"), tourStorageKey);
  await page.goto("/");
}

async function chooseExample(page: Page, question: string) {
  await page.getByRole("region", { name: "Try an example" }).getByRole("button").filter({ hasText: question }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue(question);
}

test("the first-visit tour explains lens comparison", async ({ page }) => {
  await page.goto("/");
  const logo = page.getByRole("img", { name: "ChatGPT logo" });
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const tour = page.getByRole("region", { name: "Guided tour" });
  await expect(tour.getByRole("heading", { name: "Choose a role" })).toBeVisible();
  await expect(tour.getByText(/Select multiple lenses to compare/)).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByRole("heading", { name: "Give the answer a source" })).toBeVisible();
  await tour.getByRole("button", { name: "Next" }).click();
  await expect(tour.getByRole("heading", { name: "Try it with a sample" })).toBeVisible();
  await tour.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(tour).toHaveCount(0);
});

test("the lens picker includes General Chat and restores multiple selections", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  const options = page.locator("#lens-menu .lens-options").getByRole("button");
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText("General Chat");
  await expect(options.nth(1)).toContainText("Financial Analyst");
  await expect(options.nth(2)).toContainText("UX Designer");
  await expect(page.getByRole("button", { name: "Create persona" })).toBeVisible();
  await options.nth(0).click();
  await expect(options.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.locator("#lens-menu").getByRole("button", { name: "Done" }).click();
  const trigger = page.getByRole("button", { name: "Expert Mode lens: 2 lenses" });
  await expect(trigger).toBeFocused();
  await page.reload();
  await trigger.click();
  await expect(options.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await options.nth(1).click();
  await page.locator("#lens-menu").getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Expert Mode lens: General Chat" })).toBeVisible();
  await page.getByRole("textbox", { name: "Message" }).fill("What should I do first?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("article", { name: "General Chat" }).getByRole("heading", { name: "A starting point" })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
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

test("loading an example from the library preserves an existing draft", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("textbox", { name: "Message" }).fill("My existing audit notes");
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  const library = page.getByRole("dialog", { name: "Expert Mode examples" });
  await expect(library.locator(".example-library-item")).toHaveCount(3);
  await library.getByRole("button").filter({ hasText: website }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue(website);
  await expect(page.locator(".composer-source")).toContainText("BrightPath website review brief");
  await page.getByRole("button", { name: "My existing audit notes", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("My existing audit notes");
  await expect(page.locator(".composer-source")).toHaveCount(0);
});

test("one checkout message generates three lens answers in parallel with shared context", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkspace(page);
  await chooseExample(page, checkout);
  await expect(page.getByRole("button", { name: "Expert Mode lens: 3 lenses" })).toBeVisible();
  await expect(page.locator(".composer-source")).toContainText("Checkout usability brief");
  const requests: Task[] = [];
  let releaseDesign!: () => void;
  const holdDesign = new Promise<void>((resolve) => { releaseDesign = resolve; });
  await page.route("**/api/workflow", async (route) => {
    const { action, task } = route.request().postDataJSON() as { action: string; task: Task };
    if (action === "answer") {
      requests.push(task);
      if (task.mode === "design") await holdDesign;
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Send message" }).click();
  const general = page.getByRole("article", { name: "General Chat" });
  const finance = page.getByRole("article", { name: "Financial Analyst" });
  const design = page.getByRole("article", { name: "UI/UX Designer" });
  await expect(page.locator(".user-message")).toHaveCount(1);
  await expect(page.locator(".user-message")).toContainText(checkout);
  await expect(general.getByText(/test smaller changes/)).toBeVisible();
  await expect(finance.getByRole("heading", { name: "Checkout redesign: the economics" })).toBeVisible();
  await expect(finance.getByText(/^Verified · all 5 material checks passed/)).toBeVisible();
  await expect(design.getByText("Preparing an answer…")).toBeVisible();
  await expect.poll(() => requests.length).toBe(3);
  const [baseline, expert] = [requests.find(({ mode }) => mode === "general")!, requests.find(({ mode }) => mode === "design")!];
  expect(baseline).toEqual({ ...expert, mode: "general" });
  releaseDesign();
  await expect(design.getByText(/time to find shipping cost/i)).toBeVisible();
  const desktopGeneral = await general.boundingBox();
  const desktopDesign = await design.boundingBox();
  expect(desktopDesign!.x).toBeGreaterThan(desktopGeneral!.x + desktopGeneral!.width);
  const scan = await new AxeBuilder({ page }).include(".parallel-responses").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileGeneral = await general.boundingBox();
  const mobileDesign = await design.boundingBox();
  expect(mobileDesign!.x).toBe(mobileGeneral!.x);
  expect(mobileDesign!.y).toBeGreaterThan(mobileGeneral!.y + mobileGeneral!.height);
  await expect(design.getByRole("button", { name: /^View checks/ })).toBeVisible();
  await page.reload();
  await expect(page.locator(".composer-source")).toContainText("Checkout usability brief");
  await expect(page.getByRole("button", { name: "Expert Mode lens: 3 lenses" })).toBeVisible();
  await expect(general.getByText(/test smaller changes/)).toBeVisible();
  await expect(general.getByRole("button", { name: /^View checks/ })).toHaveCount(0);
  await design.getByRole("button", { name: /^View checks/ }).click();
  const review = page.getByRole("dialog", { name: "Answer review" });
  await expect(review.getByText("UX relevance", { exact: true })).toBeVisible();
  await expect(review.getByText("Passed", { exact: true })).toHaveCount(2);

  await review.getByRole("button", { name: "Hide review panel" }).click();
  await page.getByRole("textbox", { name: "Message" }).fill("What would you measure next?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect.poll(() => requests.length).toBe(6);
  const [firstFollowUp, secondFollowUp] = requests.slice(3);
  expect(firstFollowUp.history).toEqual(secondFollowUp.history);
  expect(firstFollowUp.history).toHaveLength(2);
  expect(firstFollowUp.history[0]).toEqual({ role: "user", content: checkout });
  expect(firstFollowUp.history[1].content).toContain("General Chat\n");
  expect(firstFollowUp.history[1].content).toContain("UX Designer\n");
});

test("retrying a failed lens leaves the successful answer in place", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  await page.locator("#lens-menu").getByRole("button", { name: /General Chat/ }).click();
  await page.locator("#lens-menu").getByRole("button", { name: "Done" }).click();
  const requested: string[] = [];
  await page.route("**/api/workflow", async (route) => {
    const { action, task } = route.request().postDataJSON();
    if (action === "answer") {
      if (task.mode === "finance" && !requested.includes("finance")) {
        requested.push(task.mode);
        await route.fulfill({ status: 503, json: { error: "Try this lens again." } });
        return;
      }
      requested.push(task.mode);
    }
    await route.continue();
  });
  await page.getByRole("textbox", { name: "Message" }).fill("How should I approach this decision?");
  await page.getByRole("button", { name: "Send message" }).click();
  const baseline = page.getByRole("article", { name: "General Chat" });
  const analyst = page.getByRole("article", { name: "Financial Analyst" });
  await expect(baseline.getByRole("heading", { name: "A starting point" })).toBeVisible();
  await analyst.getByRole("button", { name: "Retry answer" }).click();
  await expect(analyst.getByRole("heading", { name: "Financial Analyst" })).toBeVisible();
  await expect(baseline.getByRole("heading", { name: "A starting point" })).toBeVisible();
  expect(requested.filter((mode) => mode === "general")).toHaveLength(1);
  expect(requested.filter((mode) => mode === "finance")).toHaveLength(2);
  await expect(page.locator(".user-message")).toHaveCount(1);
});

test("a saved single-lens chat still opens after the comparison update", async ({ page }) => {
  await page.addInitScript((key) => sessionStorage.setItem(key, JSON.stringify({
    activeId: "legacy", chats: [{ id: "legacy", mode: "design", document: null, draft: "Saved draft", exampleLens: null, turns: [
      { id: "prior", task: { mode: "design", prompt: "Review the original flow", history: [], document: null }, sources: [], error: "Retry the saved response." },
    ] }],
  })), storageKey);
  await openWorkspace(page);
  await expect(page.getByRole("button", { name: "Expert Mode lens: UI/UX Designer" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Saved draft");
  await expect(page.locator(".user-message")).toContainText("Review the original flow");
  await expect(page.getByRole("article", { name: "UX Designer" }).getByRole("alert")).toContainText("Retry the saved response.");
});

test("the business case walkthrough corrects the growth figure and flags what it couldn't check", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWorkspace(page);
  await expect(page.getByRole("region", { name: "Try an example" }).getByRole("button")).toHaveCount(3);
  await page.screenshot({ path: "test-results/desktop.png", caret: "initial" });
  await chooseExample(page, businessCase);
  await expect(page.getByRole("heading", { name: "Example ready to send" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send message" })).toBeFocused();
  await page.getByRole("button", { name: "Send message" }).click();
  const answer = page.getByRole("article", { name: "Financial Analyst" });
  await expect(answer.getByRole("heading", { name: "Second-store business case" })).toBeVisible();
  await expect(answer.getByText("How this answer was checked")).toBeVisible();
  await expect(answer.getByText(/Revenue grew 20% from ₹100 lakh/)).toBeVisible();
  await expect(answer.getByText("Corrected", { exact: true })).toBeVisible();
  const summary = answer.getByLabel("Review summary");
  await expect(summary.getByText(/^Not verified · 1 couldn’t be checked/)).toBeVisible();
  await expect(summary.getByText("Growth corrected from 25% to 20%")).toBeVisible();
  await expect(summary.getByText(/Add the store-level cost plan/)).toBeVisible();
  const review = page.getByRole("complementary", { name: "Answer review" });
  await expect(review.getByRole("heading", { name: /CORRECTED BEFORE DELIVERY/ })).toBeVisible();
  await expect(review.getByRole("heading", { name: /UNIVERSAL CHECKS/ })).toBeVisible();
  await expect(review.getByRole("heading", { name: /ROLE RUBRIC/ })).toBeVisible();
  await expect(review.getByText("Figures and arithmetic", { exact: true })).toBeVisible();
  await expect(review.getByText("Couldn’t check", { exact: true })).toHaveCount(1);
  await review.locator(".claim summary").filter({ hasText: "operating margin" }).click();
  await expect(review.getByText("= 15%", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/business-case-review.png", caret: "initial" });
  await review.getByRole("button", { name: /Evidence/ }).click();
  await review.getByText("Page 2", { exact: true }).click();
  await expect(review.getByText(/No store-level cost plan is attached/)).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await expect(page.getByRole("complementary", { name: "Answer review" })).toHaveCount(0);
  await page.getByRole("button", { name: /^View checks/ }).click();
  await expect(review.getByText("Figures and arithmetic", { exact: true })).toBeVisible();
});

test("the website walkthrough makes its UX evidence and rubric available on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWorkspace(page);
  await expect(page.getByRole("button").filter({ hasText: businessCase })).toBeInViewport();
  await expect(page.getByRole("button").filter({ hasText: website })).toBeInViewport();
  await chooseExample(page, website);
  await expect(page.getByRole("button", { name: "Expert Mode lens: UI/UX Designer" })).toBeVisible();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Website review" })).toBeVisible();
  await expect(page.getByText(/^Verified · all 3 material checks passed/)).toBeVisible();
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
  await chooseExample(page, businessCase);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Second-store business case" })).toBeVisible();
  await page.getByRole("button", { name: "Hide review panel" }).click();
  await page.getByRole("button", { name: "Expert Mode lens: Financial Analyst" }).click();
  await page.locator("#lens-menu").getByRole("button", { name: /UX Designer/ }).click();
  await page.locator("#lens-menu").getByRole("button", { name: /Financial Analyst/ }).click();
  await page.locator("#lens-menu").getByRole("button", { name: "Done" }).click();
  const followUp = "How would you review the company's site?";
  const submission = page.waitForRequest((request) => request.url().endsWith("/api/workflow")
    && request.postDataJSON().action === "answer" && request.postDataJSON().task.prompt === followUp);
  await page.getByRole("textbox", { name: "Message" }).fill(followUp);
  await page.getByRole("textbox", { name: "Message" }).press("Enter");
  const { task } = (await submission).postDataJSON();
  expect(task.mode).toBe("design");
  expect(task.history[0]).toEqual({ role: "user", content: businessCase });
  expect(task.document.id).toBe("business-case");
  await expect(page.getByRole("heading", { name: "Source preview" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Second-store business case" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Expert Mode lens: UI/UX Designer" })).toBeVisible();
  await page.getByRole("button", { name: /^View checks/ }).first().click();
  await expect(page.getByText("Figures and arithmetic", { exact: true })).toBeVisible();
});

test("a pending answer and its source stay scoped to the originating chat", async ({ page }) => {
  await openWorkspace(page);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/workflow", async (route) => {
    const { action, task } = route.request().postDataJSON();
    if (action === "answer" && task.prompt === businessCase) await hold;
    if (action === "answer" && task.prompt === "Independent follow-up") {
      expect(task.history).toEqual([]);
      expect(task.document).toBeNull();
    }
    await route.continue();
  });
  await chooseExample(page, businessCase);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: "Stop response" })).toBeVisible();
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await page.getByRole("textbox", { name: "Message" }).fill("Independent follow-up");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("heading", { name: "Financial Analyst" })).toBeVisible();
  release();
  await page.getByRole("button", { name: businessCase, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Second-store business case" })).toBeVisible();
  await expect(page.locator(".composer-source")).toContainText("Kestrel second-store board memo");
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

