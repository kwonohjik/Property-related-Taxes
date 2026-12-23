/**
 * 취득세 농특세 서민주택 판정(농어촌특별세법 시행령 §4⑤) — 계획 acquisition-seomin-land-ratio §10.4.
 * 카드는 5단계(감면 확인)의 읍·면 토글 뒤에 있다. 면적이 국민주택 규모(85㎡) 이하이면 주택 유형이 필수이고(미선택은 ⑧이 막는다),
 * 단독·다가구는 부수토지 배율·한도 이하 가구를 묻고, 서민주택이 아닌 부분 과세표준에만 6호 농특세를 매긴다.
 *
 * 실행: E2E_PORT=3100 npx playwright test e2e/acquisition-nat-housing.spec.ts
 * (CI 전용 spec — 로컬은 dev 서버 + Playwright 브라우저가 있을 때만)
 */
import { test, expect, type Page } from "@playwright/test";
import { fillAndVerify } from "./_helpers/tax-flow";

function toggleSwitch(page: Page, title: string) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("switch", { name: new RegExp(`^${escaped}`) });
}

async function turnOn(page: Page, title: string) {
  const sw = toggleSwitch(page, title);
  await expect(sw).toBeVisible();
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
}

async function open(page: Page) {
  await page.goto("/calc/acquisition-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[placeholder="계약서상 거래금액"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
}

const next = (page: Page) => page.getByRole("button", { name: /다음/ }).first().click();

async function fillFirstDate(page: Page, y: string, m: string, d: string) {
  await page.getByPlaceholder("YYYY").first().fill(y);
  await page.getByPlaceholder("MM").first().fill(m);
  await page.getByPlaceholder("DD").first().fill(d);
  await expect(page.getByPlaceholder("YYYY").first()).toHaveValue(y);
}

async function selectHouseCountOne(page: Page) {
  await expect(page.getByText("취득 후 보유 주택 수")).toBeVisible();
  await page
    .locator("select")
    .filter({ has: page.locator("option", { hasText: "1주택 (기본세율)" }) })
    .selectOption("1");
}

async function calcWithBody(page: Page) {
  const respP = page.waitForResponse((r) => r.url().includes("/api/calc/acquisition") && r.request().method() === "POST");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  const resp = await respP;
  expect(resp.status()).toBe(200);
  const json = (await resp.json()) as Record<string, unknown>;
  await expect(page.getByText(/납부세액 합계|최종 납부세액/).first()).toBeVisible();
  return { data: (json.data ?? json) as Record<string, unknown>, body: resp.request().postDataJSON() as Record<string, unknown> };
}

/** 2026-06-01 주택 매매 5억 · 면적 area → 5단계(서민주택 판정 카드가 보이는 곳) */
async function houseToStep5(page: Page, area: string) {
  await open(page);
  await fillAndVerify(page.getByPlaceholder("계약서상 거래금액"), "500000000");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), area);
  await next(page); // 1 → 2
  await selectHouseCountOne(page);
  await next(page); // 2 → 3
  await next(page); // 3 → 4
  await next(page); // 4 → 5
  await expect(page.getByTestId("nat-housing-card")).toBeVisible();
}

const natKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("natHousing")).sort();

test("[NH-1] 아파트 84㎡ 매매 — 유형 미선택은 ⑧이 막고, 공동주택을 고르면 배율·금액 칸 없이 계산된다", async ({ page }) => {
  await houseToStep5(page, "84");
  await expect(page.getByTestId("nat-housing-kind")).toContainText("필수");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/주택 유형\(공동주택 \/ 단독주택 \/ 다가구주택\)을 선택하세요/).first()).toBeVisible();
  await expect(page.getByText(/최종 납부세액/)).toHaveCount(0);

  await page.getByTestId("nat-housing-kind-collective").check();
  await expect(page.getByTestId("nat-housing-land-ratio")).toHaveCount(0);
  await expect(page.getByTestId("nat-housing-within-units")).toHaveCount(0);
  await expect(page.getByTestId("nat-housing-nonscale")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(body.natHousingKind).toBe("collective");
  expect(natKeys(body)).toEqual(["natHousingKind"]);
  expect(data.ruralSpecialTax ?? 0).toBe(0);
});

