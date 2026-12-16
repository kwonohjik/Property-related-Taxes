import { test, expect } from "@playwright/test";

/**
 * 종부세 과세연도 드롭다운 — 해가 바뀌어도 직전 연도가 빠지지 않고, 최신 연도가 맨 위다.
 * 고정 목록(2021~2025) + 현재연도 보강이던 시절에는 2027년에 2026이 사라졌다.
 * 연도가 해마다 늘어 라디오가 줄바꿈되던 것을 드롭다운으로 바꿨다(최신순 — 양도세 합산 설정과 같다).
 *
 * 클라이언트 시계만 고정한다(서버 시계 무관 — 선택지는 화면이 만든다).
 * 실행: E2E_PORT=3101 npx playwright test e2e/comprehensive-year-radio-rollover.spec.ts
 */
for (const [now, years] of [
  ["2026-12-17T10:00:00+09:00", [2026, 2025, 2024, 2023, 2022, 2021]],
  ["2027-01-15T10:00:00+09:00", [2027, 2026, 2025, 2024, 2023, 2022, 2021]],
] as const) {
  test(`${now.slice(0, 4)}년: 과세연도 드롭다운 ${years[0]}~${years[years.length - 1]} 최신순 전부`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(now));
    await page.goto("/calc/comprehensive-tax");
    const trigger = page.getByRole("combobox", { name: "과세연도" });
    await expect(trigger).toHaveText(new RegExp(`^${years[0]}년`)); // 기본값 = 현재연도(트리거에 ▼ 글리프가 섞여 앞부분만 맞춘다)
    await trigger.click();
    const options = page.getByRole("listbox").getByRole("option");
    await expect(options).toHaveCount(years.length);
    for (const [i, y] of years.entries()) {
      await expect(options.nth(i)).toContainText(`${y}년`);
    }
    await expect(options.first()).toContainText("현재");
  });
}
