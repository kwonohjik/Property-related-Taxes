/**
 * 양도세 계산기 — 양도 주택이 공동상속주택 소수지분이면 다주택 중과 비적용 (MHS2612-COINH · 계획서 `coinh-minority-selling.plan.md` §7.3 U8)
 *
 * 엔진·④·⑧·⑫·⑭ 주장은 anchor가 고정한다(`__tests__/api/co-inherited-self-screen-route.anchor.test.ts` 등).
 * 여기서만 보이는 것: 보유 상황 단계에 「양도 주택이 공동상속주택입니다」 칸이 실제로 뜨고, 3지선다를 고른 값이 계산 본문 양도 행에 실려
 * 결과 세액이 바뀌는가(브라우저 경로 — Network body).
 *
 * 사실관계(anchor S-R2와 같음): 강남 조정 · 2015-01-01 상속 취득 · 양도 2026-09-18 · 20억 / 3억 · 다른 주택 2채(강남 2018 · 3억).
 * fallback 세율표 기준 — 소수지분 582,598,500 · 칸을 켜지 않으면 1,327,903,500.
 *
 * worktree 실행: E2E_PORT=3147 npx playwright test e2e/transfer-selling-co-inherited-minority.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoTransferHoldingsStep, otherHouse } from "./_helpers/transfer-seed";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";
import { DIRECT_RESIDENCE } from "./_helpers/residence-direct";
import { pinClockTo2026 } from "./_helpers/pin-clock-2026";

// 시료가 2026년 과세연도다 — 기본 과세연도(올해)가 해마다 바뀌어도 같은 화면을 본다
test.beforeEach(({ page }) => pinClockTo2026(page));

const GANGNAM = "1168010100";
const gangnamHouse = (id: string) =>
  otherHouse(id, "2018-01-01", { region: "capital", regionCode: GANGNAM, officialPrice: "300000000", isApartment: true });

const SEED = {
  houses: [gangnamHouse("b"), gangnamHouse("c")],
  assetOver: {
    addressJibun: "서울 강남구 테스트동 1-1",
    regionCode: GANGNAM,
    acquisitionCause: "inheritance",
    acquisitionDate: "2015-01-01",
    inheritanceDate: "2015-01-01",
    decedentAcquisitionDate: "2014-12-31",
    actualSalePrice: "2000000000",
    fixedAcquisitionPrice: "300000000",
    // 상속 취득가액 = 상속개시일 평가액(소득세법 시행령 §163⑨) — 화면 ⑧이 요구한다
    publishedValueAtInheritance: "300000000",
  },
  formOver: {
    transferDate: "2026-09-18",
    contractTotalPrice: "2000000000",
    residencePeriodMonths: "0",
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
  },
};

type Row = Record<string, unknown>;

async function calculate(page: Page) {
  for (const step of ["감면·공제", "가산세"]) {
    await page.getByRole("button", { name: step }).first().click();
  }
  const rp = page.waitForResponse(
    (r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await rp;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  const request = resp.request().postDataJSON() as { houses?: Row[] };
  return {
    selling: (request.houses ?? []).find((h) => h.id === "selling") ?? {},
    body: (await resp.json()) as { data: { result: { totalTax: number } } },
  };
}

const SECTION = '[data-testid="selling-co-inherited"]';

test("[COINH-E1] 칸 → 「소수지분 상속인」 → 본문 양도 행에 공동상속 사실 → 중과 비적용 582,598,500", async ({ page }) => {
  await gotoTransferHoldingsStep(page, SEED);
  await expect(page.locator(SECTION)).toHaveCount(1);
  await page.getByRole("switch", { name: /양도 주택이 공동상속주택입니다/ }).click();
  await page.getByTestId("selling-co-inherited-minor").check();

  const { selling, body } = await calculate(page);
  expect(selling.isCoInherited).toBe(true);
  expect(selling.isLargestCoInheritedShareholder).toBe(false);
  expect(selling.coInheritedShareStatusUnconfirmed).toBeUndefined();
  expect(body.data.result.totalTax).toBe(582_598_500);
  await expect(page.getByText("양도 주택이 공동상속주택 소수지분 — 중과 세율 비적용").first()).toBeVisible();
});

test("[COINH-E1+] 짝 — 칸을 켜지 않으면 본문에 공동상속 사실이 없고 3주택 이상 중과 1,327,903,500", async ({ page }) => {
  await gotoTransferHoldingsStep(page, SEED);
  const { selling, body } = await calculate(page);
  expect(selling.isCoInherited).toBeUndefined();
  expect(body.data.result.totalTax).toBe(1_327_903_500);
});

/** 다건 편집 화면 — 단건 계산기를 그대로 마운트하므로 같은 칸이 뜨고, 합산 계산 본문의 양도 행에도 실린다(`multi-transfer-property-payload.ts` 같은 빌더). */
async function seedMultiEdit(page: Page) {
  const form = {
    assets: [{ ...makeDefaultAsset(1), ...DIRECT_RESIDENCE, assetKind: "housing", ...SEED.assetOver }],
    ...SEED.formOver,
    householdHousingCount: "3",
    householdNoOtherHousesConfirmed: false,
    householdNoPresaleRightsConfirmed: true,
    isOneHousehold: true,
    houses: SEED.houses,
  };
  await page.goto("/calc/transfer-tax/multi");
  await page.waitForTimeout(2000);
  await page.evaluate(
    ([f]) => {
      const raw = sessionStorage.getItem("multi-transfer-tax-wizard");
      if (!raw) throw new Error("persist entry 없음");
      const parsed = JSON.parse(raw);
      parsed.state.form.properties = [{ propertyId: "co-m1", propertyLabel: "양도 1번", form: f, completionPercent: 100 }];
      parsed.state.form.activePropertyIndex = 0;
      parsed.state.form.activeStep = "edit";
      sessionStorage.setItem("multi-transfer-tax-wizard", JSON.stringify(parsed));
    },
    [seedWithDeclaredRoster(form)],
  );
  await page.reload();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "보유 상황" }).first().click();
}

