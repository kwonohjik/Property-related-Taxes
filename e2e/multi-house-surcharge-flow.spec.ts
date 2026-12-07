/**
 * 다주택 중과 판정 메뉴 — 시드 → 판정 → 표·상세 → 계산기 넘기기 (계획서 `multi-house-surcharge-judgment-menu.plan.md` §7.3 · P7).
 *
 * MHF-7 조합원입주권 양도 표(V-5 · `multi-house-surcharge-menu-residuals.plan.md` §2).
 *
 * 단위 anchor는 route·뷰를 따로 본다. 여기서는 **폼 → ④ 본문 → Zod → route → 엔진 → 결과 뷰 → 계산기 store**가 한 줄로
 * 이어지는지 본다(`feedback_leaf_anchor_skips_zod_layer`).
 */
import { test, expect, type Page } from "@playwright/test";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { DIRECT_RESIDENCE, selectDirectResidenceInput } from "./_helpers/residence-direct";
import { answerPhrp154_10NoIfUnanswered } from "./_helpers/judgment-seed";

const GANGNAM = "1168010100";
const house = (id: string) => ({
  id,
  region: "capital" as const,
  regionCode: GANGNAM,
  acquisitionOrigin: "general" as const,
  acquisitionDate: "2010-01-01",
  officialPrice: "500000000",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
});

/** 강남 양도 주택 + 강남 2채 · 양도 2021-06-01 ⇒ 3주택 이상 중과(유예 창 전) */
function seedForm(over: Record<string, unknown> = {}) {
  return {
    state: {
      formData: {
        assets: [
          {
            ...makeDefaultAsset(1),
            ...DIRECT_RESIDENCE,
            assetKind: "housing",
            acquisitionCause: "purchase",
            acquisitionDate: "2015-01-01",
            regionCode: GANGNAM,
            residencePeriodMonthsAsset: "0",
          },
        ],
        transferDate: "2021-06-01",
        contractTotalPrice: "1000000000",
        isOneHousehold: true,
        presaleRights: [],
        houses: [house("h1"), house("h2")],
        ...over,
      },
      pendingMigration: false,
    },
    version: 0,
  };
}

async function gotoResult(page: Page, over: Record<string, unknown> = {}) {
  await page.goto("/calc/multi-house-surcharge");
  await expect(page.getByTestId("one-house-household")).toBeVisible();
  await page.evaluate((s) => sessionStorage.setItem("one-house-judgment-wizard", JSON.stringify(s)), seedForm(over));
  await page.reload();
  await expect(page.getByTestId("one-house-household")).toBeVisible();
  await page.getByRole("button", { name: "다음" }).click();
  await answerPhrp154_10NoIfUnanswered(page);
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByTestId("surcharge-judge-cta").click();
  await expect(page.getByTestId("surcharge-result")).toBeVisible();
}

