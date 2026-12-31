"use client";

/**
 * 겸용주택 결과 — **합산 세액 + 감면 산출근거 카드** (800줄 분리, 2026-09-30)
 *
 * `MixedUseCalculationSections.tsx`가 762줄로 위험구간(≥750)이라 분리했다. 이음매는 본문의 마지막
 * 두 블록이다 — 쓰는 상위 심볼이 `breakdown`·`formData`·접기 상태뿐이라 props 4개로 끊긴다.
 * (주택부분 블록이 더 크지만 취득 경로 파생 플래그 5개를 함께 요구해 파생이 두 곳으로 갈린다.)
 *
 * ⚠️ 접기 상태는 **부모 소유**다(인쇄 전체펼침 토글이 함께 쓴다) — 값과 핸들러만 받는다.
 */

import { LOCAL_TAX_DIRECT_LABEL } from "@/components/calc/results/transfer/local-income-tax-display";
import { formatDelayedPaymentFormula } from "@/lib/tax-engine/transfer-tax-penalty";
import type { MixedUseGainBreakdown } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { ReductionDetailCards } from "@/components/calc/results/transfer/ReductionDetailCards";
import { incomeDeductionReducible } from "@/components/calc/results/transfer/reduction-eligible-income";
import { FalseContractPriceNotice } from "@/components/calc/results/shared/FalseContractPriceNotice";
import { LocalIncomePenaltyNotice } from "@/components/calc/results/shared/LocalIncomePenaltyNotice";
import { localIncomePenaltyFormula } from "@/components/calc/results/transfer/local-income-penalty-display";
import {
  fmt,
  fmtPlain,
  fmtPct,
  ResultSection,
  Row,
  DivRow,
} from "@/components/calc/results/mixed-use/MixedUseResultCardParts";
import { adoptedCalculatedTax, deriveBasicRateBracket } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

interface Props {
  breakdown: MixedUseGainBreakdown;
  formData?: TransferFormData;
  open: boolean;
  onToggle: () => void;
}

const PART_LABEL = {
  housing: "주택부분",
  housing_land: "주택 토지", // SR1225-23 — 토지를 나중에 취득해 세율이 갈린 경우
  housing_building: "주택 건물",
  housing_usage_change: "주택(상가에서 바꾼 부분)", // SR1225-136 — 바꾼 부분에만 다주택 중과가 걸린 경우(결정 14)
  housing_usage_change_land: "주택 토지(상가에서 바꾼 부분)", // 위 + 토지를 나중에 취득해 세율이 갈린 경우(SR1225-23)
  housing_usage_change_building: "주택 건물(상가에서 바꾼 부분)",
  commercial_land: "상가 부수토지",
  commercial_building: "상가 건물",
  non_business_land: "비사업용토지(배율·기준면적 초과)",
} as const;

/** 겸용이 주택부분 양도소득금액에서 차감하는 조특법 조문(NH-33 · US-13) — 엔진 `MIXED_INCOME_DEDUCTION_COMPUTED_IDS`와 같은 집합. */
const INCOME_DEDUCTION_LABEL: Record<string, string> = {
  new_99_3: "조세특례제한법 §99의3 신축주택 과세특례",
  new_99: "조세특례제한법 §99 신축주택 감면",
  unsold_98_3: "조세특례제한법 §98의3 미분양주택 과세특례",
  unsold_98_5: "조세특례제한법 §98의5 수도권 밖 미분양주택 과세특례",
  unsold_98_6: "조세특례제한법 §98의6 준공후미분양주택 과세특례",
  unsold_98_7: "조세특례제한법 §98의7 미분양주택 과세특례",
  unsold_98_8: "조세특례제한법 §98의8 준공후미분양주택 과세특례",
};

