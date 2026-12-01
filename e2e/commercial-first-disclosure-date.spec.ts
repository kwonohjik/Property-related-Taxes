/**
 * 상가·오피스텔 §164⑥ 자산별 최초고시일(`cbFirstDisclosureDate`) 브라우저 E2E — PR #3820 (리뷰 2026-11 G-12 (b)).
 *
 * 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한」 — 종전 2005-01-01 고정을 칸으로 바꿨다.
 * 시드는 최초고시일을 **비워 둔** 상가 자산이고, 날짜 칸 입력과 「세금 계산하기」 클릭은 화면에서 한다.
 * 입력 세트는 route anchor(`__tests__/api/transfer.route.commercial-first-disclosure.anchor.test.ts`)와 같다:
 *   양도가 5억 · 양도 2026-05-01 · 전용 60 + 공용 20㎡ · 대지 20㎡ · 양도시 호별 3,000,000/㎡ · 최초고시 호별 2,500,000/㎡ ·
 *   취득시·최초고시시 토지 2,000,000/㎡ · 건물 6천만 원(두 시점 합계 모두 1억 → §164⑧ 준용) · B 9천만 원 · D 12(기본).
 *   취득 2015-06-01 + 최초고시 2023-01-01 → C=92 → 환산취득가 378,787,877 / 취득 2004-06-01 + 2005-01-01 → 390,625,002(종전과 같다).
 *
 *   S1 취득 2015(2005 이후) · 호별 고시 전 취득 → 날짜 칸이 보이고 비우면 ⑧이 막는다
 *   S2 2023-01-01 입력 → 환산취득가 378,787,877 (2004 취득도 같은 날짜로 같은 값 — 날짜가 계산에 반영)
 *   S3 최초고시일 = 취득일 · 양도일 뒤 · 2005-01-01 전 → 각각 경고 + ⑧ 차단
 *   S4 취득 2004-06-01 + 2005-01-01 → 종전과 같은 390,625,002
 *   S5 상속 취득 상가 섹션 — 선택 칸 · 안내 · 한 글자씩 타이핑해도 칸이 끊기지 않는다 · 날짜가 8칸을 연다
 *   S6 호별 고시가 조회 모달 — 첫 고시일로 날짜 칸 채움 · 양도일 뒤 첫 고시는 안내만(채우지 않음)
 *
 * worktree 실행: E2E_PORT=3xxx npx playwright test e2e/commercial-first-disclosure-date.spec.ts
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { fillDateAndVerify } from "./_helpers/tax-flow";

const TRANSFER_DATE = "2026-05-01";
const MISSING_MSG = "이 자산의 기준시가 최초 고시일(해당 자산에 대하여 국세청장이 최초로 고시한 날)을 입력하세요";

/** route anchor의 상가 환산 시료 — 최초고시일(`cbFirstDisclosureDate`)은 비워 둔다. */
const CB_BASE = {
  addressJibun: "서울 강남구 테스트동 1-1",
  assetKind: "commercial_building",
  acquisitionCause: "purchase",
  actualSalePrice: "500000000",
  useEstimatedAcquisition: true,
  cbEra: "pre_disclosure",
  cbFirstDisclosureDate: "",
  cbExclusiveArea: "60",
  cbSharedArea: "20",
  cbLandArea: "20",
  cbUnitPriceAtTransfer: "3000000",
  cbUnitPriceAtFirstOrAcq: "2500000",
  cbLandPricePerSqmAtTransfer: "3000000",
  cbLandPricePerSqmAtAcq: "2000000",
  cbLandPricePerSqmAtFirst: "2000000",
  cbBuildingStdPriceAtAcq: "60000000",
  cbBuildingStdPriceAtFirst: "60000000",
  cbBuildingStdPriceAtTransfer: "70000000",
  cbPrevStdPriceSum: "90000000",
};

