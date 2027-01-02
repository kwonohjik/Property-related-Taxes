/**
 * DetailedStatementRedevOverrides — 재개발/재건축 명세서 **오버라이드 진입점**
 *
 * `DetailedStatementHelpers.buildStatementItems()`에서 `applyRedevelopmentOverrides()`
 * 한 줄로 호출된다. 산식 문자열 자체를 만드는 빌더는 `DetailedStatementRedevelopmentBuilders.ts`에
 * 있고 여기서는 그것을 항목 Map에 **부착**하는 일만 한다.
 *
 * 800줄 정책 분리 (2026-09-07): 한 파일이 859줄이 되어 빌더(≈500)와 오버라이드(≈360)를 갈랐다.
 * 재export를 두지 않는다 — 순환이 생기고 eslint가 「미사용」으로 본다
 * ([[feedback_800line_split_playbook]]). 소비처 2곳이 이 경로를 직접 import한다.
 */

import type { StatementItem } from "./DetailedStatementHelpers";
import type { RedevelopmentResult } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { LthdExclusionReason } from "@/lib/tax-engine/legal-codes/transfer";
import { lthdExclusionLabel } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { lthdExclusionBasis } from "@/lib/tax-engine/legal-codes/transfer-lthd-exclusion";
import { TRANSFER_REDUCTION_ARTICLE } from "@/lib/tax-engine/legal-codes/transfer";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import { redevRental973Expr, redevRental973RateText } from "@/lib/tax-engine/redevelopment-rental973-display";
import { redevBranchTotals, redevFilingTotals } from "./redev-acquisition-inverse";
import {
  fmt,
  buildRedevPerAssetForTransfer,
  buildRedevPerAssetForAcquisition,
  buildRedevPerAssetForExpense,
  buildRedevPerAssetForGain,
  buildRedevPerAssetForGrossGain,
  buildRedevPerAssetForLthd,
  buildRedevPerAssetForIncome,
  buildRedevPerAssetForLthdPart,
  redevLthdPart,
} from "./DetailedStatementRedevelopmentBuilders";
import { conversionProvisoFormulas } from "./DetailedStatementRedevExpenseFormulas";
import { NECESSARY_EXPENSE } from "@/lib/tax-engine/legal-codes/transfer-necessary-expense";

/** 개산공제율 표시 — 엔진 echo(§163⑥ 3/100 · 미등기 3/1000). */
const lumpRatePct = (rate: number): string => `${(rate * 100).toFixed(1).replace(/\.0$/, "")}%`;

// ──────────────────────────────────────────────────────────────────────────────
// 진입 헬퍼 — DetailedStatementHelpers.ts buildStatementItems()에서 1줄 호출
// ──────────────────────────────────────────────────────────────────────────────

// ──────────────────────────────────────────────────────────────────────────────
// 사례 37 — 토지 출자 §166③ 2분할 산식 빌더
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 토지 출자 §166③ 케이스 — 산식 오버라이드.
 *
 * originalAssetType="land" + subject="right" + settlementDirection="pay" 분기.
 * landContribDetail echo 필드를 소비하여 산식·LTHD 라벨 부착.
 *
 * 산식 규칙:
 *  - 인가전: 권리가액 − 환산취득가(§166③) − 개산공제(§163⑥) = 인가전 양도차익
 *  - 인가후: 양도가액 − 권리가액 − 청산금 − 인가후 필요경비 = 인가후 양도차익
 *  - LTHD: 인가전 14% (§166⑤1호) / 인가후 0 (§95② 본문 괄호)
 */
