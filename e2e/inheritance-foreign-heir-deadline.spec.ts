/**
 * E2E: 외국에 주소를 둔 상속인 토글(상증법 §67④) → 신고기한 9개월·별지 제9호 ⑦ (리뷰 N-06)
 *
 * 상속개시 2024-06-10: 6개월이면 2024-12-31, 9개월이면 2025-03-31.
 * 신고기한은 서식 밖 「신고서 항목 주석」(㊺)에만 적는다 — 서명란 「년 월 일」은 빈칸(사용자 결정 2026-12-26).
 */
import { test, expect, type Page } from "@playwright/test";
import { fillDateAndVerify, addLandAsset, nextSteps, calcAndWaitResult, addHeir } from "./_helpers/tax-flow";

async function calcWithToggle(page: Page, on: boolean) {
  await page.goto("/calc/inheritance-tax");
  await fillDateAndVerify(page, { year: "2024", month: "6", day: "10" });
  await addHeir(page, "heir", "child");
  if (on) {
    const card = page.getByTestId("foreign-address-heir-toggle");
    await card.getByRole("switch").click();
    await expect(card).toHaveAttribute("data-checked", "true");
  }
  await page.getByRole("button", { name: /^다음/ }).click();
  await addLandAsset(page, { area: "300", unitPrice: "10000000" });
  await nextSteps(page, 3);
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/api/calc/inheritance") && r.method() === "POST"),
    calcAndWaitResult(page),
  ]);
  return request.postDataJSON() as { foreignAddressHeir?: boolean };
}

test.describe("외국에 주소를 둔 상속인 — 신고기한 9개월", () => {
  test("FAH-1: 켜면 요청에 실리고 ⑦ 「있음」·기한 2025-03-31", async ({ page }) => {
    test.setTimeout(90_000);
    expect((await calcWithToggle(page, true)).foreignAddressHeir).toBe(true);
    await expect(page.getByTestId("ff9-⑦")).toContainText("[V] 있음");
    await expect(page.getByTestId("ff9-filing-annotations")).toContainText("2025-03-31");
    await expect(page.getByTestId("ff9-filing-annotations")).not.toContainText("2024-12-31");
    await expect(page.getByTestId("ff9-cover-section")).not.toContainText("2025-03-31");
  });

  test("FAH-2: 끄면 종전대로 6개월·⑦ 빈칸", async ({ page }) => {
    test.setTimeout(90_000);
    expect((await calcWithToggle(page, false)).foreignAddressHeir).toBeUndefined();
    await expect(page.getByTestId("ff9-⑦")).toHaveText("[ ] 있음 [ ] 없음");
    await expect(page.getByTestId("ff9-filing-annotations")).toContainText("2024-12-31");
  });
});
