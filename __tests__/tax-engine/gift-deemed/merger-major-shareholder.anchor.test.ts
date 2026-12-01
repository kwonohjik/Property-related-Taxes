import { describe, it, expect } from "vitest";
import { calcMergerGift } from "@/lib/tax-engine/gift-deemed/merger";
import { judgeMergerRecipientMajor, NOT_MAJOR_SHAREHOLDER_REASON } from "@/lib/tax-engine/gift-deemed/merger-valuation";
import { FOR_PROFIT_DONEE_REASON } from "@/lib/tax-engine/gift-deemed/taxpayer-gate";
import type { MergerInput, MergerShareholders } from "@/lib/tax-engine/gift-deemed/types";

/**
 * 합병 §38 주주 매트릭스 — 수증자별 대주주등 판정(「상증법」§38① · 「상증령」§28②).
 * 교재 문제06(불공정자본거래 — 합병): 갑(1주 500,000·2,000주)이 을(1주 100,000·1,500주·액면 50,000)을
 * 3주당 1주로 흡수합병. 합병 후 1주 460,000, 을 3주 환산 300,000 → 신주 1주당 이익 160,000.
 * 을 주주 X 1,125주(75%) · Y 363주(24.2%) · Z 12주(0.8% · 액면 합계 600,000) → Z는 대주주등 아님.
 * 손계산: X 60,000,000 · Y 19,360,000 · Z 과세 없음 · 합계 79,360,000 · Y ← B 5,808,000.
 */
function q06(over: Partial<MergerShareholders> = {}, rows?: MergerShareholders["overvalued"]): MergerInput {
  return {
    overvaluedSharePrice: 100_000,
    majorShares: 0,
    mergedPriceMode: "auto",
    preMergerShares: 1_500,
    underSharePrice: 500_000,
    underPreShares: 2_000,
    postMergerTotalShares: 2_500,
    isRelatedCompany: true,
    shareholders: {
      overvalued: rows ?? [
        { id: "X", name: "X", shares: 1_125 },
        { id: "Y", name: "Y", shares: 363 },
        { id: "Z", name: "Z", shares: 12 },
      ],
      undervalued: [
        { id: "A", name: "A", shares: 1_400 },
        { id: "B", name: "B", shares: 600 },
      ],
      exchangeRatio: { numer: 1, denom: 3 },
      overFaceValuePerShare: 50_000,
      ...over,
    },
  };
}
const rec = (r: ReturnType<typeof calcMergerGift>, id: string) => r.mergerMatrix!.recipients.find((x) => x.id === id)!;

