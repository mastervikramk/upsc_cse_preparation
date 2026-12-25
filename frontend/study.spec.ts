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

async function openSidebar(page: Page) {
  if (
    (page.viewportSize()?.width ?? 1000) <= 900 &&
    !(await page.locator(".rail[data-open=true]").count())
  ) {
    await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .first()
      .click();
  }
}
async function sidebar(page: Page, name: string) {
  await openSidebar(page);
  await page
    .locator(".rail")
    .getByRole("button", { name, exact: true })
    .click();
}
const paperLabels = {
  prelims_gs: "Prelims · GS I",
  csat: "Prelims · GS II",
  essay: "Mains · Essay",
  gs1: "Mains · GS I",
  gs2: "Mains · GS II",
  gs3: "Mains · GS III",
  gs4: "Mains · GS IV",
};
async function paperIs(page: Page, id: keyof typeof paperLabels) {
  await expect(page.locator(".paper-picker")).toHaveAttribute("data-paper", id);
}
async function pick(page: Page, id: keyof typeof paperLabels) {
  await sidebar(page, "Select paper");
  await page
    .getByRole("button", { name: paperLabels[id], exact: true })
    .click();
  await paperIs(page, id);
  await expect(page.locator(".rail-flyout")).toHaveCount(0);
}
async function chooseDuringAnimation(page: Page, name: string) {
  const press = (name: string) =>
    page
      .getByRole("button", { name, exact: true })
      .first()
      .evaluate((el) => (el as HTMLElement).click());
  if (["Home", "Syllabus"].includes(name)) return press(name);
  await press("Select paper");
  await press("Mains · " + name);
  await expect(page.locator(".rail-flyout")).toHaveCount(0);
}

