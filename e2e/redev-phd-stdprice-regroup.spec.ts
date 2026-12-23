/**
 * 재개발 §164⑦ PHD 환산 — 기준시가 입력 **항목축 재편** + 건물 기준시가 계산기 E2E.
 * 계획서: docs/00-pm/redev-phd-stdprice-section-regroup.plan.md (V-7 브라우저 확인)
 *
 * 검증:
 *   P-1 §164⑦ 발동(취득일 < 최초공시일) 시 「토지 기준시가」·「건물 기준시가」 2섹션 렌더,
 *       종전 시점축 헤더(Sum_A/Sum_F 산정)는 사라졌다
 *   P-2 건물 섹션의 「건물 기준시가 계산」 런처가 **1개**이고 모달이 실제로 열린다
 *       (종전에는 이 자산에 계산기 진입점이 아예 없었다 — "수동 입력")
 *   P-3 §164⑦ 미발동(취득일 ≥ 최초공시일)이면 두 섹션·런처가 없고 단일 라목값 칸이 뜬다
 *   P-4 두 합계가 같으면 §164⑧ 준용 안내로 막고, 최초공시일을 비우면 직접 입력으로 이어진다
 *   P-5 「§164⑧ 준용 가액 계산」 — 전기 자료를 채워 적용하면 결과까지 같은 산식·값이 나온다
 */
import { test, expect, type Page } from "@playwright/test";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";

function seedForm(acquisitionDate: string) {
  return seedWithDeclaredRoster({
    state: {
      formData: {
        assets: [{
          ...makeDefaultAsset(1),
          assetKind: "redevelopment_apt",
          acquisitionCause: "purchase",
          acquisitionDate,
          // ⑤ 라디오를 환산으로 — 이 값이 환산 입력 본문의 게이트다
          useEstimatedAcquisition: true,
          actualSalePrice: "420000000",
          redevSubject: "right",
          redevApprovalLawBasis: "urban_renovation_art_74",
          redevOriginalAssetType: "housing",
          redevSettlementDirection: "pay",
          redevApprovalDate: "2009-06-01",
          redevRightsValue: "300000000",
          redevSettlementAmount: "50000000",
          redevPreApprovalExpenses: "0",
          redevPostApprovalExpenses: "0",
          redevManagementDisposalHousingPrice: "132000000",
          // 최초공시일 — 단독주택 개별주택가격 최초 공시일
          redevFirstDisclosureDate: "2005-04-30",
          redevFirstDisclosureHousingPrice: "86000000",
          redevAcquisitionHousingPrice: "100000000",
          redevLandArea: "83.2",
          redevLandPricePerSqmAtAcq: "1400000",
          redevLandPricePerSqmAtFirst: "1400000",
          redevBuildingStdPriceAtAcq: "6507200",
          redevBuildingStdPriceAtFirst: "6507200",
          addressJibun: "경기도 수원시 영통구 영통동 957-6",
        }],
        transferDate: "2026-03-02",
        filingDate: "2026-04-30",
        contractTotalPrice: "420000000",
        householdHousingCount: "2",
        householdNoOtherHousesConfirmed: true,
        householdNoPresaleRightsConfirmed: true,
        isRegulatedArea: false,
        wasRegulatedAtAcquisition: false,
        isUnregistered: false,
      },
      pendingMigration: false,
    },
    version: 0,
  });
}

