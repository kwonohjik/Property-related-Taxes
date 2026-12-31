/**
 * E2E: 상속세 §27 단서 대습상속 할증 배제
 *
 * 검증:
 *   - 수유자(legatee)에 §27 세대생략 토글 ON → "대습상속(민법 §1001)" 토글 노출.
 *   - 대습 토글 ON → 대습상속인(「기타」 + 대습상속인 패널)으로 바뀐다 — 별지 제9호 리뷰 N-30.
 *
 * Plan:  docs/00-pm/inheritance-section27-substitute-inheritance.plan.md
 * 정책: [[feedback_browser_verify_with_playwright]]
 */
import { test, expect } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";

test.describe("상속세 §27 단서 대습상속", () => {
  test("SI-E2E: 수유자 세대생략 ON → 대습 토글 노출 → ON → 대습상속인으로 전환", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.goto("/calc/inheritance-tax");

    // Step0: 상속개시일 + 수유자 1명
    await page.getByLabel("연도").first().fill("2024");
    await page.getByLabel("월").first().fill("6");
    await page.getByLabel("일").first().fill("10");
    // 수유자 추가 → 모달 유지(세대생략·대습 토글이 모달 안)
    await addHeir(page, "legatee", undefined, { keepModalOpen: true });

    // §27 세대생략 토글 ON
    const genSkipToggle = page.getByText(
      "§27 세대생략 할증 대상 — 자녀를 건너뛴 직계비속 유증(손자녀 등)",
    );
    await expect(genSkipToggle).toBeVisible();
    await genSkipToggle.click();

    // 대습상속 토글 노출 확인 (§27 단서)
    const substituteToggle = page.getByText(
      "대습상속 (민법 §1001) — §27 할증 배제",
    );
    await expect(substituteToggle).toBeVisible();

    // 대습 ON → 수유자가 아니라 대습상속인으로 바뀐다(대습상속인 패널이 켜진 채 열린다)
    await substituteToggle.click();
    await expect(substituteToggle).toHaveCount(0);
    await expect(genSkipToggle).toHaveCount(0);
    const panel = page.getByTestId(/^heir-substitute-panel-/);
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("radio", { name: /사망한 자녀 \(1순위\)/ })).toBeChecked();
    await expect(panel.getByRole("radio", { name: /피대습자의 직계비속/ })).toBeChecked();

    // 대습상속인을 끄면 세대생략 수유자로 되돌아온다
    await page.getByRole("switch", { name: /대습상속인 \(민법 §1001/ }).click();
    await expect(page.getByRole("switch", { name: /§27 세대생략 할증 대상/ })).toBeChecked();
    await expect(substituteToggle).toBeVisible();
  });
});