/** §104⑤2호 자산별 산출세액 한 항 — 엔진 echo 그대로(R-c02-04). */
function clause2TermText(x: NonNullable<MixedUseGainBreakdown["total"]["clause2Terms"]>[number]): string {
  const head = `${x.kinds.map((k) => PART_LABEL[k]).join("·")} 과세표준 ${fmtPlain(x.taxBase)}`;
  const pct = (r: number) => `${Math.round(r * 100)}%`;
  const cite = x.shortTermClause === "104-1-3" ? TRANSFER.TAX_RATE_SHORT_UNDER_1Y : TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y;
  const st = x.shortTermRate !== undefined ? `단기세율 ${pct(x.shortTermRate)}` : "";
  const surcharged = x.addon !== undefined ? `누진세율 + ${pct(x.addon)}p` : "누진세율";
  // 보유 2년 미만이면 단기세율과 비교한 큰 쪽이 채택된다(§104① 후단·§104⑦ 후단) — 진 쪽을 [ ]에 적는다.
  if (x.applied === "short_term") return `${head} × ${st}[${cite} — ${surcharged}보다 큼]`;
  const lost = st ? `[${st}(${cite})보다 큼]` : "";
  return x.applied === "surcharge" ? `${head} × (${surcharged})${lost}` : `${head} × 누진세율${lost}`;
}

