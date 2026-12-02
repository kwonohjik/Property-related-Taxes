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

/**
 * 신설합병 — 「상증법」§38① 「신설되거나 존속하는 법인의 대주주등」 중 신설법인은 합병 후 보유로만 판정한다
 * (사용자 결정 2026-12-02 — 흡수합병 존속법인은 합병 전 보유만). 문제06 숫자를 신설합병으로 읽어
 * 신설법인 2,500주 · 1% = 25주. Z 합병 후 본인 = 12 × 1/3 = 4주.
 */
describe("§28② 신설합병 — 신설법인 합병 후 보유 기준", () => {
  const newco = (zRelated: number | undefined, over: Partial<MergerShareholders> = {}) =>
    q06({ isNewCompanyMerger: true, underExchangeRatio: { numer: 1, denom: 1 }, newCompanyFaceValuePerShare: 50_000, ...over }, [
      { id: "X", name: "X", shares: 1_125 },
      { id: "Y", name: "Y", shares: 363 },
      { id: "Z", name: "Z", shares: 12, newCompanyRelatedShares: zRelated },
    ]);

  it("[NEW-1] Z 4주 + 신설법인 특수관계인 21주 = 25/2,500 = 1% → 대주주등 → 과세 · 합계 80,000,000", () => {
    const r = calcMergerGift(newco(21));
    expect(rec(r, "Z")).toMatchObject({ applied: true, netGain: 640_000 });
    expect(rec(r, "Z").excludedReason).toBeUndefined();
    expect(r.deemedGiftValue).toBe(80_000_000);
  });

  it("[NEW-2] 특수관계인 20주(24/2,500 < 1% · 액면 120만) → 대주주등 아님 → 제외", () => {
    expect(rec(calcMergerGift(newco(20)), "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
  });

  it("[NEW-3] 신설합병 토글이 꺼져 있으면 신설법인 칸은 판정에 쓰지 않는다 → 21주여도 제외", () => {
    expect(rec(calcMergerGift(newco(21, { isNewCompanyMerger: false })), "Z").excludedReason).toBe(NOT_MAJOR_SHAREHOLDER_REASON);
  });

  it("[NEW-4] 신설법인 액면가 미입력 + 합병 후 1% 미만 → 판정 불가 → 빼지 않는다(⑧·⑫가 막는다)", () => {
    const z = rec(calcMergerGift(newco(20, { newCompanyFaceValuePerShare: undefined })), "Z");
    expect(z.excludedReason).toBeUndefined();
    expect(z.applied).toBe(true);
  });

  it("[NEW-5] 액면가 3억 — 신설법인 액면 12,500,000 × 24주 = 3억 → 대주주등", () => {
    expect(rec(calcMergerGift(newco(20, { newCompanyFaceValuePerShare: 12_500_000 })), "Z").applied).toBe(true);
    expect(rec(calcMergerGift(newco(20, { newCompanyFaceValuePerShare: 12_499_999 })), "Z").excludedReason).toBe(
      NOT_MAJOR_SHAREHOLDER_REASON,
    );
  });

  it("[NEW-6] 동일인의 과소평가법인 주식도 환산해 더한다 — 갑 18주(0.9%) × 1/1 + 4 + 3 = 25 → 대주주등 · 환산비 없으면 판정 불가", () => {
    const input = newco(3, { underFaceValuePerShare: 5_000 });
    const sh = input.shareholders!;
    sh.undervalued = [
      { id: "A", name: "A", shares: 1_400 },
      { id: "B", name: "B", shares: 582 },
      { id: "Z", name: "Z", shares: 18 },
    ];
    const z = sh.overvalued[2];
    expect(judgeMergerRecipientMajor(sh, z, 2_500)).toBe(true);
    sh.overvalued[2] = { ...z, newCompanyRelatedShares: 2 }; // 24주 → 아님
    expect(judgeMergerRecipientMajor(sh, sh.overvalued[2], 2_500)).toBe(false);
    sh.underExchangeRatio = undefined;
    expect(judgeMergerRecipientMajor(sh, sh.overvalued[2], 2_500)).toBeUndefined();
    expect(judgeMergerRecipientMajor({ ...sh, underExchangeRatio: { numer: 1, denom: 1 } }, sh.overvalued[2], undefined)).toBeUndefined();
  });
});
