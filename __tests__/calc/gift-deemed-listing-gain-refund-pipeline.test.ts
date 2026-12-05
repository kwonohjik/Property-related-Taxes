/**
 * §41의3④ 단서·§41의5② 환급 — 폼 ① → ④API변환 → ⑧validate → ⑫Zod → 엔진 5단 정합.
 *
 * 1) 1주당 취득가(lgAcqValue) **공란 차단** — 공란은 ④에서 0으로 변환돼 이익이 과대 산정된다
 *    (교재 사례 5,000원을 비우면 15억이 아니라 30억). 0 입력은 허용한다.
 * 2) 당초 납부 증여세(lgOriginalGiftTax) — 선택 입력. 양수일 때만 ④가 보내고 ⑫가 통과시켜
 *    엔진 환급세액 추정(교재 p.85: 4.28억 × 2,000 ÷ 5,000 = 1.712억)까지 도달해야 한다.
 */
import { describe, it, expect } from "vitest";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";

const form = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2025-03-15",
  lgEventType: "merger",
  lgSettlementPrice: "3000",
  lgAcqValue: "5000",
  lgCorpGrowth: "0",
  lgShares: "300000",
  // 요건 판정(S1) 사실 — 합병이라 시장은 없다
  lgEventDate: "2026-01-05",
  lgSettlementKind: "three_months",
  // 요건 판정(S2) 사실 — 1호 증여(환급 규칙 allowed)·합병 상대 특수관계
  lgAcqRoute: "gift_from_major",
  lgRelatedToMajor: "yes",
  lgSourceIsMajor: "yes",
  lgMergerCounterpart: "yes",
  // 요건 판정(S3) — ⑨ 해당 없음
  lgUnfairMethod: "none",
  ...over,
});

describe("§41의3④ 취득가 공란 차단 (⑧)", () => {
  it("[BA-1] 공란 → 차단 (안내에 0 입력 방법 포함)", () => {
    expect(validateDeemedInput(form({ lgAcqValue: "" }))).toContain("과세가액(취득가액)");
  });
  it("[BA-2] 공백만 있어도 차단", () => {
    expect(validateDeemedInput(form({ lgAcqValue: "  " }))).toContain("과세가액(취득가액)");
  });
  it("[BA-3] 명시한 0은 통과 (공란과 0을 구분)", () => {
    expect(validateDeemedInput(form({ lgAcqValue: "0" }))).toBeNull();
  });
  it("[BA-4] 정상 입력은 통과", () => {
    expect(validateDeemedInput(form())).toBeNull();
  });
  it("[BA-5] 교재 합병 과세 사례(정산 30,000·기업가치 20,000·30만주)도 취득가 공란이면 차단 — 15억이 아니라 30억이 나오지 않게", () => {
    const f = form({ lgSettlementPrice: "30000", lgCorpGrowth: "20000", lgAcqValue: "" });
    expect(validateDeemedInput(f)).not.toBeNull();
  });
  it("[BA-6] 검사 순서 = 화면 순서: 정산가 공란이 먼저 안내된다", () => {
    expect(validateDeemedInput(form({ lgSettlementPrice: "", lgAcqValue: "" }))).toContain("정산기준일 1주당 평가가액");
  });
});

describe("§41의3④ 당초 납부 증여세 → 환급세액 추정 (④⑫→엔진)", () => {
  it("[OT-1] 미입력이면 ④가 필드를 보내지 않는다", () => {
    const input = buildDeemedGiftInput(form()) as unknown as Record<string, unknown>;
    expect("originalGiftTaxPaid" in input).toBe(false);
  });
  it("[OT-2] 입력하면 ④가 숫자로 보낸다", () => {
    const input = buildDeemedGiftInput(form({ lgOriginalGiftTax: "428000000" })) as unknown as Record<string, unknown>;
    expect(input.originalGiftTaxPaid).toBe(428_000_000);
  });
  it("[OT-3] 0 입력은 보내지 않는다 (0원 추정을 만들지 않음)", () => {
    const input = buildDeemedGiftInput(form({ lgOriginalGiftTax: "0" })) as unknown as Record<string, unknown>;
    expect("originalGiftTaxPaid" in input).toBe(false);
  });
  it("[OT-4] ⑫Zod가 필드를 보존한다 (침묵 stripping 방지) — 교재 4.28억 → 엔진 환급세액 1.712억", () => {
    const parsed = deemedGiftInputSchema.safeParse(buildDeemedGiftInput(form({ lgOriginalGiftTax: "428000000" })));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const r = calcDeemedGift(parsed.data as never) as { direction?: string; refundBase?: number; refundTaxEstimate?: number };
    expect(r.direction).toBe("refund");
    expect(r.refundBase).toBe(600_000_000);
    expect(r.refundTaxEstimate).toBe(171_200_000);
  });
  it("[OT-5] 음수는 ⑫가 거부한다", () => {
    const body = { ...(buildDeemedGiftInput(form()) as object), originalGiftTaxPaid: -1 };
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(false);
  });
});
