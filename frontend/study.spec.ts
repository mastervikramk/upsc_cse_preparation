import { test, expect, type Page } from "@playwright/test";
test.use({ channel: "msedge" });
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "wait" });
});
async function openApp(page: Page) {
  const errors: string[] = [];

  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/**", async (route) => {
    const response = await route.fetch({
      url:
        "http://127.0.0.1:8021" +
        new URL(route.request().url()).pathname +
        new URL(route.request().url()).search,
    });
    if (!response.ok()) errors.push(response.status() + " " + response.url());
    await route.fulfill({ response });
  });
  const btn = (name: string) =>
    page.getByRole("button", { name, exact: true }).first();
  await page.goto("http://localhost:5173/");
  await expect(
    page.getByText("Economy", { exact: false }).first(),
  ).toBeVisible();
  return { btn, errors };
}

test("CSAT bank shares the GS practice workflow and keeps filters separate", async ({
  page,
}) => {
  const { btn, errors } = await openApp(page);
  await btn("CSAT").click();
  const stats = page.getByRole("region", { name: "CSAT distribution" });
  await expect(
    stats.getByText("Comprehension", { exact: false }).first(),
  ).toBeVisible();
  await btn("Start practising").click();
  await expect(page.getByLabel("Paper", { exact: true })).toHaveValue("csat");
  const card = page.locator("article.question").first();
  await expect(card).toContainText("2026 · CSAT · Q1");
  await expect(card.locator(".option")).toHaveCount(4);
  await card.locator(".option").first().click();
  await expect(card).toContainText("Answer ");
  await btn("Prelims").click();
  await expect(card).toContainText("Prelims GS");
  await page.getByLabel("Paper", { exact: true }).selectOption("csat");
  await expect(card).toContainText("2026 · CSAT · Q1");
  expect(errors).toEqual([]);
});

test("CSAT reader switches years and keeps keys separate", async ({ page }) => {
  const { btn, errors } = await openApp(page);
  await btn("Start practising").click();
  await btn("CSAT papers").click();
  await expect(page.getByLabel("CSAT year").locator("option")).toHaveCount(16);
  await btn("Next page").click();
  await expect(page.getByLabel("Page number")).toHaveValue("2");
  await btn("Answer key").click();
  await expect(page.getByLabel("Page number")).toHaveValue("1");
  await btn("Question paper").click();
  await expect(page.getByLabel("Page number")).toHaveValue("2");
  await page.getByLabel("CSAT year").selectOption("2011");
  await expect
    .poll(() =>
      page
        .locator(".csat-page img")
        .evaluate((el: HTMLImageElement) => el.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await btn("GS practice").click();
  await expect(btn("CSAT papers")).toBeVisible();
  expect(errors).toEqual([]);
});

test("Home explores Prelims shares by subject and year", async ({ page }) => {
  await openApp(page);
  const stats = page.getByRole("region", { name: "Prelims GS distribution" });
  await expect(stats.getByText("24", { exact: true })).toBeVisible();
  await stats.getByRole("button", { name: /Economy/ }).click();
  await expect(stats.getByText("Overview", { exact: true })).toBeVisible();
  await expect(stats.getByText("100.0%")).toBeVisible();
  await stats.getByRole("button", { name: /All subjects/ }).click();
  await stats.getByRole("combobox").selectOption("2024");
  await expect(stats.getByRole("button", { name: /Economy/ })).toContainText(
    "25.0%",
  );
});

test("mobile password reset and sign-in preserve progress", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { btn, errors } = await openApp(page);
  await btn("Sign in").click();
  await btn("Forgot password?").click();
  await page.getByLabel("Email address").fill("Learner@gmail.com");
  await btn("Send reset code").click();
  await expect(page.getByLabel("One-time code")).toBeVisible();
  await page.screenshot({ path: info.outputPath("reset.png") });
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New UPSC Prep password").fill("Fresh-pass-2031");
  await page.getByLabel("Confirm new password").fill("Fresh-pass-2031");
  await btn("Reset password").click();
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await page.getByLabel("UPSC Prep password").fill("Fresh-pass-2031");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(btn("Start practising")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Learner/ })).toBeVisible();
  await btn("Profile menu").click();
  await btn("Settings").click();
  await expect(page.getByText(/AI Settings/)).toBeVisible();
  await btn("Cancel").click();
  await btn("My Study").click();
  await expect(page.getByText("What to study next")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "My Study" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("study time pauses when hidden and after two idle minutes", async ({
  page,
}) => {
  const { btn } = await openApp(page);
  await btn("Sign in").click();
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Sam");
  await page.getByLabel("Email address").fill("activity@example.org");
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New UPSC Prep password").fill("exercise-6789");
  await btn("Create account").click();
  await expect(btn("Profile menu")).toBeVisible();
  await page.clock.install();
  const intervals: number[] = [];
  await page.route("**/api/study/activity", (route) => {
    intervals.push(route.request().postDataJSON().seconds);
    return route.fulfill({ json: { seconds: 15 } });
  });
  await btn("Practice").click();
  await expect(page.locator(".question").first()).toBeVisible();
  await page.clock.runFor(150000);
  const elapsed = () => intervals.reduce((a, b) => a + b, 0);
  await expect.poll(elapsed).toBe(120);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pointerdown"));
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(30000);
  expect(elapsed()).toBe(120);
});