export function applyLandContribOverrides(
  items: Map<string, StatementItem>,
  redev: RedevelopmentResult,
  totalTransferPrice: number,
  /** 이월과세 A 채택 — 분자가 당초 증여자 취득 당시 기준시가다(「소득세법」 §97의2①1호) */
  carryoverDonor?: boolean,
): void {
  const lcd = redev.landContribDetail;
  if (!lcd) return; // landContribDetail 없으면 하우징 분기로 fall-through

  const fmt = (n: number) => n.toLocaleString("ko-KR");
  const pre = redev.preApproval;
  // 이월과세 증여세 상당액(「소득세법」 §97의2①3호) — 개산공제(택일) 밖의 독립 항. 엔진이 인가 전 분 필요경비(`pre.expenses`)에 함께 싣는다.
  const giftTax = pre.carryoverGiftTaxExpense ?? 0;
  const giftTerm = giftTax > 0 ? ` − 이월과세 증여세 상당액 ${fmt(giftTax)}` : "";
  /**
   * 🔴 **인가후 분은 `settlement`다** (2026-09-07 UI 리뷰).
   *
   * 토지 출자 경로에서 엔진은 `postApprovalExistingHouse`를 **전 필드 0으로 zero-fill**하고
   * (`lib/tax-engine/redevelopment.ts:267` 「항상 0」) 실제 인가후 분을 `settlement`에 담는다
   * (:293~309 — 양도가액=실지 양도가 전액 · 취득가액=권리가액 · 필요경비=청산금+부대비용).
   *
   * 같은 화면 신고서 양식은 이를 알고 `const post = r.settlement;`를 쓰며
   * `FilingFormTableRedevRows.ts:284`에 「zero-filled — **사용 금지**」라고 적어 두었다.
   * 이 파일만 금지된 슬롯을 읽어 ② 인가후 분 행이 **전부 0**으로 떴고, 합계 행은 정상값이라
   * 「합계 ≠ 분할 합」이 되며 신고서와 명세서가 같은 자산을 정면으로 다르게 표시했다.
   */
  const post = redev.settlement;
  // §97②2호 단서면 인가 전 분에서 환산취득가액·개산공제 대신 자본적지출·양도비 등을 뺐다.
  const proviso = conversionProvisoFormulas(redev);

  // 양도가액
  const transferItem = items.get("transferPrice");
  if (transferItem) {
    transferItem.formula =
      "합계 = 실지 양도가액. 분할 표시는 §166① — 인가전은 권리가액 의제, 인가후는 실지 양도가액 전액이며 단계별 의제라 합계와 다르다";
    transferItem.legalBasis = "소득세법 시행령 §166①1호 · §166④";
    transferItem.perAsset = [
      {
        label: "① 인가전 분 (§166①1호 · §166⑤1호 — 취득일~인가일 기산)",
        value: pre.apportionedTransfer,
        formula: `의제 양도가액 = 권리가액 = ${fmt(pre.apportionedTransfer)} (§166④)`,
      },
      {
        label: "② 인가후 분 (장기보유특별공제 제외 — §95② 본문 괄호)",
        value: post.apportionedTransfer,
        // 인가후 분의 **양도가액**은 실지 양도가액 전액이다(신고서 정본과 같은 값).
        // 종전 문구는 양도차익 산식을 양도가액 자리에 적고, 「청산금」 항에 권리가액을
        // 넣은 데다 우변이 zero-filled 0이라 좌변이 만들지 못하는 거짓 등식이었다.
        formula: `실지 양도가액 전액 = ${fmt(post.apportionedTransfer)} (§166①1호 — 인가전 분은 권리가액으로 의제)`,
      },
    ];
  }

  // 취득가액
  const acqItem = items.get("acquisitionPrice");
  if (acqItem) {
    // 합계는 **역산**이다 — §166은 파트가 단계별 의제라 파트 합이 실제 취득가액이 아니다.
    // 신고서 양식과 같은 leaf·같은 인자를 쓴다(`redev-acquisition-inverse.ts`).
    acqItem.value = redevFilingTotals(redev, totalTransferPrice).acquisition;
    acqItem.formula =
      "토지 출자 §166③ — 합계 취득가액 = 양도가액 − 필요경비 − 양도차익 (단계별 의제 구조상 파트 합과 다름)";
    acqItem.legalBasis = "소득세법 시행령 §166③";
    acqItem.note = undefined;
    acqItem.perAsset = [
      {
        label: `① 인가전 분 (§166③ — 권리가액 × ${carryoverDonor ? "증여자 취득 당시 " : "취득"}기준시가 / 관리처분 직전 기준시가)`,
        value: pre.apportionedAcquisition,
        formula:
          proviso?.acquisition ??
          `환산취득가 = ${fmt(pre.apportionedTransfer)} × (${fmt(lcd.landStdPriceAtAcq)} ÷ ${fmt(lcd.landStdPriceAtApproval)}) = ${fmt(lcd.convertedAcquisition)} (1원 미만 절사)`,
      },
      {
        label: "② 인가후 분 (§166②1호 — 권리가액 의제)",
        value: post.apportionedAcquisition,
        formula: `의제 = 권리가액 = ${fmt(post.apportionedAcquisition)}`,
      },
    ];
  }

  // 필요경비
  const expItem = items.get("expenses");
  if (expItem) {
    expItem.value = redevBranchTotals(redev).expenses;
    expItem.formula = proviso
      ? "분할별 필요경비 합 — 인가전 자본적지출·양도비 등(§97②2호 단서 — 환산취득가액 대신) + 인가후 분 필요경비"
      : "분할별 필요경비 합 — 인가전 개산공제(§163⑥) + 인가후 분 필요경비";
    expItem.legalBasis = proviso ? NECESSARY_EXPENSE.SWAP_PROVISO : "소득세법 시행령 §163⑥";
    expItem.perAsset = [
      {
        label: proviso ? "① 인가전 분 (§97②2호 단서)" : "① 인가전 분 (§163⑥)",
        value: pre.expenses ?? lcd.estimatedDeduction,
        formula:
          proviso?.expense ??
          // base·율은 엔진 echo(지분 기준시가 · 미등기 3/1000) — echo가 없는 옛 결과만 100% 공시지가 × 3%로 적는다.
          `${fmt(lcd.estimatedDeductionBase ?? lcd.landStdPriceAtAcq)} × ${lumpRatePct(lcd.estimatedDeductionRate ?? 0.03)} = ${fmt(lcd.estimatedDeduction)} (1원 미만 절사)` +
            (giftTax > 0 ? ` + 이월과세 증여세 상당액 ${fmt(giftTax)} (소득세법 §97의2①3호) = ${fmt(pre.expenses ?? 0)}` : ""),
      },
      {
        label: "② 인가후 분",
        // 납부한 청산금(+ 인가후 필요경비)은 이 분할의 필요경비다 — 종전 0 고정은 합계(`redevBranchTotals`)·신고서와 어긋났다.
        value: post.expenses ?? 0,
        formula:
          (post.expenses ?? 0) > 0
            ? `납부한 청산금(인가후 필요경비가 있으면 포함) ${fmt(post.expenses ?? 0)} (개산공제 미적용)`
            : "해당 분할에는 개산공제 미적용",
      },
    ];
  }

  // 전체 양도차익
  const gainItem = items.get("transferGain");
  if (gainItem) {
    gainItem.formula = "토지 출자 §166① 분할별 양도차익 합 = 인가전 + 인가후";
    gainItem.legalBasis = "소득세법 시행령 §166①1호";
    gainItem.perAsset = [
      {
        label: "① 인가전 분",
        value: pre.gain,
        formula: proviso
          ? `권리가액 ${fmt(pre.apportionedTransfer)} − 자본적지출·양도비 등 ${fmt((pre.expenses ?? 0) - giftTax)}${giftTerm} = ${fmt(pre.gain)}`
          : `권리가액 ${fmt(pre.apportionedTransfer)} − 환산취득가 ${fmt(lcd.convertedAcquisition)} − 개산공제 ${fmt(lcd.estimatedDeduction)}${giftTerm} = ${fmt(pre.gain)}`,
      },
      {
        label: "② 인가후 분",
        value: post.gain,
        // 필요경비(청산금 불입액 + 인가후 부대비용) 항을 빠뜨리면 좌변이 우변을 만들지 못한다.
        formula: `${fmt(post.apportionedTransfer)} − ${fmt(post.apportionedAcquisition)} − 필요경비 ${fmt(post.expenses ?? 0)} = ${fmt(post.gain)}`,
      },
    ];
  }

  // 과세대상 양도차익
  const taxableItem = items.get("taxableGain");
  if (taxableItem) {
    taxableItem.perAsset = gainItem?.perAsset;
  }

  // 장기보유특별공제
  const ltItem = items.get("ltDeduction");
  if (ltItem) {
    ltItem.formula = "§95② 본문 괄호 + §166⑤1호 — 인가전 분만 장기보유특별공제 (취득일~인가일 기산). 인가후 장기보유특별공제 0 (본문 괄호)";
    ltItem.legalBasis = "소득세법 §95② 본문 괄호 · 시행령 §166⑤1호";
    const preYears = Math.floor(pre.holdingMonths / 12);
    const preMons = pre.holdingMonths % 12;
    const preRate = redevRental973RateText(pre) ?? `${(pre.lthdRate * 100).toFixed(0)}%`;
    const preExpr = redevRental973Expr(pre) ?? `${fmt(pre.gain)} × ${preRate}`;
    ltItem.perAsset = [
      {
        label: `① 인가전 분 (§166⑤1호 — 취득일~인가일, ${preRate})`,
        value: pre.lthd,
        formula: `${preExpr} (보유 ${preYears}년 ${preMons}개월) = ${fmt(pre.lthd)}`,
      },
      {
        label: "② 인가후 분 (장기보유특별공제 0 — §95② 본문 괄호)",
        value: 0,
        formula: "장기보유특별공제 대상 양도차익 부존재 (본문 괄호 — 관리처분 인가 전 토지·건물분에 한정)",
      },
    ];
  }

  // 보유/거주 분리 항목 — 같은 세대가 철거 대상 건물을 소유했다고 선언해 §89①4호가 성립하면 표2(거주분 > 0), 아니면 표1.
  //   값은 엔진 분해(신고서와 같은 값)를 쓴다 — 범용 항목은 자산 거주월수로 표를 짐작해 다시 나눠 엔진·신고서와 어긋났다.
  // 표2 단일축(2020.12.31. 이전 양도 · 보유 연 8% · 거주분 0)도 표2다 — 엔진 표지 `lthdHoldingOnlyTable2` (R-c08-05 형제 경로).
  const preTable2 = pre.lthdHoldingOnlyTable2 === true || pre.rental973Lthd?.baseTable2 === true || (pre.lthdResidencePart ?? 0) > 0;
  const preHolding = pre.lthdHoldingPart ?? pre.lthd;
  const preResidence = pre.lthdResidencePart ?? 0;
  const tableBasis = preTable2 ? "소득세법 §95② 표2 · 시행령 §166⑤1호" : "소득세법 §95② 표1 · 시행령 §166⑤1호";
  const ltHoldItem = items.get("ltHoldingPart");
  if (ltHoldItem) {
    ltHoldItem.value = preHolding;
    ltHoldItem.formula = `인가전 분 장기보유특별공제 중 보유기간분 ${fmt(preHolding)}`;
    ltHoldItem.legalBasis = tableBasis;
    ltHoldItem.note = preTable2
      ? "토지 출자 §166⑤1호 — 인가전 분만 보유기간 장기보유특별공제 (표2 · 세대원 건물 소유 선언), 인가후 미적용"
      : "토지 출자 §166⑤1호 — 인가전 분만 보유기간 장기보유특별공제 (표1), 인가후 미적용";
    ltHoldItem.perAsset = undefined;
  }
  const ltResItem = items.get("ltResidencePart");
  if (ltResItem) {
    ltResItem.value = preResidence;
    ltResItem.formula = preTable2
      ? `인가전 분 장기보유특별공제 중 거주기간분 ${fmt(preResidence)}`
      : "0 (§95② 표1 적용 — 거주기간 공제 대상 아님)";
    ltResItem.legalBasis = tableBasis;
    ltResItem.note = preTable2 ? "토지 출자 — 인가전 분 거주기간 장기보유특별공제 (표2)" : "토지 출자 — 거주 분리 미적용";
    ltResItem.perAsset = undefined;
  }

  // 양도소득금액
  const incomeItem = items.get("incomeAmount");
  if (incomeItem) {
    incomeItem.formula = "토지 출자 §166 분할별 (양도차익 − 장기보유특별공제) 합";
    incomeItem.legalBasis = "소득세법 §95①";
    incomeItem.perAsset = [
      {
        label: "① 인가전 분",
        value: pre.gain - pre.lthd, // 양도차손이면 음수 그대로(V-4)
        formula: `${fmt(pre.gain)} − ${fmt(pre.lthd)} = ${fmt(pre.gain - pre.lthd)}`,
      },
      {
        label: "② 인가후 분",
        value: post.gain - post.lthd,
        formula: `${fmt(post.gain)} − 0 = ${fmt(post.gain)}`,
      },
    ];
  }
}