test("[NH-2] 단독 84㎡ → 배율 초과 · 금액 미입력은 ⑧이 막고, 1억 입력 시 6호 농특세 200,000", async ({ page }) => {
  await houseToStep5(page, "84");
  await page.getByTestId("nat-housing-kind-single_family").check();
  await expect(page.getByTestId("nat-housing-land-ratio")).toBeVisible();
  await expect(page.getByTestId("nat-housing-nonscale")).toHaveCount(0);
  await page.getByTestId("nat-housing-land-ratio-over").check();
  await expect(page.getByTestId("nat-housing-nonscale")).toBeVisible();
  await expect(page.getByTestId("nat-housing-notice")).toContainText("확인 필요");

  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/서민주택이 아닌 부분의 과세표준\(원\)을 입력하세요/).first()).toBeVisible();
  await fillAndVerify(page.getByTestId("nat-housing-nonscale-base"), "100000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ natHousingKind: "single_family", natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 100_000_000 });
  expect(data.ruralSpecialTax).toBe(200_000);
  await expect(page.getByTestId("nat-housing-detail")).toBeVisible();
  await expect(page.getByTestId("nat-housing-detail-verdict")).toContainText("일부만 서민주택");
  await expect(page.getByTestId("nat-housing-detail")).toContainText("서민주택이 아닌 부분 과세표준 100,000,000원");
  await expect(page.getByTestId("nat-housing-detail")).toContainText("= 200,000원");
});

test("[NH-3] 단독 → 배율 이내 — 금액 칸 없음 · 농특세 0", async ({ page }) => {
  await houseToStep5(page, "84");
  await page.getByTestId("nat-housing-kind-single_family").check();
  await page.getByTestId("nat-housing-land-ratio-within").check();
  await expect(page.getByTestId("nat-housing-nonscale")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ natHousingKind: "single_family", natHousingLandOverRatio: false });
  expect(body).not.toHaveProperty("natHousingNonScaleTaxBase");
  expect(data.ruralSpecialTax ?? 0).toBe(0);
  await expect(page.getByTestId("nat-housing-detail")).toHaveCount(0);
});

test("[NH-4] 다가구 가장 큰 가구 90㎡ — 이하 가구 있음 → 배율 이내 · 금액 1.5억 → 6호 농특세 300,000 · 없음이면 금액 칸 없이 전액 과세", async ({ page }) => {
  await houseToStep5(page, "90");
  await expect(page.getByTestId("nat-housing-kind")).toContainText("선택");
  await expect(page.getByTestId("nat-housing-kind-over-hint")).toBeVisible();
  await page.getByTestId("nat-housing-kind-multi_household").check();
  await expect(page.getByTestId("nat-housing-within-units")).toBeVisible();
  await page.getByTestId("nat-housing-within-units-exists").check();
  await expect(page.getByTestId("nat-housing-land-ratio")).toBeVisible();
  await page.getByTestId("nat-housing-land-ratio-within").check();
  await fillAndVerify(page.getByTestId("nat-housing-nonscale-base"), "150000000");

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingLandOverRatio: false, natHousingNonScaleTaxBase: 150_000_000 });
  expect(data.ruralSpecialTax).toBe(300_000);

});

