/**
 * 상속인별 상속세부담액 집계 — §29·§30 안분·⑫c 초과분 재배부 고지 문구 (화면 ToneCard · PDF 공용 단일 소스).
 *
 * 이 배부 방식을 직접 정한 해석례·심판례는 찾지 못했다(확인 필요) — 문구가 그 사실을 그대로 밝힌다.
 */

import { INH, TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { fmt, type SummaryTableData } from "@/lib/calc/heir-allocation-summary";

export interface AllocationNotice {
  /** 화면 data-testid 접미 — `heir-summary-${key}` */
  key: string;
  text: string;
}

/**
 * 조특법 특례 증여세 공제 조항 인용 — 상속개시일에 시행 중이던 항 번호.
 * §30의5: 2022.12.31.까지 ⑨ · 2023.1.1.부터 ⑩. §30의6 준용 항: 2019.12.31.까지 ③ · 2020.1.1.~2023.12.31. ④ · 2024.1.1.부터 ⑤.
 */
function specialCreditCitation(deathDate: string, part = ""): string {
  const startup = deathDate < "2023-01-01" ? TAX_CREDIT.STARTUP_FUND_TAX_CREDIT_PRE_2023 : TAX_CREDIT.STARTUP_FUND_TAX_CREDIT;
  const family =
    deathDate < "2020-01-01"
      ? TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES_PRE_2020
      : deathDate < "2024-01-01"
        ? TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES_2020_2023
        : TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES;
  return `${startup}${part ? ` ${part}` : ""}, 가업승계는 ${family} 준용`;
}

const CREDIT_NAMES =`외국납부세액공제(${TAX_CREDIT.INH_FOREIGN})·단기재상속세액공제(${TAX_CREDIT.SHORT_TERM_REINH})`;

/** 집계표 위 고지 목록. 옛 이력(안분 echo 없음)은 종전 「상속인별로 나누지 않음」 고지 하나만 낸다. */
export function buildAllocationNotices(data: SummaryTableData, finalTax: number): AllocationNotice[] {
  const out: AllocationNotice[] = [];

  if (data.otherCreditAllocatedTotal > 0) {
    out.push({
      key: "other-credit-note",
      text: `${CREDIT_NAMES}는 상속인별 납부비율(${INH.TAXPAYER_SHARE_RATIO})로 안분해 ⑬에서 뺐습니다 — 이 배부 방식을 직접 정한 해석례는 없습니다(확인 필요).`,
    });
    if (data.hasCorporate) {
      out.push({
        key: "other-credit-corporate-note",
        text: "영리법인·비납세 수유자 몫은 자연인 납세의무자가 과세표준상당액 비율로 나눠 흡수했습니다 — 흡수 방식은 확인 필요입니다.",
      });
    }
    if (data.otherCreditRedistributed > 0) {
      out.push({
        key: "other-credit-redistributed-note",
        text: `일부 상속인은 안분 몫이 ⑬을 넘거나 ⑬이 이미 0원 이하라 안분받지 못해, 그 몫 ${fmt(data.otherCreditRedistributed)}원을 나머지 납세의무자에게 같은 비율로 다시 안분했습니다.`,
      });
    }
  }

  if (data.priorGiftOverflowTotal > 0) {
    out.push({
      key: "prior-gift-overflow-note",
      text: `조특법 특례 증여세액(${specialCreditCitation(data.deathDate)}) 중 수증 상속인의 ⑪ + *4를 넘는 ${fmt(data.priorGiftOverflowTotal)}원은 다른 납세의무자에게 납부비율로 배부해 ⑬에서 뺐습니다 — 이 배부 방식은 확인 필요입니다.`,
    });
  }

  if (data.culturalDeferralTotal > 0) {
    const moved =
      data.culturalDeferralRedistributed > 0
        ? ` 받은 상속인의 ⑬을 넘거나 납세의무자가 아닌 자가 받은 ${fmt(data.culturalDeferralRedistributed)}원은 다른 납세의무자에게 납부비율로 다시 배부했습니다.`
        : "";
    const left =
      data.culturalDeferralUnallocated > 0
        ? ` 납세의무자 ⑬을 모두 써도 ${fmt(data.culturalDeferralUnallocated)}원은 배부하지 못했습니다.`
        : "";
    out.push({
      key: "cultural-deferral-note",
      text: `문화유산 등 징수유예(${INH.CULTURAL_HERITAGE_DEFERRAL})는 ${TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL}에 따라 신고세액공제 기준에서 뺍니다 — 상속인별로는 그 재산을 받은 상속인에게 귀속했습니다.${moved}${left} 징수유예를 상속인별로 나누는 방식을 정한 명문 규정·해석례를 찾지 못했습니다(확인 필요). ⑮는 징수유예를 빼기 전 금액이고, 실제 납부할 세액은 별지 제9호서식 ㊲에서 징수유예를 뺀 금액입니다.`,
    });
  }

  if (data.aggregateDebtTotal > 0) {
    out.push({
      key: "aggregate-debt-legal-share-note",
      text: `공과금·채무를 합산 입력한 ${fmt(data.aggregateDebtTotal)}원은 법정상속분(${INH.CIVIL_LEGAL_SHARE} · 대법원 97다8809)으로 상속인별로 나눴습니다. 합산 입력에 공과금이 섞여 있으면 그 몫은 국세는 ${INH.NATIONAL_TAX_SUCCESSION_SHARE}, 지방세는 ${INH.LOCAL_TAX_SUCCESSION_SHARE}의 비율(협의분할 상속분·수유자 등이 있으면 받은 재산 비율)과 다를 수 있습니다(확인 필요). 채무 협의분할 입력으로 공과금·채무를 항목별로 넣고 상속인별 부담을 지정하면 그대로 나눕니다.`,
    });
  }

  if (data.negativeIndirectNumerator !== null) {
    out.push({
      key: "negative-indirect-note",
      text: `가산 증여재산의 과세표준이 상속세 과세표준보다 커서(${INH.TAXPAYER_SHARE_RATIO}1호 가목 ${fmt(data.negativeIndirectNumerator)}원) 상속인별 배분이 비정상(음수 과세표준상당액·⑪ 등)일 수 있습니다 — 법문에 음수 처리 규정이 없어 문언대로 계산했습니다. ${INH.TAXPAYER_SHARE_RATIO} 적용 방식은 확인 필요입니다.`,
    });
  }

  if (data.zeroTaxBaseGiftTaxBase !== null) {
    out.push({
      key: "zero-tax-base-gift-note",
      text: `${INH.TAXPAYER_SHARE_RATIO}1호는 상속인별 과세표준 상당액에 가산한 증여재산의 과세표준을 더하도록 정하지만, 상속세 과세표준이 0원이면 1호 가목(과세표준 − 가산한 증여재산의 과세표준)이 음수이고 2호(비율의 분모)가 0 이하라 비율을 계산할 수 없습니다. 상속세가 0원이라 상속인별로 각자 납부할 세액은 비율과 관계없이 0원이므로, 법문과 달리 ⑥ 과세표준(㉠ 직접배부·㉡ 간접배부·㉢ 과세표준상당액 계)을 상속인별로 모두 0원으로 표시했습니다 — 가산한 증여재산의 과세표준 ${fmt(data.zeroTaxBaseGiftTaxBase)}원은 상속인별 과세표준상당액에 넣지 않았습니다.`,
    });
  }

  if (data.nonPositiveIndirectBase !== null) {
    out.push({
      key: "nonpositive-indirect-base-note",
      text: `채무 등이 상속재산가액 이상이라 ${INH.TAXPAYER_SHARE_RATIO}1호 나목(상속세 과세가액에서 가산한 증여재산가액을 뺀 금액)이 ${fmt(data.nonPositiveIndirectBase)}원으로 0 이하입니다 — 나목으로 나누는 간접배부를 할 수 없어 상속인별 배분(⑥·⑪)이 결정세액과 맞지 않을 수 있습니다. 상속인별 배분 확인 필요.`,
    });
  }

  if (data.unallocatableComputedTax !== null) {
    out.push({
      key: "unallocatable-computed-tax-note",
      text: `상속세 과세표준에서 상속인·수유자가 아닌 자에게 증여한 재산의 과세표준을 빼면 0원 이하라(${INH.TAXPAYER_SHARE_RATIO}2호 — 상속인별 비율의 분모) 배부할 산출세액 ${fmt(data.unallocatableComputedTax)}원을 상속인별 ⑪로 나눌 수 없습니다. 결정세액은 그대로 계산했고, 상속인별로 각자 납부할 세액(${INH.TAXPAYER}①)은 확인 필요입니다.`,
    });
  }

  if (data.specialCreditNonRefundable > 0) {
    const basis = data.specialCreditBasisAdjusted
      ? " 다만 이 금액은 상속세 산출세액에 세대생략 할증을 더하고 일반 증여세액공제를 먼저 뺀 나머지와 비교한 차액입니다 — 이 비교 기준은 법문에 직접 정해져 있지 않아 확인 필요입니다."
      : "";
    out.push({
      key: "special-credit-non-refundable-note",
      text: `조특법 특례 증여세액(창업자금·가업승계) 중 ${fmt(data.specialCreditNonRefundable)}원은 공제할 상속세가 남지 않아 공제하지 않았습니다 — 특례 증여세액 공제 규정(${specialCreditCitation(data.deathDate, "후단")})은 「공제할 증여세액이 상속세 산출세액보다 많은 경우 그 차액에 상당하는 증여세액은 환급하지 아니한다」고 정합니다. 이 금액은 ⑬~⑮ 합계에 들어가지 않습니다.${basis}`,
    });
  }

  if (data.unallocatedCreditTotal > 0) {
    out.push(
      data.hasOtherCreditEcho
        ? {
            key: "unallocated-remainder-note",
            text: `납세의무자 ⑬을 모두 0원으로 만들고도 ${fmt(data.unallocatedCreditTotal)}원이 남아 배부하지 못했습니다 — 이 금액은 ⑬~⑮ 합계에 들어가지 않습니다(확인 필요).`,
          }
        : {
            key: "unallocated-credit-note",
            text: `${CREDIT_NAMES} ${fmt(data.unallocatedCreditTotal)}원은 상속인별로 나누지 않아 ⑬~⑮에 빠져 있습니다. 그래서 ⑭·⑮ 합계가 결정세액 ${fmt(finalTax)}원과 다릅니다. 이 공제를 상속인별로 나누는 기준은 확인 필요입니다.`,
          },
    );
  }
  return out;
}
