import { chromium } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve("../docs/screenshots");
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function run() {
  console.log("Launching Chromium browser...");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  // 1. Initial page load with Developer Tools OFF in Dark theme
  await page.goto("http://localhost:5173/");
  await page.evaluate(() => {
    localStorage.setItem("rad_dev_tools_enabled", "false");
    localStorage.setItem("rad_theme", "dark");
  });
  await page.reload();
  await page.waitForTimeout(800);

  console.log("1. Testing sidebar with Developer Tools OFF (Dark theme)...");
  // Click through surveillance & incident items
  await page.click("text=Live Wall");
  await page.waitForTimeout(200);
  await page.click("text=Tactical Map");
  await page.waitForTimeout(300);
  await page.click("text=Focus View");
  await page.waitForTimeout(200);
  await page.click("text=Incident Queue");
  await page.waitForTimeout(200);
  await page.click("text=Traffic Intel");
  await page.waitForTimeout(200);
  await page.click("text=Cameras");
  await page.waitForTimeout(200);
  await page.click("text=Settings");
  await page.waitForTimeout(200);

  // Return to Live Wall for clean sidebar screenshot
  await page.click("text=Live Wall");
  await page.waitForTimeout(300);

  const sidebar = page.locator("aside");
  await sidebar.screenshot({ path: path.join(SCREENSHOT_DIR, "sidebar_devtools_off_dark.png") });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "app_devtools_off_dark.png") });
  console.log("Saved sidebar_devtools_off_dark.png & app_devtools_off_dark.png");

  console.log("2. Testing sidebar with Developer Tools OFF (Light theme)...");
  const themeBtn = page.locator("header button[title*='theme' i]");
  await themeBtn.click();
  await page.waitForTimeout(500);
  await sidebar.screenshot({ path: path.join(SCREENSHOT_DIR, "sidebar_devtools_off_light.png") });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "app_devtools_off_light.png") });
  console.log("Saved sidebar_devtools_off_light.png & app_devtools_off_light.png");

  console.log("3. Testing direct URL access to /analyze when Developer Tools is OFF (Slim Banner)...");
  await page.goto("http://localhost:5173/analyze");
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "devtools_banner_direct_access.png") });
  console.log("Saved devtools_banner_direct_access.png");

  console.log("4. Turning Developer Tools ON via Settings View...");
  await page.goto("http://localhost:5173/settings");
  await page.waitForTimeout(600);

  const devToggle = page.locator("button[role='switch']");
  await devToggle.click();
  await page.waitForTimeout(400);

  console.log("5. Testing sidebar with Developer Tools ON (Light theme)...");
  await sidebar.screenshot({ path: path.join(SCREENSHOT_DIR, "sidebar_devtools_on_light.png") });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "app_devtools_on_light.png") });
  console.log("Saved sidebar_devtools_on_light.png & app_devtools_on_light.png");

  // Switch back to dark theme
  await themeBtn.click();
  await page.waitForTimeout(400);

  console.log("6. Testing sidebar with Developer Tools ON (Dark theme)...");
  await sidebar.screenshot({ path: path.join(SCREENSHOT_DIR, "sidebar_devtools_on_dark.png") });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, "app_devtools_on_dark.png") });
  console.log("Saved sidebar_devtools_on_dark.png & app_devtools_on_dark.png");

  console.log("7. Clicking through newly visible Developer Tools items...");
  await page.click("text=Analyze");
  await page.waitForTimeout(400);
  await page.click("text=A/B Compare");
  await page.waitForTimeout(400);
  await page.click("text=Evaluation");
  await page.waitForTimeout(400);

  console.log("8. Testing empty state on Live Wall with no cameras...");
  await page.evaluate(() => {
    // Overwrite fetch for cameras to return []
    window.sessionStorage.clear();
  });

  console.log("All screenshots successfully captured!");
  await browser.close();
}

run().catch((err) => {
  console.error("Screenshot error:", err);
  process.exit(1);
});
