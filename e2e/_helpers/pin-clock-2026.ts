/**
 * 브라우저 시계를 2026년으로 고정한다 — «올해»가 기본 과세연도인 화면(다건 양도·종부세)에 2026년 시료를 넣는 spec용.
 *
 * 다건 양도의 과세연도(`multi-transfer-tax-store` `taxYear: new Date().getFullYear()`)와 종부세 과세연도는 사용자 달력의 올해가 기본값이다.
 * 시료가 2026년에 묶여 있으면 해가 바뀌는 순간 이력이 「과세연도 불일치」로 잠기고 2027 귀속 전용 안내·검증이 먼저 떠 깨진다
 * (2027-01-01 UTC 자정에 CI가 이렇게 전 PR에서 막혔다). 연도 전환 자체는 `comprehensive-year-radio-rollover.spec.ts`가 본다.
 *
 * `setFixedTime`은 `Date`만 고정하고 타이머는 그대로 돈다. 서버 시계는 바뀌지 않는다.
 */
import type { Page } from "@playwright/test";

export async function pinClockTo2026(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-12-15T10:00:00+09:00"));
}
