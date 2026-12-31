/**
 * E2E: 영리법인 유증 §3의2② — 교재 「문제 10 상속세 세액」 (회계사 17) 화면 경로
 *
 * 사례: 2026.3.1. 사망 · 갑(피상속인) 비상장 중소기업 ㈜대한 주식 50,000주(50%) 전부를 ㈜대한에 유증
 *   주주: 갑 50% · 을(배우자) 30% · 병(아들) 20% · 총발행 100,000주 · 1주당 순손익·순자산가치 20,000원
 * 손계산(장례비 최소 500만, 시행령 §9②1호):
 *   주식 1주 (20,000×3+20,000×2)÷5 = 20,000 → 50,000주 = 10억 → 과세가액 995,000,000
 *   §24 종합한도 0 → 과세표준 995,000,000 → 산출세액 90,000,000 + 4.95억×30% = 238,500,000
 *   지분상당액 = (238,500,000 − 10억×10%) × 지분율 → 을 41,550,000 · 병 27,700,000
 */
import { test, expect, type Page, type Request } from "@playwright/test";
import {
  addHeir,
  closeHeirEditModal,
  fillAndVerify,
  fillDateAndVerify,
  nextSteps,
  calcAndWaitResult,
} from "./_helpers/tax-flow";

async function setupHeirsAndCorporate(page: Page) {
  await page.goto("/calc/inheritance-tax");
  await page.waitForFunction(() => {
    const el = document.querySelector("input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
  });
  await fillDateAndVerify(page, { year: "2026", month: "3", day: "1" });

  await addHeir(page, "heir", "spouse", { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill("을");
  await closeHeirEditModal(page);

  await addHeir(page, "heir", "child", { keepModalOpen: true });
  await page.getByPlaceholder("예: 홍길동").first().fill("병");
  await closeHeirEditModal(page);

  await addHeir(page, "corporate", undefined, { keepModalOpen: true });
  const dialog = page.getByRole("dialog", { name: "상속인 편집" });
  await expect(dialog.getByText("부표 5 — 영리법인 면제 명세")).toBeVisible();

  const ratios = dialog.getByTestId("corp-shareholder-share-ratio");
  const selects = dialog.locator('select:has(optgroup[label="입력된 상속인"])');

  // 주주 1: 첫 자연인 상속인(을) 자동 연결 → 30%
  await dialog.getByRole("button", { name: /주주 추가/ }).click();
  await expect(ratios).toHaveCount(1);
  await expect(dialog.getByPlaceholder("주주 성명").nth(0)).toHaveValue("을");
  await ratios.nth(0).fill("30");

  // 주주 2: 병(입력된 상속인) 20%
  await dialog.getByRole("button", { name: /주주 추가/ }).click();
  await expect(ratios).toHaveCount(2);
  await selects.nth(1).selectOption({ label: "병 (자녀)" });
  await expect(dialog.getByPlaceholder("주주 성명").nth(1)).toHaveValue("병");
  await ratios.nth(1).fill("20");
  await closeHeirEditModal(page);

  await page.getByRole("button", { name: /^다음/ }).click();
}

async function addUnlistedStockBequest(page: Page) {
  await page.getByRole("button", { name: /\+ 주식·지분 추가/ }).click();
  await page.getByRole("button", { name: /비상장주식/ }).first().click();
  const stock = page.getByRole("dialog").first();
  await expect(stock).toBeVisible();
  await stock.getByLabel(/회사명/).fill("㈜대한");
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(0), "100000"); // 총 발행주식 수
  await fillAndVerify(stock.getByPlaceholder("수량 입력").nth(1), "50000"); // 피상속인 보유 주식 수
  // 1주당 순손익가치 20,000 → 회사 전체 20억 = 연 순손익 2억 × 3개년 ÷ 10%
  await fillAndVerify(stock.getByLabel(/직전 1사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/직전 2사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/직전 3사업연도 순손익액/), "200000000");
  await fillAndVerify(stock.getByLabel(/순자산가치 \(회사 전체/), "2000000000");
  await expect(stock).toContainText("1주당 최종 평가액");
  await expect(stock).toContainText("20,000");
  await expect(stock).toContainText("1,000,000,000");

  // 협의분할 칩 → 법인 칩 → 평가액 전액(10억) 자동 입력
  const allocToggle = stock.getByRole("switch", { name: /협의분할 직접 입력/ });
  await allocToggle.scrollIntoViewIfNeeded();
  await allocToggle.click();
  const allocRows = stock.getByTestId("heir-allocation-rows");
  await expect(allocRows).toBeVisible();
  await allocRows.getByRole("button", { name: /법인/ }).click();
  await expect(stock.getByPlaceholder("분배 금액")).toHaveValue("1,000,000,000");
  await stock.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(stock).toBeHidden();
}

test.describe("영리법인 유증 §3의2② — 교재 문제 10 (비상장 주식 유증)", () => {
  test("Q10-1: 과세가액 995,000,000 · 산출세액 238,500,000 · 지분상당액 을 41,550,000 / 병 27,700,000", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await setupHeirsAndCorporate(page);
    await addUnlistedStockBequest(page);
    await nextSteps(page, 3); // → Step4

    const reqP = page.waitForRequest(
      (r: Request) => r.url().includes("/api/calc/inheritance") && r.method() === "POST",
    );
    const resP = page.waitForResponse(
      (r) => r.url().includes("/api/calc/inheritance") && r.request().method() === "POST",
    );
    await calcAndWaitResult(page);
    const body = (await reqP).postDataJSON();
    const result = (await (await resP).json()).result;

    const corp = body.heirs.find((h: { relation: string }) => h.relation === "corporate");
    expect(corp.shareholders.map((s: { shareRatio: number }) => s.shareRatio)).toEqual([0.3, 0.2]);
    expect(body.estateItems[0].heirAllocations).toEqual([{ heirId: corp.id, amount: 1_000_000_000 }]);

    expect(result.taxBase).toBe(995_000_000);
    expect(result.computedTax).toBe(238_500_000);
    expect(result.corporateExemption.amount).toBe(238_500_000);
    expect(result.finalTax).toBe(0);
    const d = result.corporateExemption.perCorporateBreakdown[0];
    expect(d.tenPercentBaseline).toBe(100_000_000);
    const pay = Object.fromEntries(
      d.shareholderPayments.map((p: { shareholderId: string; paymentAmount: number }) => [
        p.shareholderId,
        p.paymentAmount,
      ]),
    );
    expect(Object.values(pay).sort()).toEqual([27_700_000, 41_550_000]);

    const payableLabel = page.getByText(/면제분 납부세액 — 영리법인 주주인 상속인·직계비속과 그 배우자 별도 납부/);
    await expect(payableLabel).toBeVisible();
    await expect(payableLabel.locator("..")).toContainText("69,250,000");
  });
});
