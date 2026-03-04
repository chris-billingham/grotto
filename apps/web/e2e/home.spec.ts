import { test, expect } from "@playwright/test";

test("home page renders Grotto", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Grotto")).toBeVisible();
});
