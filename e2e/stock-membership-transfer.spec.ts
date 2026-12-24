/**
 * E2E: 회원권(시설물이용권 · 소득세법 §94①4호 나목) — 입력 → 계산 → 이력 저장 → 다시 열기
 *
 * 계획서: `docs/00-pm/stock-facility-membership.plan.md`
 *
 * | ID | 무엇을 고정하는가 |
 * |---|---|
 * | M-1 | 기준 사례(환산): 화면 입력이 요청 본문에 실리고 합계 42,772,400이 나온다. 이력 제목이 「회원권 양도세」이고 「편집」으로 열면 입력이 되살아난다 |
 * | M-3 | 취득 당시 시가표준액이 없으면 산식으로 구한다(소칙 §81③1호): 원재료만 본문에 실리고 합계 15,732,660 · 이력에서 열면 산식 입력이 되살아난다 |
 * | M-2 | 직계존비속 증여(이월과세): 증여자 취득일·취득가액을 묻고 비교 카드가 뜬다 |
 */
import { test, expect, type Locator, type Page } from "@playwright/test";

import { waitForCalculationSaved } from "./_helpers/history-seed";

// 셀렉터가 어긋나면 전체 제한 시간을 기다리지 않고 그 자리에서 실패한다
test.use({ actionTimeout: 20_000 });

async function gotoMembership(page: Page) {
  // 개발 서버의 이력 받은편지함 파일을 이 브라우저가 가져가지 않게 막는다
  await page.route("**/api/dev/history-inbox", (r) => r.fulfill({ status: 404, json: { error: "Not Found" } }));
  await page.goto("/calc/stock-transfer-tax");
  await page.waitForLoadState("networkidle");
  await page.getByPlaceholder("종목명을 입력하세요").waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('input[name="marketType"][value="facility_right"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.getByRole("radio", { name: /회원권\(시설물 이용권\)/ }).click();
  await expect(page.getByTestId("membership-name")).toBeVisible();
}

/** 라벨이 정확히 일치하는 FieldCard (「취득일」이 「증여자의 취득일」을 잡지 않게) */
const card = (page: Page, label: string) =>
  page.locator('[data-slot="field-card"]').filter({ has: page.getByText(label, { exact: true }) }).last();

async function fillDate(scope: Locator, iso: string) {
  const [y, m, d] = iso.split("-");
  await scope.getByLabel("연도", { exact: true }).fill(y);
  await scope.getByLabel("월", { exact: true }).fill(m);
  await scope.getByLabel("일", { exact: true }).fill(d);
  await expect(scope.getByLabel("연도", { exact: true })).toHaveValue(y);
}

const money = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const next = (page: Page) => page.getByRole("button", { name: /^다음/ }).click();

/** 결과 보기 → 요청 본문 */
async function calculate(page: Page): Promise<Record<string, unknown>> {
  const res = page.waitForResponse(
    (r) => r.url().includes("/api/calc/stock-transfer") && r.request().method() === "POST",
    { timeout: 60_000 },
  );
  await page.getByRole("button", { name: "결과 보기" }).click();
  const resp = await res;
  expect(resp.ok(), await resp.text()).toBe(true);
  return JSON.parse(resp.request().postData() ?? "{}");
}

test("M-1: 환산취득가액 기준 사례 — 계산·이력 저장·다시 열기", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoMembership(page);

  await page.getByTestId("membership-name").fill("서울CC(일반회원)");
  await fillDate(card(page, "취득일"), "2012-09-17");
  await fillDate(card(page, "양도일"), "2026-02-16");
  await next(page);

  await money(page, "양도가액").fill("520000000");
  await page.getByRole("radio", { name: /환산취득가액/ }).click();
  await money(page, "취득 당시 시가표준액").fill("270000000");
  await money(page, "양도 당시 시가표준액").fill("390000000");
  await next(page);

  await expect(page.getByText(/개산공제\(취득 당시 기준시가의 1%\)를 적용합니다/)).toBeVisible();
  await fillDate(card(page, "신고일"), "2026-04-30");

  const body = await calculate(page);
  expect(body).toMatchObject({
    marketType: "other_asset",
    otherAssetKind: "facility_right",
    facilityStdPriceAtAcquisition: 270_000_000,
    facilityStdPriceAtTransfer: 390_000_000,
  });

  await expect(page.getByTestId("facility-valuation")).toContainText("360,000,000", { timeout: 60_000 });
  await expect(page.getByTestId("facility-valuation")).toContainText("2,700,000");
  await expect(page.getByRole("row", { name: /31\. 총 납부세액.*42,772,400/ }).first()).toBeVisible();

  await waitForCalculationSaved(page, "서울CC(일반회원)");
  await page.goto("/history");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/회원권 양도세 — 서울CC\(일반회원\)/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("42,772,400").first()).toBeVisible();

  await page.getByRole("button", { name: "편집" }).first().click();
  await expect(page.getByTestId("membership-name")).toHaveValue("서울CC(일반회원)", { timeout: 30_000 });
  await next(page);
  await expect(money(page, "취득 당시 시가표준액")).toHaveValue("270,000,000");
  await expect(money(page, "양도 당시 시가표준액")).toHaveValue("390,000,000");
});