/**
 * 재개발 케이스 1단계 양도차익 산정 그룹의 항목에 3분할 perAsset[] 부착.
 *
 * - isAggregate(다건) 모드와 mutually exclusive로 처리 (호출 전 분기 체크)
 * - 합계값(value)은 기존 단건 합계 그대로 유지 → 32-항목 합계 anchor 회귀 0
 * - 각 항목의 formula·legalBasis는 재개발 §166 컨텍스트로 갱신
 */
export function applyRedevelopmentOverrides(
  items: Map<string, StatementItem>,
  redev: RedevelopmentResult,
  totalTransferPrice: number,
  subject?: "apt" | "right",
  settlementDirection?: "pay" | "receive",
  /**
   * §95② 장기보유특별공제 **배제 사유** — 있으면 분할별 산식 대신 사유를 쓴다.
   *
   * 재개발은 자체 산식 빌더를 쓰므로 일반 경로의 `buildLthdFallbackFormulas`(배제 시
   * 「0 — 사유」로 대체)를 타지 않는다. 그래서 배제돼도 「양도차익 × **0%** (보유 21년 1개월)」로
   * 표시돼 **보유기간이 짧아서 0인 것처럼** 읽혔다.
   */
  lthdExclusionReason?: LthdExclusionReason,
  /** 이월과세 시나리오 A 채택 — 인가 전 분 종전 취득가액이 당초 증여자 기준이다(산식 문구만 바뀐다). */
  carryoverDonor?: boolean,
  /** 인가 전 분 취득가액이 상속·증여 평가액이면 그 근거 문구(`redevValuedBasisText`) — 없으면 실가 문구. */
  valuedBasis?: string,
  /** SR1225-63 — 배제 문구 · 근거의 연혁(2028.1.1. 이후 §95④) */
  transferDate?: string,
): void {
  // 사례 37 — 토지 출자 §166③ 분기: landContribDetail 존재 시 2분할 산식으로 오버라이드
  if (redev.landContribDetail) {
    applyLandContribOverrides(items, redev, totalTransferPrice, carryoverDonor);
    applyLthdExclusionOverride(items, lthdExclusionReason, transferDate);
    return;
  }

  const isRightSubject = subject === "right";
  const isRightReceive = isRightSubject && settlementDirection === "receive";
  // 사례 46 단독 신고 — 3분할 §166 구조가 아니라 청산금 수령분 하나다(집행기준 100-166-10).
  // 🔴 legalBasis는 조문 모달로 열린다. 집행기준·해석례를 넣으면 「조문 정보를 파싱할 수 없습니다」가 뜨므로 산식 문구에 적는다.
  const isReceiveOnly = !isRightSubject && redev.receiveOnlyMode === true;

  // 양도가액 — 합계는 totalTransferPrice 유지.
  // ⚠️ 산식 문구는 **합계가 아니라 분할 구조**를 설명한다. 종전 문구("인가전 + 인가후 + 청산금")는
  //    합계가 그 셋의 합인 것처럼 읽혀 값(계약총액)과 어긋났다 — 파트 합은 실제 양도가액이 아니다.
  const transferItem = items.get("transferPrice");
  if (transferItem) {
    // 청산금 **수령** 동시신고는 신고 단위가 두 개의 양도다 — 신축APT 양도가액 + 청산금.
    // 신고서 양식과 같은 leaf를 써서 두 카드가 같은 합계를 말하게 한다.
    const separate = redev.settlementSeparateConsideration ?? 0;
    if (isReceiveOnly) {
      transferItem.formula = `양도가액 = 청산금 수령액 (종전 부동산의 분할양도 — ${REDEVELOPMENT.REDEV_SETTLEMENT_DISPOSAL_RULING})`;
      transferItem.legalBasis = "소득세법 §88 1호";
    } else if (separate > 0) {
      transferItem.value = redevFilingTotals(redev, totalTransferPrice).transferPrice;
      transferItem.formula = `합계 = 신축주택 양도가액 ${fmt(totalTransferPrice)} + 청산금 수령액 ${fmt(separate)} — 동시신고 단위의 대가 전부(§166①2호 가목은 별개의 양도다)`;
      transferItem.legalBasis = "소득세법 시행령 §166①2호 가목 · §166②·④";
    } else if (isRightReceive) {
      transferItem.formula = "합계 = 실지 양도가액. 분할 표시는 §166①2호 — 인가전(나목 — 평가액 − 지급받은 청산금으로 의제)·인가후 분(가목 — 양도가액 전액)이며 단계별 의제라 합계와 다르다";
      transferItem.legalBasis = "소득세법 시행령 §166①2호 가목·나목 · §166④";
    } else if (redev.successorMemberApplied === true) {
      transferItem.formula = "합계 = 실지 양도가액. 승계조합원은 §166 안분을 하지 않아 「승계조합원 신축APT」 칸이 양도가액 전액이다 (단순 차감)";
      transferItem.legalBasis = "소득세법 시행령 §162 ① 4호";
    } else {
      transferItem.formula = isRightSubject
        ? "합계 = 실지 양도가액. 분할 표시는 §166① — 인가전(권리가액 의제)·인가후·청산금(양도가액 − 평가액)이며 단계별 의제라 합계와 다르다"
        : "합계 = 실지 양도가액. 분할 표시는 §166 — 인가전(권리가액 의제)·인가후(분양가 안분)·청산금(분양가 안분)이며 단계별 의제라 합계와 다르다";
      transferItem.legalBasis = isRightSubject ? "소득세법 시행령 §166①·④" : "소득세법 시행령 §166①·②·④";
    }
    transferItem.perAsset = buildRedevPerAssetForTransfer(redev, totalTransferPrice, subject, settlementDirection);
  }

  // 취득가액
  const acqItem = items.get("acquisitionPrice");
  if (acqItem) {
    // 합계: 분할별 apportionedAcquisition 합
    // 합계는 **역산**이다 — 파트 합(단계별 의제)이 아니라 자기일관식에서 얻는다.
    // 신고서 양식과 같은 leaf·같은 인자(`redevFilingTotals`)를 쓴다.
    acqItem.value = redevFilingTotals(redev, totalTransferPrice).acquisition;
    if (isReceiveOnly) {
      const provisoApplied = redev.receiveOnlyProvisoComparison?.chosen === "direct";
      acqItem.formula = provisoApplied
        ? `취득가액 = 0 — 환산취득가액을 차감하지 않음 (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO})`
        : `취득가액 = 종전 취득가액을 평가액 대비 청산금 수령액 비율로 안분 (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE})`;
      acqItem.legalBasis = provisoApplied ? REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO : REDEVELOPMENT.EVALUATION;
    } else if (isRightReceive) {
      acqItem.formula = "합계 취득가액 = 양도가액 − 필요경비 − 양도차익 (§166①2호 단계별 의제 구조상 파트 합과 다름). 분할 표시는 인가전(나목 — 종전 취득가액 또는 환산취득가를 평가액 대비 (평가액 − 지급받은 청산금) 비율로 안분)·인가후 분(가목 — 평가액 − 지급받은 청산금)";
      acqItem.legalBasis = "소득세법 시행령 §166①2호 가목·나목 · §166③";
    } else if (redev.successorMemberApplied === true) {
      acqItem.formula = redev.successorMemberDetail?.burdenedGiftExpense?.method
        ? "합계 취득가액 = 부담부증여 채무비율로 안분한 승계 취득가액(§159①1호). 승계조합원은 §166 안분을 하지 않는다"
        : "합계 취득가액 = 승계 취득가액. 승계조합원은 §166 안분을 하지 않아 「승계조합원 신축APT」 칸의 취득가액을 양도가액에서 단순 차감한다";
      acqItem.legalBasis = "소득세법 시행령 §162 ① 4호";
    } else {
      acqItem.formula = isRightSubject
        ? "합계 취득가액 = 양도가액 − 필요경비 − 양도차익 (§166 단계별 의제 구조상 파트 합과 다름). 분할 표시는 인가전(§166③ 환산 또는 실가)·인가후·청산금(납부한 청산금)"
        : "합계 취득가액 = 양도가액 − 필요경비 − 양도차익 (§166 단계별 의제 구조상 파트 합과 다름). 분할 표시는 인가전(§166③ 환산 또는 실가)·인가후(권리가액 의제)·청산금(청산금 의제)";
      acqItem.legalBasis = isRightSubject ? "소득세법 시행령 §166①③ · §163" : "소득세법 시행령 §166③ · §163";
    }
    acqItem.note = undefined;
    acqItem.perAsset = buildRedevPerAssetForAcquisition(redev, subject, settlementDirection, carryoverDonor, valuedBasis);
  }

  // 필요경비 — 개산공제(§163⑥, 인가전만)
  const expItem = items.get("expenses");
  if (expItem) {
    expItem.value = redevBranchTotals(redev).expenses;
    if (isReceiveOnly) {
      expItem.formula = `필요경비 = 종전 부동산의 필요경비를 평가액 대비 청산금 수령액 비율로 안분 (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE})`;
      expItem.legalBasis = redev.receiveOnlyProvisoComparison?.chosen === "direct" ? REDEVELOPMENT.REDEV_RECEIVE_ONLY_CONVERSION_PROVISO : "소득세법 §97 ①";
    } else if (isRightReceive) {
      expItem.formula = "분할별 필요경비 합 — 인가전 개산공제(§163⑥) 또는 필요경비(나목 비율 안분) + 인가후 필요경비";
      expItem.legalBasis = "소득세법 시행령 §163⑥";
    } else if (redev.successorMemberApplied === true) {
      // 「승계조합원 신축APT」 칸 산식(개산공제·§97②2호 단서 포함)이 곧 합계 산식이다.
      expItem.formula = redev.successorMemberDetail?.burdenedGiftExpense?.method
        ? "합계 필요경비 = 개산공제 또는 §97②2호 단서의 자본적지출·양도비 (부담부증여 §159 안분 · 승계조합원은 §166 안분을 하지 않음)"
        : "합계 필요경비 = 「승계조합원 신축APT」 칸의 필요경비 (승계조합원은 §166 안분을 하지 않음)";
      expItem.legalBasis = "소득세법 §97 ①";
    } else {
      // 개산공제는 환산(또는 부담부증여 기준시가) 때만 — 분할 행(`buildRedevExpenseFormula`)과 같은 술어로 가른다.
      const lumpApplied = (redev.estimatedLumpDeduction ?? 0) > 0;
      expItem.formula = lumpApplied
        ? "분할별 필요경비 합 — 인가전 개산공제(§163⑥) + 인가후·청산금 분 필요경비"
        : conversionProvisoFormulas(redev)
          ? "분할별 필요경비 합 — 인가전 자본적지출·양도비 등(§97②2호 단서 — 환산취득가액 대신) + 인가후·청산금 분 필요경비"
          : "분할별 필요경비 합 — 인가전 필요경비(실지거래가액 — 개산공제 미적용) + 인가후·청산금 분 필요경비";
      expItem.legalBasis = lumpApplied ? "소득세법 시행령 §163⑥" : "소득세법 §97 ①";
    }
    expItem.perAsset = buildRedevPerAssetForExpense(redev, subject, settlementDirection);
  }

  // 전체 양도차익 — 합계는 기존 result.transferGain 유지
  const gainItem = items.get("transferGain");
  if (gainItem) {
    if (isReceiveOnly) {
      gainItem.formula = `양도차익 = 청산금 수령액 − 안분 취득가액 − 안분 필요경비 (${REDEVELOPMENT.REDEV_RECEIVE_ONLY_GAIN_GUIDELINE})`;
      gainItem.legalBasis = "소득세법 §88 1호";
    } else if (isRightReceive) {
      gainItem.formula = "입주권 §166①2호 분할별 양도차익 합 = 인가전(나목 축소) + 인가후 분(가목)";
      gainItem.legalBasis = "소득세법 시행령 §166①2호 가목·나목";
    } else if (redev.successorMemberApplied === true) {
      gainItem.formula = "양도차익 = 양도가액 − 취득가액 − 필요경비 (승계조합원은 §166 안분을 하지 않는 단순 차감)";
      gainItem.legalBasis = "소득세법 시행령 §162 ① 4호";
    } else {
      gainItem.formula = isRightSubject
        ? "입주권 §166①1호 분할별 양도차익 합 = 인가전 + 인가후·청산금"
        : "재개발 §166 분할별 양도차익 합 = 인가전 + 인가후 기존건물분 + 청산금 분";
      gainItem.legalBasis = isRightSubject ? "소득세법 시행령 §166①1호" : "소득세법 시행령 §166①·②";
    }
    gainItem.perAsset = buildRedevPerAssetForGrossGain(redev, subject, settlementDirection);
  }

  // 과세대상 양도차익 — 합계 result.taxableGain 유지 (1세대1주택 12억 안분 등은 합계 단계에서 처리)
  const taxableItem = items.get("taxableGain");
  if (taxableItem) {
    taxableItem.perAsset = buildRedevPerAssetForGain(redev, subject, settlementDirection);
  }

  // 장기보유특별공제 — 분할별 lthdRate 상이
  const ltItem = items.get("ltDeduction");
  if (ltItem) {
    if (isReceiveOnly) {
      ltItem.formula = "청산금 수령분 — 취득일부터 청산금분 양도일까지의 보유기간으로 장기보유특별공제 적용 (재산-439)";
      ltItem.legalBasis = "소득세법 §95 ④";
    } else if (isRightReceive) {
      ltItem.formula = "§95② 본문 괄호 + §166⑤1호 — 인가전(나목) 분만 장기보유특별공제 적용. 인가후 분(가목) 장기보유특별공제 0 (§94①2호)";
      ltItem.legalBasis = "소득세법 §95② 본문 괄호 · §94①2호 · 시행령 §166⑤1호 · §166①2호 가목";
    } else if (redev.successorMemberApplied === true) {
      ltItem.formula = "승계조합원 신축주택 — 준공일(사용승인서 교부일)부터 양도일까지의 보유기간으로 장기보유특별공제 적용";
      ltItem.legalBasis = "소득세법 §95② · 시행령 §162①4호";
    } else {
      ltItem.formula = isRightSubject
        ? "§95② 본문 괄호 + §166⑤1호 — 인가전 분만 장기보유특별공제 적용 (취득일~인가일 기산). 인가후·청산금 분 장기보유특별공제 0"
        : "재개발 §166⑤ 분할별 보유기간·율 — 인가전·인가후 기존건물분(취득일 기산) + 청산금분(인가일 기산)";
      ltItem.legalBasis = isRightSubject
        ? "소득세법 §95② 본문 괄호 · §94①2호 · 시행령 §166⑤1호"
        : "소득세법 §95② · 시행령 §166⑤";
    }
    ltItem.perAsset = buildRedevPerAssetForLthd(redev, subject, settlementDirection, transferDate);
  }

  // 보유분/거주분 — 분기별 엔진 분해의 합. 신고서 표(`FilingFormTableRedevRows.ts`)와 같은 값이다.
  //   종전에는 「보유/거주 분리 미적용」으로 두어 범용 항목이 합계를 전액 보유분(표1)으로 적었고, 같은 화면 신고서 표(분기별 분해)와 어긋났다.
  const branchSum = (part: "holding" | "residence") =>
    redevLthdPart(redev.preApproval, part) + redevLthdPart(redev.postApprovalExistingHouse, part) + redevLthdPart(redev.settlement, part);
  const holdingTotal = branchSum("holding");
  const residenceTotal = branchSum("residence");
  const isSuccessor = redev.successorMemberApplied === true;
  const splitNote = isSuccessor ? undefined : "재개발은 분기별로 표1·표2를 따로 적용한다 — 분기별 보유기간분·거주기간분의 합";
  const partLegal = isSuccessor ? "소득세법 §95② · 시행령 §162①4호" : "소득세법 §95② · 시행령 §166⑤";
  const partPrefix = isSuccessor ? "" : "분기별 ";
  const partSuffix = isSuccessor ? "" : " 합";
  const ltHoldItem = items.get("ltHoldingPart");
  if (ltHoldItem) {
    ltHoldItem.value = holdingTotal;
    ltHoldItem.formula = `${partPrefix}보유기간분${partSuffix} ${fmt(holdingTotal)}`;
    ltHoldItem.legalBasis = partLegal;
    ltHoldItem.note = splitNote;
    ltHoldItem.perAsset = buildRedevPerAssetForLthdPart(redev, "holding", subject, settlementDirection);
  }
  // 표2 대상인데 거주분이 0원 — 양도차익이 전부 임대분이라 특례 공제율만 적용했다.
  const onlySpecial = [redev.preApproval, redev.postApprovalExistingHouse, redev.settlement].some((b) => b.rental973Lthd?.baseTable2);
  const noResidence = onlySpecial
    ? `0 (${TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3} 특례 공제율은 거주기간별 공제율이 아니다)`
    : isSuccessor ? "0 (거주기간 공제 없음 — 표1)" : "0 (거주기간 공제가 있는 분기 없음 — 표1)";
  const ltResItem = items.get("ltResidencePart");
  if (ltResItem) {
    ltResItem.value = residenceTotal;
    ltResItem.formula = residenceTotal > 0 ? `${partPrefix}거주기간분${partSuffix} ${fmt(residenceTotal)}` : noResidence;
    ltResItem.legalBasis = partLegal;
    ltResItem.note = splitNote;
    ltResItem.perAsset = buildRedevPerAssetForLthdPart(redev, "residence", subject, settlementDirection);
  }

  // 양도소득금액 — 합계 기존 유지
  const incomeItem = items.get("incomeAmount");
  if (incomeItem) {
    incomeItem.formula = isReceiveOnly
      ? "청산금 수령분 양도차익 − 장기보유특별공제"
      : isSuccessor
        ? "양도차익 − 장기보유특별공제"
        : "재개발 §166 분할별 (양도차익 − 장기보유특별공제) 합";
    incomeItem.legalBasis = "소득세법 §95①";
    incomeItem.perAsset = buildRedevPerAssetForIncome(redev, subject, settlementDirection);
  }

  applyLthdExclusionOverride(items, lthdExclusionReason, transferDate);
}

