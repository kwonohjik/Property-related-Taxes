/**
 * 기준시가 「공시가격 조회」 연도 칸 — 1990.8.30. 전 취득 주택·건물은 기준일 연도(1985-01-01 → 1984) (SY-1·SY-2)
 *
 * 계획서: docs/00-pm/std-price-year-pre1985.plan.md (§1.2 표 반전)
 * 짝 anchor(vitest): __tests__/components/std-price-year-pre1985.anchor.test.tsx
 *
 * 수정 전 실측: 강남 교재 모양(공동주택 · 의제취득일 1985-01-01) 취득시 칸 연도가 1990으로 고정, 목록 하한 1985(1984 없음).
 * worktree 실행: E2E_PORT=3101 npx playwright test e2e/std-price-year-pre1985.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { createDefaultTransferFormData } from "../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../lib/stores/calc-wizard-asset-factory";
import { expandAssetSection } from "./_helpers/expandAssetSection";
import { seedWithDeclaredRoster } from "./_helpers/roster-for-declared-count";

function formOf(over: Record<string, unknown>) {
  return {
    ...createDefaultTransferFormData(),
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    assets: [
      {
        ...makeDefaultAsset(1),
        assetId: "sy1",
        addressJibun: "서울특별시 강남구 테스트동 1",
        assetKind: "housing",
        acquisitionCause: "purchase",
        acquisitionDate: "1985-01-01",
        actualSalePrice: "2800000000",
        useEstimatedAcquisition: true,
        usePreHousingDisclosure: false,
        phdAutoOnApplied: true,
        ...over,
      },
    ],
    transferDate: "2026-02-19",
    filingDate: "2026-04-30",
    contractTotalPrice: "2800000000",
    householdHousingCount: "1",
    isOneHousehold: true,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    isUnregistered: false,
  };
}

async function seed(page: Page, formData: Record<string, unknown>) {
  // 시드 직후 첫 로드의 지연 persist 가 시드를 덮는 경합 대비 — 자산 id로 확인하고 재시도
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/calc/transfer-tax");
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    await page.evaluate(
      (s) => sessionStorage.setItem("transfer-tax-wizard", JSON.stringify(s)),
      seedWithDeclaredRoster({ state: { formData, currentStep: 0, pendingMigration: false }, version: 0 }),
    );
    await page.reload();
    await page.getByRole("heading", { name: "양도소득세 계산기" }).waitFor();
    const id = await page.evaluate(() => JSON.parse(sessionStorage.getItem("transfer-tax-wizard") ?? "{}")?.state?.formData?.assets?.[0]?.assetId);
    if (id === "sy1") break;
  }
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transfer-date"] input');
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

/** 취득시 기준시가 위젯의 연도 칸 — 금액 입력(`data-field`)에서 올라가 처음 만나는 `<select>` */
async function acqYear(page: Page) {
  await expect(page.locator('[data-field="standardPriceAtAcq"]').first()).toBeVisible();
  return page.evaluate(() => {
    let node: HTMLElement | null = document.querySelector('[data-field="standardPriceAtAcq"]');
    let sel: HTMLSelectElement | null = null;
    while (node && !(sel = node.querySelector("select"))) node = node.parentElement;
    if (!sel) return null;
    const opts = Array.from(sel.options).map((o) => o.value);
    return { shown: sel.options[sel.selectedIndex]?.value, last: opts[opts.length - 1] };
  });
}

test.describe("기준시가 조회 연도 — 1985년 이전", () => {
  test("SY-1 공동주택 · 의제취득일 1985-01-01(실제 1983-06-15) → 취득시 칸 1984년 · 목록 하한 1984 (수정 전: 1990 · 하한 1985)", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, formOf({ phdHousingType: "apartment", addressDong: "A", addressHo: "101", preDeemedPurchase: { originalAcquisitionDate: "1983-06-15" } }));
    await expandAssetSection(page, 3);
    await expect.poll(() => acqYear(page)).toEqual({ shown: "1984", last: "1984" });
  });

  // 계획서 std-price-year-building-pre1990.plan.md (Q-1 a). 수정 전 실측: 1990 고정 · 조회 요청 year=1990 · 1990년분 × 면적이 총액에 채워짐.
  // 건물(토지 제외) · 매매 · 같은 날 취득은 취득시 칸이 「토지분 + 건물분」 두 칸이다(building-std-total-land-only Q-1 a) — 연도는 토지분 칸에서 본다.
  test("SY-2 건물 · 1985-01-01 → 취득시 토지분 칸 1984년 · 조회 요청 year=1984 · 「없음」이면 단가·합계 비어 있음 (수정 전: 1990 · 1990년분 채움)", async ({ page }) => {
    test.setTimeout(90_000);
    const years: string[] = [];
    await page.route("**/api/address/standard-price**", (r) => {
      const y = new URL(r.request().url()).searchParams.get("year") ?? "";
      years.push(y);
      // 실제 API 실측(역삼동 737): 1990.8.30. 전 연도는 PRICE_NOT_FOUND
      return r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "PRICE_NOT_FOUND", message: `개별공시지가 없음 (PNU: 1168010100100010000, ${y}년)` } }) });
    });
    await seed(page, formOf({ assetKind: "building", acquisitionArea: "100", transferArea: "100" }));
    await expandAssetSection(page, 3);
    const persqm = page.getByTestId("bundled-land-std-acq-persqm");
    await expect(persqm).toBeVisible();
    const box = persqm.locator("xpath=ancestor::div[.//button[contains(., '공시지가 조회')]][1]");
    await expect(box.getByText(/1984년/).first()).toBeVisible();
    await box.getByRole("button", { name: "공시지가 조회" }).click();
    await expect.poll(() => years).toEqual(["1984"]);
    await expect(page.getByText(/개별공시지가 없음/).first()).toBeVisible();
    await expect(persqm).toHaveValue("");
    await expect(page.getByTestId("bundled-std-total-acq-value")).toHaveText("—");
  });
});
