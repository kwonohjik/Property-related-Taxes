import { test, expect, type Locator, type Page } from "@playwright/test";
import { fillDateAndVerify } from "./_helpers/tax-flow";
import { calcAndWaitResult } from "./_helpers/tax-flow";

/**
 * E2E: 증여로 보는 경우 — §45의4 사업기회 제공(당초 증여의제이익).
 * 손계산: 이익 10억 × 40% = 4억 − 법인세 상당액(2억 × 10억/20억 = 1억) = 3억 → ÷12 × 12 × 3 = 9억.
 */

/** 기본 입력(손계산 9억) — 칸에 이미 든 값을 다시 `fill`하면 CurrencyInput이 이어 붙으므로 다른 값은 여기서 덮어쓴다 */
const BASE_VALUES = { profit: "1000000000", taxComputed: "200000000", taxCredits: "0", corpIncome: "2000000000" };

async function fillBase(
  page: Page,
  date: [string, string, string],
  extra?: (dialog: Locator) => Promise<void>,
  base: Partial<typeof BASE_VALUES> = {},
) {
  const v = { ...BASE_VALUES, ...base };
  await page.goto("/calc/gift-deemed");
  await page.getByTestId("deemed-type-business_opportunity").click();
  const dialog = page.getByTestId("deemed-detail-dialog");
  const giftDate = dialog.getByTestId("deemed-gift-date");
  await giftDate.getByLabel("연도").fill(date[0]);
  await giftDate.getByLabel("월").fill(date[1]);
  await giftDate.getByLabel("일", { exact: true }).fill(date[2]);
  for (const id of ["bo-provider-related", "bo-provision-method"]) {
    const sw = dialog.getByTestId(id).getByRole("switch");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
  }
  await dialog.getByTestId("bo-division-profit").fill(v.profit);
  await dialog.getByTestId("bo-group-ratio").fill("40");
  await dialog.getByTestId("bo-donee-ratio").fill("40");
  await dialog.getByTestId("bo-corp-tax-computed").fill(v.taxComputed);
  await dialog.getByTestId("bo-corp-tax-credits").fill(v.taxCredits);
  await dialog.getByTestId("bo-corp-income").fill(v.corpIncome);
  if (extra) await extra(dialog);
  await page.getByTestId("deemed-detail-confirm").click();
}

/** 정산 신고 입력 — BS-1과 같은 값(제공일 2024.3.1. · 2025·2026 두 행 · 당초 9억·203,700,000) */
async function fillSettlement(dialog: Locator) {
  await dialog.getByTestId("bo-calc-settlement").click();
  await expect(dialog.getByTestId("bo-provision-date")).toBeVisible();
  const fillDate = async (testId: string, y: string, m: string, d: string) => {
    const box = dialog.getByTestId(testId);
    await box.getByLabel("연도").fill(y);
    await box.getByLabel("월").fill(m);
    await box.getByLabel("일", { exact: true }).fill(d);
  };
  await fillDate("bo-provision-date", "2024", "03", "01");
  const rows: [string, string, string, string][] = [
    ["2025", "800000000", "160000000", "1600000000"],
    ["2026", "600000000", "120000000", "1200000000"],
  ];
  for (const [i, [year, profit, tax, income]] of rows.entries()) {
    await dialog.getByTestId("bo-year-add").click();
    await expect(dialog.getByTestId(`bo-year-${i}`)).toBeVisible();
    await fillDate(`bo-year-${i}-end`, year, "12", "31");
    await dialog.getByTestId(`bo-year-${i}-division-profit`).fill(profit);
    await dialog.getByTestId(`bo-year-${i}-corp-tax`).fill(tax);
    await dialog.getByTestId(`bo-year-${i}-corp-credits`).fill("0");
    await dialog.getByTestId(`bo-year-${i}-corp-income`).fill(income);
  }
  await dialog.getByTestId("bo-initial-value").fill("900000000");
  await dialog.getByTestId("bo-initial-tax-paid").fill("203700000");
}