/**
 * §95② 배제 시 장특공제 행을 **사유로 덮는다** — 분할별 산식은 이때 의미가 없다.
 *
 * 일반 경로(`buildLthdFallbackFormulas`)와 **같은 라벨 소스**(`LTHD_EXCLUSION_LABEL`)를 쓴다.
 * 문구를 따로 쓰면 같은 배제가 화면 두 곳에서 다르게 읽힌다.
 */
function applyLthdExclusionOverride(
  items: Map<string, StatementItem>,
  reason: LthdExclusionReason | undefined,
  transferDate: string | undefined,
): void {
  if (!reason) return;
  const ltItem = items.get("ltDeduction");
  if (!ltItem) return;

  const label = lthdExclusionLabel(reason, transferDate);
  ltItem.formula = `0 — ${label}`;
  const clause4 = lthdExclusionBasis(reason, transferDate);
  // 승계 입주권은 §104⑦ 자산이 아니라 §95②·③의 대상이 아니다
  ltItem.legalBasis = clause4 ? (reason === "successor_right_to_move_in" ? clause4 : `${clause4}·§104⑦`) : "소득세법 §95② 본문 괄호 · §104⑦";
  // 분할별 값도 전부 0이므로 「분할별 산식」을 남기면 0%가 보유기간 탓으로 읽힌다.
  ltItem.perAsset = undefined;
  // 보유기간분·거주기간분도 같은 사유다 — 분기별 「전액 (거주기간분 없음)」 행을 남기지 않는다.
  for (const key of ["ltHoldingPart", "ltResidencePart"] as const) {
    const it = items.get(key);
    if (!it) continue;
    it.formula = `0 — ${label}`;
    it.perAsset = undefined;
  }
}

/**
 * 재개발 분기 라벨의 주체·청산금 방향 — 폼 자산에서 도출(단건 덮어쓰기와 합산 명세서 재개발 자산 행이 같은 규칙을 쓴다).
 * 주체: `right_to_move_in` 자산 또는 `redevSubject = "right"` → 입주권. 방향: 입력이 「납부」·「수령」일 때만.
 */
export function redevLabelContext(
  asset: Pick<AssetForm, "assetKind" | "redevSubject" | "redevSettlementDirection"> | undefined,
): { subject: "apt" | "right"; settlementDirection: "pay" | "receive" | undefined } {
  const dir = asset?.redevSettlementDirection;
  return {
    subject: asset?.assetKind === "right_to_move_in" || asset?.redevSubject === "right" ? "right" : "apt",
    settlementDirection: dir === "pay" || dir === "receive" ? dir : undefined,
  };
}
