/**
 * E2E: 농지 재촌 — 경작개시 당시 연접(소령 §153③ 괄호 · 집행기준 104의3-168의8-4) 인천 2026.7.1. 재편.
 * 계획서: `docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md` §4·§9
 *
 * 판정·배관은 vitest anchor(`nbl-farmland-admin-reorg-route.anchor.test.ts` 등)가 고정한다.
 * 여기서만 관측되는 것: 실제 화면이 보내는 요청 → 실제 route 응답 → 결과 카드의 근거 문구 · 입력 화면 안내 문장.
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

function land(landSigungu: string, residence: { code: string; name: string }, farmStart = "2020-01-01") {
  return {
    ...makeDefaultAsset(1),
    assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", acquisitionArea: "500", transferArea: "500",
    addressJibun: "인천 영종구 테스트동 1", fixedAcquisitionPrice: "300000000", actualSalePrice: "1000000000", standardPriceAtTransfer: "500000000",
    isNonBusinessLand: true, nblUseDetailedJudgment: true, nblLandType: "farmland", nblZoneType: "agriculture_forest",
    nblLandSigunguCode: landSigungu, nblFarmingSelf: true,
    nblBusinessUsePeriods: [{ startDate: farmStart, endDate: "2026-06-30", usageType: "자경" }],
    nblResidenceHistories: [
      { sigunguCode: residence.code, sigunguName: residence.name, startDate: farmStart, endDate: "2026-06-30", hasResidentRegistration: true },
    ],
  };
}

type Nbl = { isNonBusinessLand?: boolean; residenceMatch?: { matchType?: string; byReorg?: boolean } };
type Data = { mode?: string; result?: { nonBusinessLandJudgmentDetail?: Nbl }; aggregated?: { properties: Array<{ nonBusinessLandJudgmentDetail?: Nbl }> } };

async function seed(page: Page, asset: object) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate(
    (v) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(v)),
    {
      state: {
        formData: { transferDate: "2026-12-14", filingDate: "2027-02-28", contractTotalPrice: "1000000000", assetSplitMode: "fractional", assets: [asset] },
        pendingMigration: false,
      },
      version: 0,
    },
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
}

async function calc(page: Page) {
  for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
  const rp = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await rp;
  expect(resp.ok(), `계산 API 비정상 응답 ${resp.status()}`).toBe(true);
  const data = ((await resp.json()) as { data: Data }).data;
  return data.aggregated ? data.aggregated.properties[0]?.nonBusinessLandJudgmentDetail : data.result?.nonBusinessLandJudgmentDetail;
}

test.describe("농지 재촌 — 인천 재편 전 연접", () => {
  test.setTimeout(120_000);

  test("[BR-1] 영종구 농지 / 미추홀구 거주 — 경작개시(2020)가 시행일 전 → 연접 인정 + 카드 근거 문구 + 입력 안내", async ({ page }) => {
    await seed(page, land("28155", { code: "28177", name: "인천 미추홀구" }));
    // 입력 화면 안내(정적 문장) — 자산 1의 「비사업용 토지 여부 검토」 토글은 보유 상황 단계(SpecialSituationSection)에 있다
    await page.getByRole("button", { name: "보유 상황" }).first().click();
    const note = page.getByTestId("nbl-farmland-reorg-note").first();
    await expect(note).toBeVisible({ timeout: 15_000 });
    await expect(note).toContainText("인천 구 재편(2026.7.1.)");
    await expect(note).toContainText("제물포구 소재 농지와 검단구 거주");
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "e2e/_artifacts/nbl-reorg-br1-note.png" });
    const nbl = await calc(page);
    expect(nbl?.residenceMatch?.matchType).toBe("adjacent");
    expect(nbl?.residenceMatch?.byReorg).toBe(true);
    expect(nbl?.isNonBusinessLand, "재촌 인정 → 사업용").toBe(false);
    await expect(page.getByText(/경작개시 당시 행정구역으로는/).first()).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: "e2e/_artifacts/nbl-reorg-br1-result.png", fullPage: true });
  });

  test("[BR-2] 영종구 농지 / 서해구 거주 — 옛 중구–옛 서구는 해협으로 안 맞닿음 → 연접 아님(확장 안 함)", async ({ page }) => {
    await seed(page, land("28155", { code: "28275", name: "인천 서해구" }));
    const nbl = await calc(page);
    // 재촌이 인정되지 않으면 echo 자체가 없고 판정이 비사업용으로 갈린다 — BR-1(사업용)과 짝
    expect(nbl?.isNonBusinessLand, "재촌 불인정 → 비사업용").toBe(true);
    expect(nbl?.residenceMatch?.matchType).not.toBe("adjacent");
    await expect(page.getByText(/경작개시 당시 행정구역으로는/)).toHaveCount(0);
  });

  test("[BR-3] 경작개시(2026-07-01)가 시행일과 같으면 확장 안 함 — 영종구 / 미추홀구는 현행대로 비연접", async ({ page }) => {
    const a = land("28155", { code: "28177", name: "인천 미추홀구" }, "2026-07-01");
    (a.nblBusinessUsePeriods[0] as { endDate: string }).endDate = "2026-12-14";
    (a.nblResidenceHistories[0] as { endDate: string }).endDate = "2026-12-14";
    await seed(page, a);
    const nbl = await calc(page);
    // 재촌이 인정되지 않으면 echo 자체가 없고 판정이 비사업용으로 갈린다 — BR-1(사업용)과 짝
    expect(nbl?.isNonBusinessLand, "재촌 불인정 → 비사업용").toBe(true);
    expect(nbl?.residenceMatch?.matchType).not.toBe("adjacent");
  });
});