async function seedAndOpen(page: Page, assetOver: Record<string, unknown>, formOver: Record<string, unknown> = {}) {
  const seed = {
    state: {
      formData: {
        assets: [{ ...makeDefaultAsset(1), ...CB_BASE, ...assetOver }],
        transferDate: TRANSFER_DATE,
        filingDate: "2026-06-30",
        contractTotalPrice: "500000000",
        totalTransferExpense: "0",
        householdHousingCount: "0",
        isOneHousehold: false,
        householdNoOtherHousesConfirmed: true,
        householdNoPresaleRightsConfirmed: true,
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
        isUnregistered: false,
        ...formOver,
      },
      pendingMigration: false,
    },
    version: 0,
  };
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), seed);
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  // hydration 전 입력 유실 방지(e2e/CLAUDE.md §6) — 폼 입력칸에 React fiber가 붙을 때까지 기다린다.
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await expandAssetSection(page, 3);
}

const estimatedField = (page: Page) => page.getByTestId("cb-first-disclosure-estimated");
const inheritanceField = (page: Page) => page.getByTestId("cb-first-disclosure-inheritance");

async function setDate(page: Page, scope: Locator, ymd: string) {
  const [year, month, day] = ymd.split("-");
  await fillDateAndVerify(page, { year, month: String(Number(month)), day: String(Number(day)) }, { scope });
}

/** 「세금 계산하기」까지 — 가산세 단계로 이동 후 클릭(선례: commercial-inheritance-164-6-max). */
async function clickCalc(page: Page) {
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  await page.getByRole("button", { name: "세금 계산하기" }).click();
}

async function expectResult(page: Page) {
  await page.getByText("신고서 양식", { exact: false }).first().waitFor({ timeout: 30_000 });
}

/** ⑧ 차단 — 결과로 가지 못하고 `validation-issues` 패널에 사유가 뜬다(입력칸 경고와 별개로 패널 안에서 단언). */
async function expectBlocked(page: Page, message: string | RegExp) {
  const panel = page.getByTestId("validation-issues");
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(panel).toContainText("입력 확인이 필요합니다");
  await expect(panel).toContainText(message);
  await expect(page.getByText("신고서 양식", { exact: false })).toHaveCount(0);
}

