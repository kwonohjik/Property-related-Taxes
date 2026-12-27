/**
 * 1990.8.30. 전 매매 토지 — 「환산」 뒤 「실거래가」로 바꿔도 남는 토지등급 환산 래치(`pre1990Enabled`)가 실가를 덮지 않는다.
 * 계획서 `docs/00-pm/pre1990-latch-residue.plan.md` §6.4 · Q-1 a(술어에 방식 축 — 저장된 래치 값은 그대로 둔다).
 *
 *   PLR-1 환산 클릭(래치 자동 켜짐) → 실거래가 → 계산: 본문 취득가액 1억 · 필요경비 5백만 · `pre1990Land` 없음 · 결과에 1990 환산 카드 없음.
 *   PLR-2 다시 환산: 래치는 켜진 채(핑퐁 없음) 등급 칸이 보이고 등급 환산으로 계산된다.
 *   PLR-3 환산 → 감정가액: 환산 카드가 자동으로 채운 취득시 기준시가가 감정 모드 칸(개산공제 base)에 남고, 그 값으로 감정 계산(Q-8 전제).
 *   PLR-4 의제취득일 전 상속(1990 토글 켬) → 취득원인 「매매」 → 실거래가 계산 — 「환산」을 누른 적 없이 생긴 잔재(계획서 §1.0-2).
 * 사람이 브라우저로 직접 한 수동 확인은 아니다(headless Playwright).
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { singleSeed, seedWizard, calculate } from "./_helpers/split-acq-display";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { fillDateAndVerify } from "./_helpers/tax-flow";

const LAND = {
  ...makeDefaultAsset(1), addressJibun: "서울 강남구 테스트동 1-1", regionCode: "1168010100",
  assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "1985-06-01", landNature: "standalone",
  actualSalePrice: "500000000", acquisitionArea: "330", transferArea: "330",
  fixedAcquisitionPrice: "100000000", directExpenses: "5000000",
  standardPriceAtTransfer: "300000000", standardPriceAtAcq: "20000000",
  pre1990PricePerSqm_1990: "200000", pre1990Grade_current: "150", pre1990Grade_prev: "140", pre1990Grade_atAcq: "120", pre1990GradeMode: "number",
  useEstimatedAcquisition: false, pre1990Enabled: false,
};
const latchOf = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.pre1990Enabled);

async function open(page: Page) {
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  await seedWizard(page, singleSeed([LAND], { contractTotalPrice: "500000000", householdHousingCount: "0" }));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-asset-card-index="0"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, null, { timeout: 120_000 });
  await expandAssetSection(page, 3);
  const est = page.getByRole("radio", { name: "환산취득가" }).first();
  await est.click();
  await expect(page.locator('[data-field="pre1990Enabled"]').first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => latchOf(page)).toBe(true);
  return { est, actual: page.getByRole("radio", { name: "실거래가" }).first() };
}

test("PLR-1: 환산 → 실거래가 → 계산 — 남은 래치가 실가를 덮지 않는다", async ({ page }) => {
  test.setTimeout(240_000);
  const { actual } = await open(page);
  await actual.click();
  await expect(page.locator('[data-field="pre1990Grade_current"]')).toHaveCount(0);
  expect(await latchOf(page)).toBe(true); // 저장값은 그대로(읽는 쪽 파생)
  const b = await calculate(page);
  expect([b.acquisitionPrice, b.expenses, b.acquisitionMethod, b.pre1990Land]).toEqual([100_000_000, 5_000_000, "actual", undefined]);
  await expect(page.getByText("1990.8.30. 이전 취득 토지 기준시가 환산")).toHaveCount(0);
  // 총 납부세액 = 래치 없는 실가 계산(같은 서버 · 같은 본문에서 pre1990 키만 다를 수 있다 — 본문을 그대로 다시 보내 비교)
  const viaApi = async (body: Record<string, unknown>) =>
    page.evaluate(async (bd) => {
      const r = await fetch("/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bd) });
      return ((await r.json()) as { data?: { result?: { totalTax?: number } } }).data?.result?.totalTax;
    }, body);
  const shown = await viaApi(b);
  expect(shown).toBe(await viaApi({ ...b, pre1990Land: undefined }));
});

test("PLR-2: 실거래가 → 다시 환산 — 래치가 켜진 채 등급 칸이 보이고 등급 환산으로 계산한다", async ({ page }) => {
  test.setTimeout(240_000);
  const { est, actual } = await open(page);
  await actual.click();
  await est.click();
  await expect(page.locator('[data-field="pre1990Grade_current"]').first()).toBeVisible({ timeout: 20_000 });
  expect(await latchOf(page)).toBe(true);
  const b = await calculate(page);
  expect(b.pre1990Land).toBeDefined();
  expect(b.acquisitionPrice).toBe(0);
  await expect(page.getByText("1990.8.30. 이전 취득 토지 기준시가 환산").first()).toBeAttached({ timeout: 15_000 });
});

test("PLR-3: 환산 → 감정가액 — 환산 카드가 채운 취득시 기준시가가 감정 모드 칸에 남아 개산공제 base가 된다", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  await page.getByRole("radio", { name: "감정가액" }).first().click();
  const std = page.locator('[data-field="standardPriceAtAcq"] input, input[data-field="standardPriceAtAcq"]').first();
  await expect(std).toBeVisible({ timeout: 20_000 });
  const v = Number((await std.inputValue()).replace(/[^0-9]/g, ""));
  expect(v).toBeGreaterThan(0);
  const b = await calculate(page);
  expect([b.acquisitionMethod, b.standardPriceAtAcquisition, b.pre1990Land]).toEqual(["appraisal", v, undefined]);
});

test("PLR-4: 의제취득일 전 상속(1990 토글 켬) → 취득원인 매매 → 실거래가 계산 — 남은 래치가 실가를 덮지 않는다", async ({ page }) => {
  test.setTimeout(240_000);
  const INH = {
    ...LAND, acquisitionCause: "inheritance", acquisitionDate: "1980-01-01", inheritanceStartDate: "1980-01-01", decedentAcquisitionDate: "1970-01-01",
    pre1990Enabled: true,
  };
  await page.route("**/api/address/**", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  await seedWizard(page, singleSeed([INH], { contractTotalPrice: "500000000", householdHousingCount: "0" }));
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-asset-card-index="0"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  }, null, { timeout: 120_000 });
  await expandAssetSection(page, 3);
  await page.getByRole("radio", { name: "매매", exact: true }).first().click();
  await expect(page.getByRole("radio", { name: "실거래가" }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("radio", { name: "실거래가" }).first().click();
  expect(await latchOf(page)).toBe(true); // 원인 전환 patch는 매매 래치를 지우지 않는다(B3 — 읽는 쪽 파생)
  const fixed = page.locator('[data-field="fixedAcquisitionPrice"] input, input[data-field="fixedAcquisitionPrice"]').first();
  await expect(fixed).toHaveValue(/100,000,000/); // 시드의 취득가액이 매매 칸에 그대로 보인다
  const b = await calculate(page);
  expect([b.acquisitionPrice, b.acquisitionMethod, b.pre1990Land]).toEqual([100_000_000, "actual", undefined]);
});

/**
 * PLR-5·6 (F3·F4) — 환산 → 이월과세(증여)·신축(자가건축). 그 화면에는 토지등급 칸도 산정 방식 라디오도 없다.
 * 남은 설정은 저장돼 있어도 읽지 않는다. 계획서 `docs/00-pm/pre1990-latch-carryover-newbuild.plan.md`.
 */
