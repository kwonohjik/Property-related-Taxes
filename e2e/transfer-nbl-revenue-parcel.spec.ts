/**
 * transfer-nbl-revenue-parcel.spec.ts
 *
 * 기타토지 «수입금액비율 필지별 계산»(영 §168의11② 후단) — 입력 → 계산 → 결과
 * (계획서 `docs/01-plan/features/nbl-revenue-per-parcel.plan.md` · 엔진 케이스 표 `__tests__/tax-engine/_helpers/nbl-revenue-parcel-table.ts`).
 * 선례: `transfer-nbl-revenue-period.spec.ts`(sessionStorage 시드 + 화면에서 입력).
 *
 * 검증:
 *  1) R3: 화면에서 토글 ON → 빈 필지 2행 → A 600㎡ 6,000,000/1억 · B 400㎡ 0/1억 입력 → 단일 칸 숨김 → 계산 → body에 새 칸 도달(⑫ 침묵 strip 방지)·단일 4칸은 빈 값 →
 *     결과 표(필지별 비율·충족/미충족·인정 600㎡/미인정 400㎡) · 비사업용 면적 비율 0.4 (법문 손계산 — 합산 3.00%라 현행은 전량 사업용이 되는 입력).
 *     세액은 합산 누진세액이 «한 필지 중 비사업용 40% 분리»(§104⑤ 본문 후단)의 별개 자산별 합계보다 커서 이 시료에서는 같다(엔진이 큰 쪽을 쓴다) — 세액 차이는 단언하지 않는다.
 *  2) 같은 입력을 토글 OFF(현행)로 계산 — body에 필지 값 없음(④ 비움) · 합산 3.00% 통과(사업용) · 결과 표 없음. 끈 채 저장된 stale 행이 ⑧·⑫를 막지 않는다.
 *  3) ⑧ 차단: 면적 합 불일치 → 계산 요청 없음 · 오류 문구 · 고친 뒤 통과. (행 단위 점프는 `transfer-validation-field-jump.spec.ts` NBL 케이스가 본다.)
 *  4) 영위 기간(개시·폐업)과 배타: 영위 기간 ON이면 필지별 토글 disabled, 필지별 ON이면 영위 기간 토글 disabled(사유 안내).
 *  5) 시각: 라이트/다크 글자 대비 4.5 · 390px·375px 입력 영역(필지별 토글 안 화면 밖 요소 없음)·결과 페이지 가로 스크롤 없음.
 *     ※ 입력 단계의 페이지 전체 가로 스크롤(81px)은 필지별 OFF에서도 똑같이 나는 기존 카드 문제라 여기서 단언하지 않는다(별건).
 *  6) 판정 메뉴 `/calc/non-business-land` ② 단계에서도 토글 노출 → 켜고 입력 → 판정 요청 본문 도달 → 결과에 필지별 표.
 *
 * 폼은 sessionStorage로 시드한다. 외부 API는 쓰지 않는다.
 *
 * 실행: E2E_PORT=<포트> npx playwright test e2e/transfer-nbl-revenue-parcel.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { expectDarkContrast, expectLightContrast } from "./_helpers/dark-contrast";
import { expectNoPageHScroll } from "./_helpers/no-page-hscroll";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Resp = { status: number; req: Record<string, any>; json: Record<string, any> };

const LV = "100000000";
/** 취득 2014-01-01 → 양도 2024-12-31 — 2024(윤년 366일) 전부 영위라 연환산이 없다(계획서 §2 R3 공통 전제). */
const BASE_FORM = { transferDate: "2024-12-31", filingDate: "2025-05-31", contractTotalPrice: "1000000000" };
const LAND = {
  assetKind: "land", acquisitionArea: "1000", transferArea: "1000", addressJibun: "서울 강남구 테스트동 1",
  acquisitionCause: "purchase", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", standardPriceAtTransfer: "500000000",
  isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "other_land", nblZoneType: "general_residential",
  nblOtherStateHistoryMode: "unchanged", nblOtherPropertyTaxType: "comprehensive", nblOtherHasBuilding: false,
  nblRevenueBusinessType: "parking_operation",
};

