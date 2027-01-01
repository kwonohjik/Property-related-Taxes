import { test, expect, type Page } from "@playwright/test";
import { selectAssessmentYear } from "./_helpers/comprehensive-year";
import { expectDarkContrast, expectLightContrast } from "./_helpers/dark-contrast";
import {
  openHouseModal,
  addHouse,
  closeHouseModal,
  expandHouseAdvanced,
} from "./_helpers/tax-flow";
import { pinClockTo2026 } from "./_helpers/pin-clock-2026";

// 시료가 2026년 과세연도다 — 기본 과세연도(올해)가 해마다 바뀌어도 같은 화면을 본다
test.beforeEach(({ page }) => pinClockTo2026(page));

/**
 * 종합부동산세 §8④ 1세대1주택자 의제 + §9⑦⑨ 안분 E2E (Phase D-2)
 *
 * 마법사 4단계: Step1 → Step2(주택·§8④ 지정) → Step3 → Step4(토지·계산) → 결과
 *
 * - CPT-S8-E2E-1: 2024, 12억(일반)+3억(지방저가 비수도권) §8④4호 → 기본공제 12억 의제 + §8④4호 배지
 * - CPT-S8-E2E-2: 사례5 — 2022 + §10의2 + 4호 + 70세 → 결정세액 969,711
 * - CPT-S8-E2E-3: 수도권 주택 §8④4호 — 소재 군(령 §4의2③2호 라목) 미선택이면 ⑧ 차단, 연천·강화·옹진 고르면 통과
 *
 * worktree: E2E_PORT=3100 npx playwright test e2e/comprehensive-tax-section8-4.spec.ts
 */

const PAGE = "/calc/comprehensive-tax";

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^다음/ }).click();
}

async function calcAndWait(page: Page): Promise<void> {
  const calcResponse = page.waitForResponse(
    (r) =>
      r.url().includes("/api/calc/comprehensive") &&
      r.request().method() === "POST",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: /계산하기/ }).click();
  const resp = await calcResponse;
  expect(resp.ok(), `계산 API 비정상 ${resp.status()}`).toBe(true);
}