test("M-2: 직계존비속 증여 — 이월과세 비교", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoMembership(page);

  await page.getByTestId("membership-name").fill("부산CC");
  await page.getByRole("radio", { name: "증여", exact: true }).click();
  await fillDate(card(page, "증여받은 날"), "2024-05-01");
  await page.getByRole("radio", { name: "직계존비속" }).click();
  await fillDate(card(page, "양도일"), "2026-02-16");
  await fillDate(card(page, "증여자의 취득일"), "2012-09-17");
  await next(page);

  await money(page, "양도가액").fill("520000000");
  await money(page, "증여일 현재 평가액").fill("300000000");
  await page.getByRole("radio", { name: /실지거래가액/ }).click();
  await money(page, "증여자의 취득가액").fill("200000000");
  await next(page);

  await fillDate(card(page, "신고일"), "2026-04-30");
  const body = await calculate(page);
  expect(body).toMatchObject({ acquisitionCause: "carryover_gift", donorRelation: "lineal" });
  await expect(page.getByText(/이월과세를 적용/).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("row", { name: /11\. 취득가액.*200,000,000/ }).first()).toBeVisible();
});

test("M-3: 최초 고시 전 취득 — 산식으로 구한 시가표준액으로 환산", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoMembership(page);

  await page.getByTestId("membership-name").fill("골프회원권 산식");
  await fillDate(card(page, "취득일"), "2009-06-01");
  await fillDate(card(page, "양도일"), "2026-02-16");
  await next(page);

  await money(page, "양도가액").fill("300000000");
  await page.getByRole("radio", { name: /환산취득가액/ }).click();
  await page.getByRole("radio", { name: /산식으로 구하기/ }).click();
  await page.getByRole("radiogroup", { name: "양도 당시 시가표준액이 있습니까" }).getByRole("radio", { name: "있음" }).click();
  await money(page, "최초 고시 시가표준액").fill("180000000");
  await fillDate(card(page, "시가표준액 최초 고시일"), "2009-09-01");
  await expect(page.getByTestId("facility-std-price-preview")).toContainText("176,782,273");
  await money(page, "양도 당시 시가표준액").fill("250000000");
  await next(page);

  await fillDate(card(page, "신고일"), "2026-04-30");
  const body = await calculate(page);
  expect(body.facilityStdPriceSource).toEqual({
    method: "first_notice",
    baseAmount: 180_000_000,
    baseDate: "2009-09-01",
  });
  expect(body).not.toHaveProperty("facilityStdPriceAtAcquisition");

  await expect(page.getByTestId("facility-std-price")).toContainText("176,782,273", { timeout: 60_000 });
  await expect(page.getByRole("row", { name: /31\. 총 납부세액.*15,732,660/ }).first()).toBeVisible();

  await waitForCalculationSaved(page, "골프회원권 산식");
  await page.goto("/history");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "편집" }).first().click();
  await expect(page.getByTestId("membership-name")).toHaveValue("골프회원권 산식", { timeout: 30_000 });
  await next(page);
  await expect(page.getByRole("radio", { name: /산식으로 구하기/ })).toBeChecked();
  await expect(money(page, "최초 고시 시가표준액")).toHaveValue("180,000,000");
  await expect(page.getByTestId("facility-std-price-preview")).toContainText("176,782,273");
  await next(page);
  await calculate(page);
  await expect(page.getByRole("row", { name: /31\. 총 납부세액.*15,732,660/ }).first()).toBeVisible({ timeout: 60_000 });
});
