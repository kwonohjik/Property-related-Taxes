import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * 가업·영농 사후관리 시뮬레이터 — 입력 게이트와 계산 배선.
 * 새 입력이 계산까지 도달하는지, 버튼 차단과 엔진 게이트, 링크 파라미터, 숨긴 칸의 남은 값을 본다.
 */

const FB =
  "/calc/family-business-postmgmt?originalDeduction=10000000000" +
  "&estateValue=30500000000&rawDeduction=10500000000&deductionLimit=30500000000";
const FB_2025 = `${FB}&deathDate=2025-01-01&filingDeadline=2025-07-31`;

const FP =
  "/calc/inheritance-postmgmt?originalDeduction=1000000000" +
  "&estateValue=5000000000&rawDeduction=2000000000&deductionLimit=5000000000";
const FP_2025 = `${FP}&deathDate=2025-01-01&filingDeadline=2025-07-31`;

/** hydration 전 입력은 유실된다 — React가 붙은 뒤에 조작한다 (e2e/CLAUDE.md §6) */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForFunction(() => {
    const el = document.querySelector("main input, input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

async function fillDate(scope: Locator, y: string, m: string, d: string) {
  await scope.getByLabel("연도").fill(y);
  await scope.getByLabel("월").fill(m);
  await scope.getByLabel("일").fill(d);
}

/** 라벨 바로 뒤의 DateInput (testid 없는 칸) */
const dateAfter = (page: Page, label: string) => page.locator(`label:text-is("${label}") + div`);

const calcButton = (page: Page) => page.getByRole("button", { name: "추징세액 계산" });

test.describe("가업 사후관리 — 게이트·배선", () => {
  test("자산 처분: 가액이 없으면 차단, 30%는 0원, 나눠 처분해 40%에 이르면 추징", async ({ page }) => {
    await open(page, FB_2025);
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("상속개시일 현재 가업용자산 가액");
    await expect(calcButton(page)).toBeDisabled();

    await page.getByLabel("상속개시일 현재 가업용자산 가액").fill("10000000000");
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("처분한 자산의 상속개시일 현재 가액");
    await page.getByTestId("violation-0").getByLabel("이번에 처분한 자산의 가액").fill("3000000000");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).toHaveText("0");
    await expect(page.getByTestId("fb-postmgmt-result")).toContainText("40% 미만");

    await page.getByRole("button", { name: "+ 사건 추가" }).click();
    await expect(page.getByTestId("fb-postmgmt-result")).toHaveCount(0);
    await fillDate(page.getByTestId("fb-violation-date-1"), "2027", "06", "01");
    await page.getByTestId("violation-1").getByLabel("이번에 처분한 자산의 가액").fill("1000000000");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-disposal-summary")).toContainText("40.00%");
    await expect(page.getByTestId("fb-postmgmt-net")).not.toHaveText("0");
  });

  test("위반별 상세 표: 옆 칸의 글자가 붙지 않는다", async ({ page }) => {
    await open(page, FB_2025);
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await page.getByLabel("상속개시일 현재 가업용자산 가액").fill("10000000000");
    await page.getByTestId("violation-0").getByLabel("이번에 처분한 자산의 가액").fill("5000000000");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-deadline-0")).toBeVisible();

    // 칸마다 «글자»가 차지하는 좌우 끝을 재서, 본문 행의 이웃 칸 사이 간격 중 가장 좁은 값을 구한다
    const minGap = await page
      .getByTestId("fb-postmgmt-result")
      .locator("tbody tr")
      .first()
      .evaluate((row) => {
        const boxes = Array.from(row.children).map((cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getBoundingClientRect();
        });
        return Math.min(...boxes.slice(1).map((box, i) => box.left - boxes[i].right));
      });
    expect(minGap).toBeGreaterThanOrEqual(8);
  });

  test("종전 부과분 토글을 끄면 남은 금액은 계산에 쓰지 않는다", async ({ page }) => {
    await open(page, FB_2025);
    const toggle = page.getByTestId("fb-postmgmt-prior-assessed").getByRole("switch");
    await toggle.click();
    await page.getByLabel("종전에 부과받은 처분 자산의 가액 합계").fill("5000000000");
    await toggle.click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await page.getByLabel("상속개시일 현재 가업용자산 가액").fill("10000000000");
    await page.getByTestId("violation-0").getByLabel("이번에 처분한 자산의 가액").fill("3000000000");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).toHaveText("0");
    await expect(page.getByTestId("fb-postmgmt-result")).not.toContainText("종전 부과분");
  });

  test("2023 전 상속: 부과 이력 선택 전 차단, 「처분 사유로만」은 종전 부과분을 요구하고 계산에 싣는다", async ({ page }) => {
    await open(page, `${FB}&deathDate=2022-01-01&filingDeadline=2022-07-31`);
    await fillDate(page.getByTestId("fb-violation-date-0"), "2024", "06", "01");
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("부과 이력을 선택");
    await expect(calcButton(page)).toBeDisabled();

    const status = page.getByTestId("fb-postmgmt-pre2023-status");
    await status.getByText("그 밖의 사유", { exact: true }).click();
    await expect(calcButton(page)).toBeDisabled();

    await status.getByText("가업용 자산 처분 사유로만", { exact: true }).click();
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("종전에 부과받은 처분 자산의 가액");
    await page.getByLabel("종전에 부과받은 처분 자산의 가액 합계").fill("4000000000");
    await page.getByLabel("상속개시일 현재 가업용자산 가액").fill("10000000000");
    await page.getByTestId("violation-0").getByLabel("이번에 처분한 자산의 가액").fill("1000000000");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-disposal-summary")).toContainText("50.00%");
    await expect(page.getByTestId("fb-postmgmt-result")).toContainText("종전 부과분 산입액");
    await expect(page.getByTestId("fb-postmgmt-confirm-needed")).toBeVisible();
  });

  test("조세포탈: 행위일 전 차단, 입력하면 계산. 2020 전 상속은 금액 없이 확인 필요", async ({ page }) => {
    await open(page, FB_2025);
    const card = page.getByTestId("violation-0");
    await card.getByText("조세포탈·회계부정 형 확정", { exact: true }).click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("행위일을 입력");
    await expect(calcButton(page)).toBeDisabled();
    await fillDate(page.getByTestId("fb-act-date-0"), "2025", "06", "01");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).not.toHaveText("0");

    await open(page, `${FB}&deathDate=2019-01-01&filingDeadline=2019-07-31`);
    await page.getByTestId("violation-0").getByText("조세포탈·회계부정 형 확정", { exact: true }).click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2023", "06", "01");
    await page.getByTestId("fb-postmgmt-pre2023-status").getByText("없음", { exact: true }).click();
    await expect(page.getByTestId("fb-postmgmt-input-error")).toContainText("확인 필요");
    await expect(calcButton(page)).toBeDisabled();
  });

  test("옛 링크의 ofz=1: 2024.2.29. 전 상속은 칸이 없고 면제하지 않는다", async ({ page }) => {
    await open(page, `${FB}&deathDate=2024-02-28&filingDeadline=2024-08-31&ofz=1`);
    await expect(page.getByText("기회발전특구 특례 (§15㉕)")).toHaveCount(0);
    await page.getByTestId("violation-0").getByText("가업 미종사", { exact: true }).click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2025", "06", "01");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).not.toHaveText("0");
    await expect(page.getByTestId("fb-postmgmt-result")).not.toContainText("기회발전특구");
  });

  test("기회발전특구: 업종 변경은 별표 업종 확인을 켜야 면제", async ({ page }) => {
    await open(page, `${FB_2025}&ofz=1`);
    const card = page.getByTestId("violation-0");
    await card.getByText("가업 미종사", { exact: true }).click();
    await card.getByText("주된 업종 변경", { exact: true }).click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).not.toHaveText("0");
    await page.getByTestId("ofz-listed-industry-0").getByRole("switch").click();
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).toHaveText("0");
  });

  test("단서가 있는 정당한 사유는 요건 확인을 켜야 면제", async ({ page }) => {
    await open(page, FB_2025);
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await page.getByLabel("상속개시일 현재 가업용자산 가액").fill("10000000000");
    await page.getByTestId("violation-0").getByLabel("이번에 처분한 자산의 가액").fill("5000000000");
    await page.getByTestId("justifiable-reason-0").selectOption("expropriation");
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).not.toHaveText("0");
    await page.getByTestId("proviso-met-0").getByRole("switch").click();
    await calcButton(page).click();
    await expect(page.getByTestId("fb-postmgmt-net")).toHaveText("0");
  });

  test("상속개시일을 고치는 도중(일 칸에 0부터 입력)에도 화면이 유지된다", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, FB_2025);
    await page.getByTestId("violation-0").getByText("조세포탈·회계부정 형 확정", { exact: true }).click();
    await fillDate(page.getByTestId("fb-violation-date-0"), "2026", "06", "01");
    await fillDate(page.getByTestId("fb-act-date-0"), "2025", "06", "01");
    const day = page.getByTestId("fb-death-date").getByLabel("일");
    await day.fill("");
    await day.pressSequentially("0");
    expect(errors).toEqual([]);
    await expect(page.getByRole("heading", { name: "가업상속공제 사후관리 시뮬레이터" })).toBeVisible();
  });

  test("같은 상속개시일을 다시 입력해도 직접 넣은 신고기한은 남는다", async ({ page }) => {
    await open(page, `${FB}&deathDate=2025-01-15&filingDeadline=2025-10-31`);
    const day = page.getByTestId("fb-death-date").getByLabel("일");
    await expect(day).toHaveValue("15");
    await day.fill("");
    await day.pressSequentially("15");
    const filing = dateAfter(page, "상속세 신고기한 (§67)");
    await expect(filing.getByLabel("월")).toHaveValue("10");
  });
});

