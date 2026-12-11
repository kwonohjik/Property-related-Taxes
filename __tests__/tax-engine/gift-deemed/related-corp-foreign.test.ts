/**
 * §45의3 외국인투자기업·외국법인 수혜법인 제외(영 §34의3① 본문 — 지배주주 정의 괄호) — 사용자 사실 선언 토글.
 * 시기: 간접 소유를 «100분의 30 이상 소유»에 포함하는 것은 2019.2.12. 영 개정 신설, 부칙 제5조 「시행 이후 개시하는 사업연도분부터」
 * (재산세제과-24, 2019.1.4.는 종전 문언 = 직접 소유만). 토글은 계산 게이트가 아니라 안내 3밴드만 가른다.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { rcForeignTestBandText, resolveRcForeignTestBand } from "@/lib/tax-engine/gift-deemed/related-corp-era";
import { bookCase1, bookCase2 } from "./_fixtures/related-corp-per-relation-cases";

describe("F-1 토글 ON — 수혜법인 제외(차단 아님, 계산 없이 applied:false)", () => {
  it("어느 입력이든 0원 · beneficiaryExcluded · 사유에 조문·선언 기준 · 수증자 없음 · 합산배제(§47①) 분류 유지", () => {
    for (const base of [bookCase1(), bookCase2()]) {
      const res = calcRelatedCorpGift({ ...base, beneficiaryForeignExcluded: true });
      expect(res.applied).toBe(false);
      expect(res.deemedGiftValue).toBe(0);
      expect(res.beneficiaryExcluded).toBe(true);
      expect(res.eraBlocked).toBeUndefined();
      expect(res.recipientBreakdown).toEqual([]);
      expect(res.aggregationExcluded).toBe(true);
      expect(res.exclusionReason).toContain("상증령 §34의3①");
      expect(res.exclusionReason).toContain("선언");
      expect(res.appliedLawDate).toBe("2025-12-31");
    }
  });

  it("OFF·키 누락·false는 현행 계산과 byte 동일(beneficiaryExcluded 키도 없다)", () => {
    const plain = calcRelatedCorpGift(bookCase1());
    expect(plain.deemedGiftValue).toBe(66_960_000);
    expect("beneficiaryExcluded" in plain).toBe(false);
    expect(JSON.stringify(calcRelatedCorpGift({ ...bookCase1(), beneficiaryForeignExcluded: false }))).toBe(JSON.stringify(plain));
  });
});

describe("F-3 행위시법 우선 — 2018 이전 사업연도는 토글과 무관하게 era 차단", () => {
  it("종료일 2017-12-31 + 토글 ON → eraBlocked(beneficiaryExcluded 아님)", () => {
    const res = calcRelatedCorpGift({ ...bookCase1(), fiscalYearEndDate: "2017-12-31", beneficiaryForeignExcluded: true });
    expect(res.eraBlocked).toBe(true);
    expect(res.beneficiaryExcluded).toBeUndefined();
  });
});

describe("F-2 외국법인 30% 판정 안내 3밴드 — 2019.2.12. 이후 개시 사업연도부터 간접 소유 포함", () => {
  it.each([
    ["2018-12-31", "direct_only"],
    ["2019-02-11", "direct_only"],
    ["2019-02-12", "check_needed"], // 개시일이 2019.2.12. 전/후 어느 쪽이든 가능(종료일만으로 단정 불가)
    ["2019-06-30", "check_needed"],
    ["2020-02-10", "check_needed"],
    ["2020-02-11", "indirect_included"], // 12개월 이하 → 개시일 ≥ 2019-02-12가 확실
    ["2025-12-31", "indirect_included"],
  ])("종료일 %s → %s", (end, band) => {
    expect(resolveRcForeignTestBand(end)).toBe(band);
  });

  it("종료일 미전달이면 밴드 없음 · 문구는 밴드마다 다르다", () => {
    expect(resolveRcForeignTestBand(undefined)).toBeUndefined();
    expect(rcForeignTestBandText(undefined)).toBeUndefined();
    expect(rcForeignTestBandText("direct_only")).toContain("직접 소유만");
    expect(rcForeignTestBandText("indirect_included")).toContain("조특령 §116의2⑫");
    expect(rcForeignTestBandText("check_needed")).toContain("확인 필요");
  });

  it("결과 사유에 시기 밴드 문장이 붙는다", () => {
    const direct = calcRelatedCorpGift({ ...bookCase1(), fiscalYearEndDate: "2018-12-31", beneficiaryForeignExcluded: true });
    expect(direct.exclusionReason).toContain("직접 소유만");
    const indirect = calcRelatedCorpGift({ ...bookCase1(), beneficiaryForeignExcluded: true });
    expect(indirect.exclusionReason).toContain("간접 소유를 포함");
  });
});
