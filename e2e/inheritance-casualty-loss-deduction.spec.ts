/**
 * E2E: 상속세 재해손실공제 (상증법 §23)
 *
 * 검증:
 *   - Step4 "재해손실공제 신청 (§23)" 토글 ON → 손실된 재산(주택 10억) 선택 → 12억은 차단 → 손실 4억·보전 1억 입력
 *   - 계산 → 상속공제 상세에 "재해손실공제 (§23)" 행 + 공제 3억 표시
 *   - 자동계산 박스 "공제 신청액" = 3억 (4억 − 1억)
 *
 * 엔진 설계: docs/02-design/features/inheritance-casualty-loss-deduction.engine.design.md
 * UI 설계:  docs/02-design/features/inheritance-casualty-loss-deduction.ui.design.md
 */
import { test, expect } from "@playwright/test";
import {
  fillAndVerify,
  fillDateAndVerify,
  nextSteps,
  calcAndWaitResult,
  addHeir,
} from "./_helpers/tax-flow";

test.describe("상속세 재해손실공제 §23", () => {
  test("E2E-1: 토글 ON + 손실 4억·보전 1억 → 공제 3억 결과 반영", async ({ page }) => {
    await page.goto("/calc/inheritance-tax");

    // Step0: 상속개시일 2024-6-1 + 자녀 1명
    await fillDateAndVerify(page, { year: "2024", month: "6", day: "1" });
    await addHeir(page, "heir", "child");
    await page.getByRole("button", { name: /^다음/ }).click(); // → Step1

    // Step1: 주택 10억 (자산 편집 "주택 편집" 모달 — 보충평가 토글 후 금액, 닫아야 다음 가능)
    await page.getByRole("button", { name: /상속재산 추가/ }).click();
    await page.getByRole("button", { name: /주택/ }).first().click();
    await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
    await page.getByPlaceholder("금액 입력").first().fill("1000000000");
    const assetDialog = page.getByRole("dialog");
    await assetDialog.getByRole("button", { name: "닫기" }).click();
    await expect(assetDialog).toBeHidden();

    // Step1 → 2 → 3 → 4
    await nextSteps(page, 3);

    // Step4: 체크리스트 칩 "재해손실공제 §23" 클릭 → casualtyLossEnabled=true → CasualtyLossSection 렌더
    // (칩 클릭 = casualtyLossEnabled 직접 토글 = 내부 토글 클릭과 동일 효과)
    await page.getByText("재해손실공제 §23").click();

    // 재난 발생일 2024-7-1 (상속개시 2024-6-1 이후, 신고기한 2024-12-31 이내 — §23 요건)
    const dateField = page.getByTestId("casualty-disaster-date");
    await fillDateAndVerify(
      page,
      { year: "2024", month: "7", day: "1" },
      { scope: dateField },
    );

    // 손실된 재산을 고르면 그 재산의 손실·보전 칸이 나온다
    await page.getByTestId("casualty-asset-chips").getByRole("button").first().click();
    const lossRow = page.getByTestId(/^casualty-row-/);
    await fillAndVerify(lossRow.getByRole("textbox").nth(0), "1200000000"); // 평가액 10억보다 크다
    await expect(page.getByTestId(/^casualty-over-/)).toBeVisible();
    await page.getByRole("button", { name: "계산하기", exact: true }).click();
    await expect(page.getByTestId("inheritance-step-error")).toContainText("1,000,000,000원보다 큽니다");
    // 콤마가 붙은 칸은 먼저 초점을 준다 — 초점이 오면 숫자만 남기며 다시 그려져, 바로 fill하면 뒤에 이어 붙는다
    await lossRow.getByRole("textbox").nth(0).click();
    await fillAndVerify(lossRow.getByRole("textbox").nth(0), "400000000");
    await expect(page.getByTestId(/^casualty-over-/)).toHaveCount(0);
    await fillAndVerify(lossRow.getByRole("textbox").nth(1), "100000000");

    // 자동계산 박스 = 3억
    await expect(page.getByTestId("casualty-preview")).toHaveText("300,000,000");

    await calcAndWaitResult(page);

    // 결과: 상속공제 상세 펼침 → 재해손실공제 (§23) 행 + 3억
    await page.getByRole("button", { name: /상속공제 상세 내역/ }).click();
    const row = page.getByTestId("casualty-loss-deduction-row");
    await expect(row).toBeVisible();
    await expect(row.getByText("재해손실공제 (§23)")).toBeVisible();
    await expect(row.getByText("300,000,000")).toBeVisible();

    // 별지 제6호서식 — 같은 금액이 ④ 합계에 실리고 인쇄 선택 항목에 뜬다
    await page.getByTestId("b6c-toggle").getByRole("button").click();
    await expect(page.getByTestId("b6c-total")).toContainText("300,000,000");
    await expect(
      page.getByTestId("print-selection-panel").getByRole("checkbox", { name: /별지 제6호서식/ }),
    ).toBeVisible();
  });
});