/** 본문 어디에 있든 id가 selling인 행을 찾는다(다건 본문 구조에 묶이지 않게) */
function findSelling(v: unknown): Row | undefined {
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = findSelling(x);
      if (r) return r;
    }
  } else if (v && typeof v === "object") {
    const o = v as Row;
    if (o.id === "selling" && "acquisitionDate" in o) return o;
    for (const x of Object.values(o)) {
      const r = findSelling(x);
      if (r) return r;
    }
  }
  return undefined;
}

test("[COINH-E2] 다건 편집 화면 — 같은 칸이 하나 뜨고, 「소수지분 상속인」이 합산 계산 본문 양도 행에 실린다", async ({ page }) => {
  await seedMultiEdit(page);
  await expect(page.locator(SECTION)).toHaveCount(1);
  await page.getByRole("switch", { name: /양도 주택이 공동상속주택입니다/ }).click();
  await page.getByTestId("selling-co-inherited-minor").check();
  for (const step of ["감면·공제", "가산세"]) {
    await page.getByRole("button", { name: step }).first().click();
  }
  await page.getByRole("button", { name: "공통 설정으로 →" }).click();
  const rp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer/multi") && r.request().method() === "POST", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "세액 계산" }).click();
  const resp = await rp;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  const selling = findSelling(resp.request().postDataJSON());
  expect(selling?.isCoInherited).toBe(true);
  expect(selling?.isLargestCoInheritedShareholder).toBe(false);
  // 한 건뿐인 합산 — 단건 결과(COINH-E1)와 같은 세액
  const json = (await resp.json()) as { data: { result?: { totalTax: number }; totalTax?: number } };
  expect((json.data.result ?? json.data).totalTax).toBe(582_598_500);
});