test.describe("상가 §164⑥ 자산별 최초고시일", () => {
  const pageErrors: string[] = [];
  test.beforeEach(({ page }) => {
    test.setTimeout(120_000);
    pageErrors.length = 0;
    page.on("pageerror", (e) => pageErrors.push(e.message));
  });
  test.afterEach(() => {
    expect(pageErrors, "화면 예외(pageerror)").toEqual([]);
  });

  test("S1: 취득 2015(2005 이후)·호별 고시 전 취득 → 날짜 칸이 보이고, 비우면 ⑧이 막는다", async ({ page }) => {
    await seedAndOpen(page, { acquisitionDate: "2015-06-01" });

    const field = estimatedField(page);
    await expect(field).toBeVisible();
    await expect(field.locator("input")).toHaveCount(3); // 연·월·일
    await expect(field.getByText("이 자산의 기준시가 최초 고시일")).toBeVisible();
    // 미입력은 경고로 데려가지 않는다 — 차단은 ⑧이 한다
    await expect(page.getByTestId("cb-first-disclosure-warning")).toHaveCount(0);
    // 2005를 대신 채우지 않는다 — 라벨은 꼬리표 없는 「최초고시」
    await expect(page.getByText("최초고시 ㎡당 호별고시가")).toBeVisible();

    await clickCalc(page);
    await expectBlocked(page, MISSING_MSG);

    // 패널의 항목을 누르면 그 입력칸으로 이동한다(막다른 길 없음)
    await page.getByTestId("validation-issues").getByRole("button", { name: MISSING_MSG, exact: false }).click();
    await expect(field.locator("input").first()).toBeInViewport();
  });

  test("S2: 최초고시일 2023-01-01 → 차단이 풀리고 환산취득가 378,787,877 (C=92)", async ({ page }) => {
    await seedAndOpen(page, { acquisitionDate: "2015-06-01" });
    await setDate(page, estimatedField(page), "2023-01-01");
    await expect(page.getByTestId("cb-first-disclosure-warning")).toHaveCount(0);
    // 라벨·일괄 계산기가 날짜를 따른다
    await expect(page.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeVisible();

    await clickCalc(page);
    await expectResult(page);

    await expect(page.getByRole("row", { name: /취득가액.*378,787,877/ }).first()).toBeVisible();
    await expect(page.getByText("환산취득가 합계", { exact: false }).first()).toBeVisible();
    await expect(page.getByText(/양도가\(500,000,000\) - 취득가\(378,787,877\)/).first()).toBeVisible();
    await expect(page.getByText("최초고시시(2023-01-01)", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("416,666,666")).toHaveCount(0); // C 미주입(종전 2005 고정) 값이 아니다
  });

  test("S2b: 취득 2004-06-01도 날짜 2023-01-01이면 378,787,877 — 날짜가 계산에 반영된다(2005면 390,625,002)", async ({ page }) => {
    await seedAndOpen(page, { acquisitionDate: "2004-06-01" });
    await setDate(page, estimatedField(page), "2023-01-01");
    await clickCalc(page);
    await expectResult(page);
    await expect(page.getByRole("row", { name: /취득가액.*378,787,877/ }).first()).toBeVisible();
    await expect(page.getByText("390,625,002")).toHaveCount(0);
  });

  test("S3: 최초고시일 = 취득일 · 양도일 뒤 · 2005-01-01 전 → 경고 + ⑧ 차단", async ({ page }) => {
    await seedAndOpen(page, { acquisitionDate: "2015-06-01" });
    const field = estimatedField(page);
    const warning = page.getByTestId("cb-first-disclosure-warning");
    const cases: Array<{ date: string; warn: string; panel: string }> = [
      // 양도일 뒤 — 설계상 제한(바로 다음 사례와 패널 문구가 달라 직전 패널이 남아 통과하는 일이 없다)
      { date: "2026-05-02", warn: "양도일까지", panel: "2005.1.1.(이 계산기가 가진 고시 자료의 최초 고시일)부터 양도일까지" },
      // 취득 당시 이미 고시(§164⑥ 대상 아님)
      { date: "2015-06-01", warn: "같거나 그 뒤", panel: "취득일이 최초 고시일과 같거나 그 뒤입니다" },
      // 2005-01-01 전
      { date: "2004-12-31", warn: "양도일까지", panel: "2005.1.1.(이 계산기가 가진 고시 자료의 최초 고시일)부터 양도일까지" },
    ];
    for (const c of cases) {
      await setDate(page, field, c.date);
      await expect(warning).toContainText(c.warn);
      // 같은 사유로 계산도 막힌다(UI 통과 ↔ ⑧ 차단 모순 없음) — 패널 안 문구로 단언
      await clickCalc(page);
      await expectBlocked(page, c.panel);
    }
    // 유효한 날짜로 고치면 경고가 사라진다
    await setDate(page, field, "2023-01-01");
    await expect(warning).toHaveCount(0);
  });

  test("S4: 취득 2004-06-01 + 최초고시일 2005-01-01 → 종전과 같은 390,625,002 (회귀 0)", async ({ page }) => {
    await seedAndOpen(page, { acquisitionDate: "2004-06-01" });
    await setDate(page, estimatedField(page), "2005-01-01");
    // 종전 라벨 「(2005)」
    await expect(page.getByText("최초고시(2005) ㎡당 호별고시가")).toBeVisible();
    await clickCalc(page);
    await expectResult(page);
    await expect(page.getByRole("row", { name: /취득가액.*390,625,002/ }).first()).toBeVisible();
    await expect(page.getByText("378,787,877")).toHaveCount(0);
  });

  test("S5: 상속 취득 상가 — 선택 칸·안내가 보이고, 연도를 한 글자씩 쳐도 칸이 끊기지 않으며, 날짜가 8칸을 연다", async ({ page }) => {
    await seedAndOpen(page, {
      acquisitionCause: "inheritance",
      acquisitionDate: "2015-06-01", // 상속개시일 — 2005 이후라 날짜가 없으면 §164⑥ 비교 구간 밖
      inheritanceStartDate: "2015-06-01",
      decedentAcquisitionDate: "1995-01-01",
      inheritanceAssetKind: "land",
      publishedValueAtInheritance: "100000000",
      useEstimatedAcquisition: false,
    });

    const field = inheritanceField(page);
    await expect(field).toBeVisible();
    await expect(field.getByText("이 상가의 기준시가 최초 고시일 (선택)")).toBeVisible();
    const note = page.getByTestId("cb164-6-entry-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("비워 두면 이 비교는 하지 않고");
    await expect(note).toContainText("평가액만 적용합니다");
    // 8칸은 닫혀 있다
    await expect(page.getByText("최초고시 ㎡당 호별고시가")).toHaveCount(0);

    // 연도를 한 글자씩 — 칸(노드)이 사라지거나 다시 마운트되지 않고 입력이 끊기지 않는다
    const year = field.getByLabel("연도");
    const handle = await year.elementHandle();
    await year.click();
    let typed = "";
    for (const ch of "2023") {
      await page.keyboard.type(ch);
      typed += ch;
      await expect(field).toHaveCount(1);
      await expect(year).toHaveValue(typed);
      // 4자리가 차면 포커스가 월 칸으로 넘어가는 것이 DateInput 설계다 — 그 전 글자까지는 같은 노드가 포커스를 쥔 채 남는다
      expect(await handle!.evaluate((el, last) => el.isConnected && (last || document.activeElement === el), typed.length === 4)).toBe(true);
    }
    await field.getByLabel("월").fill("1");
    await field.getByLabel("일").fill("1");
    // 날짜가 구간을 넓혀 8칸이 열리고 안내 문단은 닫힌다 — 라벨은 날짜를 따른다
    await expect(page.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeVisible();
    await expect(note).toHaveCount(0);
    await expect(inheritanceField(page)).toHaveCount(1);

    // 열린 뒤 연도를 지우고 다시 치는 동안에도(날짜가 비어 8칸이 접혔다 다시 열린다) 같은 칸·같은 입력
    const handle2 = await field.getByLabel("연도").elementHandle();
    await field.getByLabel("연도").fill("");
    // 연도가 비면 경계가 2005로 돌아가 8칸은 접힌다 — 그래도 날짜 칸은 그 노드 그대로다
    await expect(page.getByTestId("cb164-6-entry-note")).toBeVisible();
    await field.getByLabel("연도").click();
    let typed2 = "";
    for (const ch of "2024") {
      await page.keyboard.type(ch);
      typed2 += ch;
      expect(await handle2!.evaluate((el, last) => el.isConnected && (last || document.activeElement === el), typed2.length === 4)).toBe(true);
    }
    await expect(field.getByLabel("연도")).toHaveValue("2024");
    await expect(page.getByText("최초고시(2024-01-01) ㎡당 호별고시가")).toBeVisible();
  });

  // ── S6 호별 고시 조회 모달 — /api/address/commercial-standard-price 는 page.route로 mock(산출 파티션은 CI에 없다) ──
  const PNU = "4613010100100010000";
  // 시드 값(2,500,000·3,000,000 등)과 겹치지 않는 값 — 모달이 실제로 채웠는지 구분한다
  const unitPrices = (dates: string[]) =>
    Object.fromEntries(dates.map((d, i) => [d, { price: 2_610_000 + i * 720_000, ea: 59.5, sa: 19.5 }]));
  async function mockStdPrice(page: Page, availableDates: string[], unitDates: string[]) {
    const requested: string[] = [];
    await page.route("**/api/address/commercial-standard-price**", (route) => {
      const dates = (new URL(route.request().url()).searchParams.get("dates") ?? "").split(",").filter(Boolean);
      requested.push(dates.join(","));
      const dateStatus: Record<string, string> = {};
      const prices: Record<string, { price: number; ea: number; sa: number }> = {};
      for (const d of dates) {
        if (!availableDates.includes(d)) {
          dateStatus[d] = "no_notice";
        } else if (unitDates.includes(d)) {
          dateStatus[d] = "ok";
          prices[d] = unitPrices(unitDates)[d];
        } else {
          dateStatus[d] = "unit_not_found";
        }
      }
      const units = Object.keys(prices).length
        ? [{ key: "1(단일)|4|1|1", buildingName: "테스트빌딩", dong: "1(단일)", floorClass: "지상", floor: "1", ho: "1", kind: "상가", prices }]
        : [];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, dateStatus, availableDates, units }) });
    });
    return requested;
  }

  test("S6a: 조회 모달 — 이 호의 첫 고시일(2023-01-01)로 최초고시일 칸이 채워진다", async ({ page }) => {
    // 지방 사례 — 2005~2022 고시 없음, 첫 고시 2023-01-01
    await mockStdPrice(page, ["2023-01-01", "2025-01-01"], ["2023-01-01", "2025-01-01"]);
    await seedAndOpen(page, { acquisitionDate: "2015-06-01", addressPnu: PNU });
    await expect(estimatedField(page).getByLabel("연도")).toHaveValue("");

    await page.getByTestId("cb-stdprice-lookup-open").click();
    const modal = page.getByRole("dialog").filter({ hasText: "호별 고시가 조회" });
    await expect(modal).toBeVisible();
    await page.getByTestId("cb-stdprice-unit-4__1__1").click();
    // 최초고시 시점은 2005 고정이 아니라 그 시군구의 첫 고시일이다
    await expect(page.getByTestId("cb-stdprice-first-date-notice")).toContainText("2023-01-01");
    await expect(modal.getByText(/최초고시\(2023-01-01\)/).first()).toBeVisible();
    await page.getByTestId("cb-stdprice-apply").click();
    await expect(modal).toBeHidden();

    // 적용 → 날짜 칸이 그 호의 첫 고시일로, 최초고시 ㎡당 가액이 그 고시분 값으로 채워진다
    const field = estimatedField(page);
    await expect(field.getByLabel("연도")).toHaveValue("2023");
    await expect(field.getByLabel("월")).toHaveValue("1");
    await expect(field.getByLabel("일")).toHaveValue("1");
    await expect(page.getByText("최초고시(2023-01-01) ㎡당 호별고시가")).toBeVisible();
    await expect(page.getByTestId("cb-first-disclosure-warning")).toHaveCount(0);
    await expect(page.locator('input[value="2,610,000"]')).toHaveCount(1); // 최초고시 ㎡당(2023-01-01 고시분)
    await expect(page.locator('input[value="3,330,000"]')).toHaveCount(1); // 양도시 ㎡당(2025-01-01 고시분)

    // 모달이 채운 값 그대로 계산까지 간다 — 막히지 않고, 결과가 그 날짜 기준 최초고시시로 표기된다
    await clickCalc(page);
    await expectResult(page);
    await expect(page.getByText("최초고시시(2023-01-01)", { exact: true }).first()).toBeVisible();
  });

  test("S6b: 첫 고시일이 양도일보다 늦으면 「양도일 뒤 고시」 안내만 — 날짜 칸을 채우지 않는다", async ({ page }) => {
    // 이 시군구는 양도일(2026-05-01) 뒤에야 처음 고시됐다
    await mockStdPrice(page, ["2027-01-01"], []);
    await seedAndOpen(page, { acquisitionDate: "2015-06-01", addressPnu: PNU });

    await page.getByTestId("cb-stdprice-lookup-open").click();
    const modal = page.getByRole("dialog").filter({ hasText: "호별 고시가 조회" });
    await expect(modal).toBeVisible();
    const notice = page.getByTestId("cb-stdprice-first-after-transfer");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("양도일(2026-05-01) 이전에 이 시군구에서 고시된 기준시가가 없습니다(첫 고시 2027-01-01)");
    await expect(page.getByTestId("cb-stdprice-apply")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    // 양도일 뒤 고시일로 날짜 칸을 채우지 않았다 — 비어 있어 ⑧이 입력을 요구한다
    const field = estimatedField(page);
    await expect(field.getByLabel("연도")).toHaveValue("");
    await clickCalc(page);
    await expectBlocked(page, MISSING_MSG);
  });
});