test("study journey", async ({ page }, info) => {
  test.setTimeout(60000);
  const { btn, errors } = await openApp(page);
  await page.screenshot({ path: info.outputPath("guest.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("mobile-guest.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await btn("Sign in").click();
  await page.screenshot({ path: info.outputPath("login.png") });
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Aditi");
  await page.getByLabel("Email address").fill("aditi+prep@example.org");
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New UPSC Prep password").fill("study-pass-2031");
  await btn("Create account").click();
  await expect(btn("Start practising")).toBeVisible();
  await page.getByRole("button", { name: /Final date/ }).click();
  await page.getByLabel("Final date").fill("2028-05-25");
  await btn("Save").click();
  await expect(
    page.getByRole("button", { name: /Final date.*2028/ }),
  ).toBeVisible();
  await expect(page.locator(".rail nav button")).toHaveCount(4);
  await expect(
    page.getByRole("button", { name: /^(Planner|Focus|Achievements)$/ }),
  ).toHaveCount(0);
  await btn("Syllabus").click();
  await page
    .locator(".syllabus")
    .first()
    .getByRole("button", { name: /Economy/ })
    .first()
    .click();
  await page.locator(".syllabus summary").first().click();
  await expect(page.locator(".track-item").first()).toContainText(
    "Economy basics (25.00%)",
  );
  await expect(
    page.locator(".track-item").first().getByRole("checkbox"),
  ).toHaveCount(1);
  const confidence = page.getByLabel("Confidence for Economy basics");
  await confidence.selectOption("0");
  await expect(confidence).toHaveValue("0");
  const picks = page.getByRole("region", { name: "Suggested revision" });
  await btn("My Study").click();
  await expect(page.locator(".plan-dates button")).toHaveCount(7);
  await expect(picks).toHaveCount(0);
  await btn("Syllabus").click();
  await page.locator(".track-title").first().click();
  await page.locator(".syllabus summary").first().click();
  await confidence.selectOption("2");
  await expect(confidence).toHaveValue("2");
  await expect(page.getByText("Add notebook reference")).toHaveCount(0);
  await expect(page.getByText("Subtopic notes")).toHaveCount(0);
  await btn("My Study").click();
  await expect(picks).toContainText("Confidence 2/5");
  await picks.getByRole("button", { name: /Economy basics/ }).click();
  const panel = page.getByRole("complementary", { name: "Study reference" });
  await expect(
    panel.getByText("Generate notes", { exact: true }),
  ).toBeVisible();
  await panel.getByText("Generate notes", { exact: true }).click();
  await expect(panel.getByText("Regenerate notes")).toBeVisible();
  await btn("Discuss").click();
  await expect(panel.getByText("Explain each option")).toBeVisible();
  await panel.getByRole("button", { name: "General chat" }).click();
  await panel.getByPlaceholder("Ask anything…").fill("Explain inflation");
  const general = page.waitForRequest((r) => r.url().endsWith("/api/ai/chat"));
  await panel.getByRole("button", { name: "Send" }).click();
  expect((await general).postDataJSON()).toEqual({
    messages: [{ role: "user", content: "Explain inflation" }],
  });
  await page.route("**/api/ai/news/**", (route) =>
    route.fulfill({
      json: [
        {
          source_name: "PIB",
          published_date: "2026-12-01",
          summary: "A short summary of the release.",
        },
      ],
    }),
  );
  await panel.getByRole("button", { name: "Current affairs" }).click();
  await expect(
    panel.getByText("A short summary of the release."),
  ).toBeVisible();
  await expect(panel.getByRole("link")).toHaveCount(0);
  await panel.getByRole("button", { name: "General chat" }).click();
  await expect(panel.getByText("Explain inflation")).toBeVisible();
  await panel.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(panel.getByText("Regenerate notes")).toBeVisible();
  await btn("Test").click();
  await expect(panel).toBeHidden();
  await btn("Study").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await btn("Discuss").click();
  await panel.getByText("← Questions").click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator(".option").first().click();
  await expect(page.getByText("Try again").first()).toBeVisible();
  await btn("Mark notes prepared").click();
  await expect(btn("Notes prepared ✓")).toBeVisible();
  await btn("Bookmark").click();
  await expect(btn("Bookmark")).toHaveAttribute("aria-pressed", "true");
  await btn("Home").click();
  await expect(btn("Continue studying")).toBeVisible();
  await page.reload();
  await btn("Continue studying").click();
  await expect(page.locator(".question").first()).toBeVisible();
  await btn("My Study").click();
  await expect(page.locator(".plan-dates button")).toHaveCount(7);
  await btn("View calendar").click();
  await expect(page.locator(".plan-dates button")).toHaveCount(42);
  await btn("Show week").click();
  await btn("Add task").click();
  const title = page.getByLabel("Task", { exact: true });
  await page
    .getByLabel("Subject", { exact: true })
    .selectOption({ label: "Economy" });
  await expect(title).toHaveValue("Economy");
  const selector = page.getByLabel("Subtopic or microtheme");
  await selector.selectOption({ label: "Overview" });
  await expect(title).toHaveValue("Overview");
  await selector.selectOption({ label: "Economy basics" });
  await expect(title).toHaveValue("Economy basics");
  await title.fill("Economy review");
  await btn("Save task").click();
  await page.getByLabel("Complete Economy review").check();
  await expect(page.getByText(/1 of 1 tasks complete/)).toBeVisible();
  await btn("Focus timer").click();
  await expect(btn("25 min")).toHaveCount(0);
  await btn("Start stopwatch").click();
  await expect(page.locator(".focus-pop")).toBeHidden();
  await btn("Practice").click();
  await btn("Focus timer").click();
  await btn("Pause").click();
  await expect(btn("Resume")).toBeVisible();
  await page.reload();
  await btn("Focus timer").click();
  await btn("Resume").click();
  await expect(btn("Pause")).toBeVisible();
  await page.waitForTimeout(1100);
  await btn("Finish").click();
  await expect(page.locator(".focus-pop")).toBeHidden();
  await btn("Profile menu").click();
  await btn("Milestones").click();
  await expect(
    page.getByLabel("Show milestone notifications on this device"),
  ).not.toBeChecked();
  await btn("Close").click();
  await btn("My Study").click();
  await page.getByText("Session history", { exact: true }).click();
  await expect(
    page.locator(".history-list").getByText(/stopwatch/),
  ).toBeVisible();
  await btn("Clear session history").click();
  await btn("Clear history").click();
  await expect(page.locator(".history-list .line")).toHaveCount(0);
  await expect(page.getByText("1 of 24 questions attempted")).toBeVisible();
  await page.locator(".performance > summary").click();
  await page.locator(".performance details summary").first().click();
  await expect(
    page.locator(".performance details").first().getByText("Overview"),
  ).toBeVisible();
  await page.getByLabel("Trend period").selectOption("all");
  await page.screenshot({
    path: info.outputPath("progress-desktop.png"),
    fullPage: true,
  });
  for (const width of [390, 320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const label of ["Home", "Practice", "My Study", "Syllabus"]) {
      await btn(label).click();
      await page.waitForTimeout(300);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          label,
        )
        .toBeLessThanOrEqual(width);
      if (width === 390)
        await page.screenshot({ path: info.outputPath(label + ".png") });
    }
  }
  expect(errors).toEqual([]);
});

test("Mains paper navigation and manual confidence", async ({ page }) => {
  const { btn, errors } = await openApp(page);
  await btn("Sign in").click();
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Mains");
  await page.getByLabel("Email address").fill("mains@example.org");
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New UPSC Prep password").fill("exercise-6789");
  await btn("Create account").click();
  await btn("Mains").click();
  await expect(page.getByText("Marks per year")).toBeVisible();
  await btn("Syllabus").click();
  await page.route("**/api/mains/essay", (route) =>
    route.fulfill({
      json: {
        themes: [
          { id: 91, name: "GS1 Theme", subject: "Essay", group: "" },
          { id: 92, name: "GS2 Theme", subject: "Essay", group: "" },
        ],
        questions: [2012, 2013, 2026].map((year, i) => ({
          year,
          id: i + 1,
          number: 1,
          text: "Essay " + year,
          primary: i === 2 ? 92 : 91,
          tags: [i === 2 ? 92 : 91],
        })),
      },
    }),
  );
  await btn("Essay").click();
  await expect(page.getByText("GS1 Theme (50.00%)")).toBeVisible();
  await btn("Practice").click();
  await expect(
    page.locator(".question-list").getByText("Essay 2012"),
  ).toBeVisible();
  await btn("GS I").click();
  await btn("Syllabus").click();
  await expect(page.getByText("History (100.00%)")).toBeVisible();
  await expect(page.locator(".mains summary").first()).toContainText(
    "Indian culture (100.00%)",
  );
  await page.locator(".mains summary").first().click();
  await page.getByLabel("Confidence for Dance").selectOption("4");
  await expect(page.getByLabel("Confidence for Dance")).toHaveValue("4");
  await expect(page.getByText("Dance (50.00%)")).toBeVisible();
  await page.getByLabel("Dance Notes prepared").click();
  await expect(page.getByLabel("Dance Notes prepared")).toBeChecked();
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/ai/mains/")) calls.push(r.method());
  });
  await page.locator(".track-item button").first().click();
  await expect(page.getByRole("heading", { name: "Dance" })).toBeVisible();
  await expect(btn("Generate Mains notes")).toBeVisible();
  await page
    .getByLabel("Theme", { exact: true })
    .selectOption({ label: "Sculpture" });
  await expect(page.getByRole("heading", { name: "Sculpture" })).toBeVisible();
  await expect(
    page.locator(".question-list").getByText("Discuss Indian sculpture."),
  ).toBeVisible();
  await expect(btn("Generate Mains notes")).toBeVisible();
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect([...new Set(calls)]).toEqual(["GET"]);
  await page
    .getByLabel("Theme", { exact: true })
    .selectOption({ label: "Dance" });
  await expect(
    page.locator(".question-list").getByText("Discuss Indian dance."),
  ).toBeVisible();
  await btn("Bookmark").click();
  await expect(btn("Remove bookmark")).toBeVisible();
  await page
    .locator(".question-list")
    .getByText("Discuss Indian dance.")
    .click();
  await expect(
    page.locator(".reference").getByText("Discuss Indian dance."),
  ).toBeVisible();
  await page.locator(".reference-tabs").getByText("Notes").click();
  await expect(btn("Generate Mains notes")).toBeVisible();
  await page.locator(".reference-tabs").getByText("Discuss with AI").click();
  await expect(page.getByLabel("Discussion question")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await expect(
    page.locator(".question-list").getByText("Discuss Indian dance."),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.locator(".bottom").getByText("My Study").click();
  await expect(page.getByText("4.0 / 5")).toBeVisible();
  const plan = page.locator(".sheet-plan");
  await plan.getByRole("button", { name: /Extra Mains/ }).click();
  await plan.getByLabel("Search revision plan").fill("Dance");
  await plan.locator(".sheet-entry summary").click();
  await plan.getByLabel("Sheet reference for Dance").fill("HIS-02");
  await plan.getByText("Save reference").click();
  await expect(plan.getByText(/Next review/)).toBeVisible();
  await plan.getByText("Recalled well").click();
  await expect(plan.getByText(/1 review /)).toBeVisible();
  await btn("Prelims").click();
  await expect(page.locator(".mains")).toHaveCount(0);
  expect(errors).toEqual([]);
});
