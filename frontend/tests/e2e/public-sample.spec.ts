import { expect, test } from "@playwright/test";

test("public practice sample is accessible and supports review, retry, and reset", async ({ page }) => {
  await page.goto("/sample/index.html");
  await expect(page.getByRole("heading", { name: "Rehearse an AI developer interview." })).toBeVisible();
  await page.getByLabel("Your answer").fill("Use a timeout and a 503 fallback.");
  await page.getByRole("button", { name: "Review answer" }).click();
  await expect(page.locator("#score")).toHaveText("2 / 4");
  await page.getByRole("button", { name: "Refine answer" }).click();
  await page.getByRole("button", { name: "Use fictional answer" }).click();
  await page.getByRole("button", { name: "Review answer" }).click();
  await expect(page.locator("#score")).toHaveText("4 / 4");
  await expect(page.locator("#comparison")).toContainText("Previous coverage: 2/4");
  await page.getByRole("button", { name: "Next question" }).click();
  for (const label of ["Next question", "Finish review"]) {
    await page.getByRole("button", { name: "Use fictional answer" }).click();
    await page.getByRole("button", { name: "Review answer" }).click();
    await page.getByRole("button", { name: label }).click();
  }
  await expect(page.getByRole("heading", { name: "Practice complete" })).toBeVisible();
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.locator("#position")).toContainText("Question 1");
});

test("practice sample fits mobile width and does not depend on an account", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sample/index.html");
  await expect(page.getByRole("heading", { name: "Rehearse an AI developer interview." })).toBeVisible();
  expect(await page.locator("body").evaluate((element) => element.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.getByRole("button", { name: "Use fictional answer" }).click();
  await page.getByRole("button", { name: "Review answer" }).click();
  await expect(page.locator("#score")).toHaveText("4 / 4");
});