test.describe("종합부동산세 §8④ 1세대1주택자 의제", () => {
  test(
    "CPT-S8-E2E-1: 2024 12억+3억(지방저가 §8④4호) → 기본공제 12억 의제 + §8④4호 배지",
    async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto(PAGE);

      await selectAssessmentYear(page, 2024);
      await clickNext(page); // Step1 → Step2

      // 주택1: 일반 12억 — 행 클릭 → 모달 안 공시·면적 입력
      await openHouseModal(page, 0);
      await page.getByPlaceholder("금액 입력").first().fill("1200000000");
      await page.getByPlaceholder("0.00").first().fill("84");
      await closeHouseModal(page);

      // 주택2 추가 — 추가 직후 자동 오픈된 모달 안에서 입력(모달엔 한 주택만 보이므로 .first())
      await addHouse(page);
      await page.getByPlaceholder("금액 입력").first().fill("300000000");
      await page.getByPlaceholder("0.00").first().fill("60");
      // 주택2 비수도권 (4호 활성화 전제) — 모달 안 수도권 select (none 모드라 직전공시 StandardPriceInput 없음 → non_metro 옵션은 수도권 select에만 존재)
      await page
        .getByRole("dialog")
        .locator('select:has(option[value="non_metro"])')
        .first()
        .selectOption("non_metro");

      // 주택2 §8④ ToggleCard ON — 고급옵션 펼친 뒤 모달 안 「1세대 1주택 의제」 switch
      await expandHouseAdvanced(page);
      await page.getByRole("dialog").getByRole("switch", { name: /1세대 1주택 의제/ }).click();
      // 지방 저가주택 (§8④4호) 라디오 선택 (모달 안 RadioCardGroup)
      await page.getByRole("radio", { name: /지방 저가주택/ }).check();
      await closeHouseModal(page);

      await clickNext(page); // Step2 → Step3
      await clickNext(page); // Step3 → Step4(토지·계산)
      await calcAndWait(page);

      // 기본공제 라벨 — §8④ 의제 (12억)
      await expect(
        page.getByText(/§8④ 1세대1주택자 의제/).first(),
      ).toBeVisible({ timeout: 30_000 });
      // 산출세액 배지 — §8④4호 지방 저가주택
      // (배지 span + 법조문 인용 링크 버튼 "… ↗" 2곳 렌더 → .first()=배지 span)
      await expect(
        page.getByText("§8④4호 지방 저가주택").first(),
      ).toBeVisible({ timeout: 10_000 });
      await expectLightContrast(page, page.getByRole("button", { name: /시행령 §4의3/ }));
      // 다크 대비 — 회색 법령 배지(text-muted-foreground/70이었다)
      await expectDarkContrast(page, page.getByRole("button", { name: /시행령 §4의3/ }));
    },
  );

  test(
    "CPT-S8-E2E-2: 사례5 — 2022 + §10의2 + §8④4호 + 70세 → 결정세액 969,711",
    async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto(PAGE);

      await selectAssessmentYear(page, 2022);
      // §10의2 부부 특례 ON (Step1 두 번째 switch)
      await page.getByRole("switch").nth(1).click();
      // 신청인 70세(1952-01-01) · 취득 2018-01-01 (장기 0%)
      await page.getByLabel("연도", { exact: true }).first().fill("1952");
      await page.getByLabel("월").first().fill("1");
      await page.getByLabel("일").first().fill("1");
      await page.getByLabel("연도", { exact: true }).nth(1).fill("2018");
      await page.getByLabel("월").nth(1).fill("1");
      await page.getByLabel("일").nth(1).fill("1");

      await clickNext(page); // Step1 → Step2

      // 주택1: 15억 — 행 클릭 → 모달 안 입력
      await openHouseModal(page, 0);
      await page.getByPlaceholder("금액 입력").first().fill("1500000000");
      await page.getByPlaceholder("0.00").first().fill("84");
      await closeHouseModal(page);
      // 주택2: 2억 지방저가 비수도권 — 추가 직후 자동 오픈 모달 안에서 입력(.first())
      await addHouse(page);
      await page.getByPlaceholder("금액 입력").first().fill("200000000");
      await page.getByPlaceholder("0.00").first().fill("60");
      await page
        .getByRole("dialog")
        .locator('select:has(option[value="non_metro"])')
        .first()
        .selectOption("non_metro");
      // 주택2 §8④ ON — 고급옵션 펼친 뒤 모달 안 「1세대 1주택 의제」 switch → 지방저가
      await expandHouseAdvanced(page);
      await page.getByRole("dialog").getByRole("switch", { name: /1세대 1주택 의제/ }).click();
      await page.getByRole("radio", { name: /지방 저가주택/ }).check();
      await closeHouseModal(page);

      await clickNext(page); // Step2 → Step3
      await clickNext(page); // Step3 → Step4(토지·계산)
      await calcAndWait(page);

      // 결정세액 969,711 (사례5 — §9⑦ 안분 528,933 공제 후)
      await expect(
        page.getByText(/969,711/).first(),
      ).toBeVisible({ timeout: 30_000 });
    },
  );

  test(
    "CPT-S8-E2E-3: 수도권 주택 §8④4호 — 소재 군 미선택 ⑧ 차단 → 연천·강화·옹진 선택 시 통과",
    async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto(PAGE);

      await clickNext(page); // Step1 → Step2 (기본 연도·개인)

      // 주택1 기본 location=수도권. 행 클릭 → 모달 → 고급옵션 펼침 → §8④ ToggleCard ON (모달 안 「1세대 1주택 의제」 switch — 뒤에 주택 수 제외 카드가 있어 이름으로 찾는다)
      await openHouseModal(page, 0);
      await expandHouseAdvanced(page);
      await page.getByRole("dialog").getByRole("switch", { name: /1세대 1주택 의제/ }).click();

      // 수도권이어도 지방 저가주택을 고를 수 있다 (령 §4의2③2호 라목 — 2023 귀속부터)
      const regional = page.getByRole("dialog").getByRole("radio", { name: /지방 저가주택/ });
      await expect(regional).toBeEnabled({ timeout: 10_000 });
      await regional.check();
      const area = page.getByRole("dialog").locator('input[type="radio"][name^="regional-metro-area-"]');
      await expect(area).toHaveCount(2);
      await closeHouseModal(page);

      // 소재 군 미선택 → 다음 단계 차단 (⑧ validateSection8para4Requirements)
      await clickNext(page);
      await expect(page.getByText(/소재 군을 고르거나 지정을 해제하세요/)).toBeVisible({ timeout: 10_000 });

      // 연천·강화·옹진 선택 → 통과
      await openHouseModal(page, 0);
      await page.getByRole("dialog").getByRole("radio", { name: /연천군/ }).check();
      await closeHouseModal(page);
      await clickNext(page);
      await expect(page.getByText(/소재 군을 고르거나 지정을 해제하세요/)).toHaveCount(0);
    },
  );
});