export function MixedUseTotalTaxSection({ breakdown, formData, open, onToggle }: Props) {
  const { housingPart: h, commercialPart: c, nonBusinessLandPart: nb, total: t } = breakdown;
  // 주택분 양도소득금액 차감(§99·§99의3 NH-33 · §98의3~§98의8 US-13) — 엔진이 실제로 뺀 값(통산 안분 후). 0이면 차감 행을 두지 않는다.
  const di = t.incomeDeduction && t.incomeDeduction.reducibleIncome > 0 ? t.incomeDeduction : undefined;
  const diLabel = di ? INCOME_DEDUCTION_LABEL[di.appliedId] ?? "조세특례제한법 주택 특례" : "";
  // 미등기(§104①10호 70% 단일세율)면 엔진 `transferTax`는 과세표준 × 70% 하나다 — 비사업용 가산은 세액에 들어가지 않는다(R-c02-01).
  const unregistered = t.rateBasis === "unregistered";
  const surchargeShown = t.nonBusinessSurcharge > 0 && !unregistered;

  return (
    <>
      {/* 합산 세액 */}
      <ResultSection
        title="합산 세액"
        basis="소득세법 §92~§107"
        open={open}
        onToggle={onToggle}
      >
        {/* 파트 양도차손 통산(소득세법 시행령 §167의2①) — 파트 소득금액은 통산 전 값이라, 합산 양도소득금액이 그 단순 합과 다른 이유를 밝힌다. */}
        {(t.partLossOffset ?? []).map((r, i) => (
          <Row
            key={`loss-offset-${i}`}
            label={`양도차손 통산 — ${PART_LABEL[r.from]} → ${PART_LABEL[r.to]}`}
            value={`△ ${fmt(r.amount)}`}
            formula={`${PART_LABEL[r.from]} 양도차손을 ${PART_LABEL[r.to]} 양도소득금액에서 공제 (소득세법 시행령 §167의2① ${
              r.scope === "same_group" ? "1호 — 같은 세율" : "2호 — 다른 세율, 세율별 소득금액 비율로 안분"
            })`}
          />
        ))}
        {di && (
          <Row
            label={di.excessLandReducible ? "양도소득금액 차감 (주택부분·배율 초과 부수토지)" : "양도소득금액 차감 (주택부분)"}
            value={`△ ${fmt(di.reducibleIncome)}`}
            formula={
              di.excessLandReducible
                ? `${diLabel} — 주택부분 ${fmtPlain(di.reducibleIncome - di.excessLandReducible)} + 배율 초과 주택 부수토지 ${fmtPlain(di.excessLandReducible)} (상가부분은 차감하지 않음)`
                : `${diLabel} — 주택부분 양도소득금액에서 감면 양도소득금액을 차감 (상가부분·비사업용토지 부분은 차감하지 않음)`
            }
          />
        )}
        <Row
          label="합산 양도소득금액"
          value={fmt(t.aggregateIncome)}
          formula={`주택부분 ${fmtPlain(h.incomeAmount)} + 상가부분 ${fmtPlain(c.incomeAmount)}${
            nb ? ` + 비사업용토지 ${fmtPlain(nb.incomeAmount)}` : ""
          }${di ? ` - 양도소득금액 차감 ${fmtPlain(di.reducibleIncome)}` : ""}${t.partLossOffset ? " — 부분별 양도차손을 위와 같이 통산한 뒤의 합계(통산하지 못한 차손은 소멸)" : ""}`}
        />
        <Row
          label={unregistered ? "기본공제 (배제)" : "기본공제"}
          value={`△ ${fmt(t.basicDeduction)}`}
          formula={unregistered ? `미등기 양도자산 — 양도소득 기본공제 배제 (${TRANSFER.BASIC_DEDUCTION_UNREGISTERED_EXCLUSION})` : t.longResidenceBasicDeduction ? `일반분 ${fmtPlain(t.basicDeduction - t.longResidenceBasicDeduction)} + 장기거주주택 ${fmtPlain(t.longResidenceBasicDeduction)}(주택부분 소득에서만) (소득세법 §103① 단서)` : t.basicDeductionPriorUsed ? `연 250만원 - 기사용 ${fmtPlain(t.basicDeductionPriorUsed)} (소득세법 §103)` : "연 250만원 (소득세법 §103)"}
        />
        <Row
          label="과세표준"
          value={fmt(t.taxBase)}
          formula={`합산 양도소득금액 ${fmtPlain(t.aggregateIncome)} - 기본공제 ${fmtPlain(t.basicDeduction)}`}
        />
        <DivRow />
        <Row
          label={unregistered ? "산출세액 (미등기 70%)" : t.rateBasis === "clause2" ? "산출세액 (자산별 합계)" : "산출세액 (기본세율)"}
          value={fmt(adoptedCalculatedTax(t))}
          formula={(() => {
            if (unregistered) {
              return `과세표준 ${fmtPlain(t.taxBase)} × 70% (${TRANSFER.UNREGISTERED_SURCHARGE} 미등기양도자산 단일세율 — 누진공제 없음)`;
            }
            // §104⑤2호가 채택되면 세액은 파트별 산출세액의 합이라 `taxByBasicRate`(1호)와 다르다.
            // 1호 값을 그대로 인용하면 표시-계산 drift가 된다.
            // 배율 초과분(비사업용 토지)은 §104⑤ 본문 **후단**에 따라 **별개 자산**으로 보아
            // §104①8호(누진 + 10%p)를 자기 과세표준에만 적용한다. 총액에 별도로 얹지 않으므로
            // 위 「비사업용토지 +10%p 가산세」 행이 뜨지 않는다 — 산식에서마저 빠지면
            // 사용자는 중과가 누락된 것으로 오해한다.
            // NBL2611-V4-HS01 — 위기취득(가산 0)이면 «+10%p» 문구를 붙이지 않는다(실제 적용값 그대로).
            const nbAddPct = nb ? Math.round(nb.additionalRate * 100) : 0;
            const nbTerm = nb && t.nonBusinessSurcharge === 0
              ? nbAddPct > 0
                ? ` + 비사업용토지분 과세표준 × (누진세율 + ${nbAddPct}%p, 소득세법 §104①8호)`
                : nb?.deemedBusiness
                  ? ` + 비사업용토지분 과세표준 × 누진세율 (비사업용 토지로 보지 않아 가산 없음 — ${nb.deemedBusiness.legalBasis})` // NBL2611-C5
                  : ` + 비사업용토지분 과세표준 × 누진세율 (위기취득 — 부칙 제9270호 §14①로 가산 없음)`
              : "";
            if (t.rateBasis === "clause2") {
              const addon = t.surchargeAddon;
              // R-c02-04 — 중과 파트가 있으면 엔진 echo(`clause2Terms`)로 항마다 실제 적용세율을 적는다(상가분 단기세율·1년 미만 주택 70% 포함).
              // echo가 없으면(구 저장 결과) 세율을 단정하지 않는 일반 문구로 둔다.
              if (addon !== undefined) {
                const terms = t.clause2Terms;
                const body = terms
                  ? terms.map(clause2TermText).join(" + ") // 배율 초과분도 echo의 한 항이다(nbTerm 중복 금지)
                  : `파트별 과세표준 × 각 적용세율 합계(주택분은 누진세율 + ${fmtPct(addon)}, 보유 2년 미만이면 단기세율과 비교한 큰 것)${nbTerm}`;
                return `${body} — 자산별 산출세액 합계가 합산 누진(${fmtPlain(t.taxByBasicRate)})보다 커서 채택 (소득세법 §104⑤ 2호·§104⑦${t.surchargeRelief ? "·⑧" : ""})`;
              }
              return `파트별 과세표준 × 각 적용세율 합계${nbTerm} — 합산 누진(${fmtPlain(t.taxByBasicRate)})보다 커서 채택 (소득세법 §104⑤ 2호)`;
            }
            if (t.taxBase <= 0) return "과세표준 × 누진세율 (6%~45% 8구간) — 소득세법 §104";
            // 엔진이 신규 필드를 채웠으면 그대로 사용, 아니면 taxBase로부터 도출 (캐시 fallback)
            const fallback = deriveBasicRateBracket(t.taxBase);
            const rate = t.appliedRate && t.appliedRate > 0 ? t.appliedRate : fallback.rate;
            const deduction = t.progressiveDeduction && t.progressiveDeduction > 0 ? t.progressiveDeduction : fallback.deduction;
            // 1호(합산 누진)가 채택된 경우 — 비사업용 가산·다주택 중과가 포함된 2호보다 1호가 컸다는 뜻이다(G-2).
            //  중과가 켜져 있으면(`t.surchargeAddon`) 비교는 항상 했으므로, 안 적으면 2주택·3주택이 같은 세액인 이유가 화면에 없다.
            const compared = [
              nbTerm && nbAddPct > 0 ? "비사업용토지분은 별개 자산으로 보아 §104①8호를 적용" : null,
              t.surchargeAddon !== undefined ? `주택분에 다주택 중과(§104⑦${t.surchargeRelief ? "·⑧" : ""}, 누진세율 + ${Math.round(t.surchargeAddon * 100)}%p)를 적용` : null,
            ].filter((x): x is string => x !== null);
            const nbNote = compared.length > 0
              ? ` · ${compared.join("하고 ")}한 자산별 합계(§104⑤ 2호)와 비교했으나, 합산 누진(1호)이 더 커서 1호가 채택되었습니다`
              : "";
            return `${fmtPlain(t.taxBase)} × ${fmtPct(rate)} - ${fmtPlain(deduction)} (소득세법 §104)${nbNote}`;
          })()}
        />
        {surchargeShown && (
          <Row
            label={`비사업용토지 +${Math.round((nb?.additionalRate ?? 0.1) * 100)}%p 가산세`}
            value={fmt(t.nonBusinessSurcharge)}
            formula={(() => {
              // 중과 base = 비사업용 양도소득금액 − 기본공제 귀속분(최고세율 부분에 전액 귀속).
              // 적용공제 = 합산 양도소득금액 − 과세표준 (§104①8호, 납세자 유리 원칙).
              const surchargeBase = nb
                ? Math.max(0, nb.incomeAmount - (t.aggregateIncome - t.taxBase))
                : 0;
              return `비사업용토지 과세표준 귀속분 ${fmtPlain(surchargeBase)} × ${Math.round((nb?.additionalRate ?? 0.1) * 100)}%`;
            })()}
          />
        )}
        <Row
          label="양도소득세"
          value={fmt(t.transferTax)}
          formula={`산출세액 ${fmtPlain(adoptedCalculatedTax(t))}${
            surchargeShown
              ? ` + 비사업용토지 가산세 ${fmtPlain(t.nonBusinessSurcharge)}`
              : ""
          }`}
        />
        {/**
         * 산출세액 이후 단계 — 감면세액·결정세액·가산세·농어촌특별세.
         *
         * 🔴 종전에는 이 네 행이 통째로 없었다. 엔진은
         *   `totalPayable = 결정세액 + 지방소득세 + 가산세 + 농특세`인데
         *   (`transfer-tax-mixed-use-totals.ts:249`) 표에는 산출세액·지방소득세·총 납부세액만
         *   있어 총액과 그 아래 산식이 감면·가산세·농특세만큼 어긋났다. 지방소득세 산식도
         *   「양도소득세 × 10%」라고 적혀 있었지만 실제 base는 **결정세액**이라
         *   감면이 붙으면 산식으로 검산이 되지 않았다(결과탭 코드리뷰 #001 · #087).
         */}
        {t.reductionAmount > 0 && (
          <>
            <Row
              label="감면세액"
              value={`△ ${fmt(t.reductionAmount)}`}
              formula="조세특례제한법상 세액감면 — 산출세액에서 차감 (중복배제 후 채택된 1건, 조특법 §127⑦)"
            />
            <Row
              label="결정세액"
              value={fmt(t.determinedTax)}
              formula={`산출세액 ${fmtPlain(t.transferTax)} - 감면세액 ${fmtPlain(t.reductionAmount)}`}
            />
          </>
        )}
        <Row
          label={t.localIncomeTaxDetail ? LOCAL_TAX_DIRECT_LABEL : "지방소득세 (10%)"}
          value={fmt(t.localTax)}
          formula={
            t.localIncomeTaxDetail
              ? `산출세액 ${fmtPlain(t.localIncomeTaxDetail.calculatedTax)} - 감면 ${fmtPlain(t.localIncomeTaxDetail.reductionAmount)} — 참고: 소득세의 10%로 보면 ${fmtPlain(t.localIncomeTaxDetail.tenPercentReference)} (신고 금액 아님)`
              : `결정세액 ${fmtPlain(t.determinedTax)} × 10% (지방세법 §103의3)`
          }
        />
        {t.penaltyTax > 0 && (
          <Row
            label="가산세"
            value={fmt(t.penaltyTax)}
            formula="신고불성실·납부지연 가산세 (국세기본법 §47의2~§47의4)"
          />
        )}
        {t.ruralSurtax > 0 && (
          <Row
            label="농어촌특별세"
            value={fmt(t.ruralSurtax)}
            formula={(() => {
              // 농특세 = 세액감면형(감면세액 × 20%) + 주택분 차감형((차감 전 − 차감 후 양도소득세) × 20%) — 엔진이 두 base를 합산한다(NH-33 · US-13).
              // 차감형 몫은 엔진 echo(`incomeDeduction.ruralSurtax`), 세액감면형 몫은 나머지다.
              const deductionPart = di?.ruralSurtax ?? 0;
              const creditPart = Math.max(0, t.ruralSurtax - deductionPart);
              const terms: string[] = [];
              if (di && deductionPart > 0) {
                terms.push(`(차감 전 양도소득세 ${fmtPlain(di.taxBeforeDeduction)} - 차감 후 양도소득세 ${fmtPlain(di.taxBeforeDeduction - di.taxReduction)}) × 20%`);
              }
              if (creditPart > 0 || terms.length === 0) terms.push(`감면세액 ${fmtPlain(t.reductionAmount)} × 20%`);
              return `${terms.join(" + ")} (농어촌특별세법 §5①1호)`;
            })()}
          />
        )}
        {t.ruralSurtaxDelayedPenalty && t.ruralSurtaxDelayedPenalty.penalty > 0 && (
          <Row
            label="농어촌특별세 납부지연가산세"
            value={fmt(t.ruralSurtaxDelayedPenalty.penalty)}
            formula={`${formatDelayedPaymentFormula(t.ruralSurtaxDelayedPenalty.delayed, "미납 농어촌특별세")} (국세기본법 §2 1호 타목 · §47의4①)`}
          />
        )}
        {t.localIncomePenalty && t.localIncomePenalty.total > 0 && (
          <>
            <Row
              label="지방소득세 가산세"
              value={fmt(t.localIncomePenalty.total)}
              formula={localIncomePenaltyFormula(t.localIncomePenalty)}
            />
            <LocalIncomePenaltyNotice className="py-1" details={[t.localIncomePenalty]} />
          </>
        )}
        <DivRow />
        <Row
          // 정정 모드에서는 AmendmentResultCard의 "참고 · 수정/경정 후 전체 세액"과 라벨을 맞춘다
          // (같은 금액에 다른 라벨이 한 화면에 뜨는 것을 방지).
          label={
            breakdown.amendmentDetail
              ? breakdown.amendmentDetail.correctionKind === "refund_claim"
                ? "경정 후 전체 세액"
                : "수정 후 전체 세액"
              : breakdown.burdenedGift
                // 증여세(수증자 부담)가 같은 화면에 함께 뜬다 — 이 합계는 양도세분뿐이다.
                ? "총 납부세액 (양도세분)"
                : "총 납부세액"
          }
          value={fmt(t.totalPayable)}
          highlight
          large
          formula={[
            `결정세액 ${fmtPlain(t.determinedTax)}`,
            `지방소득세 ${fmtPlain(t.localTax)}`,
            ...(t.penaltyTax > 0 ? [`가산세 ${fmtPlain(t.penaltyTax)}`] : []),
            ...(t.ruralSurtax > 0 ? [`농어촌특별세 ${fmtPlain(t.ruralSurtax)}`] : []),
            ...(t.ruralSurtaxDelayedPenalty && t.ruralSurtaxDelayedPenalty.penalty > 0
              ? [`농어촌특별세 납부지연가산세 ${fmtPlain(t.ruralSurtaxDelayedPenalty.penalty)}`]
              : []),
            ...(t.localIncomePenalty && t.localIncomePenalty.total > 0
              ? [`지방소득세 가산세 ${fmtPlain(t.localIncomePenalty.total)}`]
              : []),
          ].join(" + ") + (breakdown.burdenedGift ? " — 증여세는 수증자가 별도 신고·납부합니다 (아래 부담부증여 카드)" : "")}
        />
      </ResultSection>

      {/*
        감면 산출근거 카드 — 나머지 세 결과뷰(단건·일괄·다건)는 모두 갖는데 겸용만 없었다
        (결과탭 코드리뷰 #049). §77 요건 미충족으로 감면이 0이 된 경우에도 **사유를 알려주는
        카드가 없어** 「왜 안 붙었는지」가 화면에서 사라졌다. 엔진은 detail을 만들고도
        `computeMixedUsePostTax`에서 버리고 있었다 — 이제 echo로 받아 같은 공용 컴포넌트에 넘긴다.

        ⚠️ 겸용은 세액감면형과 주택분 양도소득금액 차감(§99·§99의3 NH-33 · §98의3~§98의8 US-13)을 계산한다. 나머지(§98·§98의2·§99의2·§98의4)는
           고지만 한다. `calculatedTax`는 세액감면 차감 전 산출세액 `t.transferTax`(주택분 차감 후 값)다.

        🔴 조특법 주택 수 제외(§99의4·§98의9·감면주택)는 §89①3호 판정 축이라 결과 **최상위**에 실린다
           (D4-02 echo) — 종전에는 넘기지 않아 카드·사유·§99의4⑥ 경고가 사라졌다. `houses`는 「보유 주택 N」용.
      */}
      <ReductionDetailCards
        result={{
          ...t.reductionDetails,
          new994Detail: breakdown.new994Detail,
          unsold989Detail: breakdown.unsold989Detail,
          houseCountExclusionDetails: breakdown.houseCountExclusionDetails,
          specialHouseExclusionDetail: breakdown.specialHouseExclusionDetail,
        }}
        houses={formData?.houses}
        calculatedTax={t.transferTax}
        taxBase={t.taxBase}
        longTermHoldingDeduction={
          h.longTermDeductionAmount +
          c.longTermDeductionAmount +
          (nb?.longTermDeductionAmount ?? 0)
        }
        appliedReductionType={t.reductionTypeApplied}
        appliedReductionAmount={t.reductionAmount}
      />
      {/*
        소득세법 §91② 범위 밖 고지 (결정 #48) — 주택부분이 비과세(12억 이하)·부분 비과세(12억 초과 안분)이거나 감면을 받은 결과.
        비과세 미적용(`non_one_house_full_taxation`)은 차감할 세액이 없으므로 뜨지 않는다. 공용 술어·문구.
        `PrintSection`(계산 내역) 안이다 — 선택 출력 밖 직계 자식을 늘리지 않는다(`result-view-print-coverage.anchor`).
      */}
      <FalseContractPriceNotice
        transferDate={formData?.transferDate}
        isExempt={h.isExempt}
        isPartialExempt={breakdown.calculationRoute?.highValueRule === "above_threshold_prorated"}
        reductionAmount={t.reductionAmount}
        incomeDeductionReducible={incomeDeductionReducible(t.reductionDetails ?? {})}
      />
    </>
  );
}
