import { chromium } from "@playwright/test";
import path from "path";
import fs from "fs";

const SCREENSHOT_DIR = path.resolve("../docs/design/after");
if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "1024", width: 1024, height: 768 },
  { name: "390", width: 390, height: 844 },
];

const THEMES = ["dark", "light"];

async function run() {
  console.log("Launching Chromium browser for design AFTER screenshots...");
  const browser = await chromium.launch({ headless: true });

  // Fetch incident ID if available
  let incidentId = "inc_sample_01";
  try {
    const res = await fetch("http://localhost:8080/api/incidents");
    if (res.ok) {
      const data = await res.json();
      if (data.items && data.items.length > 0) {
        incidentId = data.items[0].id;
      }
    }
  } catch (err) {
    console.warn("Could not fetch real incident ID, using fallback:", err);
  }

  const PAGES = [
    { name: "live_wall", path: "/" },
    { name: "tactical_map", path: "/map" },
    { name: "focus_view", path: "/camera/cam_01" },
    { name: "incident_queue", path: "/incidents" },
    { name: "incident_detail", path: `/incidents/${incidentId}` },
    { name: "traffic_intel", path: "/analytics" },
    { name: "cameras", path: "/cameras" },
    { name: "settings", path: "/settings" },
    { name: "analyze", path: "/analyze" },
    { name: "compare", path: "/compare" },
    { name: "evaluation", path: "/evaluation" },
    { name: "dashboard", path: "/dashboard" },
  ];

  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      console.log(`\nCapturing viewport ${vp.name}px in ${theme} theme...`);
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();

      // Configure initial state with developer tools enabled so all pages render fully
      await page.goto("http://localhost:5173/");
      await page.evaluate((th) => {
        localStorage.setItem("rad_theme", th);
        localStorage.setItem("rad_dev_tools_enabled", "true");
        localStorage.setItem("rad_effects_quality", "low");
        sessionStorage.setItem("rad_boot_shown", "true");
      }, theme);

      for (const p of PAGES) {
        try {
          const url = `http://localhost:5173${p.path}`;
          await page.goto(url, { waitUntil: "domcontentloaded" });
          await page.waitForTimeout(700); // Allow render/hydration
          const filename = `${p.name}_${vp.name}_${theme}.png`;
          const filepath = path.join(SCREENSHOT_DIR, filename);
          await page.screenshot({ path: filepath, fullPage: false });
          process.stdout.write(`✓ ${filename} `);
        } catch (e) {
          console.error(`Failed ${p.name} at ${vp.name}_${theme}:`, e.message);
        }
      }
      await context.close();
    }
  }

  console.log("\n\nAll 'after' design screenshots captured successfully into docs/design/after/!");
  await browser.close();
}

run().catch((err) => {
  console.error("Audit screenshot runner failed:", err);
  process.exit(1);
});