test.describe("다주택 중과 판정 — 흐름", () => {
  test("MHF-1 3주택 이상 중과 — 결론 · 표(양도 예정 주택 정밀 · 다른 행 간이) · 판정 순서 · 세율 +30%p", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page);
    await expect(page.getByTestId("surcharge-conclusion-label")).toHaveText("3주택 이상 중과");
    await expect(page.getByTestId("surcharge-row-selling")).toBeVisible();
    await expect(page.getByTestId("surcharge-cell-ifSold-h1")).toContainText("(간이)");
    await expect(page.getByTestId("surcharge-selling-detail")).toContainText("여기서 결론");
    await expect(page.getByTestId("surcharge-rate-line")).toHaveText("기본세율 + 30%p");
    await expect(page.getByTestId("surcharge-exemption-summary")).toBeVisible();
  });

  test("MHF-2 양도 주택 문화유산 선언 → 중과 없음 → 계산기로 넘기면 그 사실이 계산기 폼에 도착한다", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page, { sellingHouseExclusion: { isCulturalHeritage: true } });
    await expect(page.getByTestId("surcharge-conclusion-label")).toHaveText("중과 없음");
    await page.getByTestId("surcharge-calculate-tax").click();
    // CI dev 서버는 /calc/transfer-tax를 처음 컴파일하는 데 5초를 넘길 수 있다(2026-11-18 trace: RSC 요청 대기 중 기본 5초 만료) — rental-urban-life-apt-deadline V10과 같이 30초
    await expect(page).toHaveURL(/\/calc\/transfer-tax$/, { timeout: 30_000 });
    const exclusion = await page.evaluate(() => {
      const raw = sessionStorage.getItem("transfer-tax-wizard") ?? localStorage.getItem("transfer-tax-wizard");
      return raw ? JSON.parse(raw).state?.formData?.sellingHouseExclusion : null;
    });
    expect(exclusion).toEqual({ isCulturalHeritage: true });
  });

  test("MHF-4 세부담 시뮬레이션 — 취득가액을 넣어 비교하면 판정대로(A)·중과가 없다면(B)와 차액이 나온다", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page);
    await page.getByTestId("surcharge-to-simulation").click();
    await page.getByTestId("surcharge-sim-acquisition-price").fill("500000000");
    await page.getByTestId("surcharge-sim-expenses").fill("10000000");
    await page.getByTestId("surcharge-simulate-cta").click();
    // 강남 3주택 · 양도 10억 · 취득 5억 · 필요경비 1천만 · 2015-01-01 취득 → 2021-06-01 양도(route anchor S-1과 같은 값)
    await expect(page.getByTestId("surcharge-sim-a-total")).toHaveText("347,435,000");
    await expect(page.getByTestId("surcharge-sim-b-total")).toHaveText("160,688,000");
    await expect(page.getByTestId("surcharge-sim-difference")).toHaveText("186,747,000");
    await expect(page.getByTestId("surcharge-sim-a-rate-sub")).toHaveText("가산 30%p 포함");
  });

  // MHS2612-MS-26
  test("MHF-4b 공동명의 50% — ⑤ 본문에 simulation.ownershipRatio가 실리고 지분 양도가액 줄 · 계산기와 같은 A·B가 나온다", async ({ page }) => {
    test.setTimeout(90_000);
    const base = seedForm().state.formData.assets[0];
    await gotoResult(page, {
      assets: [{ ...base, ownershipRemainderThirdParty: "yes", ownershipNumerator: "50", ownershipDenominator: "100" }],
    });
    await page.getByTestId("surcharge-to-simulation").click();
    await expect(page.getByTestId("surcharge-sim-share-transfer-price")).toContainText("500,000,000");
    await page.getByTestId("surcharge-sim-acquisition-price").fill("500000000");
    await page.getByTestId("surcharge-sim-expenses").fill("10000000");
    const req = page.waitForRequest((r) => r.url().includes("/api/calc/multi-house-surcharge-judgment"));
    await page.getByTestId("surcharge-simulate-cta").click();
    expect((await req).postDataJSON().simulation).toEqual({ acquisitionPrice: 500_000_000, expenses: 10_000_000, ownershipRatio: 0.5 });
    // 같은 사실을 양도세 계산기에 넣은 totalTax(anchor S-11)
    await expect(page.getByTestId("surcharge-sim-a-total")).toHaveText("160,050,000");
    await expect(page.getByTestId("surcharge-sim-b-total")).toHaveText("67,735,800");
  });

  test("MHF-5 홈 카드는 새 건으로 연다 — 남아 있던 입력을 비운다(D5)", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page);
    await page.goto("/");
    await page.getByRole("link", { name: /다주택 중과 판정/ }).click();
    // CI dev 서버는 판정 화면을 처음 컴파일하는 데 5초를 넘길 수 있다(2026-11-18 #3458 trace와 같은 원인) — 계산기 이동과 같이 30초
    await expect(page).toHaveURL(/\/calc\/multi-house-surcharge/, { timeout: 30_000 });
    await expect(page.getByTestId("one-house-household")).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() => JSON.parse(sessionStorage.getItem("one-house-judgment-wizard") ?? "{}").state?.formData?.houses?.length ?? 0),
      )
      .toBe(0);
  });

  test("MHF-6 보유 주택을 양도 예정 주택으로 바꿔 판정 — 확인 → ② 고지 → 다시 판정하면 그 주택이 양도 예정 주택", async ({ page }) => {
    test.setTimeout(90_000);
    // h1은 양도 주택(2015)보다 나중(2018) 취득 — 맞바꾼 뒤 옛 양도 주택이 더 오래된 행이 되어 §155① 취득 경위 질문이 생기지 않는다
    await gotoResult(page, { houses: [{ ...house("h1"), acquisitionDate: "2018-01-01" }, house("h2")] });
    await page.getByTestId("surcharge-swap-h1").click();
    await page.getByRole("button", { name: "바꿔서 판정" }).click();
    await expect(page.getByTestId("surcharge-swap-notice")).toBeVisible();
    await expect(page.getByTestId("surcharge-swap-cleared")).toContainText("예상 양도가액");
    const swapped = await page.evaluate(() => {
      const f = JSON.parse(sessionStorage.getItem("one-house-judgment-wizard") ?? "{}").state?.formData;
      return { acq: f?.assets?.[0]?.acquisitionDate, rows: f?.houses?.map((h: { id: string; acquisitionDate: string }) => `${h.id}:${h.acquisitionDate}`) };
    });
    // h1 자리에 옛 양도 주택(2015)이 들어가고, 새 양도 주택은 h1이던 2018 취득 주택이다
    expect(swapped).toEqual({ acq: "2018-01-01", rows: ["h1:2015-01-01", "h2:2010-01-01"] });
    // 새 양도 주택의 양도 사실 — 양도가액과 거주기간(전환은 거주를 비워 ⑧이 다시 묻게 한다)
    await page.getByTestId("one-house-sale-price").fill("900000000");
    await selectDirectResidenceInput(page);
    await answerPhrp154_10NoIfUnanswered(page);
    await page.getByRole("button", { name: "다음" }).click();
    await page.getByTestId("surcharge-judge-cta").click();
    await expect(page.getByTestId("surcharge-conclusion-label")).toHaveText("3주택 이상 중과");
  });

  test("MHF-7 조합원입주권 양도 — ② 종전 주택의 가격 입력 → 범위 밖 사유와 함께 보유 주택별 표(입주권 불산입 · 주택 수 2)", async ({ page }) => {
    test.setTimeout(90_000);
    const right = { ...seedForm().state.formData.assets[0], assetKind: "right_to_move_in", regionCode: "4719010100" };
    await page.goto("/calc/multi-house-surcharge");
    await expect(page.getByTestId("one-house-household")).toBeVisible();
    await page.evaluate((s) => sessionStorage.setItem("one-house-judgment-wizard", JSON.stringify(s)), seedForm({ assets: [right] }));
    await page.reload();
    await page.getByRole("button", { name: "다음" }).click();
    await page.getByTestId("surcharge-selling-right-value").fill("250000000");
    await page.getByRole("button", { name: "다음" }).click();
    const req = page.waitForRequest((r) => r.url().includes("/api/calc/multi-house-surcharge-judgment"));
    await page.getByTestId("surcharge-judge-cta").click();
    expect((await req).postDataJSON().sellingRightValue).toBe(250000000);
    await expect(page.getByTestId("surcharge-scope-unsupported")).toContainText("조합원입주권");
    await expect(page.getByTestId("surcharge-row-selling-right")).toContainText("양도 예정 조합원입주권");
    await expect(page.getByTestId("surcharge-cell-counted-selling-right")).toContainText("불산입");
    await expect(page.getByTestId("surcharge-cell-ifSold-h1")).toContainText("(간이)");
    await expect(page.getByTestId("surcharge-count-summary")).toContainText("2");
    await expect(page.getByTestId("surcharge-swap-h1")).toHaveCount(0);
  });

  // MHS2612-MS-04 — 주택 1 + 조합원입주권 1(승계) 세대도 한시 유예 나·다목 입력이 ④로 실려 결과가 「한시 유예」다(종전: 중과).
  test("MHF-8 강남 1채 + 조합원입주권 1(승계) · 양도 2026-07-01 · 다목 사실 → 결과 한시 유예(§167의11①12호 다목)", async ({ page }) => {
    test.setTimeout(90_000);
    const right = { id: "r1", type: "redevelopment_right", acquisitionDate: "2022-05-01", region: "capital", memberOrigin: "successor" };
    await gotoResult(page, {
      transferDate: "2026-07-01",
      houses: [],
      presaleRights: [right],
      gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, depositReceiptConfirmed: true },
    });
    // MHS2612-MS-04 — 결론 라벨이 유예를 가른다(suspension 단계 제목에도 「한시 유예」가 있어 결과 전체 부분 일치는 중과 결과에서도 통과한다)
    await expect(page.getByTestId("surcharge-conclusion-label")).toHaveText("2주택 중과 — 한시 유예");
    await expect(page.getByTestId("surcharge-step-suspension")).toContainText("§167의11①12호 다목");
    await expect(page.getByTestId("surcharge-result")).toContainText("§167의11①12호");
  });

  test("MHF-9 MHS2612-MS-36 혼인 합가 — 배우자 보유 명부 행(h2)의 표 ⑤ 칸에 S4 확인 필요(결론은 3주택 이상 중과 그대로)", async ({ page }) => {
    test.setTimeout(90_000);
    // 혼인 2020-01-01 · 양도 2021-06-01(5년 안) · 본인 쪽 h1 · 배우자 쪽 h2(양도일 현재도 배우자 보유) · 혼인 뒤 새 취득 없음
    await gotoResult(page, {
      marriageDate: "2020-01-01",
      marriageNewAcquisition: "no",
      houses: [
        { ...house("h1"), mergeOrigin: "seller_side" },
        { ...house("h2"), mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", isSpouseOwned: true },
      ],
    });
    await expect(page.getByTestId("surcharge-cell-ifSold-h2")).toContainText(
      "배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요",
    );
  });

  // MHS2612-MS-30 — 양도 주택이 위기 취득(2009.3.16.~2012.12.31.)이면 결론이 「세율 가산 없음」을 말하고 카드 톤이 amber다(rose 단일 톤 아님).
  test("MHF-10 MHS2612-MS-30 양도 주택 위기 취득 2010-06-01 + 서초 1채 → 결론 「2주택 중과 대상 — 세율 가산 없음」 · amber 카드 · 표 ⑤ 같은 문구", async ({ page }) => {
    test.setTimeout(90_000);
    const crisis = { ...seedForm().state.formData.assets[0], acquisitionDate: "2010-06-01" };
    await gotoResult(page, { assets: [crisis], houses: [{ ...house("h1"), regionCode: "1165010100", acquisitionDate: "2015-01-01" }] });
    await expect(page.getByTestId("surcharge-conclusion-label")).toHaveText("2주택 중과 대상 — 세율 가산 없음");
    await expect(page.getByTestId("surcharge-conclusion").locator("> div").first()).toHaveClass(/border-amber-200/);
    await expect(page.getByTestId("surcharge-cell-ifSold-selling")).toContainText("2주택 중과 대상 — 세율 가산 없음");
  });

  // MHS2612-MS-35 — 지구 한정 동(수원 영통구 매탄동)의 보유 주택이 지구 안인지 답하지 않았으면 ④와 ⑤가 확인을 요청한다.
  test("MHF-11 MHS2612-MS-35 양도 2019-06-01 · 매탄 행 지구 안 미응답 → ④ 「안인지 확인 필요」 · ⑤ 「지구 안인지 답하지 않아」", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page, { transferDate: "2019-06-01", houses: [{ ...house("h2"), regionCode: "4111710100", acquisitionDate: "2015-01-01" }] });
    await expect(page.getByTestId("surcharge-district-unanswered-h2")).toContainText("안인지 확인 필요");
    await expect(page.getByTestId("surcharge-cell-ifSold-h2")).toContainText("지구 안인지 답하지 않아");
  });

  test("MHF-3 두 메뉴 교차 링크는 입력을 유지한다", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoResult(page);
    await page.getByTestId("surcharge-to-one-house-link").click();
    // CI dev 서버는 판정 화면을 처음 컴파일하는 데 5초를 넘길 수 있다(2026-11-18 #3458 trace와 같은 원인) — 계산기 이동과 같이 30초
    await expect(page).toHaveURL(/\/calc\/one-house-exemption$/, { timeout: 30_000 });
    // 입력을 함께 쓴다 — 1주택 메뉴 사이드바 요약에 시드한 양도 예정일이 그대로 있다
    await expect(page.locator("aside")).toContainText("2021-06-01");
    await page.getByTestId("one-house-to-surcharge-link").click();
    // CI dev 서버는 판정 화면을 처음 컴파일하는 데 5초를 넘길 수 있다(2026-11-18 #3458 trace와 같은 원인) — 계산기 이동과 같이 30초
    await expect(page).toHaveURL(/\/calc\/multi-house-surcharge$/, { timeout: 30_000 });
  });
});