async function switchCause(page: Page, cause: string, saved: string) {
  await open(page);
  const card = page.locator('[data-asset-card-index="0"]');
  await card.getByRole("radio", { name: cause }).first().click();
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.acquisitionCause)).toBe(saved);
  expect(await latchOf(page)).toBe(true);
  await expect(page.locator('[data-field="pre1990Enabled"], [data-field="pre1990Grade_current"]')).toHaveCount(0);
  return (name: string) => card.locator(`[data-field="${name}"]`).first();
}
const amount = async (field: Locator, value: string) => {
  const input = field.locator("input").first();
  await input.fill(value);
  await input.blur();
};
const calcWithResult = async (page: Page) => {
  const res = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
  const body = await calculate(page);
  const json = (await (await res).json()) as { data?: { result?: { determinedTax?: number; carryoverTaxationDetail?: { adoptedScenario?: string } } } };
  return { body, result: json.data?.result };
};

test("PLR-5: 환산 → 이월과세(증여) — 남은 설정을 읽지 않고 증여자 실가로 계산한다", async ({ page }) => {
  test.setTimeout(240_000);
  const f = await switchCause(page, "이월과세(증여)", "carryover_gift");
  await fillDateAndVerify(page, { year: "2021", month: "06", day: "01" }, { scope: f("carryover.giftRegistryDate") });
  await fillDateAndVerify(page, { year: "1985", month: "06", day: "01" }, { scope: f("carryover.donorAcquisitionDate") });
  await amount(f("carryover.donorAcquisitionPrice"), "100000000");
  await page.locator('[data-asset-card-index="0"]').getByRole("radio", { name: /배우자/ }).first().click();
  await amount(f("carryover.giftDateValuation"), "600000000");
  const { body, result } = await calcWithResult(page);
  expect(body.pre1990Land).toBeUndefined();
  expect(result?.carryoverTaxationDetail?.adoptedScenario).toBe("A");
  await expect(page.getByText("1990.8.30. 이전 취득 토지 기준시가 환산")).toHaveCount(0);
});

test("PLR-6: 환산 → 신축(자가건축) — 남은 설정을 읽지 않고 신축비용으로 계산한다", async ({ page }) => {
  test.setTimeout(240_000);
  const f = await switchCause(page, "신축(자가건축)", "newConstruction");
  await fillDateAndVerify(page, { year: "1985", month: "06", day: "01" }, { scope: f("occupancyApprovalDate") });
  await expect(f("fixedAcquisitionPrice").locator("input").first()).toHaveValue(/100,000,000/); // 매매에서 넣은 1억이 신축비용 칸에 그대로 보인다
  const { body } = await calcWithResult(page);
  expect([body.acquisitionPrice, body.pre1990Land]).toEqual([100_000_000, undefined]);
  await expect(page.getByText("1990.8.30. 이전 취득 토지 기준시가 환산")).toHaveCount(0);
});