test.describe("직접 넣은 신고기한 — 상속개시일을 바꿨다 되돌려도 화면과 계산이 같다", () => {
  for (const [name, url] of [
    ["가업", `${FB}&deathDate=2025-01-15`],
    ["영농", `${FP}&deathDate=2025-01-15`],
  ]) {
    test(name, async ({ page }) => {
      await open(page, url);
      const filing = dateAfter(page, "상속세 신고기한 (§67)");
      await fillDate(filing, "2025", "10", "31");
      const death = name === "가업" ? page.getByTestId("fb-death-date") : dateAfter(page, "상속개시일");
      const day = death.getByLabel("일");
      await day.fill("16");
      await day.fill("15");
      await expect(filing.getByLabel("월")).toHaveValue("10");
      await expect(filing.getByLabel("일")).toHaveValue("31");
    });
  }
});

test.describe("영농 사후관리 — 게이트·배선", () => {
  async function fillDisposal(page: Page) {
    await fillDate(dateAfter(page, "위반 발생일"), "2026", "06", "01");
    await page.getByLabel("처분한 영농상속재산 가액").fill("500000000");
    await page.getByLabel("영농상속받은 재산 전체 가액").fill("2000000000");
  }

  test("이자율이 비면 차단", async ({ page }) => {
    await open(page, FP_2025);
    await fillDisposal(page);
    await expect(calcButton(page)).toBeEnabled();
    await page.getByTestId("fp-interest-rate").fill("");
    await expect(page.getByText("이자율을 입력하세요.")).toBeVisible();
    await expect(calcButton(page)).toBeDisabled();
  });

  test("위반일·신고기한이 상속개시일보다 앞서면 차단", async ({ page }) => {
    await open(page, FP_2025);
    await fillDate(dateAfter(page, "위반 발생일"), "2024", "06", "01");
    await expect(page.getByTestId("fp-date-error")).toContainText("위반일은 상속개시일보다");
    await expect(calcButton(page)).toBeDisabled();
  });

  test("법인주식 처분: 가·나목 선택 전 차단, 해당 없음은 추징, 물납 + 최대주주는 면제, 단서 요건 확인", async ({ page }) => {
    await open(page, FP_2025);
    await fillDisposal(page);
    await page.getByText("법인주식 처분", { exact: true }).click();
    await expect(page.getByTestId("fp-stock-ground-required")).toBeVisible();
    await expect(calcButton(page)).toBeDisabled();
    await page.getByTestId("fp-maintains-major-shareholder").getByRole("switch").click();

    await page.getByText("가·나목에 해당하지 않음 (일반 매각 등)", { exact: true }).click();
    // 사유 선택을 거치며 처분 가액 칸의 값은 유지된다
    await calcButton(page).click();
    await expect(page.getByText("추징세액 (재계산 증가분)", { exact: true })).toBeVisible();

    await page.getByText("가목. 상속받은 주식의 물납", { exact: true }).click();
    await expect(page.getByTestId("postmgmt-disposal-values")).toHaveCount(0);
    await calcButton(page).click();
    await expect(page.getByText("✓ 추징 면제 (정당사유 인정)")).toBeVisible();

    await page.getByText("나목. 상속인 사망 (지위 승계)", { exact: true }).click();
    await calcButton(page).click();
    await expect(page.getByText("추징세액 (재계산 증가분)", { exact: true })).toBeVisible();
    await page.getByTestId("fp-stock-ground-proviso").getByRole("switch").click();
    await calcButton(page).click();
    await expect(page.getByText("✓ 추징 면제 (정당사유 인정)")).toBeVisible();
  });

  test("주식 사유를 고른 뒤 종사 중단으로 바꾸면 남은 선택은 계산에 쓰지 않는다", async ({ page }) => {
    await open(page, FP_2025);
    await fillDate(dateAfter(page, "위반 발생일"), "2026", "06", "01");
    await page.getByText("법인주식 처분", { exact: true }).click();
    await page.getByTestId("fp-maintains-major-shareholder").getByRole("switch").click();
    await page.getByText("가목. 상속받은 주식의 물납", { exact: true }).click();
    await page.getByText("영농 종사 중단", { exact: true }).click();
    await expect(page.getByText("법인주식 처분", { exact: true })).toHaveCount(0);
    await calcButton(page).click();
    await expect(page.getByText("추징세액 (재계산 증가분)", { exact: true })).toBeVisible();
  });

  test("상속개시일을 바꾸면 신고기한을 다시 계산한다", async ({ page }) => {
    await open(page, FP_2025);
    await dateAfter(page, "상속개시일").getByLabel("연도").fill("2024");
    const filing = dateAfter(page, "상속세 신고기한 (§67)");
    await expect(filing.getByLabel("연도")).toHaveValue("2024");
    await expect(filing.getByLabel("월")).toHaveValue("7");
  });

  test("같은 상속개시일을 다시 입력해도 직접 넣은 신고기한은 남는다", async ({ page }) => {
    await open(page, `${FP}&deathDate=2025-01-15&filingDeadline=2025-10-31`);
    const day = dateAfter(page, "상속개시일").getByLabel("일");
    await expect(day).toHaveValue("15");
    await day.fill("");
    await day.pressSequentially("15");
    await expect(dateAfter(page, "상속세 신고기한 (§67)").getByLabel("월")).toHaveValue("10");
  });
});