async function openAssetStep(page: Page, acquisitionDate: string) {
  await page.goto("/calc/transfer-tax");
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.evaluate(
    (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
    seedForm(acquisitionDate),
  );
  await page.reload();
  await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
  await page.getByRole("button", { name: /취득정보/ }).first().click();
  await expect(page.getByText("환산 기준시가").first()).toBeVisible();
}

test.describe("재개발 §164⑦ PHD — 기준시가 항목축 재편", () => {
  test("P-1: 토지·건물 2섹션 렌더 + 종전 시점축 헤더 제거", async ({ page }) => {
    test.setTimeout(60_000);
    await openAssetStep(page, "2003-05-10"); // < 2005-04-30 → §164⑦ 발동

    await expect(page.getByText("§164⑦ 본문 발동").first()).toBeVisible();
    await expect(page.getByText("토지 기준시가", { exact: true })).toBeVisible();
    await expect(page.getByText("건물 기준시가", { exact: true })).toBeVisible();
    // 종전 시점축 헤더는 없다
    await expect(page.getByText(/Sum_A 산정/)).toHaveCount(0);
    await expect(page.getByText(/Sum_F 산정/)).toHaveCount(0);

    // 입력 4칸은 그대로 남는다 — 재편이 입력 경로를 줄이지 않는다
    await expect(page.getByText("취득시 개별공시지가 (원/㎡)")).toBeVisible();
    await expect(page.getByText("최초공시 당시 개별공시지가 (원/㎡)")).toBeVisible();
    await expect(page.getByText("취득시 건물 기준시가")).toBeVisible();
    await expect(page.getByText("최초공시 당시 건물 기준시가")).toBeVisible();
  });

  test("P-2: 건물 기준시가 계산 런처 1개 — 모달이 열린다", async ({ page }) => {
    test.setTimeout(60_000);
    await openAssetStep(page, "2003-05-10");

    const launcher = page.getByRole("button", { name: /건물 기준시가 계산/ });
    await expect(launcher).toHaveCount(1);
    await launcher.click();
    // 모달 본문 — 둘째 시점 라벨이 "최초공시 시점"으로 override 된다
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText(/최초공시 시점/).first()).toBeVisible();

    // 🔴 세목은 양도로 **고정**이어야 한다(lockedTaxType). 라디오가 뜨면 사용자가
    //    「상속·증여(1시점)」로 바꿀 수 있고, 그 모드의 적용 버튼은 이 호출부에 미배선인
    //    onApply를 불러 **침묵 no-op**이 되면서 잘못된 스냅샷만 남는다.
    await expect(page.getByRole("radio", { name: /상속·증여\(1시점\)/ })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /양도\(취득·양도 2시점\)/ })).toHaveCount(0);
  });

  test("P-3: §164⑦ 미발동이면 두 섹션·런처가 없고 단일 라목값 칸이 뜬다", async ({ page }) => {
    test.setTimeout(60_000);
    await openAssetStep(page, "2010-03-01"); // ≥ 2005-04-30 → 미발동

    await expect(page.getByText("취득당시 주택공시가격").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /건물 기준시가 계산/ })).toHaveCount(0);
    await expect(page.getByText("토지 기준시가", { exact: true })).toHaveCount(0);
  });

  test("P-4: 두 합계가 같으면 §164⑧ 준용 안내로 막고, 안내대로 하면 다음 단계로 간다", async ({ page }) => {
    test.setTimeout(90_000);
    await openAssetStep(page, "2005-04-09"); // 최초공시(2005-04-30)와 같은 연도 · 두 시점 합계 동일

    const notice = page.getByTestId("redev-phd-same-sum-notice");
    await expect(notice).toBeVisible();
    await expect(page.getByText("환산취득가 미리보기")).toHaveCount(0);

    const next = page.getByRole("button", { name: "다음", exact: true });
    const issue = page.getByRole("button", { name: /§164⑧을 준용해야/ });
    await next.click();
    await expect(issue).toBeVisible();

    // 안내대로 — 최초공시일을 비우면 취득당시 가격 칸이 나온다
    const date = page.locator('[data-asset-card-index="0"] [data-field="redevFirstDisclosureDate"]');
    for (const part of ["일", "월", "연도"]) await date.getByLabel(part, { exact: true }).fill("");
    await expect(notice).toHaveCount(0);
    const price = page.locator('[data-asset-card-index="0"] [data-field="redevAcquisitionHousingPrice"] input').first();
    await price.click();
    await price.press("ControlOrMeta+a");
    await price.pressSequentially("85034988");
    await expect(page.getByText("환산취득가 미리보기")).toBeVisible();

    await next.click();
    await expect(page.getByRole("button", { name: "보유 상황", exact: true })).toHaveAttribute("aria-current", "step");
  });

  test("P-5: 계산 버튼 → 전기 자료(조회·건물 계산기·조정월수) → 적용 → 결과에 준용 산식", async ({ page }) => {
    test.setTimeout(120_000);
    // 보광동 실제 응답(2026-12-23 실호출)의 가격·공시일 — 취득 2005-04-09의 취득당시는 2004년분, 전기는 2003년분이다.
    const NOTICE: Record<string, { price: number; announcedDate: string }> = {
      "2003": { price: 945000, announcedDate: "2003-06-30" },
      "2004": { price: 1360000, announcedDate: "2004-06-30" },
      "2005": { price: 2120000, announcedDate: "2005-05-31" },
    };
    await page.route("**/api/address/standard-price**", (route) => {
      const year = new URL(route.request().url()).searchParams.get("year") ?? "";
      const hit = NOTICE[year];
      return route.fulfill({ status: hit ? 200 : 404, json: hit ? { ...hit, year, priceType: "land_price" } : { error: { message: "없음" } } });
    });
    await openAssetStep(page, "2005-04-09");

    // 오류를 누르면 계산 버튼으로 온다
    await page.getByRole("button", { name: "다음", exact: true }).click();
    await page.getByRole("button", { name: /§164⑧을 준용해야/ }).click();
    const launcher = page.getByRole("button", { name: "§164⑧ 준용 가액 계산", exact: true });
    await expect(launcher).toBeFocused();
    await launcher.click();

    const modal = page.getByRole("dialog").filter({ has: page.getByTestId("sec164-7-proviso-form") });
    await modal.getByRole("button", { name: "전기 공시지가 조회" }).click();
    await expect(modal.getByTestId("sec164-7-prior-land")).toHaveValue("945,000");
    await expect(modal.getByTestId("sec164-7-adjust-months")).toHaveValue("12");
    await expect(modal.getByRole("button", { name: "적용", exact: true })).toBeDisabled();

    // 모달 위에 건물 기준시가 계산기를 겹쳐 열고 전기(2004년) 한 시점을 적용한다
    await modal.getByRole("button", { name: "전기 건물 기준시가 계산" }).click();
    const calc = page.getByRole("dialog").filter({ hasText: "계산 후 적용할 시점의 금액을" });
    await expect(calc.getByText("2004년", { exact: true }).first()).toBeVisible();
    await calc.getByText("구조 선택").first().click();
    await page.getByRole("listbox").getByRole("option", { name: /철근콘크리트조/ }).first().click();
    await calc.getByText("용도 선택").first().click();
    await page.getByRole("listbox").getByRole("option", { name: /단독주택/ }).first().click();
    await calc.getByPlaceholder("연면적").fill("60");
    await calc.getByPlaceholder("신축연도 (4자리)").fill("1980");
    await calc.getByRole("button", { name: "공시지가 조회" }).first().click();
    await calc.getByRole("button", { name: /계산하기/ }).click();
    await calc.getByRole("button", { name: /취득시.*적용|적용.*취득시/ }).click();
    await expect(calc).toBeHidden();
    await expect(modal.getByTestId("sec164-7-prior-building")).not.toHaveValue("");

    // 계산기 값 대신 직접 넣어도 된다 — 손계산 값과 원 단위로 맞추려고 바꾼다
    // 전기 합계 85,131,200 · 분모 126,141,866 = 122,987,200 + (122,987,200 − 85,131,200) × 1 ÷ 12
    const building = modal.getByTestId("sec164-7-prior-building");
    await building.click();
    await building.press("ControlOrMeta+a");
    await building.pressSequentially("6507200");
    await expect(modal.getByTestId("sec164-7-proviso-price")).toHaveText("83,849,236");
    await modal.getByRole("button", { name: "적용", exact: true }).click();
    await expect(modal).toBeHidden();
    await expect(page.getByTestId("redev-phd-proviso-applied")).toContainText("85,131,200");
    await expect(page.getByText("환산취득가 미리보기").locator("..")).toContainText("190,566,445");

    // 결과까지 — 요청에 전기 자료가 실리고 결과 카드가 같은 산식을 보인다
    const calcResponse = page.waitForResponse((r) => r.url().includes("/api/calc/transfer") && r.request().method() === "POST", { timeout: 60_000 });
    for (const step of ["보유 상황", "감면·공제", "가산세"]) await page.getByRole("button", { name: step }).first().click();
    await page.getByRole("button", { name: /계산하기/ }).last().click();
    const res = await calcResponse;
    const json = await res.json();
    expect(res.status(), JSON.stringify(json).slice(0, 800)).toBe(200);
    expect(res.request().postDataJSON().redevelopment).toMatchObject({ priorLandPricePerSqm: 945_000, priorBuildingStdPrice: 6_507_200, stdPriceAdjustMonths: 12 });
    expect(json.data.result.redevelopmentDetail.preApproval.apportionedAcquisition).toBe(190566445);
    const detail = page.getByTestId("redev-sec164-8-proviso-detail").first();
    await expect(detail).toContainText("126,141,866");
    await expect(detail).toContainText("83,849,236");
    // 전기 건물 기준시가 계산서도 «전기» 제목으로 나온다
    await expect(page.getByText(/전기 · 재개발 환산 §164⑧ 준용 \(2004년\)/).first()).toBeAttached();
  });

  test("P-6: 최초공시일의 월·일을 0부터 다시 쳐도 화면이 유지된다", async ({ page }) => {
    test.setTimeout(60_000);
    await openAssetStep(page, "2005-04-09");
    const crashes: string[] = [];
    page.on("pageerror", (e) => crashes.push(e.message));
    const date = page.locator('[data-field="redevFirstDisclosureDate"]');
    for (const [label, typed, shown] of [["월", "05", "05"], ["일", "09", "09"]] as const) {
      const box = date.getByLabel(label, { exact: true });
      await box.click();
      await box.press("ControlOrMeta+a");
      await box.pressSequentially(typed, { delay: 80 });
      await expect(box).toHaveValue(shown);
    }
    await expect(page.getByTestId("redev-phd-same-sum-notice")).toBeVisible();
    expect(crashes).toEqual([]);
  });
});