describe("§28② 수증자별 대주주등 판정 — 교재 문제06", () => {
  it("[MAJ-1] Z(0.8%·액면 60만)는 제외 · X 60,000,000 · Y 19,360,000 · 합계 79,360,000", () => {
    const r = calcMergerGift(q06());
    expect(rec(r, "X")).toMatchObject({ netGain: 60_000_000, applied: true });
    expect(rec(r, "Y")).toMatchObject({ netGain: 19_360_000, applied: true });
    expect(rec(r, "Z")).toMatchObject({ netGain: 640_000, applied: false, excludedReason: NOT_MAJOR_SHAREHOLDER_REASON });
    expect(r.deemedGiftValue).toBe(79_360_000);
    // 증여자별 안분은 제외와 무관하게 보존(물음2 B → Y 분여이익과 같은 값)
    expect(r.mergerMatrix!.allocation.Y.B).toBe(5_808_000);
    expect(r.breakdown.find((b) => b.label.startsWith("Z "))?.label).toContain("대주주등 아님");
  });

  it("[MAJ-2] 액면가 미입력이면 Z를 판정할 수 없어 빼지 않는다(⑧·Zod가 입력을 요구)", () => {
    const r = calcMergerGift(q06({ overFaceValuePerShare: undefined }));
    expect(rec(r, "Z")).toMatchObject({ applied: true });
    expect(rec(r, "Z").excludedReason).toBeUndefined();
    expect(r.deemedGiftValue).toBe(80_000_000);
  });

  it("[MAJ-3] 특수관계인 주식 3주를 더하면 15/1,500 = 1% → 대주주등 → 과세", () => {
    const rows = [
      { id: "X", name: "X", shares: 1_125 },
      { id: "Y", name: "Y", shares: 363 },
      { id: "Z", name: "Z", shares: 12, relatedShares: 3 },
    ];
    expect(rec(calcMergerGift(q06({}, rows)), "Z")).toMatchObject({ applied: true });
    rows[2].relatedShares = 2; // 14/1,500 < 1% → 다시 제외
    expect(rec(calcMergerGift(q06({}, rows)), "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
  });

  it("[MAJ-4] 액면가 3억 기준도 특수관계인 주식을 더한다 — 액면 22,000,000: 12주 2.64억 제외 · 14주 3.08억 과세", () => {
    const base = [
      { id: "X", name: "X", shares: 1_125 },
      { id: "Y", name: "Y", shares: 363 },
    ];
    const alone = calcMergerGift(q06({ overFaceValuePerShare: 22_000_000 }, [...base, { id: "Z", name: "Z", shares: 12 }]));
    expect(rec(alone, "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
    const withRelated = calcMergerGift(
      q06({ overFaceValuePerShare: 22_000_000 }, [...base, { id: "Z", name: "Z", shares: 12, relatedShares: 2 }]),
    );
    expect(rec(withRelated, "Z")).toMatchObject({ applied: true });
  });

  it("[MAJ-5] 동일인이 과소평가법인에서 1% 이상이면 대주주등(§38① 「또는」)", () => {
    const input = q06();
    input.shareholders!.undervalued = [
      { id: "A", name: "A", shares: 1_400 },
      { id: "B", name: "B", shares: 570 },
      { id: "Z", name: "Z", shares: 30 }, // 30/2,000 = 1.5%
    ];
    const sh = input.shareholders!;
    expect(judgeMergerRecipientMajor(sh, sh.overvalued[2])).toBe(true);
    // 이 시료는 자기증여 차감(재산세과-799)으로 순이익이 0이 돼 기준금액 미달 제외 — 대주주등 사유는 붙지 않는다
    expect(rec(calcMergerGift(input), "Z").excludedReason).toBeUndefined();
    sh.undervalued = [{ id: "A", name: "A", shares: 1_400 }, { id: "B", name: "B", shares: 600 }];
    expect(judgeMergerRecipientMajor(sh, sh.overvalued[2])).toBe(false);
  });

  it("[MAJ-6] 동일인의 과소평가법인 쪽 액면가가 비면 판정 불가 → 빼지 않는다", () => {
    const input = q06();
    input.shareholders!.undervalued = [
      { id: "A", name: "A", shares: 1_400 },
      { id: "B", name: "B", shares: 590 },
      { id: "Z", name: "Z", shares: 10 }, // 0.5%
    ];
    expect(rec(calcMergerGift(input), "Z").excludedReason).toBeUndefined();
    input.shareholders!.underFaceValuePerShare = 100_000; // 10 × 10만 = 100만 < 3억 → 확정 제외
    expect(rec(calcMergerGift(input), "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
  });

  it("[MAJ-7] 영리법인이면서 대주주등 아님 → 대주주등 아님 사유 · 나머지 영리법인은 영리법인 사유", () => {
    const rows = [
      { id: "X", name: "X", shares: 1_125, isForProfitCorp: true },
      { id: "Y", name: "Y", shares: 363 },
      { id: "Z", name: "Z", shares: 12, isForProfitCorp: true },
    ];
    const r = calcMergerGift(q06({}, rows));
    expect(rec(r, "X").excludedReason).toBe(FOR_PROFIT_DONEE_REASON);
    expect(rec(r, "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
    expect(r.deemedGiftValue).toBe(19_360_000);
  });
});
