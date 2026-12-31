/**
 * transfer-inventory-builder-surcharge.spec.ts
 *
 * 재고주택 사업 유형 — 주택신축판매업자(건설업) 재고는 다주택 중과 주택 수에서도 빠진다(집행기준 104-167의3-6 ·
 * 재재산-261). 부동산매매업자 재고·미선택은 영 §167의3②3호대로 산입한다.
 *
 * 1) 행 편집 ⑦ 카드 — 토글 → 사업 유형 택일(기본 = 부동산매매업자) → 안내 문구 · 표 배지
 * 2) ④ 전송(Network) — 신축판매업자 행은 요청 본문 houses[]에 없고 householdHousingCount도 그만큼 준다
 * 3) 결과 — 같은 시료에서 매매업자 재고는 3주택, 신축판매업자 재고는 2주택으로 중과를 판정한다
 *
 * 실행: E2E_PORT=3187 npx playwright test e2e/transfer-inventory-builder-surcharge.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { gotoTransferHoldingsStep, otherHouse } from "./_helpers/transfer-seed";

const SELLING = {
  acquisitionDate: "2019-01-01",
  addressJibun: "서울 강남구 테스트동 1-1",
  regionCode: "1168010100",
};
const FORM = {
  transferDate: "2026-07-01",
  contractTotalPrice: "2000000000",
  isRegulatedArea: true,
  isRegulatedAreaTouched: true,
  wasRegulatedAtAcquisition: false,
  wasRegulatedAtAcquisitionTouched: true,
};
const seoul = (id: string, over: Record<string, unknown> = {}) =>
  otherHouse(id, "2018-01-01", { region: "capital", regionCode: "1168010100", officialPrice: "500000000", ...over });

async function seed(page: Page, houses: Record<string, unknown>[]) {
  await gotoTransferHoldingsStep(page, {
    houses,
    assetOver: { ...SELLING, actualSalePrice: "2000000000" },
    formOver: { ...FORM, householdHousingCount: String(1 + houses.length) },
  });
}

async function calc(page: Page) {
  await page.getByRole("button", { name: "가산세", exact: true }).first().click();
  const req = page.waitForRequest((r) => r.url().includes("/api/calc/transfer") && r.method() === "POST", { timeout: 30_000 });
  await page.getByRole("button", { name: "세금 계산하기" }).click();
  const body = (await req).postDataJSON() as { householdHousingCount: number; houses?: { id: string; isInventoryHouse?: boolean }[] };
  await page.getByText("다주택 중과세 판정 상세").first().waitFor({ timeout: 30_000 });
  return body;
}

test.describe("재고주택 사업 유형 — 주택신축판매업자 재고의 중과 주택 수 제외", () => {
  test("⑦ 카드: 토글 → 기본 부동산매매업자 → 신축판매업자 선택 시 안내·배지가 바뀐다", async ({ page }) => {
    await seed(page, [seoul("h1")]);
    await page.getByRole("button", { name: "주택 1 편집" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("switch", { name: /이 주택은 재고주택입니다/ }).click();

    await expect(dialog.getByTestId("house-row-inventory-kind-dealer")).toBeChecked();
    await expect(dialog.getByTestId("house-row-inventory-surcharge-note")).toContainText("중과 주택 수에 그대로 셉니다");

    await dialog.getByTestId("house-row-inventory-kind-builder").check();
    await expect(dialog.getByTestId("house-row-inventory-kind-builder")).toBeChecked();
    await expect(dialog.getByTestId("house-row-inventory-surcharge-note")).toContainText("중과 주택 수에 넣지 않고 계산합니다");

    await dialog.getByRole("button", { name: "완료" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("house-inventory-badge-h1")).toContainText("재고주택(주택신축판매업자) — 비과세·중과 주택 수 모두 제외");

    // 매매업자로 되돌리면 배지도 되돌아간다
    await page.getByRole("button", { name: "주택 1 편집" }).click();
    await dialog.getByTestId("house-row-inventory-kind-dealer").check();
    await dialog.getByRole("button", { name: "완료" }).click();
    await expect(page.getByTestId("house-inventory-badge-h1")).toContainText("(중과 주택 수 포함)");

    // 토글을 끄면 사업 유형도 지워진다 — 다시 켜면 기본(매매업자)부터다
    await page.getByRole("button", { name: "주택 1 편집" }).click();
    await dialog.getByTestId("house-row-inventory-kind-builder").check();
    await dialog.getByRole("switch", { name: /이 주택은 재고주택입니다/ }).click(); // OFF
    await dialog.getByRole("switch", { name: /이 주택은 재고주택입니다/ }).click(); // ON
    await expect(dialog.getByTestId("house-row-inventory-kind-dealer")).toBeChecked();
  });

  test("④ 전송: 신축판매업자 행은 houses[]에 없고 주택 수가 준다 · 매매업자 행은 표지와 함께 간다", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, [
      seoul("h1"),
      seoul("hb", { isInventoryHouse: true, inventoryBusinessKind: "new_house_builder" }),
      seoul("hd", { isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" }),
    ]);
    const body = await calc(page);
    expect(body.houses?.map((h) => h.id)).toEqual(["selling", "h1", "hd"]);
    expect(body.houses?.find((h) => h.id === "hd")?.isInventoryHouse).toBe(true);
    expect(body.householdHousingCount).toBe(3); // 양도 1 + h1 + hd (hb 제외)
  });

  test("결과: 매매업자 재고는 3주택 중과 · 신축판매업자 재고는 2주택 중과", async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, [seoul("h1"), seoul("hx", { isInventoryHouse: true, inventoryBusinessKind: "real_estate_dealer" })]);
    const dealerBody = await calc(page);
    expect(dealerBody.householdHousingCount).toBe(3);
    // 판정 카드가 떠 있어야 아래 단언이 유효하다(미렌더 시 침묵 통과 방지) — `calc`가 카드 노출까지 기다린다.
    await expect(page.getByText("중과세 적용 — 3주택+ (+30%p)").first()).toBeVisible();
    await expect(page.getByText("중과 산정 주택 수(조합원입주권·분양권 포함)").first()).toBeVisible();

    await seed(page, [seoul("h1"), seoul("hx", { isInventoryHouse: true, inventoryBusinessKind: "new_house_builder" })]);
    const builderBody = await calc(page);
    expect(builderBody.householdHousingCount).toBe(2);
    await expect(page.getByText("중과세 적용 — 2주택 (+20%p)").first()).toBeVisible();
    await expect(page.getByText("중과세 적용 — 3주택+ (+30%p)")).toHaveCount(0); // SR1225-135 — 옛 「(+30%)」 표기로 두면 늘 0건이라 아무것도 검사하지 않는다
  });
});
