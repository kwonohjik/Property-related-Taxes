/**
 * PR-8 — 증여이익(§35) 이력 → 특수관계인 가격 조정 prefill 후보 선별 anchor (계획서 §4.6 · Q-5 · V-29)
 *
 * 레코드는 실제 경로로 만든다: `DeemedFormState`(INITIAL_DEEMED) → `buildDeemedGiftInput` → `calcBargainTransferGift`
 * → `inputData = form`, `resultData = result`(DeemedGiftCalculator가 저장하는 모양 그대로 — V-29).
 */
import { describe, it, expect } from "vitest";
import type { CalculationRecord } from "@/lib/storage/types";
import { bargRecord } from "../components/_helpers/bargain-gift-record";
import {
  candidateToRelatedPartyPrefill,
  filterBargainGiftCandidates,
  normalizeBargainGiftHistorySource,
} from "@/lib/calc/bargain-gift-history";
import { relatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

/** 토지 단건 화면 폼 — 양도 2026-06-01 · 취득 2018-06-01 · 취득가 1억 */
function landForm(sale: string, over: Partial<AssetForm>): TransferFormData {
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: "2018-06-01",
    fixedAcquisitionPrice: "100000000",
    actualSalePrice: sale,
    ...over,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: sale, assets: [a] } as TransferFormData;
}

/** 교재 Y — 갑이 부친에게 10억(시가 5억)에 양도: 특수관계인 · 고가양도 */
const Y = { bargType: "sale", bargRelated: true, bargMarketValue: "500000000", bargPrice: "1000000000" } as const;
/** 교재 B — 친구에게 5억(시가 1억) · 정당한 사유 없음 */
const B = { bargType: "sale", bargRelated: false, bargJustifiable: false, bargMarketValue: "100000000", bargPrice: "500000000" } as const;
/** 교재 C — 조부에게서 1억(시가 5억)에 양수 */
const C = { bargType: "purchase", bargRelated: true, bargMarketValue: "500000000", bargPrice: "100000000" } as const;

describe("V-29 — 실제 저장 모양(inputData=폼, resultData=엔진 결과)", () => {
  it("저장 레코드의 inputData.type·resultData.type이 bargain_transfer이고 필드명이 폼 정의와 같다", () => {
    const r = bargRecord("y", "2026-03-02T00:00:00.000Z", Y);
    expect(r.inputData.type).toBe("bargain_transfer");
    expect(r.resultData.type).toBe("bargain_transfer");
    for (const k of ["bargMarketValue", "bargPrice", "bargRelated", "bargType", "bargJustifiable", "bargExcluded"]) {
      expect(Object.keys(r.inputData), k).toContain(k);
    }
    expect(r.resultData.deemedGiftValue).toBe(350_000_000); // 교재 Y 증여재산가액
  });
});

describe("방향 필터 — 양도측=고가양도(sale) · 취득측=저가양수(purchase)", () => {
  const records = [
    bargRecord("y", "2026-03-02T00:00:00.000Z", Y),
    bargRecord("c", "2026-03-03T00:00:00.000Z", C),
    bargRecord("b", "2026-03-04T00:00:00.000Z", B),
  ];
  it("양도측: 고가양도 2건(최신순) + 반대 방향 1건 고지", () => {
    const { candidates, warnings } = filterBargainGiftCandidates(records, "sale");
    expect(candidates.map((c) => c.calculationId)).toEqual(["b", "y"]);
    expect(warnings).toEqual([{ reason: "other_direction", count: 1 }]);
  });
  it("취득측: 저가양수 1건 + 반대 방향 2건 고지", () => {
    const { candidates, warnings } = filterBargainGiftCandidates(records, "purchase");
    expect(candidates.map((c) => c.calculationId)).toEqual(["c"]);
    expect(warnings).toEqual([{ reason: "other_direction", count: 2 }]);
  });
  it("후보 카드 값 — Y는 시가 5억 · 거래대가 10억 · 증여재산가액 3.5억(참고)", () => {
    const [y] = filterBargainGiftCandidates([records[0]], "sale").candidates;
    expect(y).toMatchObject({ marketValue: 500_000_000, transactionPrice: 1_000_000_000, deemedGiftValue: 350_000_000, applied: true, isRelatedParty: true });
  });
});

describe("제외 규칙 — 던지지 않고 건수로 알린다", () => {
  it("§35③ 과세제외 거래(bargExcluded)는 제외 + 고지", () => {
    const r = bargRecord("x", "2026-03-02T00:00:00.000Z", { ...Y, bargExcluded: true });
    expect(filterBargainGiftCandidates([r], "sale")).toEqual({ candidates: [], warnings: [{ reason: "excluded_transaction", count: 1 }] });
  });
  it("시가 0·빈 칸·숫자 아님·16자리는 invalid_input", () => {
    const bad = ["", "0", "abc", "-5", "1234567890123456"].map((v, i) => bargRecord(`m${i}`, `2026-03-0${i + 1}T00:00:00.000Z`, { ...Y, bargMarketValue: v }));
    const out = filterBargainGiftCandidates(bad, "sale");
    expect(out.candidates).toEqual([]);
    expect(out.warnings).toEqual([{ reason: "invalid_input", count: 5 }]);
  });
  it("특수관계 여부가 boolean이 아닌 손상 레코드는 invalid_input · throw 0", () => {
    const r = bargRecord("k", "2026-03-02T00:00:00.000Z", Y);
    (r.inputData as Record<string, unknown>).bargRelated = "yes";
    expect(() => filterBargainGiftCandidates([r], "sale")).not.toThrow();
    expect(filterBargainGiftCandidates([r], "sale").warnings).toEqual([{ reason: "invalid_input", count: 1 }]);
  });
  it("다른 의제 유형·다른 세목·결과 없는 레코드는 조용히 제외(고지 없음)", () => {
    const r = bargRecord("o", "2026-03-02T00:00:00.000Z", Y);
    const insurance = { ...r, id: "ins", inputData: { ...r.inputData, type: "insurance" } } as CalculationRecord;
    const transfer = { ...r, id: "tr", taxType: "transfer" } as CalculationRecord;
    const noResult = { ...r, id: "nr", resultData: null } as unknown as CalculationRecord;
    const wrongResult = { ...r, id: "wr", resultData: { type: "insurance" } } as CalculationRecord;
    expect(filterBargainGiftCandidates([insurance, transfer, noResult, wrongResult], "sale")).toEqual({ candidates: [], warnings: [] });
  });
  it("과세요건 미충족 이력도 후보다(시가 재사용) — applied false로 표시", () => {
    const r = bargRecord("n", "2026-03-02T00:00:00.000Z", { ...Y, bargPrice: "510000000" });
    const [c] = filterBargainGiftCandidates([r], "sale").candidates;
    expect(c.applied).toBe(false);
    expect(c.deemedGiftValue).toBe(0);
  });
});