async function waitHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, undefined, { timeout: 30_000 });
}

async function seed(page: Page, assets: unknown[]) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  const formData = { ...createDefaultTransferFormData(), ...BASE_FORM, assetSplitMode: "single", bundledSaleMode: "actual", assets };
  await page.evaluate((s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)), { state: { formData, currentStep: 0, pendingMigration: false }, version: 0 });
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await waitHydrated(page);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

const landAsset = (over: Record<string, unknown> = {}) => ({ ...makeDefaultAsset(1), ...LAND, ownershipNumerator: "100", ownershipDenominator: "100", ...over });

async function gotoHolding(page: Page) {
  await page.getByRole("button", { name: "보유 상황" }).first().click();
  await expect(page.getByTestId("nbl-revenue-parcel-toggle").first(), "필지별 토글이 보여야 함").toBeVisible({ timeout: 20_000 });
}

const parcelSwitch = (page: Page) => page.getByTestId("nbl-revenue-parcel-toggle").getByRole("switch");
const periodSwitch = (page: Page) => page.getByTestId("nbl-revenue-period-toggle").getByRole("switch");

async function turnOnParcel(page: Page) {
  await parcelSwitch(page).click();
  await expect(parcelSwitch(page)).toBeChecked();
  await expect(page.getByTestId("nbl-revenue-parcel-row-1")).toBeVisible();
}

async function fillRow(page: Page, i: number, v: { area: string; revenue: string; landValue: string; priorRevenue?: string; priorLandValue?: string }) {
  const id = (s: string) => page.getByTestId(`nbl-revenue-parcel-row-${i}-${s}`);
  await id("area").fill(v.area);
  await id("revenue").fill(v.revenue);
  await id("landvalue").fill(v.landValue);
  if (v.priorRevenue !== undefined) await id("prior-revenue").fill(v.priorRevenue);
  if (v.priorLandValue !== undefined) await id("prior-landvalue").fill(v.priorLandValue);
  await id("landvalue").press("Tab"); // 포커스를 벗어나야 천 단위 콤마가 붙는다
  await expect(id("landvalue")).toHaveValue(Number(v.landValue).toLocaleString("en-US"));
}