test("[NH-4b] 다가구 90㎡ — 이하 가구 없음(모든 가구 초과) → 금액 칸 없음 · 현행대로 전액 과세 1,000,000", async ({ page }) => {
  await houseToStep5(page, "90");
  await page.getByTestId("nat-housing-kind-multi_household").check();
  await page.getByTestId("nat-housing-within-units-none").check();
  await expect(page.getByTestId("nat-housing-nonscale")).toHaveCount(0);
  await expect(page.getByTestId("nat-housing-land-ratio")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(body).toMatchObject({ natHousingKind: "multi_household", natHousingWithinUnitsExist: false });
  expect(data.ruralSpecialTax).toBe(1_000_000);
});

test("[NH-5] 단독 → 초과 → 금액 입력 뒤 공동주택으로 바꾸면 잔존 배율·금액이 body에 없고 계산이 막히지 않는다", async ({ page }) => {
  await houseToStep5(page, "84");
  await page.getByTestId("nat-housing-kind-single_family").check();
  await page.getByTestId("nat-housing-land-ratio-over").check();
  await fillAndVerify(page.getByTestId("nat-housing-nonscale-base"), "100000000");
  await page.getByTestId("nat-housing-kind-collective").check();
  await expect(page.getByTestId("nat-housing-nonscale")).toHaveCount(0);

  const { data, body } = await calcWithBody(page);
  expect(natKeys(body)).toEqual(["natHousingKind"]);
  expect(data.ruralSpecialTax ?? 0).toBe(0);
});

test("[NH-6] 읍·면 토글 — 95㎡는 on이면 유형 필수 · off이면 선택", async ({ page }) => {
  await houseToStep5(page, "95");
  await expect(page.getByTestId("nat-housing-kind")).toContainText("선택");
  await expect(page.getByTestId("nat-housing-kind")).not.toContainText("필수");
  await turnOn(page, "수도권 외 도시지역 외 읍·면 지역 소재");
  await expect(page.getByTestId("nat-housing-kind")).toContainText("필수");
  await page.getByRole("button", { name: /취득세 계산/ }).click();
  await expect(page.getByText(/주택 유형\(공동주택 \/ 단독주택 \/ 다가구주택\)을 선택하세요/).first()).toBeVisible();
});

test("[NH-8] 생애최초 + 단독 배율 초과 — 결과에 「감면세액 × (… ÷ …) × 100분의 20」 줄과 나누는 방법 확인 필요 고지", async ({ page }) => {
  await houseToStep5(page, "84");
  await turnOn(page, "생애최초 주택 구매 감면 신청");
  await page.getByTestId("nat-housing-kind-single_family").check();
  await page.getByTestId("nat-housing-land-ratio-over").check();
  await fillAndVerify(page.getByTestId("nat-housing-nonscale-base"), "100000000");

  const { data } = await calcWithBody(page);
  expect(data.reductionAmount).toBeGreaterThan(0);
  const detail = page.getByTestId("nat-housing-detail");
  await expect(detail).toContainText("감면분 농어촌특별세 = 감면세액");
  // 비율은 분수(분자·분모)로 그려진다
  await expect(detail).toContainText("서민주택이 아닌 부분 과세표준 100,000,000원");
  await expect(detail).toContainText("전체 과세표준 500,000,000원");
  await expect(detail).toContainText("× 100분의 20");
  await expect(detail).toContainText("나누는 방법은 확인 필요");
});

test("[NH-7] 신축 + 다가구 90㎡ — 부수토지 배율 칸은 숨고(원시취득) 한도 이하 가구 칸만 보인다", async ({ page }) => {
  await open(page);
  await page.locator("select").filter({ has: page.locator("option", { hasText: "공유수면" }) }).selectOption("new_construction");
  await fillAndVerify(page.getByPlaceholder("공사비 + 설계비 합계"), "500000000");
  await fillFirstDate(page, "2026", "06", "01");
  await next(page); // 0 → 1
  await fillAndVerify(page.getByTestId("acq-area-sqm"), "90");
  for (let i = 0; i < 4; i++) {
    await next(page);
    if (await page.getByText("취득 후 보유 주택 수").isVisible()) await selectHouseCountOne(page);
  }
  await expect(page.getByTestId("nat-housing-card")).toBeVisible();
  await page.getByTestId("nat-housing-kind-multi_household").check();
  await expect(page.getByTestId("nat-housing-land-ratio")).toHaveCount(0);
  await page.getByTestId("nat-housing-within-units-exists").check();
  await expect(page.getByTestId("nat-housing-land-ratio")).toHaveCount(0);
  await expect(page.getByTestId("nat-housing-nonscale")).toBeVisible();
  await fillAndVerify(page.getByTestId("nat-housing-nonscale-base"), "100000000");

  const { body } = await calcWithBody(page);
  expect(body).not.toHaveProperty("natHousingLandOverRatio");
  expect(body).toMatchObject({ natHousingKind: "multi_household", natHousingWithinUnitsExist: true, natHousingNonScaleTaxBase: 100_000_000 });
});
