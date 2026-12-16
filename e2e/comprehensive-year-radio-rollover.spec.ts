import { test, expect } from "@playwright/test";

/**
 * 종부세 과세연도 라디오 — 해가 바뀌어도 직전 연도가 빠지지 않는다.
 * 고정 목록(2021~2025) + 현재연도 보강이던 시절에는 2027년에 2026이 사라졌다.
 *
 * 클라이언트 시계만 고정한다(서버 시계 무관 — 선택지는 화면이 만든다).
 * 실행: E2E_PORT=3101 npx playwright test e2e/comprehensive-year-radio-rollover.spec.ts
 */
for (const [now, years] of [
  ["2026-12-17T10:00:00+09:00", [2021, 2022, 2023, 2024, 2025, 2026]],
  ["2027-01-15T10:00:00+09:00", [2021, 2022, 2023, 2024, 2025, 2026, 2027]],
] as const) {
  test(`${now.slice(0, 4)}년: 과세연도 라디오 ${years[0]}~${years[years.length - 1]} 전부`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(now));
    await page.goto("/calc/comprehensive-tax");
    for (const y of years) {
      await expect(page.getByRole("radio", { name: String(y), exact: true })).toBeVisible();
    }
    await expect(page.getByRole("radio", { name: String(years[years.length - 1] + 1), exact: true })).toHaveCount(0);
  });
}
