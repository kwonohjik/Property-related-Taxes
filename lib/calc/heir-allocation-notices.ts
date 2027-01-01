/**
 * 상속인별 상속세부담액 집계 — §29·§30 안분·⑫c 초과분 재배부 고지 문구 (화면 ToneCard · PDF 공용 단일 소스).
 *
 * 이 배부 방식을 직접 정한 해석례·심판례는 찾지 못했다(확인 필요) — 문구가 그 사실을 그대로 밝힌다.
 */

import { INH, TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { EXEMPTION } from "@/lib/tax-engine/legal-codes";
import { netShareClause } from "@/lib/tax-engine/inheritance-allocation-net-share";
import { reportedFilingLawRef } from "@/lib/tax-engine/credits/inheritance-filing-credit";
import { fmt, type SummaryTableData } from "@/lib/calc/heir-allocation-summary";
import { specialCreditCitation } from "@/lib/tax-engine/special-treatment-citation";

export interface AllocationNotice {
  /** 화면 data-testid 접미 — `heir-summary-${key}` */
  key: string;
  text: string;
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
    if (data.otherCreditZeroShare > 0) {
      out.push({
        key: "other-credit-zero-share-note",
        text: `비율대로 나누고 남은 ${fmt(data.otherCreditZeroShare)}원은 과세표준상당액이 0원이라 비율이 없는 사람에게 남아 있던 ⑬(세대생략 할증)에서 뺐습니다 — 이 배부 방식을 정한 규정과 해석례는 찾지 못했습니다(확인 필요).`,
      });
    }
  }

  const donorOverflow = data.priorGiftOverflowTotal - data.unlistedSpecialCredit;
  if (donorOverflow > 0) {
    out.push({
      key: "prior-gift-overflow-note",
      text: `조특법 특례 증여세액(${specialCreditCitation(data.deathDate)}) 중 수증 상속인의 ⑪ + *4를 넘는 ${fmt(donorOverflow)}원은 다른 납세의무자에게 납부비율로 배부해 ⑬에서 뺐습니다 — 이 배부 방식은 확인 필요입니다.`,
    });
  }

  if (data.unlistedSpecialCredit > 0) {
    out.push({
      key: "unlisted-special-credit-note",
      text: `수증자를 고르지 않은 조특법 특례 증여의 증여세액(${specialCreditCitation(data.deathDate)}) ${fmt(data.unlistedSpecialCredit)}원은 표에 받은 사람의 열이 없어, 납세의무자에게 납부비율로 나눠 ⑬에서 뺐습니다(「특례 증여세 초과분 재배부」 행) — 이 배부 방식은 확인 필요입니다.`,
    });
  }

  if (data.overDistributedTotal > 0) {
    out.push({
      key: "over-distributed-adjustment-note",
      text: `상속인별 ⑪ 합계가 배부할 산출세액보다 커서, 상한 때문에 외국납부·단기재상속세액공제를 줄인 금액 안에서 ${fmt(data.overDistributedTotal)}원을 납부비율로 ⑬에서 빼 ⑮ 합계를 결정세액 쪽으로 맞췄습니다. 이 금액은 세액공제가 아니며, 이런 구성의 배부 방법을 정한 규정과 해석례는 찾지 못했습니다(확인 필요).`,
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

  if (data.filingCreditReportedPortion) {
    const { base, total } = data.filingCreditReportedPortion;
    out.push({
      key: "filing-credit-reported-note",
      text: `과소신고라 신고세액공제는 신고한 과세표준에 대한 세액에만 적용했습니다(${reportedFilingLawRef(data.deathDate)}). ⑭의 신고분 비율은 신고한 과세표준에 대한 세액 ${base.toLocaleString("ko-KR")}원 ÷ 결정된 세액 전체의 신고세액공제 기준 ${total.toLocaleString("ko-KR")}원이고, 모든 상속인에게 같은 비율을 썼습니다 — 신고분을 상속인별로 나누는 방법을 정한 규정·해석례는 찾지 못했습니다(확인 필요).`,
    });
  }

  if (data.debtsByReceivedTotal > 0) {
    out.push({
      key: "debts-by-received-note",
      text: `법정상속인이 없어 부담할 사람을 정하지 않은 채무·공과금·장례비 ${fmt(data.debtsByReceivedTotal)}원은 받은 재산의 비율로 나눴습니다. 공과금은 국세는 ${INH.NATIONAL_TAX_SUCCESSION_SHARE}, 지방세는 ${INH.LOCAL_TAX_SUCCESSION_SHARE}가 수유자를 포함해 받은 재산의 비율로 정하는데, 그 재산가액은 부채 등을 뺀 금액이라 이 배분과 다를 수 있습니다(확인 필요). 채무·장례비를 수유자끼리 나누는 방법을 정한 규정과 해석례는 찾지 못했습니다(확인 필요). 채무 협의분할 입력으로 항목별 부담을 지정하면 그대로 나눕니다.`,
    });
  }

  if (data.aggregateDebtTotal > 0 && data.debtsByReceivedTotal === 0) {
    out.push({
      key: "aggregate-debt-legal-share-note",
      text: `공과금·채무를 합산 입력한 ${fmt(data.aggregateDebtTotal)}원은 법정상속분(${INH.CIVIL_LEGAL_SHARE} · 대법원 97다8809)으로 상속인별로 나눴습니다. 합산 입력에 공과금이 섞여 있으면 그 몫은 국세는 ${INH.NATIONAL_TAX_SUCCESSION_SHARE}, 지방세는 ${INH.LOCAL_TAX_SUCCESSION_SHARE}의 비율(협의분할 상속분·수유자 등이 있으면 받은 재산 비율)과 다를 수 있습니다(확인 필요). 채무 협의분할 입력으로 공과금·채무를 항목별로 넣고 상속인별 부담을 지정하면 그대로 나눕니다.`,
    });
  }

  if (data.negativeNetShares.length > 0) {
    const who = data.negativeNetShares.map((x) => `${x.label} ${fmt(x.amount)}원`).join(" · ");
    const total =
      data.negativeNetShares.length > 1
        ? `, 합계 ${fmt(data.negativeNetShares.reduce((s, x) => s + x.amount, 0))}원`
        : "";
    const shared = data.negativeNetShareDistributed
      ? ` 넘는 금액은 나머지 사람${data.negativeNetShareToCorporate ? "(영리법인 유증 포함)" : ""}에게 받은 순재산의 비율로 나눠 ⑥ 간접배부를 계산했습니다.`
      : "";
    const clause = netShareClause(data.deathDate);
    const basis = clause
      ? ""
      : `${EXEMPTION.TAXPAYER_RATIO_PRE2001}은 각자가 받았거나 받을 재산의 비율에 따라 납부한다고만 정하고, `;
    out.push({
      key: "negative-net-share-note",
      text: `채무·공과금·장례비 등 분담이 받은 재산(사전증여 제외)보다 큰 사람의 몫(${clause ? `${clause} — ` : ""}상속인별 과세가액 상당액에서 가산한 증여재산을 뺀 금액)은 0원으로 봤습니다 — 넘는 금액: ${who}${total}.${shared} ④·*1·*2 상속인별 금액은 넘는 금액을 빼기 전이라 상속인별 합이 합계와 다릅니다. ${basis}받은 순재산이 음수일 때를 정한 규정과 직접 해석례를 찾지 못했습니다(확인 필요).`,
    });
  }

  if (data.negativeIndirectNumerator !== null) {
    const cause = `가산 증여재산의 과세표준이 상속세 과세표준보다 커서(${INH.TAXPAYER_SHARE_RATIO}1호 가목 ${fmt(data.negativeIndirectNumerator)}원)`;
    if (data.clampedTaxBaseShares.length > 0) {
      const who = data.clampedTaxBaseShares.map((x) => x.label).join(" · ");
      const over = data.clampedTaxBaseShares.reduce((s, x) => s + x.amount, 0);
      // 산출세액 배부 분모 ≤ 0(나눌 비율 없음)이면 0 처리만 했다
      const shared =
        data.unallocatableComputedTax === null && data.unratedTax?.cause !== "nonPayerGiftBase"
          ? `0원으로 보고, 넘는 금액 ${fmt(over)}원은 나머지 사람의 과세표준상당액 비율로 나눠 뺐습니다. 증여세액공제 한도의 비율은 100%를 넘지 않게 했습니다. 이 처리로 상속인별 증여세액공제 한도가 달라지므로 증여세액공제 합계가 음수를 그대로 둔 계산과 다를 수 있습니다.`
          : "0원으로 보았습니다.";
      out.push({
        key: "negative-indirect-redistributed-note",
        text: `${cause} 과세표준상당액이 음수가 되는 사람(${who})은 ${shared} 법문에 음수 처리 규정이 없고 직접 해석례를 찾지 못했습니다(확인 필요).`,
      });
    } else {
      const mixed = data.negativeIndirectMixedSpecial
        ? " 조특법 특례 증여가 있으면 일반 증여가 함께 있어도 문언대로 계산합니다."
        : "";
      const kept = data.negativeShareKeptLiteral
        ? " 음수를 0원으로 보고 나누면 결정세액이 커지므로 그 처리를 하지 않았습니다."
        : "";
      out.push({
        key: "negative-indirect-note",
        text: `${cause} 상속인별 배분이 비정상(음수 과세표준상당액·⑪ 등)일 수 있습니다 — 법문에 음수 처리 규정이 없어 문언대로 계산했습니다.${mixed}${kept} ${INH.TAXPAYER_SHARE_RATIO} 적용 방식은 확인 필요입니다.`,
      });
    }
  }

  if (data.zeroTaxBaseGiftTaxBase !== null) {
    out.push({
      key: "zero-tax-base-gift-note",
      text: `${INH.TAXPAYER_SHARE_RATIO}1호는 상속인별 과세표준 상당액에 가산한 증여재산의 과세표준을 더하도록 정하지만, 상속세 과세표준이 0원이면 1호 가목(과세표준 − 가산한 증여재산의 과세표준)이 음수이고 2호(비율의 분모)가 0 이하라 비율을 계산할 수 없습니다. 상속세가 0원이라 상속인별로 각자 납부할 세액은 비율과 관계없이 0원이므로, 법문과 달리 ⑥ 과세표준(㉠ 직접배부·㉡ 간접배부·㉢ 과세표준상당액 계)을 상속인별로 모두 0원으로 표시했습니다 — 가산한 증여재산의 과세표준 ${fmt(data.zeroTaxBaseGiftTaxBase)}원은 상속인별 과세표준상당액에 넣지 않았습니다.`,
    });
  }

  if (data.directSharesScaled && data.nonPositiveIndirectBase !== null) {
    out.push({
      key: "direct-shares-scaled-note",
      text: `채무 등이 상속재산가액 이상이라 ${INH.TAXPAYER_SHARE_RATIO}1호 나목이 ${fmt(data.nonPositiveIndirectBase)}원(0 이하)이고 가산한 증여재산의 과세표준이 상속세 과세표준보다 큽니다. 간접배부로 뺄 순재산이 없어, 상속인·수유자의 ⑥ 직접배부 과세표준을 과세표준상당액 합이 비율의 분모(2호)와 같아지도록 비율로 줄였습니다(㉡ 간접배부 음수). 이렇게 나누는 방법을 정한 규정·직접 해석례를 찾지 못했습니다(확인 필요). 결정세액은 그대로입니다.`,
    });
  } else if (data.nonPositiveIndirectBase !== null) {
    out.push({
      key: "nonpositive-indirect-base-note",
      text: `채무 등이 상속재산가액 이상이라 ${INH.TAXPAYER_SHARE_RATIO}1호 나목(상속세 과세가액에서 가산한 증여재산가액을 뺀 금액)이 ${fmt(data.nonPositiveIndirectBase)}원으로 0 이하입니다 — 나목으로 나누는 간접배부를 할 수 없어 상속인별 ⑥ 과세표준 합이 과세표준과 맞지 않을 수 있습니다. 상속인별 배분 확인 필요.`,
    });
  }

  if (data.unratedTax !== null) {
    const u = data.unratedTax;
    const why =
      u.cause === "nonPayerGiftBase"
        ? `상속세 과세표준에서 상속인·수유자가 아닌 자에게 증여한 재산의 과세표준을 빼면 0원 이하라(${INH.TAXPAYER_SHARE_RATIO}2호 — 상속인별 비율의 분모)`
        : `상속세 과세가액에서 가산한 증여재산가액을 뺀 금액이 0원 이하라(${INH.TAXPAYER_SHARE_RATIO}1호 나목 — 간접배부의 분모)`;
    const basis = u.byTaxableValue
      ? "받은 순재산이 모두 0원이어서 과세가액 상당액(사전증여 포함)의 비율"
      : "받은 순재산(사전증여 제외)의 비율";
    const who = u.shares.map((x) => `${x.label} ${fmt(x.amount)}원`).join(" · ");
    out.push({
      key: "unrated-tax-by-received-note",
      text: `${why} 남는 산출세액 ${fmt(u.total)}원${u.heldByCredits ? `(세액공제 ${fmt(u.heldByCredits)}원을 뺀 금액)` : ""}은 법령의 비율로 나눌 수 없습니다. 이 금액은 상속인·수유자에게 ${basis}로 ⑪에 배부했습니다: ${who}. 이때의 배부 방법을 정한 규정·직접 해석례를 찾지 못했습니다(확인 필요). 증여세액공제 한도(⑫b)는 이 배부 전의 ⑪로 계산했고, 결정세액은 달라지지 않습니다.`,
    });
  }

  if (data.negativeTaxBalance.creditTrimmed > 0 || data.negativeTaxBalance.restored > 0) {
    const parts = [
      data.negativeTaxBalance.creditTrimmed > 0
        ? `⑪ + *4를 넘는 증여세액공제 ⑫c에서 ${fmt(data.negativeTaxBalance.creditTrimmed)}원을 뺐습니다`
        : "",
      data.negativeTaxBalance.restored > 0
        ? `음수인 ⑬을 0원 쪽으로 ${fmt(data.negativeTaxBalance.restored)}원 올렸습니다`
        : "",
    ].filter(Boolean);
    out.push({
      key: "negative-tax-balanced-note",
      text: `상속인별 ⑬ 차가감세액 합계가 음수가 되어(결정세액은 0원 밑으로 내려가지 않습니다) 합계를 0원에 맞췄습니다 — ${parts.join(", ")}. 상속인별로 어떻게 나누는지 정한 규정·직접 해석례를 찾지 못했습니다(확인 필요).`,
    });
  }

  if (data.unallocatableComputedTax !== null) {
    out.push({
      key: "unallocatable-computed-tax-note",
      text: `상속세 과세표준에서 상속인·수유자가 아닌 자에게 증여한 재산의 과세표준을 빼면 0원 이하라(${INH.TAXPAYER_SHARE_RATIO}2호 — 상속인별 비율의 분모) 배부할 산출세액 ${fmt(data.unallocatableComputedTax)}원을 상속인별 ⑪로 나눌 수 없습니다. 결정세액은 그대로 계산했고, 상속인별로 각자 납부할 세액(${INH.TAXPAYER}①)은 확인 필요입니다.`,
    });
  }

  if (data.specialCreditNonRefundable > 0) {
    const basis = data.specialCreditBasis
      ? ` 다만 이 금액은 ${data.specialCreditBasis}와 비교한 차액입니다 — 이 비교 기준은 법문에 직접 정해져 있지 않아 확인 필요입니다.`
      : "";
    const inRows = data.specialCreditNonRefundableInRows;
    const place =
      inRows > 0
        ? `이 중 ${fmt(inRows)}원은 상속인별 표에 특례 증여세 공제로 들어 있어 ⑮ 합계가 결정세액과 다를 수 있습니다(확인 필요).`
        : "이 금액은 ⑬~⑮ 합계에 들어가지 않습니다.";
    out.push({
      key: "special-credit-non-refundable-note",
      text: `조특법 특례 증여세액(창업자금·가업승계) 중 ${fmt(data.specialCreditNonRefundable)}원은 공제할 상속세 산출세액이 남지 않아 공제하지 않았습니다${data.specialCreditKeepsSurcharge ? "(세대생략 할증에서는 빼지 않습니다)" : ""} — 특례 증여세액 공제 규정(${specialCreditCitation(data.deathDate, "후단")})은 「공제할 증여세액이 상속세 산출세액보다 많은 경우 그 차액에 상당하는 증여세액은 환급하지 아니한다」고 정합니다. ${place}${basis}`,
    });
  }

  if (data.unallocatedCreditTotal > 0) {
    out.push(
      data.hasOtherCreditEcho
        ? {
            key: "unallocated-remainder-note",
            text: `상속인별로 뺄 수 있는 세액에서 모두 빼고도 ${fmt(data.unallocatedCreditTotal)}원이 남아 배부하지 못했습니다 — 이 금액은 ⑬~⑮ 합계에 들어가지 않습니다(확인 필요).`,
          }
        : {
            key: "unallocated-credit-note",
            text: `${CREDIT_NAMES} ${fmt(data.unallocatedCreditTotal)}원은 상속인별로 나누지 않아 ⑬~⑮에 빠져 있습니다. 그래서 ⑭·⑮ 합계가 결정세액 ${fmt(finalTax)}원과 다릅니다. 이 공제를 상속인별로 나누는 기준은 확인 필요입니다.`,
          },
    );
  }
  return out;
}