async function toLastStep(page: Page) {
  for (const step of ["감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
}

async function calc(page: Page): Promise<Resp> {
  await toLastStep(page);
  const resp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const r = await resp;
  return { status: r.status(), req: r.request().postDataJSON(), json: await r.json() };
}

const banner = {
  business: (page: Page) => page.getByText("사업용 토지 — 일반세율이 적용됩니다."),
  nonBusiness: (page: Page) => page.getByText(/비사업용 토지 — 기본세율 \+10%p 중과/),
};
const taxOf = (r: Resp): number => Number(r.json.data?.result?.calculatedTax ?? r.json.data?.aggregated?.totalTax);

/** R3 — A 600㎡ 6,000,000(6.00%) / B 400㎡ 0(0.00%) · 주차장운영업 3% */
async function fillR3(page: Page) {
  await fillRow(page, 0, { area: "600", revenue: "6000000", landValue: LV });
  await fillRow(page, 1, { area: "400", revenue: "0", landValue: LV });
}

test.describe("기타토지 수입금액비율 필지별 계산 — 입력 → 계산 → 결과", () => {
  test("R3: 토글 ON → 빈 2행 → 입력 → 단일 칸 숨김 → body 도달 → 표(충족·미충족·600/400㎡) → 비사업용 비율 0.4 · 같은 입력의 합산(OFF)은 사업용", async ({ page }) => {
    test.setTimeout(240_000);
    await seed(page, [landAsset({ nblRevenueCurrentRevenue: "6000000", nblRevenueCurrentLandValue: "200000000" })]);
    await gotoHolding(page);

    // OFF가 기본 — 행·표는 없고 기존 단일 칸이 그대로다
    await expect(parcelSwitch(page)).not.toBeChecked();
    await expect(page.getByTestId("nbl-revenue-parcel-rows")).toHaveCount(0);
    await expect(page.locator('[data-field="nblRevenueCurrentRevenue"]')).toHaveCount(1);

    // 현행(합산 1개): 6,000,000 ÷ 2억 = 3.00% 통과 → 사업용
    const off = await calc(page);
    expect(off.status, JSON.stringify(off.json).slice(0, 300)).toBe(200);
    expect(off.req.nonBusinessLandRaw?.nblRevenuePerParcel).toBe(false);
    expect(off.req.nonBusinessLandRaw?.nblRevenueParcels).toEqual([]);
    await expect(banner.business(page)).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-result")).toHaveCount(0);

    // 필지별로 바꾼다 — 결과 화면에서는 단계 버튼이 없으니 같은 시료로 다시 연다
    await seed(page, [landAsset({ nblRevenueCurrentRevenue: "6000000", nblRevenueCurrentLandValue: "200000000" })]);
    await gotoHolding(page);
    await turnOnParcel(page);
    // 켜면 빈 행 2건(가정값 없음) · 단일 칸·간주임대료·공통수입은 숨는다 · 업종·개시일·직전 영위일수는 남는다
    for (const i of [0, 1]) {
      for (const s of ["area", "revenue", "landvalue", "prior-revenue", "prior-landvalue"]) await expect(page.getByTestId(`nbl-revenue-parcel-row-${i}-${s}`)).toHaveValue("");
    }
    await expect(page.getByTestId("nbl-revenue-parcel-row-2")).toHaveCount(0);
    for (const k of ["nblRevenueCurrentRevenue", "nblRevenueCurrentLandValue", "nblRevenuePriorLandValue", "nblRevenueCommonRevenue"]) await expect(page.locator(`[data-field="${k}"]`), k).toHaveCount(0);
    await expect(page.getByText("전세금·보증금 간주임대료 (§168의11③1호)")).toHaveCount(0);
    await expect(page.getByText("당해 사업개시일")).toBeVisible();
    await expect(page.getByText("직전 과세기간 영위일수")).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-unsupported-notice")).toContainText("간주임대료와 공통수입 안분을 반영하지 못합니다");
    await expect(page.getByTestId("nbl-revenue-period-toggle")).toHaveAttribute("data-disabled", "true");

    await fillR3(page);
    await expect(page.getByTestId("nbl-revenue-parcel-area-sum")).toHaveText("필지 면적의 합 1,000㎡ / 토지 면적 1,000㎡");

    const on = await calc(page);
    expect(on.status, JSON.stringify(on.json).slice(0, 300)).toBe(200);
    const raw = on.req.nonBusinessLandRaw;
    expect(raw?.nblRevenuePerParcel, "④⑫⑭ — 토글 도달(침묵 strip 방지)").toBe(true);
    const rows = raw?.nblRevenueParcels as Array<Record<string, string>>;
    expect(rows.map(({ id: _id, ...rest }) => rest)).toEqual([
      { landArea: "600", currentRevenue: "6000000", currentLandValue: LV, priorRevenue: "", priorLandValue: "" },
      { landArea: "400", currentRevenue: "0", currentLandValue: LV, priorRevenue: "", priorLandValue: "" },
    ]);
    expect(rows.every((r) => r.id.length > 0) && new Set(rows.map((r) => r.id)).size === 2, "행 id는 비어 있지 않고 서로 다르다").toBe(true);
    // 읽히지 않는 단일 칸은 ④가 비워 보낸다(숨은 stale 합산이 엔진에 닿지 않는다)
    expect(raw?.nblRevenueCurrentRevenue).toBe("");
    expect(raw?.nblRevenueCurrentLandValue).toBe("");

    // 결과 — 표 + 판정
    const table = page.getByTestId("nbl-revenue-parcel-result");
    await expect(table).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-0-verdict")).toHaveText("충족");
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-1-verdict")).toHaveText("미충족");
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-0")).toContainText("6.00%");
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-1")).toContainText("0.00%");
    await expect(page.getByTestId("nbl-revenue-parcel-result-total")).toContainText("1,000");
    const cells = (id: string) => page.getByTestId(id).locator("td").allTextContents();
    expect((await cells("nbl-revenue-parcel-result-row-0")).slice(-2)).toEqual(["600", "0"]);
    expect((await cells("nbl-revenue-parcel-result-row-1")).slice(-2)).toEqual(["0", "400"]);
    await expect(banner.nonBusiness(page)).toBeVisible();
    const detail = on.json.data?.result?.nonBusinessLandJudgmentDetail;
    expect(detail?.areaProportioning?.nonBusinessRatio, "법문 손계산: 미달 필지 400㎡ ÷ 1,000㎡").toBe(0.4);
    expect(detail?.revenueTestDetail, "필지별 모드에서 단일 격자는 비어 있다").toBeUndefined();
    console.log("[R3] 산출세액 OFF(합산)", taxOf(off), "ON(필지별)", taxOf(on));
    // 세액: 비사업용 40% 분리 계산(§104⑤ 본문 후단)이 걸렸다 — 이 시료는 합산 누진세액이 별개 자산별 합계보다 커 같은 세액이 된다(엔진이 둘 중 큰 쪽을 쓴다).
    const steps = JSON.stringify(on.json.data?.result?.steps ?? []);
    expect(steps).toContain("한 필지 중 비사업용 40% 분리");
    expect(taxOf(on)).toBe(taxOf(off));
  });

  test("끈 채 저장된 stale 필지 행 — body에 닿지 않고(④ 비움) ⑧·⑫가 막지 않는다 · 단일 칸 값이 그대로 판정", async ({ page }) => {
    test.setTimeout(150_000);
    await seed(page, [
      landAsset({
        nblRevenueCurrentRevenue: "6000000", nblRevenueCurrentLandValue: "200000000",
        nblRevenuePerParcel: false,
        nblRevenueParcels: [{ id: "x1", landArea: "abc", currentRevenue: "-5", currentLandValue: "", priorRevenue: "", priorLandValue: "" }, { id: "x1", landArea: "", currentRevenue: "", currentLandValue: "", priorRevenue: "", priorLandValue: "" }],
      }),
    ]);
    await gotoHolding(page);
    await expect(page.getByTestId("nbl-revenue-parcel-rows")).toHaveCount(0);
    const r = await calc(page); // 불량 stale 행(깨진 값·중복 id)이 있어도 ⑧·⑫ 모두 통과
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    expect(r.req.nonBusinessLandRaw?.nblRevenuePerParcel).toBe(false);
    expect(r.req.nonBusinessLandRaw?.nblRevenueParcels).toEqual([]);
    expect(r.req.nonBusinessLandRaw?.nblRevenueCurrentRevenue).toBe("6000000");
    await expect(banner.business(page)).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-result")).toHaveCount(0);
  });

  test("⑧ 차단: 필지 면적 합이 토지 면적과 다르면 계산 요청이 없고 오류가 뜬다 → 고치면 통과", async ({ page }) => {
    test.setTimeout(180_000);
    await seed(page, [landAsset()]);
    await gotoHolding(page);
    await turnOnParcel(page);
    await fillRow(page, 0, { area: "600", revenue: "6000000", landValue: LV });
    await fillRow(page, 1, { area: "300", revenue: "0", landValue: LV });
    await expect(page.getByTestId("nbl-revenue-parcel-area-sum")).toContainText("두 값이 같아야 계산할 수 있습니다");

    const posts: string[] = [];
    page.on("request", (q) => { if (q.url().includes("/api/calc/transfer") && q.method() === "POST") posts.push(q.url()); });
    await toLastStep(page);
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    await expect(page.getByText(/필지 면적의 합\(900㎡\)이 양도하는 토지 면적\(1,?000㎡\)과 다릅니다/).first()).toBeVisible({ timeout: 15_000 });
    expect(posts, "⑧이 막으면 계산 요청이 없다").toEqual([]);

    await gotoHolding(page);
    await page.getByTestId("nbl-revenue-parcel-row-1-area").fill("400");
    await expect(page.getByTestId("nbl-revenue-parcel-area-sum")).toHaveText("필지 면적의 합 1,000㎡ / 토지 면적 1,000㎡");
    const r = await calc(page);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  });

  test("⑧ 차단: 면적·당해 수입금액·당해 토지가액 빈칸 — 0은 허용(수입 없는 필지) · 빈칸은 막는다", async ({ page }) => {
    test.setTimeout(180_000);
    await seed(page, [landAsset()]);
    await gotoHolding(page);
    await turnOnParcel(page);
    await fillRow(page, 0, { area: "600", revenue: "6000000", landValue: LV });
    await page.getByTestId("nbl-revenue-parcel-row-1-area").fill("400");
    await page.getByTestId("nbl-revenue-parcel-row-1-landvalue").fill(LV);
    // 당해 수입금액만 비어 있다
    const posts: string[] = [];
    page.on("request", (q) => { if (q.url().includes("/api/calc/transfer") && q.method() === "POST") posts.push(q.url()); });
    await toLastStep(page);
    await page.getByRole("button", { name: "세금 계산하기" }).click();
    await expect(page.getByText(/필지 2번 — 당해 과세기간 수입금액을 입력하세요\. 수입이 없는 필지는 0을 입력합니다/).first()).toBeVisible({ timeout: 15_000 });
    expect(posts).toEqual([]);
    await gotoHolding(page);
    await page.getByTestId("nbl-revenue-parcel-row-1-revenue").fill("0");
    const r = await calc(page);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  });

  test("영위 기간(개시·폐업)과 배타 — 영위 기간 ON이면 필지별 토글 disabled · 필지별 ON이면 영위 기간 토글 disabled(사유 안내) · 서로 끄면 풀린다", async ({ page }) => {
    test.setTimeout(150_000);
    // 영위 기간이 먼저 켜진 상태
    await seed(page, [landAsset({ nblRevenuePeriodOn: true })]);
    await page.getByRole("button", { name: "보유 상황" }).first().click();
    await expect(page.getByTestId("nbl-revenue-parcel-toggle").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("nbl-revenue-parcel-toggle")).toHaveAttribute("data-disabled", "true");
    await expect(page.getByTestId("nbl-revenue-parcel-period-exclusive-notice")).toContainText("켠 상태에서는 필지별 계산을 쓸 수 없습니다");
    await expect(parcelSwitch(page)).toBeDisabled();
    await periodSwitch(page).click(); // 영위 기간을 끈다
    await expect(periodSwitch(page)).not.toBeChecked();
    await expect(page.getByTestId("nbl-revenue-parcel-toggle")).not.toHaveAttribute("data-disabled", "true");

    // 이제 필지별을 켜면 영위 기간이 막힌다
    await turnOnParcel(page);
    await expect(page.getByTestId("nbl-revenue-period-toggle")).toHaveAttribute("data-disabled", "true");
    await expect(periodSwitch(page)).toBeDisabled();
    await expect(page.getByTestId("nbl-revenue-period-toggle")).toContainText("켠 상태에서는 쓸 수 없습니다");
    await parcelSwitch(page).click(); // 끈다 — 행은 보존
    await expect(page.getByTestId("nbl-revenue-period-toggle")).not.toHaveAttribute("data-disabled", "true");
    await parcelSwitch(page).click();
    await expect(page.getByTestId("nbl-revenue-parcel-row-1")).toBeVisible();
  });

  test("필지 추가·삭제 — 3행이면 삭제 가능, 2행이면 삭제 버튼이 없다(최소 2건)", async ({ page }) => {
    test.setTimeout(150_000);
    await seed(page, [landAsset()]);
    await gotoHolding(page);
    await turnOnParcel(page);
    await expect(page.getByTestId("nbl-revenue-parcel-remove-0")).toHaveCount(0);
    await page.getByTestId("nbl-revenue-parcel-add").click();
    await expect(page.getByTestId("nbl-revenue-parcel-row-2")).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-remove-2")).toBeVisible();
    await page.getByTestId("nbl-revenue-parcel-remove-2").click();
    await expect(page.getByTestId("nbl-revenue-parcel-row-2")).toHaveCount(0);
    await expect(page.getByTestId("nbl-revenue-parcel-remove-0")).toHaveCount(0);
  });
});

test.describe("기타토지 수입금액비율 필지별 계산 — 시각(라이트·다크·390px·375px)", () => {
  test("입력 영역·결과 표: 라이트/다크 글자 대비 4.5 이상 · 390px/375px 입력·표가 화면 안 · 페이지 가로 스크롤 없음", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 390, height: 900 });
    await seed(page, [landAsset()]);
    await gotoHolding(page);
    await turnOnParcel(page);
    await fillR3(page);
    const section = page.getByTestId("nbl-revenue-parcel");
    await section.scrollIntoViewIfNeeded();
    const right = await section.evaluate((el) => el.getBoundingClientRect().right);
    expect(right, "필지별 입력 영역이 390px 안").toBeLessThanOrEqual(390.5);
    for (const t of ["nbl-revenue-parcel-row-0-area", "nbl-revenue-parcel-row-0-revenue", "nbl-revenue-parcel-row-1-landvalue", "nbl-revenue-parcel-row-1-prior-landvalue"]) {
      await page.getByTestId(t).scrollIntoViewIfNeeded();
      const b = await page.getByTestId(t).boundingBox();
      expect(b && b.x >= 0 && b.x + b.width <= 390 + 0.5, `${t} 칸이 화면 폭 안`).toBe(true);
    }
    // 입력 단계의 페이지 가로 스크롤은 이 기능과 무관한 기존 카드(보유 상황 단계의 다른 토글 배지)가 만든다 — 필지별 OFF·ON이 같은 값(81px)이었다(디버그 실측).
    // 여기서는 필지별 입력 영역 안에 화면 밖으로 나간 요소가 없음을 직접 본다.
    for (const width of [390, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await section.scrollIntoViewIfNeeded();
      const offenders = await page.getByTestId("nbl-revenue-parcel-toggle").evaluate((root, vw) => [...root.querySelectorAll("*")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && b.right > vw + 0.5; }).map((e) => `${e.tagName}|${e.getAttribute("data-testid") ?? ""}`), width);
      expect(offenders, `${width}px 필지별 토글 영역 안 화면 밖 요소`).toEqual([]);
      await section.screenshot({ path: `e2e/_artifacts/nbl-parcel-input-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await section.scrollIntoViewIfNeeded();
    await section.screenshot({ path: "e2e/_artifacts/nbl-parcel-input-light.png" });
    await expectLightContrast(page, section);
    await expectDarkContrast(page, section);
    await section.screenshot({ path: "e2e/_artifacts/nbl-parcel-input-dark.png" });
    await page.emulateMedia({ media: "screen", colorScheme: "light" });

    const r = await calc(page);
    expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
    const card = page.getByTestId("nbl-revenue-parcel-result");
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: "e2e/_artifacts/nbl-parcel-card-light.png" });
    await expectLightContrast(page, card);
    await expectDarkContrast(page, card);
    await card.screenshot({ path: "e2e/_artifacts/nbl-parcel-card-dark.png" });
    await expectNoPageHScroll(page, 390);
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: "e2e/_artifacts/nbl-parcel-card-390.png" });
    await expectNoPageHScroll(page, 375);
    // 표는 좁은 화면에서 표 안에서만 가로로 스크롤된다
    const wrap = page.getByTestId("nbl-revenue-parcel-result-table").locator("xpath=..");
    await expect(wrap).toHaveCSS("overflow-x", "auto");
    await card.screenshot({ path: "e2e/_artifacts/nbl-parcel-card-375.png" });
  });
});

test.describe("기타토지 수입금액비율 필지별 계산 — 판정 메뉴(/calc/non-business-land)에서도 노출", () => {
  /** 판정 메뉴 폼을 시드한다 — 토지 1건(기타토지 · 상업지역 · 주차장운영업) · 양도일·취득일·면적. `?new=1`을 붙이지 않는다(홈 진입 경로라 store를 리셋한다). */
  async function seedMenu(page: Page, assetOver: Record<string, unknown> = {}) {
    await page.goto("/calc/non-business-land");
    await expect(page.getByRole("heading", { name: "비사업용 토지 판정", level: 1 })).toBeVisible();
    const asset = { ...makeDefaultAsset(1), ...LAND, nblZoneType: "commercial", ...assetOver };
    const formData = { ...createDefaultTransferFormData(), transferDate: "2024-12-31", filingDate: "2025-05-31", assets: [asset] };
    await page.evaluate((s) => sessionStorage.setItem("nbl-judgment-wizard", JSON.stringify(s)), { state: { formData }, version: 0 });
    await page.reload();
    await expect(page.getByRole("heading", { name: "비사업용 토지 판정", level: 1 })).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="nbl-judgment-transfer-date"] input');
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    }, undefined, { timeout: 30_000 });
  }

  test("② 단계에 필지별 토글 노출 → 켜면 행 2개 · 단일 칸 숨김 · 영위 기간 토글 disabled → 판정 요청 body에 필지 칸 도달 → 결과에 필지별 표", async ({ page }) => {
    test.setTimeout(180_000);
    await seedMenu(page);
    await page.getByRole("button", { name: "다음" }).click();
    await expect(page.getByTestId("nbl-revenue-parcel-toggle").first(), "판정 메뉴에도 필지별 토글").toBeVisible({ timeout: 20_000 });
    await expect(parcelSwitch(page)).not.toBeChecked();
    await turnOnParcel(page);
    await expect(page.locator('[data-field="nblRevenueCurrentRevenue"]')).toHaveCount(0);
    await expect(page.getByTestId("nbl-revenue-period-toggle")).toHaveAttribute("data-disabled", "true");
    await fillR3(page);
    await page.getByRole("button", { name: "다음" }).click();
    const posted = page.waitForRequest((r) => r.url().includes("/api/calc/non-business-land-judgment") && r.method() === "POST");
    const response = page.waitForResponse((r) => r.url().includes("/api/calc/non-business-land-judgment") && r.request().method() === "POST");
    await page.getByTestId("nbl-judgment-judge-cta").click();
    const body = JSON.stringify((await posted).postDataJSON());
    const res = await response;
    expect(res.ok(), `판정 API ${res.status()}`).toBe(true);
    expect(body, "④⑫⑭ — 필지별 칸이 판정 요청 본문에 실린다").toContain('"nblRevenuePerParcel":true');
    expect(body).toContain('"nblRevenueParcels":[{');
    await expect(page.getByTestId("nbl-judgment-result")).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-result")).toBeVisible();
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-0-verdict")).toHaveText("충족");
    await expect(page.getByTestId("nbl-revenue-parcel-result-row-1-verdict")).toHaveText("미충족");
  });
});
