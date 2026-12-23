/**
 * 농특세 서민주택 판정 카드(5단계 「감면 확인」 — 읍·면 토글 뒤) 보조 — 면적이 국민주택 규모(85㎡) 이하이면 주택 유형이 필수라
 * (미선택은 ⑧이 막는다) 감면 흐름 E2E는 「공동주택」을 고른 뒤 계산한다. 면적이 한도를 넘으면 선택 사항이라 건드리지 않는다.
 */
import type { Page } from "@playwright/test";

/** 공동주택 선택 — 대지권이라 배율·가구·금액 칸이 없다. 카드가 5단계에 보이는 상태에서 부른다 */
export async function pickCollectiveHousing(page: Page): Promise<void> {
  await page.getByTestId("nat-housing-kind-collective").check();
}