test.describe("증여로 보는 경우 — §45의4 사업기회 제공", () => {
  test("이익 10억·지분 40%·법인세 상당액 1억·12개월 → 9억 + 산출근거", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await expect(page.getByTestId("bo-r-share-profit")).toContainText("400,000,000");
    await expect(page.getByTestId("bo-r-corp-tax")).toContainText("100,000,000");
    // 별지 제10호의4서식(본표)·부표3 — 접힌 상태에서 펼쳐 금액 칸 확인
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104b-15-1")).toHaveText("1,000,000,000");
    await expect(form.getByTestId("bo104b-21")).toHaveText("900,000,000");
    await expect(form.getByTestId("bo104-22")).toHaveText("900,000,000");
  });

  test("간접보유비율 4% → 신고서 ⑳ 직접 36%·간접 4% · ㉒ 직접 810,000,000·간접 90,000,000 (세액 계산은 합계 40% 그대로)", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-donee-indirect-ratio").fill("4");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-20-direct")).toHaveText("36%");
    await expect(form.getByTestId("bo104-20-indirect")).toHaveText("4%");
    await expect(form.getByTestId("bo104-22-direct")).toHaveText("810,000,000");
    await expect(form.getByTestId("bo104-22-indirect")).toHaveText("90,000,000");
  });

  test("증여세 결과 화면(당초 신고) — 이관 후 별지 제10호의4서식 ㉒ 직접·간접 행 · ㉓ 900,000,000", async ({ page }) => {
    test.setTimeout(120_000);
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-donee-indirect-ratio").fill("4");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    await page.getByTestId("deemed-to-wizard").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await fillDateAndVerify(page, { year: "2024", month: "12", day: "31" });
    await page.locator("select").first().selectOption("father");
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /^다음/ }).click();
    await page.getByRole("button", { name: /^다음/ }).click();
    await calcAndWaitResult(page, { taxType: "gift" });
    const form = page.getByTestId("bo104-gift-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-22-direct")).toHaveText("810,000,000");
    await expect(form.getByTestId("bo104-22-indirect")).toHaveText("90,000,000");
    await expect(form.getByTestId("bo104-23")).toHaveText("900,000,000");
  });

  test("손익 명세로 계산 — 부문 1,020,000,000 + 10,000,000 − 30,000,000 = 10억 → 9억 · 부표4·부표3 ⑬⑭ 채움", async ({ page }) => {
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-input-statement").click();
      const fill: [string, string][] = [
        ["bo-st-total-sales", "3000000000"],
        ["bo-st-total-cost", "1500000000"],
        ["bo-st-total-sga", "300000000"],
        ["bo-st-division-sales", "2000000000"],
        ["bo-st-division-cost", "800000000"],
        ["bo-st-division-sga", "180000000"],
        ["bo-st-adj-plus", "10000000"],
        ["bo-st-adj-minus", "30000000"],
      ];
      for (const [id, v] of fill) await dialog.getByTestId(id).fill(v);
      await expect(dialog.getByTestId("bo-st-computed")).toContainText("1,000,000,000원");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104b-13-1")).toHaveText("1,020,000,000");
    await expect(form.getByTestId("bo104b-14m-1")).toHaveText("30,000,000");
    await expect(form.getByTestId("bo104b-15-1")).toHaveText("1,000,000,000");
    await expect(form.getByTestId("bo104d-1-5-total")).toHaveText("1,200,000,000");
    await expect(form.getByTestId("bo104d-1-5-div")).toHaveText("1,020,000,000");
  });

  test("주주 명부로 계산 — 김일감 직접 40 + ㈜반포 경유 4 = 44% · 부표1·2 채움 (국세청 2026 사례 1)", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2025", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-ratio-roster").click();
      await expect(dialog.getByTestId("bo-group-ratio")).toHaveCount(0);

      const rows: [string, string, string, boolean][] = [
        ["김일감", "self", "40", false],
        ["정배우", "relative", "30", false],
        ["㈜반포", "other", "10", true],
        ["기타", "other", "20", false],
      ];
      for (const [i, [name, rel, pct, corp]] of rows.entries()) {
        await dialog.getByTestId("bo-rs-add").click();
        await dialog.getByTestId(`bo-rs-name-${i}`).fill(name);
        if (corp) await dialog.getByTestId(`bo-rs-kind-${i}`).selectOption("corp");
        else await dialog.getByTestId(`bo-rs-relation-${i}`).selectOption(rel);
        await dialog.getByTestId(`bo-rs-direct-${i}`).fill(pct);
      }
      await dialog.getByTestId("rc-add-intermediary").click();
      const node = dialog.getByTestId("rc-int-row-0");
      await node.getByLabel("간접출자법인 1 법인주주").selectOption({ label: "㈜반포" });
      await node.getByPlaceholder("수혜법인 지분율").fill("10");
      for (const [k, owner] of ["김일감", "정배우"].entries()) {
        await node.getByRole("button", { name: "+ 개인소유주 추가" }).click();
        await node.getByLabel(`간접출자법인 1 소유주 ${k + 1}`).selectOption({ label: owner });
        await node.getByPlaceholder("소유 지분율").nth(k).fill("40");
      }
      await dialog.getByTestId("bo-roster-donee").selectOption({ label: "김일감" });
      await expect(dialog.getByTestId("bo-roster-group")).toHaveText("78%");
      await expect(dialog.getByTestId("bo-roster-donee-total")).toHaveText("44%");
      await expect(dialog.getByTestId("bo-roster-donee-direct")).toHaveText("40%");
      await expect(dialog.getByTestId("bo-roster-donee-indirect")).toHaveText("4%");
      await dialog.getByTestId("bo-dividend-toggle").getByRole("switch").click();
      await dialog.getByTestId("bo-dividend-income").fill("205650000");
      await dialog.getByTestId("bo-distributable-profit").fill("2000000000");
    }, { profit: "2850000000", taxComputed: "350000000", taxCredits: "10000000", corpIncome: "2200000000" }); // 책자 사례 1
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("2,536,350,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo101-person-0-total")).toHaveText("44%");
    await expect(form.getByTestId("bo101-person-0-indirect")).toHaveText("4%");
    await expect(form.getByTestId("bo101-person-1-total")).toHaveText("34%");
    await expect(form.getByTestId("bo101-person-sum-total")).toHaveText("78%");
    await expect(form.getByTestId("bo101-controller")).toHaveText("김일감");
    await expect(form.getByTestId("bo101-ind-0-ratio")).toHaveText("4%");
    await expect(form.getByTestId("bo101-26")).toHaveText("해당 없음"); // 부표1 ㉖ — 과세되는 서식은 제공법인이 제외 법인이 아니다
    await expect(form.getByTestId("bo104-20-direct")).toHaveText("40%");
    await expect(form.getByTestId("bo104-20-indirect")).toHaveText("4%");
  });

  test("인적사항 — 입력 → 사업기회 결과 서식 ②~⑯ → 증여세 결과 서식 · 증여세 계산 요청 본문에는 주민등록번호가 없다", async ({ page }) => {
    test.setTimeout(120_000);
    const RRN = "800101-1234567";
    const giftBodies: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && /\/api\/calc\/gift(?!-deemed)/.test(req.url())) giftBodies.push(req.postData() ?? "");
    });
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-id-donee-name").fill("홍길동");
      await dialog.getByTestId("bo-id-donee-rrn").fill(RRN);
      await dialog.getByTestId("bo-id-donee-address").fill("서울 중구 세종대로 110");
      await dialog.getByTestId("bo-id-provider-name").fill("㈜제공 외 1");
      await dialog.getByTestId("bo-id-provider-bizno").fill("111-11-11111");
      await dialog.getByTestId("bo-id-beneficiary-name").fill("㈜수혜");
      await dialog.getByTestId("bo-id-beneficiary-bizno").fill("222-22-22222");
      await dialog.getByTestId("bo-id-kind-midsize").click();
      await dialog.getByTestId("bo-id-agent-name").fill("세무법인 가나");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    // 사업기회 결과 화면의 같은 서식
    const deemed = page.getByTestId("bo104-section");
    await deemed.getByRole("button", { name: /펼치기/ }).click();
    await expect(deemed.getByTestId("bo104-id-②")).toHaveText("홍길동");
    await expect(deemed.getByTestId("bo104-id-③")).toHaveText(RRN);
    await expect(deemed.getByTestId("bo104-id-⑥")).toHaveText("㈜제공 외 1");
    await expect(deemed.getByTestId("bo104-id-⑪")).toHaveText("1.상호[ ], 2.일반[ ], 3.중견[○], 4.중소[ ]");
    await expect(deemed.getByTestId("bo104b-1")).toHaveText("㈜수혜");
    // 증여세 마법사로 이관 → 결과
    await page.getByTestId("deemed-to-wizard").click();
    await page.waitForURL(/gift-tax/, { timeout: 20_000 });
    await fillDateAndVerify(page, { year: "2024", month: "12", day: "31" });
    await page.locator("select").first().selectOption("father");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^다음/ }).click();
    await calcAndWaitResult(page, { taxType: "gift" });
    const form = page.getByTestId("bo104-gift-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-id-②")).toHaveText("홍길동");
    await expect(form.getByTestId("bo104-id-③")).toHaveText(RRN);
    await expect(form.getByTestId("bo104-id-⑩")).toHaveText("222-22-22222");
    await expect(form.getByTestId("bo104-id-⑫")).toHaveText("세무법인 가나");
    await expect(form.getByTestId("bo104-23")).toHaveText("900,000,000");
    // 증여세 계산 요청은 갔고(비어 있지 않고), 그 본문에 주민등록번호·성명이 없다
    expect(giftBodies.length).toBeGreaterThan(0);
    for (const b of giftBodies) {
      expect(b).not.toContain(RRN);
      expect(b).not.toContain("홍길동");
      expect(b).not.toContain("businessOpportunityIdentity");
    }
  });

  test("인적사항 × 주주 명부 — 수증자 성명·번호는 명부 행에서, 부표1 ⑦ 번호 칸", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2025", "12", "31"], async (dialog) => {
      await dialog.getByTestId("bo-ratio-roster").click();
      const rows: [string, string, string, boolean][] = [
        ["김일감", "self", "40", false],
        ["정배우", "relative", "30", false],
        ["㈜반포", "other", "10", true],
        ["기타", "other", "20", false],
      ];
      for (const [i, [name, rel, pct, corp]] of rows.entries()) {
        await dialog.getByTestId("bo-rs-add").click();
        await dialog.getByTestId(`bo-rs-name-${i}`).fill(name);
        if (corp) await dialog.getByTestId(`bo-rs-kind-${i}`).selectOption("corp");
        else await dialog.getByTestId(`bo-rs-relation-${i}`).selectOption(rel);
        await dialog.getByTestId(`bo-rs-direct-${i}`).fill(pct);
      }
      await dialog.getByTestId("bo-roster-donee").selectOption({ label: "김일감" });
      // 명부 모드 — 수증자 성명·주민번호 입력은 없고 명부 행마다 번호 칸이 있다
      await expect(dialog.getByTestId("bo-id-donee-name")).toHaveCount(0);
      const nos = dialog.locator('[data-testid^="bo-id-rosterno-"]');
      await expect(nos).toHaveCount(4);
      await nos.nth(0).fill("800101-1111111");
      await nos.nth(2).fill("444-44-44444");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-id-②")).toHaveText("김일감");
    await expect(form.getByTestId("bo104-id-③")).toHaveText("800101-1111111");
    await expect(form.getByTestId("bo101-holder-0-idno")).toHaveText("800101-1111111");
    await expect(form.getByTestId("bo101-holder-2-idno")).toHaveText("444-44-44444");
    await expect(form.getByTestId("bo101-holder-1-idno")).toHaveText("");
  });

  test("개시사업연도 2016.1.1.~12.31.(2016 시행본 구간) → 현행과 같은 9억", async ({ page }) => {
    await fillBase(page, ["2016", "12", "31"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("900,000,000");
  });

  test("개시사업연도 종료일 2016.6.30.(2016.1.1. 전 시작) → 계산하지 않음(시기 차단)", async ({ page }) => {
    await fillBase(page, ["2016", "06", "30"]);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-detail-dialog")).toBeVisible();
    await expect(page.getByTestId("deemed-detail-error")).toContainText("계산하지 않습니다");
  });

  test("재산세제과-354 — 개시사업연도 이익 0: 당초는 「증여세 미적용」 + 정산 안내, 정산 신고(당초 0원)로 계산하면 정산증여의제이익 10억 · 추가 납부 232,800,000", async ({ page }) => {
    test.setTimeout(120_000);
    const ZERO = { profit: "0", taxComputed: "0", taxCredits: "0", corpIncome: "0" };
    // 1) 당초 신고 — 이익 0이면 증여세 미적용이지만 정산 때 과세될 수 있다는 안내가 같이 나온다
    await fillBase(page, ["2024", "12", "31"], undefined, ZERO);
    await page.getByTestId("deemed-calc-btn").click();
    const box = page.getByTestId("deemed-exclusion");
    await expect(box).toContainText("증여세 미적용: 증여의제이익이 없습니다");
    await expect(box).toContainText("재산세제과-354");
    await expect(box).toContainText("정산 신고");
    // 2) 같은 입력을 정산 신고로 — 개시사업연도 이익 0 · 당초 0원 · 이후 두 해 이익 15억
    await page.getByTestId("deemed-edit-btn").click();
    const dialog = page.getByTestId("deemed-detail-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("bo-calc-settlement").click();
    await expect(dialog.getByTestId("bo-provision-date")).toBeVisible();
    const fillDate = async (testId: string, y: string, m: string, d: string) => {
      const b = dialog.getByTestId(testId);
      await b.getByLabel("연도").fill(y);
      await b.getByLabel("월").fill(m);
      await b.getByLabel("일", { exact: true }).fill(d);
    };
    await fillDate("bo-provision-date", "2024", "03", "01");
    for (const [i, year] of ["2025", "2026"].entries()) {
      await dialog.getByTestId("bo-year-add").click();
      await fillDate(`bo-year-${i}-end`, year, "12", "31");
      await dialog.getByTestId(`bo-year-${i}-division-profit`).fill("1500000000");
      await dialog.getByTestId(`bo-year-${i}-corp-tax`).fill("200000000");
      await dialog.getByTestId(`bo-year-${i}-corp-credits`).fill("0");
      await dialog.getByTestId(`bo-year-${i}-corp-income`).fill("3000000000");
    }
    await dialog.getByTestId("bo-initial-value").fill("0");
    await dialog.getByTestId("bo-initial-tax-paid").fill("0");
    await page.getByTestId("deemed-detail-confirm").click();
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("1,000,000,000");
    await expect(page.getByTestId("bo-r-s-additional")).toContainText("232,800,000");
    await expect(page.getByTestId("bo-r-s-zero-initial-notice")).toContainText("재산세제과-354");
  });

  test("정산 신고 — 2025·2026 이익 감소 → 정산 7.2억 · 환급 52,380,000", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2024", "12", "31"], fillSettlement);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("720,000,000");
    await expect(page.getByTestId("bo-r-s-tax")).toContainText("151,320,000");
    await expect(page.getByTestId("bo-r-s-refund")).toContainText("52,380,000");
    // 정산 본표: ㉖ 정산 산출세액 156,000,000 < ㉗ 당초 9억의 산출세액 210,000,000 → 환급이라 ㉛ 빈칸
    const form = page.getByTestId("bo104-section");
    await form.getByRole("button", { name: /펼치기/ }).click();
    await expect(form.getByTestId("bo104-26")).toHaveText("156,000,000");
    await expect(form.getByTestId("bo104-27")).toHaveText("210,000,000");
    await expect(form.getByTestId("bo104-31")).toHaveText("");
    await expect(page.getByTestId("deemed-to-wizard")).toHaveCount(0);
  });

  test("정산 신고서 PDF — 「정산 신고서 PDF」 버튼이 별지 제10호의4서식 PDF를 실제로 내려받는다(파일명 = 정산사업연도 종료일)", async ({ page }) => {
    test.setTimeout(180_000);
    // 폰트 CDN은 E2E 우회 헤더가 CORS에 걸려 route에서 뗀다(transfer-pdf-head-rows.spec.ts와 같은 방식)
    await page.route("https://cdn.jsdelivr.net/**", async (r) => {
      const h = { ...r.request().headers() };
      for (const k of Object.keys(h)) if (k.startsWith("x-e2e")) delete h[k];
      await r.continue({ headers: h });
    });
    await fillBase(page, ["2024", "12", "31"], fillSettlement);
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("deemed-result-value")).toContainText("720,000,000");
    const btn = page.getByTestId("bo104-pdf-button");
    await expect(btn).toHaveText("📄 정산 신고서 PDF", { timeout: 120_000 });
    await expect(btn).toHaveAttribute("href", /^blob:/); // 주소가 붙은 뒤에만 눌러야 내려받아진다
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), btn.click()]);
    expect(download.suggestedFilename()).toBe("별지제10호의4_정산신고_2026-12-31.pdf");
  });

  test("정산 × §45의3 동시적용연도 이익 10억 → 큰 금액 10억 기준 · 추가 납부 29,100,000 (재산세제과-882)", async ({ page }) => {
    test.setTimeout(90_000);
    await fillBase(page, ["2024", "12", "31"], async (dialog) => {
      await fillSettlement(dialog);
      const sw = dialog.getByTestId("bo-settle-453-toggle").getByRole("switch");
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "true");
      await dialog.getByTestId("bo-settle-453-profit").fill("1000000000");
    });
    await page.getByTestId("deemed-calc-btn").click();
    await expect(page.getByTestId("bo-r-s-value")).toContainText("720,000,000");
    await expect(page.getByTestId("bo-r-s-applied")).toContainText("1,000,000,000");
    await expect(page.getByTestId("bo-r-s-tax")).toContainText("232,800,000");
    await expect(page.getByTestId("bo-r-s-additional")).toContainText("29,100,000");
  });
});
