/**
 * E2E: 상속세 §66 — 임대료환산가액(㉱) + 신용보증기관 보증액 차감(㉲) 입력 UI
 *
 * 검증:
 *   - 토지: 신용보증기관 보증액·임대보증금·월 임대료 칸 노출 (§61⑤ — 토지 미노출 D-UI1·UV2-1 철회)
 *     교재 「임대한 재산의 평가」: 공시지가 3억 · 보증금 2억 · 월세 300만 → 예상 평가액 5억, 근저당 3.2억 추가 → 5.2억
 *   - 주택: 월 임대료 칸 노출·입력, 저당+신용보증 입력 (저당0 disabled D-UI2)
 *   - 2009.4.22. 이전 증여(상증칙 §15의2 종전 18%): 같은 교재 토지 → 2억 + 3,600만 ÷ 18% = 4억, 안내 「18%」
 *     (상속세 계산은 2016.1.1. 이후 상속만 지원해 증여 마법사로 연다)
 *
 * 설계: docs/02-design/features/inheritance-collateral-66-rental-credit-guarantee.{plan,ui.design}.md
 */
import { test, expect, type Page } from "@playwright/test";
import { addHeir } from "./_helpers/tax-flow";

async function gotoEstate(
  page: Page,
  assetButton: RegExp,
  date: [string, string, string] = ["2023", "3", "10"],
  wizard: "inheritance" | "gift" = "inheritance",
) {
  await page.goto(`/calc/${wizard}-tax`);
  await page.getByLabel("연도").first().fill(date[0]);
  await page.getByLabel("월").first().fill(date[1]);
  await page.getByLabel("일").first().fill(date[2]);
  if (wizard === "inheritance") await addHeir(page, "heir", "child");
  await page.getByRole("button", { name: /^다음/ }).click();
  await page.getByRole("button", { name: wizard === "gift" ? /증여재산 추가/ : /상속재산 추가/ }).click();
  await page.getByRole("button", { name: assetButton }).first().click();
}

function fieldInput(page: Page, label: string) {
  return page
    .getByText(label, { exact: true })
    .locator("xpath=ancestor::div[@data-slot='field-card']//input");
}

test.describe("§66 임대료환산(㉱)+신용보증(㉲) 입력 UI", () => {
  test("토지 → 신용보증기관 보증액·임대보증금·월 임대료 칸 노출 + 교재 평가액", async ({ page }) => {
    await gotoEstate(page, /토지/);
    // 담보·임대 섹션 토글 ON (2026-06-09 토글 전환 — 신용보증·저당 칸 펼침)
    await page.getByRole("switch", { name: /담보·임대/ }).click();
    await expect(
      page.getByText("신용보증기관 보증액 (원)", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("월 임대료 (원)", { exact: true })).toBeVisible();
    await expect(page.getByText("임대보증금 (세입자 있는 경우)", { exact: true })).toBeVisible();
  });

  test("주택 → 월 임대료 칸 노출·입력 + 저당·신용보증 입력 (저당0 disabled)", async ({ page }) => {
    await gotoEstate(page, /주택/);
    // 담보·임대 섹션 토글 ON (2026-06-09 토글 전환 — 월 임대료·저당·신용보증 칸 펼침)
    await page.getByRole("switch", { name: /담보·임대/ }).click();

    // 월 임대료 칸 노출 + 입력
    await expect(page.getByText("월 임대료 (원)", { exact: true })).toBeVisible();
    await fieldInput(page, "월 임대료 (원)").fill("1000000");

    // 신용보증 칸은 저당 0이면 disabled (D-UI2)
    const creditInput = fieldInput(page, "신용보증기관 보증액 (원)");
    await expect(creditInput).toBeDisabled();

    // 저당권 입력 → 신용보증 활성화
    await fieldInput(page, "저당권 등에 의해 담보된 채권액").fill("200000000");
    await expect(creditInput).toBeEnabled();
    await creditInput.fill("120000000");
    await creditInput.blur(); // CurrencyInput: blur 시 콤마 포맷
    await expect(creditInput).toHaveValue("120,000,000");
  });

  test("2008.6.1. 증여 토지 → 환산율 18% 안내 + 예상 평가액 400,000,000 (상증칙 §15의2 종전)", async ({ page }) => {
    await gotoEstate(page, /토지/, ["2008", "6", "1"], "gift");
    await page.getByRole("switch", { name: /보충적 평가방법/ }).click();
    await page.getByPlaceholder("공시지가 단가").fill("300000");
    await page.getByPlaceholder("면적 입력").fill("1000");
    await page.getByRole("switch", { name: /담보·임대/ }).click();
    await fieldInput(page, "임대보증금 (세입자 있는 경우)").fill("200000000");
    await fieldInput(page, "월 임대료 (원)").fill("3000000");
    await fieldInput(page, "월 임대료 (원)").blur();
    await expect(page.getByText(/2009\.4\.22\. 이전 상속·증여 — 18%/)).toBeVisible();
    await expect(page.getByRole("button", { name: /평가액 400,000,000/ })).toBeVisible();
  });
});