describe("candidateToRelatedPartyPrefill — 시가·상대방만(정당한 사유·금액 승계 없음)", () => {
  const pick = (r: CalculationRecord, side: "sale" | "purchase") => candidateToRelatedPartyPrefill(filterBargainGiftCandidates([r], side).candidates[0]);
  it("특수관계인 → related_person · 시가 · 정당한 사유는 건드리지 않는다(undefined)", () => {
    expect(pick(bargRecord("y", "2026-03-02T00:00:00.000Z", Y), "sale")).toEqual({
      counterparty: "related_person",
      marketValue: "500000000",
      source: { id: "y", title: "증여이익 — 저가양수·고가양도 (y)" },
    });
  });
  it("비특수관계인(교재 B) → unrelated · 시가만 — 정당한 사유는 채우지 않는다(증여이익 계산기 bargJustifiable은 기본 false인 2-state)", () => {
    const p = pick(bargRecord("b", "2026-03-02T00:00:00.000Z", B), "sale");
    expect(p).toEqual({
      counterparty: "unrelated",
      marketValue: "100000000",
      source: { id: "b", title: "증여이익 — 저가양수·고가양도 (b)" },
    });
  });
  it("정당한 사유 true·false 어느 이력이든 prefill에 정당한 사유 키가 없다", () => {
    for (const justifiable of [true, false]) {
      const p = pick(bargRecord("b2", "2026-03-02T00:00:00.000Z", { ...B, bargJustifiable: justifiable }), "sale");
      expect(Object.keys(p).sort()).toEqual(["counterparty", "marketValue", "source"]);
    }
  });
  it("prefill에 거래대가·증여재산가액 키가 없다", () => {
    const p = pick(bargRecord("y", "2026-03-02T00:00:00.000Z", Y), "sale");
    expect(Object.keys(p).sort()).toEqual(["counterparty", "marketValue", "source"]);
  });
  it("prefill을 자산 폼에 넣고 화면 경로(relatedPartyFormScope)로 평가하면 교재 Y 6.5억 · B 4억 — 계산은 엔진이 다시 한다", () => {
    const y = pick(bargRecord("y", "2026-03-02T00:00:00.000Z", Y), "sale");
    const evY = relatedPartyFormScope(
      landForm("1000000000", { rpSaleCounterparty: y.counterparty, rpSaleMarketValue: y.marketValue }),
    ).evaluation;
    expect(evY?.adjustedTransferPrice).toBe(650_000_000);
    const b = pick(bargRecord("b", "2026-03-02T00:00:00.000Z", B), "sale");
    // 정당한 사유는 prefill이 채우지 않는다 — 미선택이면 ⑧이 막고(필수), 사용자가 «없음»을 직접 고르면 교재 B 4억
    const evBUnset = relatedPartyFormScope(
      landForm("500000000", { rpSaleCounterparty: b.counterparty, rpSaleMarketValue: b.marketValue }),
    ).evaluation;
    expect(evBUnset?.issues.map((i) => i.path)).toEqual(["rpSaleJustifiableReason"]);
    const evB = relatedPartyFormScope(
      landForm("500000000", {
        rpSaleCounterparty: b.counterparty,
        rpSaleMarketValue: b.marketValue,
        rpSaleJustifiableReason: "none",
      }),
    ).evaluation;
    expect(evB?.adjustedTransferPrice).toBe(400_000_000);
  });
  it("취득측 prefill(교재 C 시가 5억) + 사용자가 고른 «증여세 과세받음» → 취득가액 3.5억", () => {
    const c = pick(bargRecord("c", "2026-03-02T00:00:00.000Z", C), "purchase");
    const ev = relatedPartyFormScope(
      landForm("800000000", {
        acquisitionDate: "2020-01-01",
        fixedAcquisitionPrice: "100000000",
        rpAcqCounterparty: c.counterparty,
        rpAcqMarketValue: c.marketValue,
        rpAcqGiftTaxed: "yes",
      }),
    ).evaluation;
    expect(ev?.adjustedAcquisitionPrice).toBe(350_000_000);
  });
});

describe("③ normalizeBargainGiftHistorySource", () => {
  it("{id,title} 문자열 쌍만 통과 — 손상 값은 undefined", () => {
    expect(normalizeBargainGiftHistorySource({ id: "a", title: "t" })).toEqual({ id: "a", title: "t" });
    for (const bad of [undefined, null, "x", 1, {}, { id: "", title: "t" }, { id: 1, title: "t" }, { id: "a" }]) {
      expect(normalizeBargainGiftHistorySource(bad), String(JSON.stringify(bad))).toBeUndefined();
    }
  });
});
