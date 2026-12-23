/**
 * DetailedStatementRedevelopmentBuilders 단위 테스트
 *
 * 산식 문자열에 변수값이 inline되는지, perAsset 배열이 3원소인지 검증.
 * 사례 44 redevelopmentDetail fixture 사용.
 */

import { describe, it, expect } from "vitest";
import {
  buildRedevTransferFormula,
  buildRedevAcquisitionFormula,
  buildRedevExpenseFormula,
  buildRedevGainFormula,
  buildRedevLthdFormula,
  buildRedevIncomeFormula,
  buildRedevPerAssetForTransfer,
  buildRedevPerAssetForAcquisition,
  buildRedevPerAssetForExpense,
  buildRedevPerAssetForGain,
  buildRedevPerAssetForLthd,
  buildRedevPerAssetForIncome,
} from "@/components/calc/results/transfer/DetailedStatementRedevelopmentBuilders";
import { applyRedevelopmentOverrides } from "@/components/calc/results/transfer/DetailedStatementRedevOverrides";
import type { StatementItem } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";

// 사례 44 — APT-환산-납부-주택출자 redevelopmentDetail fixture
// (실제 runRedevelopment 결과 구조와 동일)
//
// 🔴 **손으로 적지 말 것 — 엔진 실측값이다.** 2026-08-27에 이 픽스처가 여러 축에서 stale한
//    상태로 발견됐다(보유월수 214/159 · 청산금 장특 26% · total.lthd·taxableIncome).
//    stale 픽스처는 **결함과 같은 방향으로 굳어져** 검증을 조용히 무의미하게 만든다 —
//    실제로 청산금분 양도가액 잔액 흡수(PR #1322) 드리프트를 이 파일이 놓쳤다.
//    갱신 시 `case-44-integration.test.ts`에 임시 probe를 넣어 `redevelopmentDetail`을
//    그대로 찍어 옮길 것. 아래 「불변식」 테스트가 어긋난 값을 잡아준다.
function case44Detail(): RedevelopmentResult {
  return {
    preApproval: {
      apportionedTransfer: 219_218_500, // 권리가액 (의제)
      apportionedAcquisition: 141_221_534, // 환산취득가 = floor(219,218,500 × 85,034,988 / 132,000,000)
      gain: 75_445_917, // 219,218,500 - 141,221,534 - 2,551,049
      /**
       * 🔴 종전 픽스처에는 `expenses`가 **아예 없었다**(undefined). 엔진은 세 분기 모두에
       *    항상 채운다(`redevelopment.ts:667·694·740`) — 인가전은
       *    `preApprovalNecessaryExpense(개산공제, 인가전필요경비)`다. 사례 44는 인가전
       *    필요경비가 없고 청산금 **납부** 분기라 안분도 없으므로 개산공제와 같다.
       *    없는 채로 두면 「분할 행이 `estimatedLumpDeduction`을 쓴다」는 결함을 픽스처가
       *    가려 버린다(실제로 그랬다).
       */
      expenses: 2_551_049,
      holdingMonths: 250, // 20년 10개월 (엔진 실측)
      lthd: 22_633_775, // floor(75,445,917 × 30%)
      lthdRate: 0.3,
    },
    postApprovalExistingHouse: {
      apportionedTransfer: 368_877_283, // floor(525,000,000 × 219,218,500 / 312,000,000)
      apportionedAcquisition: 219_218_500, // 권리가액 (의제)
      gain: 149_658_783, // 안분 분 양도차익 (엔진 실측)
      expenses: 0, // 인가후 기존건물분 필요경비 없음
      holdingMonths: 250, // 엔진 실측
      lthd: 44_897_634, // floor(149,658,783 × 30%)
      lthdRate: 0.3,
    },
    settlement: {
      // 🔴 잔액 흡수 — floor 안분이 아니다(PR #1322 `2e1dd2f2`).
      //    종전 픽스처는 손으로 만든 156,122,716이라 열 합계가 524,999,999로
      //    **엔진이 만들 수 없는 상태**였고, 그래서 산식 드리프트를 못 잡았다.
      apportionedTransfer: 156_122_717, // 525,000,000 − 368,877,283
      apportionedAcquisition: 92_781_500, // 청산금
      gain: 63_341_217, // 156,122,717 − 92,781,500 (엔진 실측)
      expenses: 0, // 청산금 분 필요경비 없음 (청산금 자체는 취득가액 측)
      holdingMonths: 195, // 16년 3개월 (인가일 기산 — 엔진 실측)
      lthd: 19_002_365, // floor(63,341,217 × 30%)
      lthdRate: 0.3,
    },
    total: {
      gain: 288_445_917,
      lthd: 86_533_774, // = 22,633,775 + 44,897,634 + 19,002,365
      taxableIncome: 201_912_143, // = 288,445,917 − 86,533,774
    },
    salePriceTotal: 312_000_000,
    valuationMeta: {
      method: "estimated_post_disclosure_decree_166_3",
      numerator: 85_034_988,
      denominator: 132_000_000,
      rationale: "최초공시일 미입력 → 본문 미발동",
    },
    estimatedLumpDeduction: 2_551_049, // floor(85,034,988 × 3%)
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 산식 빌더 — 변수값 inline 검증
// ──────────────────────────────────────────────────────────────────────────────

describe("픽스처 자기일관성 — stale 감시 (2026-08-27 신설)", () => {
  const d = case44Detail();
  const TRANSFER_PRICE = 525_000_000;

  /**
   * 🔑 **이 4개가 stale 픽스처를 잡는 장치다.**
   *
   * 종전 픽스처는 청산금분 양도가액이 `floor` 시절 값이라 열 합계가 524,999,999였고
   * (엔진이 만들 수 없는 상태), 그 탓에 표시 산식 드리프트를 놓쳤다.
   * 값을 하나 갱신하고 나머지를 안 고치면 여기서 바로 걸린다.
   */
  it("FX-01: 양도가액 열 합계 = 총 양도가액 (잔액 흡수)", () => {
    expect(
      d.postApprovalExistingHouse.apportionedTransfer + d.settlement.apportionedTransfer,
    ).toBe(TRANSFER_PRICE);
  });

  it("FX-02: 파트 양도차익 합 = total.gain", () => {
    expect(
      d.preApproval.gain + d.postApprovalExistingHouse.gain + d.settlement.gain,
    ).toBe(d.total.gain);
  });

  it("FX-03: 파트 장특공제 합 = total.lthd", () => {
    expect(
      d.preApproval.lthd + d.postApprovalExistingHouse.lthd + d.settlement.lthd,
    ).toBe(d.total.lthd);
  });

  it("FX-04: 과세대상 소득 = 양도차익 − 장특공제", () => {
    expect(d.total.taxableIncome).toBe(d.total.gain - d.total.lthd);
  });

  it("FX-05: 각 파트 장특 = floor(양도차익 × 공제율)", () => {
    for (const [label, part] of [
      ["preApproval", d.preApproval],
      ["postApprovalExistingHouse", d.postApprovalExistingHouse],
      ["settlement", d.settlement],
    ] as const) {
      expect(part.lthd, label).toBe(Math.floor(part.gain * part.lthdRate));
    }
  });
});

describe("buildRedevTransferFormula — 분할별 양도가액 산식", () => {
  const detail = case44Detail();

  it("preApproval: 의제 양도가액 = 권리가액 inline", () => {
    const f = buildRedevTransferFormula("preApproval", detail, 525_000_000);
    expect(f).toContain("219,218,500");
    expect(f).toContain("§166④");
  });

  it("postApprovalExistingHouse: 안분 산식에 변수값 inline", () => {
    const f = buildRedevTransferFormula("postApprovalExistingHouse", detail, 525_000_000);
    expect(f).toContain("525,000,000");
    expect(f).toContain("219,218,500");
    expect(f).toContain("312,000,000");
    expect(f).toContain("368,877,283");
  });

  it("settlement: 잔액 흡수 산식에 변수값 inline (floor 아님)", () => {
    const f = buildRedevTransferFormula("settlement", detail, 525_000_000);
    expect(f).toContain("525,000,000"); // 총 양도가액
    expect(f).toContain("368,877,283"); // 차감하는 기존주택분
    expect(f).toContain("156,122,717"); // 잔액
    // 🔑 floor 등식으로 되돌아가면 좌변이 우변과 1원 어긋난다 — 표시가 산술적으로 거짓이 된다.
    expect(f).not.toContain("floor");
  });

  it("settlement: 🔑 두 파트 합 = 총 양도가액 (잔액 흡수 불변식)", () => {
    expect(
      detail.postApprovalExistingHouse.apportionedTransfer + detail.settlement.apportionedTransfer,
    ).toBe(525_000_000);
  });
});

describe("buildRedevAcquisitionFormula — 분할별 취득가액 산식", () => {
  const detail = case44Detail();

  it("preApproval: 환산취득가 산식에 P_A·D inline", () => {
    const f = buildRedevAcquisitionFormula("preApproval", detail);
    expect(f).toContain("219,218,500"); // 권리가액
    expect(f).toContain("85,034,988"); // P_A
    expect(f).toContain("132,000,000"); // D
    expect(f).toContain("141,221,534"); // 결과
    expect(f).toContain("§166③");
  });

  it("postApprovalExistingHouse: 의제 = 권리가액", () => {
    const f = buildRedevAcquisitionFormula("postApprovalExistingHouse", detail);
    expect(f).toContain("219,218,500");
  });

  it("settlement: 의제 = 청산금", () => {
    const f = buildRedevAcquisitionFormula("settlement", detail);
    expect(f).toContain("92,781,500");
  });
});

describe("buildRedevExpenseFormula — 분할별 개산공제 산식", () => {
  const detail = case44Detail();

  it("preApproval: 개산공제 = floor(P_A × 3%) inline + §163⑥", () => {
    const f = buildRedevExpenseFormula("preApproval", detail);
    expect(f).toContain("85,034,988"); // P_A
    expect(f).toContain("3%");
    expect(f).toContain("2,551,049"); // 결과
    expect(f).toContain("§163⑥");
  });

  it("postApprovalExistingHouse: 미적용", () => {
    const f = buildRedevExpenseFormula("postApprovalExistingHouse", detail);
    expect(f).toContain("미적용");
  });

  it("settlement: 미적용", () => {
    const f = buildRedevExpenseFormula("settlement", detail);
    expect(f).toContain("미적용");
  });
});

describe("buildRedevGainFormula — 분할별 양도차익 산식", () => {
  const detail = case44Detail();

  it("preApproval: 양도가액 − 취득가액 − 개산공제 inline", () => {
    const f = buildRedevGainFormula("preApproval", detail);
    expect(f).toContain("219,218,500"); // 양도가액
    expect(f).toContain("141,221,534"); // 취득가액
    expect(f).toContain("2,551,049"); // 개산공제
    expect(f).toContain("75,445,917"); // 결과
  });

  it("postApprovalExistingHouse: 양도가액 − 취득가액 inline", () => {
    const f = buildRedevGainFormula("postApprovalExistingHouse", detail);
    expect(f).toContain("368,877,283");
    expect(f).toContain("219,218,500");
    expect(f).toContain("149,658,783");
  });

  it("settlement: 양도가액 − 청산금 inline", () => {
    const f = buildRedevGainFormula("settlement", detail);
    expect(f).toContain("156,122,717");
    expect(f).toContain("92,781,500");
    expect(f).toContain("63,341,217");
  });
});

describe("buildRedevLthdFormula — 분할별 LTHD 산식", () => {
  const detail = case44Detail();

  it("preApproval: 양도차익 × 30% (20년 10개월)", () => {
    const f = buildRedevLthdFormula("preApproval", detail);
    expect(f).toContain("75,445,917");
    expect(f).toContain("30%");
    expect(f).toContain("20년 10개월");
    expect(f).toContain("22,633,775");
  });

  it("settlement: 양도차익 × 30% (16년 3개월)", () => {
    const f = buildRedevLthdFormula("settlement", detail);
    expect(f).toContain("63,341,217");
    expect(f).toContain("30%");
    expect(f).toContain("16년 3개월");
    expect(f).toContain("19,002,365");
  });
});

describe("buildRedevIncomeFormula — 분할별 양도소득금액", () => {
  const detail = case44Detail();

  it("preApproval: gain − lthd", () => {
    const f = buildRedevIncomeFormula("preApproval", detail);
    expect(f).toContain("75,445,917");
    expect(f).toContain("22,633,775");
    expect(f).toContain("52,812,142"); // 75,445,917 - 22,633,775
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// perAsset[] 빌더 — 3원소 + 라벨 prefix 검증
// ──────────────────────────────────────────────────────────────────────────────

describe("buildRedevPerAsset* — 3원소 + 라벨 검증", () => {
  const detail = case44Detail();

  it("transfer: 3원소 + ①②③ 라벨", () => {
    const arr = buildRedevPerAssetForTransfer(detail, 525_000_000);
    expect(arr).toHaveLength(3);
    expect(arr[0].label).toContain("①");
    expect(arr[0].label).toContain("인가전");
    expect(arr[1].label).toContain("②");
    expect(arr[1].label).toContain("인가후");
    expect(arr[2].label).toContain("③");
    expect(arr[2].label).toContain("청산금");
    expect(arr[0].value).toBe(219_218_500);
    expect(arr[1].value).toBe(368_877_283);
    expect(arr[2].value).toBe(156_122_717);
  });

  it("acquisition: 3원소 합 = preApproval+post+settlement", () => {
    const arr = buildRedevPerAssetForAcquisition(detail);
    const sum = (arr[0].value as number) + (arr[1].value as number) + (arr[2].value as number);
    expect(sum).toBe(141_221_534 + 219_218_500 + 92_781_500);
  });

  it("expense: 인가전만 2,551,049, 나머지 0", () => {
    const arr = buildRedevPerAssetForExpense(detail);
    expect(arr[0].value).toBe(2_551_049);
    expect(arr[1].value).toBe(0);
    expect(arr[2].value).toBe(0);
  });

  it("gain: 분할별 양도차익", () => {
    const arr = buildRedevPerAssetForGain(detail);
    expect(arr[0].value).toBe(75_445_917);
    expect(arr[1].value).toBe(149_658_783);
    expect(arr[2].value).toBe(63_341_217);
  });

  it("lthd: 분할별 LTHD", () => {
    const arr = buildRedevPerAssetForLthd(detail);
    expect(arr[0].value).toBe(22_633_775);
    expect(arr[1].value).toBe(44_897_634);
    expect(arr[2].value).toBe(19_002_365);
  });

  it("income: 분할별 (gain − lthd)", () => {
    const arr = buildRedevPerAssetForIncome(detail);
    expect(arr[0].value).toBe(52_812_142); // 75,445,917 - 22,633,775
    expect(arr[1].value).toBe(104_761_149); // 149,658,783 - 44,897,634
    expect(arr[2].value).toBe(44_338_852); // 63,341,217 - 19,002,365
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// applyRedevelopmentOverrides — 통합 진입 헬퍼
// ──────────────────────────────────────────────────────────────────────────────

describe("applyRedevelopmentOverrides — StatementItem 갱신", () => {
  const detail = case44Detail();
  const totalTransferPrice = 525_000_000;

  function buildBaseItems(): Map<string, StatementItem> {
    const m = new Map<string, StatementItem>();
    m.set("transferPrice", { label: "양도가액", value: totalTransferPrice, formula: "", legalBasis: "" });
    m.set("acquisitionPrice", { label: "취득가액", value: 0, formula: "", legalBasis: "" });
    m.set("expenses", { label: "필요경비", value: 0, formula: "", legalBasis: "" });
    m.set("transferGain", { label: "전체 양도차익", value: 288_445_917, formula: "", legalBasis: "" });
    m.set("taxableGain", { label: "과세대상 양도차익", value: 288_445_917, formula: "", legalBasis: "" });
    m.set("ltDeduction", { label: "장기보유특별공제", value: 84_000_125, formula: "", legalBasis: "" });
    m.set("ltHoldingPart", { label: " 보유 기간분 장특", value: 0, formula: "", legalBasis: "" });
    m.set("ltResidencePart", { label: " 거주 기간분 장특", value: 0, formula: "", legalBasis: "" });
    m.set("incomeAmount", { label: "양도소득금액", value: 204_445_792, formula: "", legalBasis: "" });
    return m;
  }

  it("transferPrice: perAsset[3] 부착, 합계 그대로", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const item = items.get("transferPrice")!;
    expect(item.value).toBe(totalTransferPrice); // 합계 보존
    expect(item.perAsset).toHaveLength(3);
  });

  // ★ 의도 정정(2026-08-24) — 종전 기대값은 **파트 합**(141,221,534 + 219,218,500 + 92,781,500)이었다.
  //   §166은 파트가 단계별 의제라 파트 합은 실제 취득가액이 아니다. 그래서 신고서 양식은
  //   처음부터 역산(양도 − 경비 − 차익)을 썼고, 명세서만 파트 합이라 **같은 화면에서 취득가액이 갈렸다**.
  //   계획서: docs/02-design/features/redev-statement-acquisition-inverse.plan.md
  it("acquisitionPrice: 합계 = 역산 (양도가액 − 필요경비 − 양도차익) — 신고서 양식과 동일", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const item = items.get("acquisitionPrice")!;
    const branchExpenses =
      (detail.preApproval.expenses ?? 0) +
      (detail.postApprovalExistingHouse.expenses ?? 0) +
      (detail.settlement.expenses ?? 0);
    const branchGain =
      detail.preApproval.gain + detail.postApprovalExistingHouse.gain + detail.settlement.gain;
    expect(item.value).toBe(totalTransferPrice - branchExpenses - branchGain);
    // 파트별 내역은 그대로 유지된다 — 단계별 의제 값 자체는 정보로 유효하다.
    expect(item.perAsset).toHaveLength(3);
  });

  it("자기일관성 — 양도가액 − 취득가액 − 필요경비 == 양도차익", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const t = Number(items.get("transferPrice")!.value);
    const a = Number(items.get("acquisitionPrice")!.value);
    const e = Number(items.get("expenses")!.value);
    const branchGain =
      detail.preApproval.gain + detail.postApprovalExistingHouse.gain + detail.settlement.gain;
    expect(t - a - e).toBe(branchGain);
  });

  // ★ 의도 정정(2026-08-24) — 종전 기대값은 개산공제만(estimatedLumpDeduction 2,551,049)이었다.
  //   신고서 양식은 **분할별 필요경비 합**을 쓴다. 두 카드가 필요경비도 다르게 표시하고 있었고,
  //   그 차이가 취득가액 역산의 피감수를 어긋나게 해 정정이 함께 필요했다.
  it("expenses: 합계 = 분할별 필요경비 합 — 신고서 양식과 동일", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const branchExpenses =
      (detail.preApproval.expenses ?? 0) +
      (detail.postApprovalExistingHouse.expenses ?? 0) +
      (detail.settlement.expenses ?? 0);
    expect(items.get("expenses")!.value).toBe(branchExpenses);
  });

  it("transferGain: 합계 그대로 (회귀 보존)", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    expect(items.get("transferGain")!.value).toBe(288_445_917);
  });

  it("ltDeduction: perAsset[3] + 분할별 율 다름", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const item = items.get("ltDeduction")!;
    expect(item.perAsset).toHaveLength(3);
    // 청산금분 26%·인가전·인가후 30% 다른 율 inline
    expect(item.perAsset?.[2].formula).toContain("30%");
    expect(item.perAsset?.[0].formula).toContain("30%");
  });

  it("ltHoldingPart/ltResidencePart: 분기별 엔진 분해의 합 + 분기별 행 (2026-12-23 — 신고서 표와 같은 값)", () => {
    const items = buildBaseItems();
    applyRedevelopmentOverrides(items, detail, totalTransferPrice);
    const hold = items.get("ltHoldingPart")!;
    const res = items.get("ltResidencePart")!;
    // 엔진 분해 echo가 없는 분기는 전액 보유분(표1) — 신고서 표(`FilingFormTableRedevRows.ts`)와 같은 규약
    const lthdSum = detail.preApproval.lthd + detail.postApprovalExistingHouse.lthd + detail.settlement.lthd;
    expect((hold.value as number) + (res.value as number)).toBe(lthdSum);
    expect(hold.perAsset).toHaveLength(3);
    expect(hold.note).toContain("재개발");
    expect(hold.note).not.toContain("분리 미적용");
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// 사례 45 — 12억 안분 + 거주월수 귀속 분리 산식 anchor
// ──────────────────────────────────────────────────────────────────────────────

function case45Detail(): RedevelopmentResult {
  return {
    preApproval: {
      apportionedTransfer: 650_000_000, // 권리가액 (의제)
      apportionedAcquisition: 450_000_000, // 실가 모드
      gain: 40_000_000, // 안분 후 과세대상 (200M × 0.2)
      holdingMonths: 190, // 15년 10개월
      lthd: 24_000_000, // floor(40M × 60%)
      lthdRate: 0.6,
    },
    postApprovalExistingHouse: {
      apportionedTransfer: 1_026_315_789, // floor(1500M × 650M/950M)
      apportionedAcquisition: 650_000_000,
      gain: 74_031_578, // 안분 후 과세대상
      holdingMonths: 190,
      lthd: 44_418_946,
      lthdRate: 0.6,
    },
    settlement: {
      apportionedTransfer: 473_684_211, // floor(1500M × 300M/950M)
      apportionedAcquisition: 300_000_000,
      gain: 34_168_421, // 안분 후 과세대상
      holdingMonths: 111, // 9년 3개월
      lthd: 6_150_315, // floor(34,168,421 × 18%)
      lthdRate: 0.18,
    },
    total: {
      gain: 148_199_999,
      lthd: 74_569_261,
      taxableIncome: 73_630_738,
    },
    salePriceTotal: 950_000_000,
    highValueAllocation: {
      nontaxableGain: 592_800_000,
      taxableGain: 148_200_000,
      taxableRatio: 0.2,
      nontaxableThreshold: 1_200_000_000,
    },
    lthdResidenceAttribution: {
      existingResidenceMonths: 66, // prior 66 + new 0
      payResidenceMonths: 0,
      existingTable: "table2",
      payTable: "table1",
    },
  };
}

describe("사례 45 — buildRedevGainFormula 12억 안분 후 과세대상 표기", () => {
  const detail = case45Detail();

  it("preApproval — 양도차익 산식에 '12억 안분 후 과세대상' 안내 포함", () => {
    const f = buildRedevGainFormula("preApproval", detail);
    expect(f).toContain("12억 안분 후 과세대상");
    expect(f).toContain("20%");
  });

  it("settlement — 양도차익 산식에 안분 안내 포함", () => {
    const f = buildRedevGainFormula("settlement", detail);
    expect(f).toContain("12억 안분 후 과세대상");
  });
});

describe("사례 45 — buildRedevLthdFormula 거주월수 귀속 분리 안내", () => {
  const detail = case45Detail();

  it("preApproval — 기존건물분 거주월수 통산 (66월) + 표2 표기", () => {
    const f = buildRedevLthdFormula("preApproval", detail);
    expect(f).toContain("60%");
    expect(f).toContain("66월");
    expect(f).toContain("종전+신축 통산");
    expect(f).toContain("표2");
    expect(f).toContain("24,000,000");
  });

  it("settlement — 청산금분 거주월수 (0월) + 표1 강등 표기", () => {
    const f = buildRedevLthdFormula("settlement", detail);
    expect(f).toContain("18%");
    expect(f).toContain("0월");
    expect(f).toContain("신축만");
    expect(f).toContain("표1");
    expect(f).toContain("6,150,315");
  });
});
