/**
 * anchor: 경정청구 기한 — 민법 기간 계산 + 국세기본법 §5① 연장 (상속·증여 12-07 형제 리뷰 IA-1·IA-2)
 *
 * 806f641d7이 같은 파일의 §48② 감면 구간은 말일·연장으로 고쳤지만 `resolveClaimDeadline`은 addMonths·addYears로 남았다.
 * IA-1 후발적 사유 §45의2② 「안 날부터 3개월」 — 말일에 안 경우 1~3일 짧고 §5① 연장 없음 → 기한 안의 청구를 「기한 경과」로 경고.
 * IA-2 일반 §45의2① 「법정신고기한이 지난 후 5년」 — 기산점도 §5①로 연장된 법정신고기한(사용자 결정 2026-12-07).
 */
import { describe, it, expect } from "vitest";
import { resolveClaimDeadline } from "@/lib/tax-engine/transfer-tax-amendment";

const iso = (d?: Date) => d?.toISOString().slice(0, 10);

describe("IA-1 후발적 사유 — 안 날부터 3개월", () => {
  it.each([
    ["2025-04-30", "2025-07-31"], // 종전 07-30
    ["2025-02-28", "2025-06-02"], // 종전 05-28 · 05-31(토) → §5① 06-02(월)
    ["2025-04-10", "2025-07-10"], // 짝 — 말일 아님: 종전과 같다
  ])("안 날 %s → %s", (known, expected) => {
    expect(iso(resolveClaimDeadline("posterior", undefined, new Date(known)))).toBe(expected);
  });
});

describe("IA-2 일반 — 법정신고기한이 지난 후 5년", () => {
  it.each([
    ["2027-02-28", "2032-03-02"], // 종전 2032-02-28 · 기한 02-28(일) → 03-02 연장 기산
    ["2025-05-31", "2030-06-03"], // 종전 2030-05-31 · 기한 05-31(토) → 06-02 기산 → 2030-06-02(일) → 06-03
    ["2024-05-31", "2029-05-31"], // 짝 — 평일 기한·평일 만료: 종전과 같다
  ])("법정신고기한 %s → %s", (deadline, expected) => {
    expect(iso(resolveClaimDeadline("ordinary", new Date(deadline), undefined))).toBe(expected);
  });
});