test("sidebar fills wide screens and becomes a keyboard-accessible drawer", async ({
  page,
}, info) => {
  const { btn, errors } = await openApp(page);
  await page.setViewportSize({ width: 2560, height: 1080 });
  const rail = page.locator(".rail");
  const workspace = page.locator(".workspace");
  const checkWidth = async (width: number) => {
    const available = await page.evaluate(() => document.body.clientWidth);
    expect(available).toBeGreaterThanOrEqual(2540); // Windows can reserve a vertical scrollbar.
    await expect
      .poll(() => workspace.evaluate((el) => el.getBoundingClientRect().right))
      .toBe(available);
    await expect
      .poll(() => workspace.evaluate((el) => el.getBoundingClientRect().left))
      .toBe(width);
    expect((await rail.boundingBox())!.x).toBe(0);
  };
  await checkWidth(224);
  await btn("Collapse sidebar").click();
  await checkWidth(72);
  await page.reload();
  await checkWidth(72);
  await sidebar(page, "Select paper");
  await page.screenshot({
    path: info.outputPath("compact-picker.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(btn("Select paper")).toBeFocused();
  await btn("Expand sidebar").click();
  await checkWidth(224);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(workspace).not.toHaveAttribute("inert", "");
  await openSidebar(page);
  await expect(btn("Close navigation")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(btn("UPSC Prep")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(btn("Sign in")).toBeFocused();
  await page.screenshot({
    path: info.outputPath("drawer.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(btn("Open navigation")).toBeFocused();
  await expect(rail).toBeHidden();
  await openSidebar(page);
  await page.locator(".rail-shade").click({ position: { x: 360, y: 240 } });
  await expect(rail).toBeHidden();
  await sidebar(page, "Focus");
  await expect(btn("Sign in with email")).toBeVisible();
  await sidebar(page, "Home");
  await expect(
    page.getByRole("heading", { name: "Explore past papers" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("personal dashboard, study tools, search and weekly review", async ({
  page,
}, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 960 });
  const { btn, errors } = await openApp(page);
  await sidebar(page, "Sign in");
  await page.getByLabel("Email address").fill("studio@example.org");
  await page.getByLabel("UPSC Prep password").fill("demo-study-user-2026");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  const bars = page.locator(".bar-day");
  async function waitForFigures() {
    await expect
      .poll(() =>
        page
          .locator(".day-grid .motion-number")
          .evaluateAll(
            (nodes) =>
              nodes.length > 0 &&
              nodes.every((n) => n.textContent === n.getAttribute("data-size")),
          ),
      )
      .toBe(true);
  }
  await expect(page.locator(".next-up")).toContainText("Monetary policy");
  await expect(bars).toHaveCount(7);
  await expect(page.locator(".metric").first()).toContainText("50.0%");
  await waitForFigures();
  await expect(page.locator(".top,.bottom")).toHaveCount(0);
  await expect(page.locator(".rail nav button")).toHaveCount(5);
  for (const width of [1440, 1920, 2560, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 1200 ? 960 : 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath("studio-" + width + ".png"),
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await bars.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(bars.nth(5)).toBeFocused();
  await btn("30d").click();
  await expect(bars).toHaveCount(30);
  await btn("90d").click();
  await expect(bars).toHaveCount(90);
  await expect(page.locator(".activity-line path").last()).toHaveAttribute(
    "d",
    /L/,
  );
  await waitForFigures();
  await page
    .locator(".rhythm")
    .screenshot({ path: info.outputPath("quarter.png") });
  await sidebar(page, "Switch to dark mode");
  await btn("Customise").click();
  await btn("Pin Focus").click();
  await btn("Move Focus up").click();
  await btn("Done").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".quick-tools button").nth(4)).toContainText(
    "Focus",
  );
  await expect(bars).toHaveCount(90);
  await btn("7d").click();
  await expect(bars).toHaveCount(7);
  await expect(page.locator(".metric").first()).toContainText("50.0%");
  await waitForFigures();
  await page.screenshot({ path: info.outputPath("studio-dark.png") });
  const analysis = page.locator(".analysis-grid");
  const progress = analysis.locator(".micro-progress");
  await analysis.scrollIntoViewIfNeeded();
  await expect
    .poll(async () =>
      analysis.evaluate((el) =>
        Math.abs(el.children[0].clientHeight - el.children[1].clientHeight),
      ),
    )
    .toBeLessThan(2);
  await analysis.screenshot({ path: info.outputPath("analysis.png") });
  const arc = progress.locator("circle").last();
  const before = await arc.getAttribute("stroke-dasharray");
  await analysis
    .locator(".exam-list button")
    .filter({ hasText: "Economy" })
    .first()
    .click();
  await expect(progress.locator(".micro-summary")).toContainText("Economy");
  await expect(arc).not.toHaveAttribute("stroke-dasharray", before!);
  await btn("View progress").click();
  await expect(page.locator(".timeline>svg")).toBeVisible();
  await page.waitForTimeout(850);
  await page.screenshot({ path: info.outputPath("timeline.png") });
  await page.keyboard.press("Escape");
  await btn("All subjects").click();
  await expect(progress.locator(".micro-summary")).toContainText(
    "All subjects",
  );
  await sidebar(page, "Switch to light mode");
  await btn("Edit daily goal").click();
  await page.getByLabel("Daily goal", { exact: true }).fill("100");
  await btn("Save preferences").click();
  await expect(page.locator(".daily-goal")).toContainText("/ 100 min");
  await sidebar(page, "Focus");
  await expect(page.getByRole("timer")).toHaveText("25:00");
  await page.getByLabel("Custom minutes").fill("57");
  await expect(page.getByRole("timer")).toHaveText("57:00");
  await btn("25m").click();
  await expect(page.locator(".toast")).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("focus.png"),
    animations: "disabled",
  });
  await btn("Start focus session").click();
  await expect(btn("View active timer")).toContainText(/2[45]:/);
  await btn("Zen mode").click();
  await expect(page.locator(".rail")).toBeHidden();
  await page.screenshot({
    path: info.outputPath("zen.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await btn("Take a break").click();
  await btn("Open-ended").click();
  await btn("Start break").click();
  await expect(btn("Resume")).toBeVisible();
  await page.reload();
  await expect(btn("Resume")).toBeVisible();
  await btn("Resume").click();
  await expect(btn("Pause")).toBeVisible();
  await btn("Take a break").click();
  await page.getByLabel("Break length in minutes").fill("7");
  await btn("Start break").click();
  await expect(btn("View active timer")).toContainText(/0[67]:/);
  await btn("Finish").click();
  await btn("Dismiss session notice").click();
  await sidebar(page, "Home");
  await btn("Collapse sidebar").click();
  await btn("Expand sidebar").click();
  await btn("Complete Monetary policy").click();
  await expect(page.locator(".next-up")).toContainText("Fundamental rights");
  await sidebar(page, "My Study");
  await btn("Weekly review").click();
  await expect(page.locator(".heat-grid button")).toHaveCount(90);
  await btn("Add").click();
  await expect(page.getByText("Added to today’s plan")).toBeVisible();
  await page.screenshot({ path: info.outputPath("weekly.png") });
  await btn("Planner").click();
  await expect(page.locator(".plan-dates button")).toHaveCount(7);
  await btn("Revision").click();
  await expect(
    page.getByRole("heading", { name: "Ready to review" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search everything").fill("Practice Economy");
  await expect(page.getByRole("option").first()).toContainText(
    "Practice Economy",
  );
  await page.keyboard.press("Enter");
  await expect(btn("Show all questions")).toBeVisible();
  await expect(page.locator(".question")).toHaveCount(1);
  await expect(page.locator(".question")).toContainText("Practice Economy");
  await sidebar(page, "Open search");
  await page.getByLabel("Search everything").fill("Indian sculpture");
  await page.getByRole("option", { name: /Discuss Indian sculpture/ }).click();
  await expect(page.locator(".question-list")).toContainText(
    "Discuss Indian sculpture.",
  );
  await expect(page.locator(".question-list")).not.toContainText(
    "Discuss Indian dance.",
  );
  await sidebar(page, "Home");
  await btn("Add task").click();
  const modal = page.getByRole("dialog");
  await modal
    .getByLabel("Subject", { exact: true })
    .selectOption({ label: "History" });
  await modal
    .getByLabel("Subtopic or microtheme")
    .selectOption({ label: "Sculpture" });
  await expect(modal.getByLabel("Task", { exact: true })).toHaveValue(
    "Sculpture",
  );
  await btn("Save task").click();
  await expect(modal).toHaveCount(0);
  await pick(page, "prelims_gs");
  await btn("Sculpture").click();
  await expect(page.locator(".question-list")).toContainText(
    "Discuss Indian sculpture.",
  );
  expect(errors).toEqual([]);
});

test("Mains keeps the same cards and moves both ways on a shared scale", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const { errors } = await openApp(page);
  await page.route("**/api/mains/gs*", (route) => {
    const second = new URL(route.request().url()).pathname.endsWith("gs2");
    const subjects = second
      ? ["Constitution and Polity", "Governance & Social Justice"]
      : ["Society & Social Issues", "History"];
    const marks = second ? [112.3, 82] : [74.6, 83.2];
    const recent = second ? [111.7, 88.3] : [73.3, 75];
    return route.fulfill({
      json: {
        gs_marks_max: 130,
        themes: Array.from({ length: second ? 57 : 63 }, (_, i) => ({
          id: i + 1,
          subject: subjects[i % 2],
          name: "Topic " + i,
          group: "Group",
        })),
        questions: Array.from({ length: second ? 285 : 290 }, (_, i) => ({
          id: i + 1,
          primary: (i % 2) + 1,
          tags: [(i % 2) + 1],
          year: 2026 - (Math.floor(i / 2) % 14),
          marks:
            i < 6
              ? recent[i % 2]
              : i < 28
                ? (marks[i % 2] * 14 - recent[i % 2] * 3) / 11
                : 0,
        })),
      },
    });
  });
  await pick(page, "gs1");
  const total = page.locator(".facts strong").first();
  await expect(total).toHaveText("290");
  await page.clock.install({ time: new Date("2026-12-24T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-24T10:00:02Z"));
  const chart = await page.locator(".marks-chart").elementHandle();
  const read = () =>
    page.evaluate(() => ({
      total: Number(document.querySelector(".facts strong")!.textContent),
      themes: document.querySelectorAll(".facts strong")[2].textContent,
      rows: Array.from(
        document.querySelectorAll(".marks-chart summary"),
        (row) => {
          const fill = row.querySelector("i")!;
          const orange = row.querySelectorAll("i")[1];
          return {
            marks: Number(row.querySelector("b")!.textContent),
            recent: Number(row.querySelectorAll("b")[1].textContent),
            orange:
              (orange.getBoundingClientRect().width / orange.clientWidth) * 130,
            length:
              (fill.getBoundingClientRect().width / fill.clientWidth) * 130,
          };
        },
      ),
    }));
  const select = (name: string) => chooseDuringAnimation(page, name);
  await select("GS II");
  await expect(
    page.locator(".marks-chart").getByText(/Constitution and Polity/),
  ).toBeVisible();
  expect(await chart!.evaluate((el) => el.isConnected)).toBe(true);
  expect((await read()).total).toBe(290);
  await page.clock.runFor(288);
  const middle = await read();
  expect(middle.total).toBeGreaterThan(285);
  expect(middle.total).toBeLessThan(290);
  expect(middle.themes).toMatch(/^(59|60|61)$/);
  expect(middle.rows[0].marks).toBeGreaterThan(74.6);
  expect(middle.rows[0].marks).toBeLessThan(112.3);
  expect(middle.rows[1].marks).toBeLessThan(83.2);
  expect(middle.rows[1].marks).toBeGreaterThan(82);
  for (const row of middle.rows) {
    expect(Math.abs(row.length - row.marks)).toBeLessThan(0.2);
    expect(Math.abs(row.orange - row.recent)).toBeLessThan(0.2);
  }
  await select("GS I");
  await page.clock.runFor(160);
  const reversed = await read();
  expect(reversed.rows[0].marks).toBeLessThan(middle.rows[0].marks);
  expect(reversed.rows[0].marks).toBeGreaterThan(74.6);
  await select("GS II");
  await page.clock.runFor(640);
  const end = await read();
  expect(end.total).toBe(285);
  expect(end.themes).toBe("57");
  expect(end.rows.map((row) => row.marks)).toEqual([112.3, 82]);
  expect(end.rows.map((row) => row.recent)).toEqual([111.7, 88.3]);
  await select("Syllabus");
  await select("Home");
  await expect(total).toHaveText("285");
  expect((await read()).rows).toEqual(end.rows);
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.runFor(350);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await paperIs(page, "gs2");
    await expect(page.locator(".rail")).toHaveAttribute("data-open", "false");
    await expect(
      page.getByRole("button", { name: "Open navigation" }),
    ).toHaveCount(width <= 900 ? 1 : 0);
    await page.screenshot({
      path: info.outputPath("mains-" + width + ".png"),
    });
  }
  expect(errors).toEqual([]);
});

test("GS rows expand and collapse, and Essay draws once per visit to the app", async ({
  page,
}) => {
  const { errors } = await openApp(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/api/mains/*", (route) => {
    const paper = new URL(route.request().url()).pathname.split("/").pop();
    const size = paper === "gs3" ? 5 : paper === "gs4" ? 2 : 4;
    const themes = Array.from({ length: size }, (_, i) => ({
      id: i + 1,
      subject: "Subject " + i,
      name: "Theme " + i,
      group: "Group",
    }));
    return route.fulfill({
      json: {
        themes,
        gs_marks_max: 130,
        questions: themes.map((t) => ({
          id: t.id,
          year: 2026,
          marks: 20,
          primary: t.id,
          tags: [t.id],
        })),
      },
    });
  });
  await pick(page, "gs1");
  await pick(page, "gs3");
  await expect(page.locator(".marks-chart summary")).toHaveCount(5);
  await pick(page, "gs4");
  await expect(page.locator(".marks-chart summary")).toHaveCount(2);
  await page.clock.install({ time: new Date("2026-12-24T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-24T10:00:02Z"));
  const select = (name: string) => chooseDuringAnimation(page, name);
  const arc = () =>
    page
      .locator(".mp-ring circle")
      .first()
      .evaluate((el) => parseFloat(el.getAttribute("stroke-dasharray")!));
  await select("Essay");
  await expect(page.locator(".mp-ring")).toBeVisible();
  await page.clock.runFor(288);
  const midway = await arc();
  expect(midway).toBeGreaterThan(0);
  expect(midway).toBeLessThan(24);
  await page.clock.runFor(400);
  const full = await arc();
  expect(full).toBeCloseTo(24.68);
  await select("GS III");
  await expect(page.locator(".mp-ring")).toHaveCount(0);
  await select("Essay");
  expect(await arc()).toBe(full);
  expect(errors).toEqual([]);
});

test("pending paper, retry, rapid selection and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { btn, errors } = await openApp(page);
  await pick(page, "gs1");
  await expect(page.getByText("Marks per year")).toBeVisible();
  let resolve!: () => void;
  const wait = new Promise<void>((done) => {
    resolve = done;
  });
  await page.route("**/api/mains/gs2*", async (route) => {
    await wait;
    await route.fulfill({ status: 503, json: { detail: "Try again" } });
  });
  await sidebar(page, "Select paper");
  await btn("Mains · GS II").click();
  await expect(btn("Mains · GS II")).toHaveAttribute("aria-busy", "true");
  await expect(btn("Mains · GS I")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Marks per year")).toBeVisible();
  resolve();
  await expect(btn("Retry")).toBeVisible();
  await expect(page.getByText("Marks per year")).toBeVisible();
  await page.unroute("**/api/mains/gs2*");
  await btn("Retry").click();
  await paperIs(page, "gs2");
  await pick(page, "gs1");
  await expect(page.locator(".facts strong").first()).toHaveText("2");
  await sidebar(page, "Syllabus");
  await page.goBack();
  await expect(page.getByText("Marks per year")).toBeVisible();
  await page.goForward();
  await expect(page.getByText("GS I syllabus")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await sidebar(page, "Select paper");
  await page.locator(".rail-flyout [role=group]").evaluateAll((groups) => {
    for (const group of groups)
      (group.querySelectorAll("button")[1] as HTMLButtonElement).click();
  });
  await paperIs(page, "gs1");
  await pick(page, "prelims_gs");
  await expect(
    page.getByRole("heading", { name: "My syllabus" }),
  ).toBeVisible();
  await sidebar(page, "Practice");
  await expect(page.locator("article.question").first()).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(errors).toEqual([]);
});

test("Sidebar groups both Prelims papers and restores the selected paper across history and reload", async ({
  page,
}, info) => {
  const { btn, errors } = await openApp(page);
  await sidebar(page, "Select paper");
  const papers = page.getByRole("group", { name: "Prelims paper" });
  await expect(papers.getByRole("button")).toHaveText(["GS I", "GS II · CSAT"]);
  await expect(btn("Prelims · GS I")).toHaveAttribute("aria-pressed", "true");
  await btn("Prelims · GS II").click();
  await paperIs(page, "csat");
  await expect(
    page.getByText("Comprehension", { exact: false }).first(),
  ).toBeVisible();
  await page.goBack();
  await paperIs(page, "prelims_gs");
  await expect(
    page.getByText("Economy", { exact: false }).first(),
  ).toBeVisible();
  await page.goForward();
  await paperIs(page, "csat");
  await sidebar(page, "Select paper");
  const mains = page.getByRole("group", { name: "Mains paper" });
  await expect(mains.getByRole("button")).toHaveText([
    "Essay",
    "GS I",
    "GS II",
    "GS III",
    "GS IV",
  ]);
  await btn("Mains · GS III").click();
  await paperIs(page, "gs3");
  await page.reload();
  await paperIs(page, "gs3");
  await pick(page, "csat");
  await expect(
    page.getByText("Comprehension", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page
      .locator(".facts button")
      .filter({ hasText: "Microthemes" })
      .locator("strong"),
  ).toHaveText("38");
  for (const width of [1280, 375, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath("prelims-" + width + ".png"),
    });
  }
  await sidebar(page, "Syllabus");
  await expect(
    page.getByText(/Prelims GS II \(CSAT\) questions/),
  ).toBeVisible();
  await pick(page, "prelims_gs");
  await expect(page.getByText(/Prelims GS I questions/)).toBeVisible();
  await pick(page, "gs3");
  expect(errors).toEqual([]);
});

test("a saved CSAT mode reopens as Prelims GS II", async ({ page }) => {
  const { errors } = await openApp(page);
  await page.evaluate(() => {
    history.replaceState(null, "");
    localStorage.removeItem("prep.prelimsPaper");
    localStorage.setItem("prep.mode", "CSAT");
  });
  await page.reload();
  await paperIs(page, "csat");
  await expect(
    page.getByText("Comprehension", { exact: false }).first(),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("prep.mode"))).toBe(
    "Prelims",
  );
  expect(errors).toEqual([]);
});

test("CSAT bank shares the GS practice workflow and keeps filters separate", async ({
  page,
}, info) => {
  const { btn, errors } = await openApp(page);
  await pick(page, "csat");
  const stats = page.getByRole("region", {
    name: "Prelims GS II (CSAT) distribution",
  });
  await expect(
    stats.getByText("Comprehension", { exact: false }).first(),
  ).toBeVisible();
  await btn("Start practising").click();
  await paperIs(page, "csat");
  const referenceTabs = page.locator(".reference-tabs button");
  await expect(referenceTabs).toHaveText(["Notes", "Discuss", "General chat"]);
  const card = page.locator("article.question").first();
  await expect(card).toContainText("2026 · GS II (CSAT) · Q1");
  await expect(card.locator(".option")).toHaveCount(4);
  await card.locator(".option").first().click();
  await expect(card).toContainText("Answer ");
  const from = page.getByRole("combobox", { name: "From", exact: true });
  await expect(from).toHaveValue("2011");
  await from.selectOption("2020");
  await expect(page.locator(".question-list")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await pick(page, "prelims_gs");
  await expect(card).toContainText("· GS I ·");
  await btn("Current affairs").click();
  await expect(from).toHaveValue("1995");
  await expect(btn("CSAT papers")).toHaveCount(0);
  await pick(page, "csat");
  await expect(card).toContainText("2026 · GS II (CSAT) · Q1");
  await expect(referenceTabs).toHaveText(["Notes", "Discuss", "General chat"]);
  await expect(referenceTabs.first()).toHaveAttribute("aria-pressed", "true");
  await expect(from).toHaveValue("2020");
  await page.setViewportSize({ width: 320, height: 812 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await page.screenshot({
    path: info.outputPath("csat-practice.png"),
    animations: "disabled",
  });
  expect(errors).toEqual([]);
});

test("CSAT reader switches years and keeps keys separate", async ({ page }) => {
  const { btn, errors } = await openApp(page);
  await btn("Start practising").click();
  await pick(page, "csat");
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
  await btn("Interactive practice").click();
  await expect(btn("CSAT papers")).toBeVisible();
  await paperIs(page, "csat");
  expect(errors).toEqual([]);
});

test("Home explores Prelims shares by subject and year", async ({ page }) => {
  await openApp(page);
  const stats = page.getByRole("region", { name: "Prelims GS I distribution" });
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
  await sidebar(page, "Sign in");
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
  await sidebar(page, "Profile menu");
  await btn("Settings").click();
  await expect(page.getByText(/AI Settings/)).toBeVisible();
  await btn("Cancel").click();
  await sidebar(page, "My Study");
  await expect(page.getByText("What to study next")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "My Study" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("account security verifies changes, restores sessions and signs out every tab", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  const { btn, errors } = await openApp(page);
  const email = "security@example.org";
  const original = "revision-session-2026";
  const replacement = "new-revision-session-2027";
  await sidebar(page, "Sign in");
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Mira");
  await page.getByLabel("Email address").fill(email);
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New UPSC Prep password").fill(original);
  await btn("Create account").click();
  await expect(btn("Profile menu")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("upsc_prep_auth")),
  ).toBeNull();
  expect(
    (await page.context().cookies()).find((c) => c.name === "sessionid")
      ?.httpOnly,
  ).toBe(true);
  await page.reload();
  await sidebar(page, "Profile menu");
  await btn("Account Security").click();
  await expect(page.getByText("Current sign-in")).toBeVisible();
  await page.screenshot({ path: info.outputPath("security.png") });
  await btn("Change password").click();
  await page.getByLabel("Current password").fill(original);
  await btn("Send verification code").click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByLabel("One-time code").fill("012345");
  await page.getByLabel("New password", { exact: true }).fill(replacement);
  await page.getByLabel("Confirm new password").fill(replacement);
  await page.screenshot({ path: info.outputPath("security-change.png") });
  await btn("Save new password").click();
  await expect(
    page.getByRole("dialog").getByText(/Password changed/),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("UPSC Prep password").fill(replacement);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await openSidebar(page);
  await expect(btn("Profile menu")).toBeVisible();
  const second = await page.context().newPage();
  await openApp(second);
  await openSidebar(second);
  await expect(second.getByLabel("Profile menu")).toBeVisible();
  await sidebar(page, "Profile menu");
  await btn("Account Security").click();
  await btn("Sign out everywhere").click();
  await btn("Confirm sign out").click();
  await expect(
    page.getByRole("dialog").getByText(/signed out on all devices/),
  ).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(second.locator(".rail-signin")).toHaveCount(1);
  await openSidebar(second);
  await expect(
    second.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await second.close();
  expect(errors).toEqual([]);
});

test("study time pauses when hidden and after two idle minutes", async ({
  page,
}) => {
  const { btn } = await openApp(page);
  await sidebar(page, "Sign in");
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Sam");
  await page.getByLabel("Email address").fill("activity@example.org");
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page
    .getByLabel("New UPSC Prep password")
    .fill("exercise-workspace-6789");
  await btn("Create account").click();
  await expect(btn("Profile menu")).toBeVisible();
  await page.clock.install();
  const intervals: number[] = [];
  await page.route("**/api/study/activity", (route) => {
    intervals.push(route.request().postDataJSON().seconds);
    return route.fulfill({ json: { seconds: 15 } });
  });
  await sidebar(page, "Practice");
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
  await page.screenshot({
    path: info.outputPath("mobile-guest.png"),
    animations: "disabled",
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await sidebar(page, "Sign in");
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
  await expect(page.locator(".rail nav button")).toHaveCount(5);
  await expect(btn("Open Planner")).toHaveCount(0);
  await sidebar(page, "Syllabus");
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
  await sidebar(page, "My Study");
  await expect(page.locator(".study-tabs button")).toHaveCount(4);
  await expect(picks).toContainText("Confidence 0/5");
  await sidebar(page, "Syllabus");
  await page.locator(".track-title").first().click();
  await page.locator(".syllabus summary").first().click();
  await confidence.selectOption("2");
  await expect(confidence).toHaveValue("2");
  await expect(page.getByText("Add notebook reference")).toHaveCount(0);
  await expect(page.getByText("Subtopic notes")).toHaveCount(0);
  await sidebar(page, "My Study");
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
  await sidebar(page, "Home");
  await expect(btn("Continue studying")).toBeVisible();
  await page.reload();
  await btn("Continue studying").click();
  await expect(page.locator(".question").first()).toBeVisible();
  await sidebar(page, "My Study");
  await btn("Planner").click();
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
  await sidebar(page, "Focus");
  await btn("Stopwatch").click();
  await btn("Start stopwatch").click();
  await expect(btn("View active timer")).toBeVisible();
  await sidebar(page, "Practice");
  await sidebar(page, "Focus");
  await btn("Pause").click();
  await expect(btn("Resume")).toBeVisible();
  await page.reload();

  await btn("Resume").click();
  await expect(btn("Pause")).toBeVisible();
  await page.waitForTimeout(1100);
  await btn("Finish").click();
  await btn("Dismiss session notice").click();
  await sidebar(page, "Profile menu");
  await btn("Milestones").click();
  await expect(
    page.getByLabel("Show milestone notifications on this device"),
  ).not.toBeChecked();
  await btn("Close").click();
  await sidebar(page, "My Study");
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
    for (const label of ["Home", "Practice", "My Study", "Syllabus", "Focus"]) {
      await sidebar(page, label);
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
  await sidebar(page, "Sign in");
  await btn("Sign up").click();
  await page.getByLabel("First name").fill("Mains");
  await page.getByLabel("Email address").fill("mains@example.org");
  await btn("Send verification code").click();
  await page.getByLabel("One-time code").fill("012345");
  await page
    .getByLabel("New UPSC Prep password")
    .fill("exercise-workspace-6789");
  await btn("Create account").click();
  await pick(page, "gs1");
  await expect(page.getByText("Marks per year")).toBeVisible();
  await sidebar(page, "Syllabus");
  await page.route("**/api/mains/essay*", (route) =>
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
  await pick(page, "essay");
  await expect(page.getByText("GS1 Theme (50.00%)")).toBeVisible();
  await sidebar(page, "Practice");
  await expect(
    page.locator(".question-list").getByText("Essay 2012"),
  ).toBeVisible();
  await pick(page, "gs1");
  await sidebar(page, "Syllabus");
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
  await sidebar(page, "My Study");
  await expect(page.getByText("4.0 / 5")).toBeVisible();
  await btn("Revision").click();
  const plan = page.locator(".sheet-plan");
  await plan.getByRole("button", { name: /Extra Mains/ }).click();
  await plan.getByLabel("Search revision plan").fill("Dance");
  await plan.locator(".sheet-entry summary").click();
  await plan.getByLabel("Sheet reference for Dance").fill("HIS-02");
  await plan.getByText("Save reference").click();
  await expect(plan.getByText(/Next review/)).toBeVisible();
  await plan.getByText("Recalled well").click();
  await expect(plan.getByText(/1 review /)).toBeVisible();
  await pick(page, "prelims_gs");
  await expect(page.locator(".mains")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("long GS I breakdown keeps every subject reachable and interpolates coverage", async ({
  page,
}, info) => {
  const { btn, errors } = await openApp(page);
  await sidebar(page, "Sign in");
  await page.getByLabel("Email address").fill("studio@example.org");
  await page.getByLabel("UPSC Prep password").fill("demo-study-user-2026");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(page.locator(".micro-summary")).toBeVisible();
  // Extend the small test bank in this browser only, leaving the shared practice fixtures intact.
  const extra = [
    "History",
    "Science & Tech",
    "Art & Culture",
    "Current Affairs & GK",
    "Ancient Indian History",
    "Medieval History",
  ].map((name, i) => ({
    id: 1000 + i,
    name,
    question_count: 5,
    subtopics: [
      {
        id: 2000 + i,
        name: name + " overview",
        question_count: 5,
        children: [{ id: 3000 + i, name: name + " basics", question_count: 5 }],
      },
    ],
  }));
  for (const [path, rows] of [
    ["full-tree", extra],
    [
      "prelims-counts",
      extra.map((t) => ({
        year: 2024,
        group: t.subtopics[0].id,
        count: t.question_count,
      })),
    ],
  ] as const) {
    await page.route("**/api/syllabus/" + path, async (route) => {
      const resp = await route.fetch({
        url: "http://127.0.0.1:8021/api/syllabus/" + path,
      });
      await route.fulfill({ json: [...(await resp.json()), ...rows] });
    });
  }
  await page.reload();
  const analysis = page.locator(".analysis-grid");
  await expect(analysis.locator(".exam-list button")).toHaveCount(5);
  await expect(analysis.locator(".micro-dial strong")).toHaveText("10%");
  await analysis.screenshot({ path: info.outputPath("expanded-bank.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  await btn("View all 10 subjects").click();
  const list = page.getByRole("dialog").locator(".exam-list button");
  await expect(list).toHaveCount(10);
  await list.filter({ hasText: "Medieval History" }).click();
  await expect(analysis.locator(".micro-summary")).toContainText(
    "Medieval History",
  );
  await expect(analysis.locator(".micro-dial strong")).toHaveText("0%");
  await btn("All subjects").click();
  await expect(analysis.locator(".micro-dial strong")).toHaveText("10%");
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.clock.install({ time: new Date("2026-12-24T10:00:00Z") });
  await page.clock.pauseAt(new Date("2026-12-24T10:00:02Z"));
  const dial = analysis.locator(".micro-dial");
  await analysis
    .locator(".exam-list button")
    .filter({ hasText: "Economy" })
    .evaluate((el) => (el as HTMLButtonElement).click());
  await page.clock.runFor(320);
  const mid = await dial.evaluate((el) => [
    parseFloat(el.textContent!),
    parseFloat(
      el.querySelectorAll("circle")[1].getAttribute("stroke-dasharray")!,
    ),
  ]);
  expect(mid[0]).toBeGreaterThan(10);
  expect(mid[0]).toBeLessThan(100);
  expect(Math.abs(mid[1] - mid[0])).toBeLessThanOrEqual(0.5);
  await page.clock.runFor(500);
  await expect(dial).toHaveText("100%");
  expect(errors).toEqual([]);
});
