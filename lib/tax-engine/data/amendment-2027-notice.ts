/**
 * 2026.12.22. 공포 개정세법(소득세법 제22151호 · 조세특례제한법 제22152호) — **「개정 미반영」 고지 목록**과 계산 기준 표지
 *
 * 계산기는 아래 목록의 규정을 아직 개정 전 규정으로 계산한다(예외: `tag`가 있는 항목은 반영했고 사용자가 확인할 사실만 남았다). 그 사실을 양도일 칸·입력 카드·결과 「확인이 필요한 사항」·PDF가 **같은 문구**로 알린다.
 * 문구는 여기 한 곳에만 둔다. 이 파일은 세액을 바꾸지 않는다.
 *
 * ── 갱신 규칙 ──
 * - 어떤 규칙이 **모든 계산 경로에 반영된 뒤에만** 그 항목을 지운다(일부 경로만 끝난 상태에서 지우면 나머지 경로가 침묵한다).
 * - 세액을 바꾸는 PR마다 `CURRENT_LAW_REVISION_LEVEL`을 1 올린다 — 옛 결과(이력)를 「다시 계산 필요」로 가른다.
 * - 새 조문을 인용하면 `legal-codes/transfer-amendment-2027.ts`와 manifest(`additions-transfer-amendment-2027.ts`)에 함께 등록한다.
 *
 * 항목별 발동 조건·제거 PR은 계획서 `docs/00-pm/transfer-2027-amendment.plan.md` §6.1이 정본이다. 클라이언트도 직접 import한다(DB·서버 의존 없음).
 */

import { LOCAL_RELIEF_EXPIRED_FROM } from "../transfer-local-income-tax";
import type { LongResidenceOutcome, LongResidenceReason } from "../long-residence-basic-deduction";
import { TRANSFER_AMENDMENT_2027 as LAW } from "../legal-codes/transfer-amendment-2027";
import { TRANSFER } from "../legal-codes/transfer";
import { STOCK_EXIT_TAX } from "../legal-codes/stock";
import { NON_RESIDENT_HOUSE_EXCLUSION_TRANSFER_START, NON_RESIDENT_RESIDENT_BASIS_TEXT } from "./non-resident-exclusion-era";
import type { SurchargeReliefAnswer } from "./multi-house-surcharge-rate-history";

// ── 경계일 (공포본 부칙) ────────────────────────────────────────────

const Y2027 = Date.UTC(2027, 0, 1);
const Y2028 = Date.UTC(2028, 0, 1);
const Y2029 = Date.UTC(2029, 0, 1);
const Y2031 = Date.UTC(2031, 0, 1);
/** 국외주식의 국외전출은 2027.1.1. 이후 출국분부터라 「출국일부터 5년 후」 재입국은 2032.1.2.부터 가능하다 */
const FOREIGN_REENTRY_FROM = Date.UTC(2032, 0, 2);
/** 소득세법 부칙 §14② — 2026.5.10.~12.31. 양도분도 2027.1.1. 이후 예정·확정신고하면 완화 세율 */
const SURCHARGE_RETRO_START = Date.UTC(2026, 4, 10);

const LONG_RESIDENCE_PRICE_CAP = 3_000_000_000;
const LONG_RESIDENCE_MONTHS = 120;
const RELOCATION_RESIDENCE_MONTHS = 60;

// ── 고지 ────────────────────────────────────────────────────────────

export type Amendment2027NoticeId =
  | "non_resident"
  | "basic_deduction"
  | "basic_deduction_applied"
  | "surcharge_relief"
  | "surcharge_relief_applied"
  | "local_tax_reduction"
  | "capital_area_relocation"
  | "purchased_rental_apartment"
  // §97의3 · §97의4를 고른 자산의 문구는 id를 나눈다 — 합산은 id당 첫 문구만 남겨 자산 순서에 따라 안내가 빠진다
  | "purchased_rental_apartment_97_3"
  | "purchased_rental_apartment_97_4"
  | "rental_resident_only"
  | "business_succession"
  | "compensation_presale_right"
  | "compensation_presale_right_asset"
  | "long_residence_deduction"
  | "non_business_land"
  | "usage_conversion"
  | "treasury_stock"
  | "treasury_stock_foreign"
  | "treasury_stock_other_asset"
  | "exit_tax_reentry_foreign"
  | "exit_tax_reentry"
  // 개정 항목이 아니다 — 결과 화면과 PDF가 같은 문장을 싣도록 같은 통로를 쓴다(`farming-limit-remainder-notice.ts`).
  | "farming_limit_remainder";

/** 규칙은 반영했지만 사용자가 확인할 사실이 남은 항목의 머리표 */
const CHECK_TAG = "확인 필요";

export interface Amendment2027Notice {
  id: Amendment2027NoticeId;
  /** 결과 줄 머리표 — 없으면 「개정 미반영」 */
  tag?: string;
  /** 짧은 이름 — 양도일 칸 아래 한 줄 요약이 쓴다 */
  label: string;
  /** 완결된 문장 — 결과·PDF·입력 카드가 그대로 그린다 */
  text: string;
  legalBasis: string;
}

/** 양도 자산 종류 — 개정 규정이 갈리는 단위 */
export type Amendment2027AssetClass = "housing" | "move_in_right" | "presale_right" | "land" | "other";

/** 고지 판정에 쓰는 **사실**. 모르는 값은 비운다 — 비우면 그 조건은 «해당할 수 있음»으로 본다(수도권 여부) 또는 고지하지 않는다(거주기간). */
export interface Amendment2027Facts {
  transferDate: Date;
  assetClass: Amendment2027AssetClass;
  /** 전액 비과세 — 과세 규정의 개정은 세액에 닿지 않는다 */
  isFullyExempt: boolean;
  /** 세대 1주택(고가주택 초과분 과세 포함) */
  isOneHouse: boolean;
  /** 다주택 중과 **가산율**이 실제로 걸렸다(유예·배제·위기취득 세율 배제 아님) */
  isMultiHouseSurchargeApplied: boolean;
  /** §104⑧ 완화 여부(2026년 양도분은 신고 시기까지 합친 답) — 없으면 모름으로 본다 */
  surchargeRelief?: SurchargeReliefAnswer;
  /** 중과 주택이지만 보유 2년 미만 단기세율 세액이 더 커서 가산율이 적용되지 않았다(§104⑨) */
  isShortTermRateApplied?: boolean;
  isNonBusinessLand: boolean;
  /** 비사업용 토지이지만 가산율은 배제됐다(2009.3.16.~2012.12.31. 취득 — 법률 제9270호 부칙 §14①) — 공제 배제만 닿는다 */
  isNonBusinessLandRateExcluded?: boolean;
  isUnregistered: boolean;
  residenceMonths?: number;
  /** 주택 **전체** 양도가액(지분 양도도 100% 기준) */
  totalTransferPrice?: number;
  /** 수도권 소재 — 모르면 null/undefined */
  isCapitalArea?: boolean | null;
  /** 용도변경 방향 — 비주택 → 주택은 종전 §95⑤⑥(표1·표2 혼합)이 실제로 적용되는 경우만 */
  usageConversion?: "house_to_non_house" | "non_house_to_house";
  /** 고른 장기임대 특례 — 조특법 §97의3(공제율 70%·50%) 또는 §97의4(추가공제율) */
  longTermRentalRelief?: "97_3" | "97_4";
  /** 주택이 아닌 건물(함께 양도한 토지 파트 포함) · 겸용주택의 상가분 — 비우면 고지하지 않는다. 주택 부수토지 · 배율 초과 토지는 아니다 */
  isBusinessBuilding?: boolean;
  /** 양도일 조정대상지역 — 매입임대아파트 특례(감면을 고르지 않은 주택) */
  isRegulatedArea?: boolean;
  /** 세대가 주택 수에 들어가는 분양권을 가졌다 — 현물보상분양권(§97의12②) 고지 */
  holdsPresaleRight?: boolean;
  /** 보유기간별 공제가 개정 전후 모두 없는 자산(보유 3년 미만·중과 공제 배제·승계 입주권) 또는 토지 출자 입주권 — 주택 공제 개편이 닿지 않는다 */
  isOutsideLongResidenceDeduction?: boolean;
  /** 양도일 현재 비거주자라고 답했다 — 엔진 결과만 싣는다(화면은 질문 카드가 같은 문장을 안내한다) */
  nonResident?: boolean;
  /** 장기거주 1세대1주택 기본공제 판정(§103① 단서) — 엔진 결과만 싣는다 */
  longResidence?: LongResidenceOutcome;
  /** 양도차손 — 공제·기본공제·감면이 닿지 않는다 */
  hasNoGain?: boolean;
  /** 세액감면이 적용됐다(차감형 제외) */
  hasTaxCreditReduction?: boolean;
}

/** `[start, end)` 안인가 — end가 없으면 이후 전부 */
function within(t: number, start: number, end?: number): boolean {
  return t >= start && (end === undefined || t < end);
}

const RELIEF_APPLIED_TAIL =
  " 장기보유특별공제는 완화 대상이어도 적용하지 않습니다. 개인지방소득세에도 같은 완화(지방세법 §103의3⑪)를 적용했고, 지방세법 시행령도 아직 공포되지 않았습니다. 신고서 세율구분 코드는 개정 서식이 나오기 전이라 비워 둡니다.";

const LONG_RESIDENCE_RULE =
  "보유기간 중 10년 이상 거주하고 양도가액이 30억원 이하인 1세대1주택은 2027.1.1. 이후 양도분부터 기본공제가 연 2,500만원입니다. ";

/** 초과분을 적용하지 않은 사유 — 완결되지 않은 구(「 · 」로 잇는다) */
const LONG_RESIDENCE_REASON_TEXT: Record<LongResidenceReason, string> = {
  settlement_part: "청산금 수령분은 종전 주택의 일부를 양도한 것이라 공제액을 나누는 방법이 정해지지 않았습니다(소득세법 §103④)",
  whole_price: "내 몫이나 주택분이 아니라 물건 전체 양도가액이 30억원을 넘습니다(판정 기준 가액을 정한 규정이 아직 없음)",
  burdened_gift: "부담부증여는 재산의 일부만 양도로 보아 공제액을 나누는 방법이 정해지지 않았습니다",
  related_buyer: "특수관계인에게 양도한 주택은 제외됩니다",
  related_buyer_unknown: "양수인이 특수관계인인지 확인하지 못했습니다",
  non_resident: "양도일 현재 비거주자는 제외됩니다(소득세법 §121②)",
  non_resident_unknown: "양도일 현재 거주자인지 확인하지 못했습니다",
  co_owner: "배우자 외의 사람이 지분이나 토지 · 건물 한쪽을 소유하거나 일부만 양도한 경우 공제액을 나누는 방법이 정해지지 않았습니다(소득세법 §103④)",
  co_owner_unknown: "나머지 지분이나 토지 · 건물 한쪽을 배우자가 소유하는지 확인하지 못했습니다",
  deemed_one_house: "일시적 2주택 등 특례로 1주택으로 보는 경우가 포함되는지 정해지지 않았습니다",
  residence_period: "본인이 거주한 기간만으로는 10년이 되지 않고, 상속·증여 전에 같은 세대로 거주한 기간을 더하는지 정해지지 않았습니다",
  house_exempt: "주택은 비과세이고 토지 일부나 청산금 수령분만 과세되어, 그 부분에 이 공제가 닿는지 정해지지 않았습니다",
  later_land: "더 뺄 주택 소득이 없고, 1세대1주택 비과세의 거주요건 또는 보유요건(소득세법 시행령 §154①)을 채우지 못한 부수토지의 소득에 이 공제가 닿는지 정해지지 않았습니다",
};

/** 초과분을 빼지 않은 토지가 있을 때 적용 고지 뒤에 붙인다 */
const EXCLUDED_LAND_SENTENCE =
  "1세대1주택 비과세의 거주요건 또는 보유요건(소득세법 시행령 §154①)을 채우지 못한 부수토지의 양도소득금액에서는 빼지 않았습니다. 그 토지에 이 공제가 닿는지 정해지지 않아 확인이 필요합니다. ";

/** 같은 주택의 다른 지분에서는 빼지 않았을 때 적용 고지 뒤에 붙인다 */
const shortResidenceSharesSentence = (labels: readonly string[]): string => {
  const names = labels.filter(Boolean).join(", ");
  return (
    `상속·증여받은 지분${names && `(${names})`}은 본인이 거주한 기간만으로는 10년이 되지 않아 그 양도소득금액에서는 빼지 않았습니다. ` +
    "상속·증여 전에 같은 세대로 거주한 기간을 더하는지 정해지지 않아 확인이 필요합니다. "
  );
};

/**
 * 장기거주주택 기본공제 판정의 고지 — 단건 · 겸용은 `amendment2027Notices`가, 다건은 집계가 싣는다.
 * 다건은 자산마다 금액을 모른 채 부르므로 싣지 않고, 집계가 신고 전체 금액으로 싣는다. 뺀 금액이 없으면 고지하지 않는다.
 */
export function longResidenceNotices(v: LongResidenceOutcome, hasTaxCreditReduction: boolean): Amendment2027Notice[] {
  if (v.applied) return v.amount ? [longResidenceAppliedNotice(v, v.amount, hasTaxCreditReduction)] : [];
  return [
    {
      id: "basic_deduction",
      tag: CHECK_TAG,
      label: "장기거주 1세대1주택 기본공제 2,500만원",
      text:
        `${LONG_RESIDENCE_RULE}이 계산은 다음 이유로 연 250만원으로 계산했습니다: ${v.reasons.map((x) => LONG_RESIDENCE_REASON_TEXT[x]).join(" · ")}. ` +
        "세부 요건을 정하는 시행령은 아직 공포되지 않았습니다.",
      legalBasis: LAW.LONG_RESIDENCE_BASIC_DEDUCTION,
    },
  ];
}

/** 초과분을 뺀 결과의 고지 */
function longResidenceAppliedNotice(v: LongResidenceOutcome, amount: number, hasTaxCreditReduction: boolean): Amendment2027Notice {
  return {
    id: "basic_deduction_applied",
    tag: CHECK_TAG,
    label: "장기거주 1세대1주택 기본공제 적용",
    text:
      `${LONG_RESIDENCE_RULE}요건에 모두 해당한다고 답해 연 250만원을 넘는 ${amount.toLocaleString("ko-KR")}원을 그 주택의 양도소득금액에서 더 뺐습니다. ` +
      (v.excludedLand ? EXCLUDED_LAND_SENTENCE : "") +
      (v.shortResidenceShares ? shortResidenceSharesSentence(v.shortResidenceShares) : "") +
      "1세대1주택·특수관계인의 범위와 거주기간 계산 방법을 정하는 시행령은 아직 공포되지 않았으므로 신고 전에 확인하세요." +
      (hasTaxCreditReduction
        ? " 감면세액 산식(소득세법 §90①)의 기본공제에는 연 250만원을 넘는 금액을 넣지 않되 감면세액이 산출세액에 감면율을 곱한 금액을 넘지 않게 했습니다 — 이에 관한 해석례는 아직 없습니다."
        : ""),
    legalBasis: LAW.LONG_RESIDENCE_BASIC_DEDUCTION,
  };
}

/** 완화 가산율로 계산했다는 문장 — 합산에서 §104⑤1호가 채택되면 `RELIEF_RATE_COMPARED_GENERAL_SENTENCE`로 바꾼다(SR1225-85). */
export const RELIEF_RATE_APPLIED_SENTENCE = "이 가산율로 계산했습니다. ";
export const RELIEF_RATE_COMPARED_GENERAL_SENTENCE = "이 가산율로 계산한 세액과 비교했지만 합산 누진세액이 더 커서 그 금액을 적용했습니다. ";
/** §104⑤ 괄호 — 감면 전에는 작던 1호를 감면세액 차감 뒤 비교로 고른 경우 */
export const RELIEF_RATE_COMPARED_GENERAL_AFTER_REDUCTION_SENTENCE =
  "이 가산율로 계산한 세액과 비교했지만 감면세액을 차감한 세액은 합산 누진세액이 더 커서 그 금액을 적용했습니다. ";

/**
 * SR1225-122(사용자 결정 Q-48) — 2026년 소급분(부칙 §14②)은 「종전의 제104조제7항에도 불구하고 … 세율을 적용한다」고만 해 단기 비교 규정이 없다.
 * 계산은 부칙이 배제하지 않은 §104①2호 · 3호와 비교(큰 세액)를 유지하고 이 문장을 붙인다. 판정 메뉴 단기 줄도 같은 문장을 쓴다.
 */
export const RETRO_SHORT_TERM_UNSETTLED = "부칙 제14조②에는 단기세율과 비교하는 규정이 없어 확인이 필요합니다.";

export function amendment2027Notices(f: Amendment2027Facts): Amendment2027Notice[] {
  const t = f.transferDate.getTime();
  const out: Amendment2027Notice[] = [];
  const isHousing = f.assetClass === "housing";
  // 비거주자 배제(§121② 단서)는 이번 개정이 아니고 비과세로 나온 결과에도 닿으므로 아래 거름보다 먼저 싣는다. 미등기는 비과세 · 표2가 원래 없다.
  if (f.nonResident && isHousing && !f.isUnregistered && t >= NON_RESIDENT_HOUSE_EXCLUSION_TRANSFER_START.getTime()) {
    out.push({ id: "non_resident", tag: CHECK_TAG, label: "양도일 현재 비거주자", text: NON_RESIDENT_RESIDENT_BASIS_TEXT, legalBasis: TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION });
  }
  // 미등기는 70% 단일세율이고 공제·기본공제·감면이 모두 배제돼 아래 어느 규정도 닿지 않는다.
  if (Number.isNaN(t) || t < SURCHARGE_RETRO_START || f.isFullyExempt || f.isUnregistered) return out;
  const hasGain = f.hasNoGain !== true;
  const residence = f.residenceMonths ?? 0;

  // 화면(폼)은 판정을 싣지 않는다 — 요건을 묻는 카드(`LongResidenceQuestion`)가 같은 내용을 안내한다.
  if (f.longResidence) out.push(...longResidenceNotices(f.longResidence, f.hasTaxCreditReduction === true));

  if (isHousing && f.isMultiHouseSurchargeApplied) {
    if (within(t, SURCHARGE_RETRO_START, Y2029)) {
      const isRetro = t < Y2027;
      const rates = t < Y2028 ? "2주택 5%p·3주택 이상 10%p" : "2주택 10%p·3주택 이상 15%p";
      // SR1225-123 — 2026년 소급분은 부칙 §14②가 적용 근거다(화면은 이 값을 글자로만 보인다).
      const reliefBasis = isRetro ? `${LAW.SURCHARGE_RELIEF} · ${LAW.SURCHARGE_RELIEF_RETRO}` : LAW.SURCHARGE_RELIEF;
      const rule = isRetro
        ? `2026.5.10.~12.31.에 양도한 주택도 대통령령으로 정하는 주택이고 2027.1.1. 이후 예정신고 또는 확정신고를 하면 다주택 중과 가산율이 ${rates}입니다(${LAW.SURCHARGE_RELIEF_RETRO}). `
        : `보유기간 등을 고려하여 대통령령으로 정하는 주택은 ${t < Y2028 ? "2027년" : "2028년"} 양도분의 다주택 중과 가산율이 ${rates}입니다. `;
      if (f.surchargeRelief === "yes") {
        out.push({
          id: "surcharge_relief_applied",
          tag: CHECK_TAG,
          label: "다주택 중과 가산율 완화 적용",
          text:
            `${rule}${isRetro ? "두 요건에 모두 해당한다고 답해" : "완화 대상 주택이라고 답해"} ` +
            (f.isShortTermRateApplied
              ? isRetro
                ? `이 가산율로 비교했지만, 보유기간 2년 미만 단기세율(${TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y} · ${TRANSFER.TAX_RATE_SHORT_UNDER_1Y})로 계산한 세액이 더 커서 단기세율을 적용했습니다. ${RETRO_SHORT_TERM_UNSETTLED} `
                : "이 가산율로 비교했지만, 보유기간 2년 미만 단기세율로 계산한 세액이 더 커서 단기세율을 적용했습니다. "
              : RELIEF_RATE_APPLIED_SENTENCE) +
            "대상 주택을 정하는 시행령은 아직 공포되지 않았으므로 신고 전에 확인하세요." +
            (isRetro ? " 2026년에 예정신고를 했더라도 2027년에 확정신고를 하면 적용하는 것으로 보았으며, 이에 관한 해석례는 아직 없습니다. 기한후신고·수정신고·경정청구만 하는 경우에는 적용하지 않습니다." : "") +
            (f.isShortTermRateApplied ? "" : RELIEF_APPLIED_TAIL),
          legalBasis: reliefBasis, // SR1225-123
        });
      } else if (f.surchargeRelief !== "no") {
        out.push({
          id: "surcharge_relief",
          tag: CHECK_TAG,
          label: "다주택 중과 가산율 한시 완화",
          text: `${rule}대상 주택을 정하는 시행령이 아직 공포되지 않았고 ${isRetro ? "두 요건을 모두 확인하지 못해" : "완화 대상인지 알 수 없어"}, 원칙 가산율(2주택 20%p·3주택 이상 30%p)로 계산합니다.`,
          legalBasis: reliefBasis, // SR1225-123
        });
      }
    }
  }

  if (t >= LOCAL_RELIEF_EXPIRED_FROM && f.hasTaxCreditReduction) {
    out.push({
      id: "local_tax_reduction",
      tag: CHECK_TAG,
      label: "감면세액의 개인지방소득세 감면 기한",
      text:
        "소득세 감면액의 10%를 개인지방소득세에서도 감면하는 규정(지방세특례제한법 §167의2)은 2029.12.31. 양도분까지 적용됩니다(법률 제12955호 부칙 제2조). " +
        "이 계산은 지방세특례제한법에 별도 감면 조문이 있는 감면(자경농지·농지대토·임대주택·미분양주택)만 소득세 감면액의 10%를 지방소득세에서 뺐고, 그 밖의 감면은 빼지 않았습니다. " +
        "별도 조문의 감면은 계산 방법과 한도가 달라 금액이 다를 수 있습니다(확인 필요). 감면 기한이 다시 연장될 수 있으므로 신고 전에 확인하세요.",
      legalBasis: LAW.LOCAL_TAX_REDUCTION,
    });
  }

  if (
    within(t, Y2027, Y2029) && isHousing && f.isOneHouse && hasGain &&
    f.isCapitalArea !== false && residence >= RELOCATION_RESIDENCE_MONTHS
  ) {
    out.push({
      id: "capital_area_relocation",
      label: "수도권 밖 이주 시 수도권주택 감면",
      text:
        "수도권주택 1채를 양도하고 수도권 밖으로 이주하는 경우(5년 이상 거주, 양도일 전후 6개월 이내 이주 등) 양도소득세를 감면하는 규정이 신설됐습니다" +
        (t < Y2028 ? "(2027년 양도: 60세 이상 50%, 지방주택 취득·이주 25%). " : "(2028년 양도: 60세 이상 30%, 지방주택 취득·이주 15%). ") +
        "대상 주택·지역을 정하는 시행령이 공포되지 않아 이 계산은 감면을 반영하지 않습니다.",
      legalBasis: LAW.CAPITAL_AREA_RELOCATION,
    });
  }

  // 지방세특례제한법 §167의7은 2028.1.1. 시행이라 그 전 양도의 문구에는 넣지 않는다.
  const localRental = t >= Y2028;
  const localRentalSentence = localRental
    ? ` 개인지방소득세도 중과 가산율을 1%p(주택·권리 수 3 이상은 1.5%p)로 하는 특례가 있으나(${LAW.LOCAL_PURCHASED_RENTAL_APARTMENT}) 이 계산은 반영하지 않습니다.`
    : "";
  const rentalBasis = localRental ? `${LAW.PURCHASED_RENTAL_APARTMENT} · ${LAW.LOCAL_PURCHASED_RENTAL_APARTMENT}` : LAW.PURCHASED_RENTAL_APARTMENT;
  if (t >= Y2027 && f.longTermRentalRelief) {
    const sale =
      "이 아파트를 공공지원민간임대주택 등으로 공급하려는 자에게 2027~2028년에 양도하면 양도소득세를 감면하는 규정도 신설됐습니다. ";
    const pending = "대상 주택과 적용기간의 예외를 정하는 시행령이 공포되지 않아 ";
    out.push({
      id: `purchased_rental_apartment_${f.longTermRentalRelief}`,
      label: "조정대상지역 매입임대아파트 특례 변경",
      text:
        (f.longTermRentalRelief === "97_3"
          ? "조정대상지역의 매입임대아파트는 조특법 제97조의3 장기임대 공제 특례가 바뀝니다. 적용기간(원칙 2028년) 중 양도는 임대기간분 공제율이 30%이고, 적용기간이 지난 뒤에는 종전 특례를 적용하지 않습니다. " +
            `${sale}${pending}이 계산은 종전 특례로 계산합니다.`
          : `조정대상지역의 매입임대아파트에 새 특례가 생겼습니다. ${sale}${pending}이 계산은 이 특례를 반영하지 않습니다.`) + localRentalSentence,
      legalBasis: rentalBasis,
    });
  } else if (within(t, Y2027, Y2029) && isHousing && f.isRegulatedArea && hasGain) {
    out.push({
      id: "purchased_rental_apartment",
      label: "조정대상지역 매입임대아파트 특례",
      text:
        "조정대상지역의 매입임대아파트(종전 장기일반·단기 민간매입임대 아파트, 도시형 생활주택 제외)는 공공지원민간임대주택·공공매입임대주택으로 공급하려는 자에게 2027~2028년에 양도하면 양도소득세를 감면하고(2027년 25%·2028년 15%, 거주자별 한도 2억원·1억원), " +
        "적용기간(원칙 2028년) 중 양도는 다주택 중과 가산율을 10%p(3주택 이상 15%p)로 하고 장기거주 소득공제(소득세법 §95②)를 적용하는 특례가 신설됐습니다. 대상 주택과 양수인을 정하는 시행령이 공포되지 않아 이 계산은 반영하지 않습니다." +
        localRentalSentence,
      legalBasis: rentalBasis,
    });
  }

  // 조특법 §97의4① — 2029.1.1.부터 거주자만(부칙 §1 3호). 거주 여부는 묻지 않는다(2026-11-14 결정).
  if (t >= Y2029 && f.longTermRentalRelief === "97_4") {
    out.push({
      id: "rental_resident_only",
      tag: CHECK_TAG,
      label: "장기임대 추가공제의 거주자 요건",
      text: "2029.1.1. 이후 양도분부터 이 특례(조특법 §97의4①)는 거주자에게만 적용됩니다. 이 계산은 양도자를 거주자로 보고 계산했습니다.",
      legalBasis: LAW.RENTAL_LTHD_EXTRA_RESIDENT,
    });
  }

  if (t >= Y2027 && f.assetClass === "presale_right") {
    out.push({
      id: "compensation_presale_right_asset",
      label: "공공주택 현물보상분양권 특례",
      text:
        "도심 공공주택 복합사업 등에서 현물보상으로 받은 공공주택 분양권은 일정한 1세대 요건을 갖추면 조합원입주권으로 보아 비과세와 공제를 적용합니다. 이 계산은 일반 분양권으로 계산합니다.",
      legalBasis: LAW.COMPENSATION_PRESALE_RIGHT,
    });
  } else if (t >= Y2027 && isHousing && f.holdsPresaleRight && hasGain) {
    out.push({
      id: "compensation_presale_right",
      label: "공공주택 현물보상분양권 특례",
      text:
        "도심 공공주택 복합사업 등에서 현물보상으로 받은 분양권을 보유한 세대가 사업 시행기간 중 거주하려고 취득한 주택을 양도하면, 일정한 요건을 갖춘 경우 1세대1주택 비과세를 적용합니다. 이 계산은 보유한 분양권을 일반 분양권으로 보고 계산합니다.",
      legalBasis: LAW.COMPENSATION_PRESALE_RIGHT,
    });
  }

  if (within(t, Y2028, Y2031) && f.isBusinessBuilding && hasGain) {
    out.push({
      id: "business_succession",
      label: "기업승계 사업용 자산 감면",
      text:
        "60세 이상이고 20년 이상 경영한 사업자가 기업승계를 위해 사업용 자산을 양도하면 양도소득세의 20%를 감면하는 규정이 신설됐습니다(2028~2030년 양도, 한도 경영 연수 × 5천만원). 사업용 자산의 범위와 기업승계의 요건을 정하는 시행령이 공포되지 않아 이 계산은 감면을 반영하지 않습니다.",
      legalBasis: LAW.BUSINESS_SUCCESSION,
    });
  }

  if (
    t >= Y2028 && (isHousing || f.assetClass === "move_in_right") && hasGain &&
    !f.isMultiHouseSurchargeApplied && f.isOutsideLongResidenceDeduction !== true
  ) {
    out.push({
      id: "long_residence_deduction",
      label: "장기보유특별공제 개편(거주기간 중심)과 공제 한도",
      text:
        (t < Y2029
          ? "2028년 양도분부터 주택의 장기보유특별공제가 장기거주 소득공제로 바뀝니다. 1세대1주택은 보유 연 2%(최대 20%)와 거주 연 6%(최대 60%)를 더하고, 그 밖의 주택은 보유 연 1%(최대 15%)와 거주 연 2%(최대 30%) 중 높은 율을 적용하며, 공제액은 연간·주택별 각각 20억원이 한도입니다. "
          : "2029.1.1. 이후 양도하는 주택은 거주기간만으로 공제합니다. 1세대1주택은 거주 연 8%(최대 80%), 그 밖의 주택은 거주 연 2%(최대 30%)이고, 공제액은 연간·주택별 각각 10억원이 한도입니다. ") +
        "이 계산은 아직 종전 공제율로 계산합니다.",
      legalBasis: LAW.LONG_RESIDENCE_DEDUCTION,
    });
  }

  if (t >= Y2028 && f.isNonBusinessLand) {
    out.push({
      id: "non_business_land",
      label: f.isNonBusinessLandRateExcluded ? "비사업용 토지 공제 배제" : "비사업용 토지 가산율 20%p·공제 배제",
      text: f.isNonBusinessLandRateExcluded
        ? "2028.1.1. 이후 양도하는 비사업용 토지는 보유기간에 따른 공제를 적용하지 않습니다. 이 계산은 아직 종전 공제로 계산합니다."
        : "2028.1.1. 이후 양도하는 비사업용 토지는 가산율이 10%p에서 20%p로 오르고 보유기간에 따른 공제를 적용하지 않습니다. 이 계산은 아직 종전 가산율과 공제로 계산합니다.",
      legalBasis: f.isNonBusinessLandRateExcluded ? LAW.LTHD_EXCLUSION : `${LAW.NON_BUSINESS_LAND_RATE} · ${LAW.LTHD_EXCLUSION}`,
    });
  }

  if (t >= Y2028 && f.usageConversion && hasGain) {
    out.push({
      id: "usage_conversion",
      label: "용도변경 자산의 보유·거주기간 계산",
      text:
        f.usageConversion === "house_to_non_house"
          ? "2027.1.1. 이후 주택을 주택이 아닌 자산으로 바꾸고 2028.1.1. 이후 양도하면 공제율을 정하는 보유기간 계산이 바뀝니다. 이 계산은 아직 종전 방식으로 계산합니다."
          : "주택이 아닌 건물을 주택으로 바꾼 1세대1주택에 비주택 기간과 주택 기간의 공제율을 나누어 더하던 방식은 2027.12.31. 양도분까지만 적용됩니다. 이 계산은 아직 종전 방식으로 계산합니다.",
      legalBasis: f.usageConversion === "house_to_non_house" ? LAW.HOUSE_TO_NON_HOUSE : LAW.HOLDING_PERIOD,
    });
  }

  return out;
}

/** 재입국 취득가액(소득세법 §118의17⑤) — 국내 · 기타자산 주식은 입력이 없으면 «해당 없음»으로 계산했다는 확인 필요 */
const EXIT_TAX_REENTRY_NOTICE: Amendment2027Notice = {
  id: "exit_tax_reentry",
  tag: CHECK_TAG,
  label: "국외전출세를 납부한 주식의 취득가액",
  text:
    "국외전출세를 납부하고 출국일부터 5년 후에 다시 입국한 거주자(2027.1.1. 이후 입국)가 그 주식을 출국 당시 양도가액 이상으로 양도하면 출국 당시 양도가액을 취득가액으로 합니다. 이 계산은 해당하지 않는 것으로 보고 입력한 취득가액을 썼습니다.",
  legalBasis: STOCK_EXIT_TAX.SECTION_118_17_5_REENTRY_ACQ_PRICE,
};

/** 주식 계산기 — 국내 · 국외 · 기타자산 주식 양도. `isNonBusinessLandStock`은 §104①9호(비사업용 토지 과다보유 법인 주식). */
export function stockAmendment2027Notices(f: {
  transferDate: Date;
  isDomesticStock: boolean;
  /** 국내주식이 아닌 주식 — 국외주식(§94①3호다목) 또는 기타자산 주식(§94①4호 다·라목) */
  stockKind?: "foreign" | "other_asset";
  /** 기업승계 감면(조특법 §30의8①) 대상일 수 있는 주식 — 대주주 주식 · 기타자산 주식의 양도차익 */
  mayBeBusinessSuccession?: boolean;
  isNonBusinessLandStock: boolean;
  /** 국외전출세를 납부한 주식인지 입력했는가 — 입력했으면 결과가 적용 여부를 직접 말한다 */
  hasExitTaxReentryInput?: boolean;
}): Amendment2027Notice[] {
  const t = f.transferDate.getTime();
  if (Number.isNaN(t) || t < Y2027) return [];
  const out: Amendment2027Notice[] = [];
  if (f.isDomesticStock) {
    out.push({
      id: "treasury_stock",
      label: "발행법인에 양도하는 주식",
      text:
        "2027.1.1. 이후 발행법인이 자기주식으로 취득하는 주식의 양도는 원칙적으로 의제배당으로 보며, 증권시장에서 취득하는 경우 등 의제배당에서 제외되는 거래만 양도소득입니다. 이 계산은 양수인이 발행법인인지 묻지 않고 양도소득으로 계산합니다.",
      legalBasis: LAW.TREASURY_STOCK,
    });
  }
  if (f.stockKind === "other_asset") {
    out.push({
      id: "treasury_stock_other_asset",
      tag: CHECK_TAG,
      label: "발행법인에 양도하는 주식(기타자산)",
      text:
        "2027.1.1. 이후 발행법인이 자기주식으로 취득하는 주식은 원칙적으로 의제배당으로 봅니다(소득세법 §17②1호의2). 기타자산에 해당하는 주식에도 양도소득에서 빼는 규정(§94①3호 후단)이 적용되는지는 분명하지 않아 확인이 필요합니다. 이 계산은 양도소득으로 계산합니다.",
      legalBasis: `${LAW.TREASURY_STOCK_DEEMED_DIVIDEND} · ${LAW.TREASURY_STOCK}`,
    });
  }
  if (f.stockKind === "foreign") {
    out.push({
      id: "treasury_stock_foreign",
      tag: CHECK_TAG,
      label: "발행법인에 양도하는 국외주식",
      text:
        "2027.1.1. 이후 발행법인이 자기주식으로 취득하는 주식은 원칙적으로 의제배당으로 보며(소득세법 §17②1호의2), 의제배당에서 제외되는 거래만 양도소득입니다(§94①3호 후단). 외국법인의 자기주식 취득에 이 규정이 적용되는지는 확인이 필요합니다. 이 계산은 양도소득으로 계산합니다.",
      legalBasis: `${LAW.TREASURY_STOCK_DEEMED_DIVIDEND} · ${LAW.TREASURY_STOCK}`,
    });
  }
  if ((f.isDomesticStock || f.stockKind === "other_asset") && !f.hasExitTaxReentryInput) out.push(EXIT_TAX_REENTRY_NOTICE);
  if (f.stockKind === "foreign" && t >= FOREIGN_REENTRY_FROM) {
    out.push({
      id: "exit_tax_reentry_foreign",
      label: "국외전출세를 납부한 국외주식의 취득가액",
      text:
        "국외전출세를 납부하고 출국일부터 5년 후에 다시 입국한 거주자가 그 국외주식을 출국 당시 양도가액 이상으로 양도하면 출국 당시 양도가액을 취득가액으로 합니다. 이 계산은 반영하지 않습니다.",
      legalBasis: STOCK_EXIT_TAX.SECTION_118_17_5_REENTRY_ACQ_PRICE,
    });
  }
  if (within(t, Y2028, Y2031) && f.mayBeBusinessSuccession) {
    out.push({
      id: "business_succession",
      label: "기업승계 주식 감면",
      text:
        "60세 이상이고 20년 이상 경영한 최대주주가 기업승계를 위해 주식을 양도하면 양도소득세의 20%를 감면하는 규정이 신설됐습니다(2028~2030년 양도, 한도 경영 연수 × 5천만원). 지분 비율과 기업승계의 요건을 정하는 시행령이 공포되지 않아 이 계산은 감면을 반영하지 않습니다.",
      legalBasis: LAW.BUSINESS_SUCCESSION,
    });
  }
  if (t >= Y2028 && f.isNonBusinessLandStock) {
    out.push({
      id: "non_business_land",
      label: "비사업용 토지 과다보유 법인 주식 가산율 20%p",
      text: "2028.1.1. 이후 양도하는 비사업용 토지 과다보유 법인의 주식은 가산율이 10%p에서 20%p로 오릅니다. 이 계산은 아직 종전 가산율로 계산합니다.",
      legalBasis: LAW.NON_BUSINESS_LAND_RATE,
    });
  }
  return out;
}

/**
 * 같은 항목의 문구가 자산마다 다르면 서로 다른 사실이라 모두 적는다(용도변경 두 방향 · 단기세율이 이긴 주택과 완화 세율을 쓴 주택 ·
 * 장기거주 기본공제 미적용 사유 · 조특법 §97의3과 §97의4). 다른 문구에 통째로 들어 있는 것은 빼고, 글자 순으로 이어 목록 순서가 문구를
 * 정하지 않게 한다. 비사업용 토지만 예외다 — 긴 문구(가산율 인상까지)가 짧은 문구(공제 배제만)의 사실을 모두 담는다.
 */
function mergedNotice(variants: readonly Amendment2027Notice[]): Amendment2027Notice {
  const kept = variants
    .filter((v) => !variants.some((o) => o !== v && o.text.includes(v.text)))
    .sort((a, b) => (a.text < b.text ? -1 : 1));
  if (kept.length === 1) return kept[0];
  if (kept[0].id === "non_business_land") return kept.reduce((a, b) => (b.text.length > a.text.length ? b : a));
  return { ...kept[0], text: kept.map((n) => n.text).join(" "), legalBasis: [...new Set(kept.map((n) => n.legalBasis))].join(" · ") };
}

/** 자산 여럿의 고지를 하나로 — 같은 항목은 한 번만({@link mergedNotice}). 없으면 undefined(결과에 키를 만들지 않는다). */
export function mergeAmendment2027Notices(
  lists: readonly (readonly Amendment2027Notice[] | undefined)[],
): Amendment2027Notice[] | undefined {
  const byId = new Map<Amendment2027NoticeId, Amendment2027Notice[]>();
  for (const list of lists)
    for (const n of list ?? []) {
      const held = byId.get(n.id) ?? [];
      if (!held.some((h) => h.text === n.text)) byId.set(n.id, [...held, n]);
    }
  return byId.size > 0 ? [...byId.values()].map(mergedNotice) : undefined;
}

/** 결과 카드·PDF 한 줄 — 어디서나 같은 모양으로 적는다 */
export function amendment2027Line(n: Amendment2027Notice): string {
  return `[${n.tag ?? "개정 미반영"}] ${n.text} (${n.legalBasis})`;
}

export function amendment2027Lines(notices: readonly Amendment2027Notice[] | undefined): string[] {
  return (notices ?? []).map(amendment2027Line);
}

// ── 계산 기준 표지 ──────────────────────────────────────────────────

/**
 * 이 엔진이 2026.12.22. 공포 개정을 **어디까지 반영했는가**. 결과(`lawRevisionLevel`)에 실어 이력과 함께 저장한다.
 * 1 = 고지만(세액은 개정 전 규정). 2 = 감면 기한 연장(조특법 §77·§77의2 양도기한, §98의9·§71의2 취득기한). 3 = 조특법 §133① 5년 한도에 §70·§69의4·종전 §66~§68 현물출자 이력 합산(부칙 §35② 포함)과 겸용주택 기사용 기본공제 차감. 4 = 다주택 중과 가산율 완화(§104⑧ · 2027~2028년 양도 · 대상으로 답한 주택). 5 = 2026.5.10.~12.31. 양도분 중과 완화 소급(부칙 §14②). 6 = 장기거주 1세대1주택 기본공제 2,500만원(§103① 단서 · 2027.1.1. 이후 양도). 7 = 공공매입임대주택 건설용 토지 감면(조특법 §97의10). 8 = 겹치는 감면을 세액 합계로 선택(§127⑦). 9 = 다건 가산세 기준(예정신고 세액)에 5년 감면 이력 반영(§133). 10 = 다건 가산세 기준에 같은 해 먼저 양도한 자산의 감면 반영(§133 «자산양도의 순서»). 11 = 납부지연가산세 끝일(국세기본법 §47의4①1호)·기한 후 신고 1주일 이내 75% 감면(§48②2호). 12 = 중과 완화 병기 세액의 납부지연가산세(이미 낸 세액 고정)와 「가산세 계산하기」의 지방소득세 미납세액 정정. 13 = 장기거주 1세대1주택 기본공제의 대상 판정(영 §155⑳ 세대 · 2021년 전 분양권 · 소유자가 다른 토지와 건물)과 초과분 배분(청산금 수령분 · 비과세 보유요건을 채우지 못한 토지 제외) 정정, 배우자 이월과세 주택의 표2 거주기간을 배우자 취득일부터 산정(사전-2022-법규재산-0523). 14 = 수용 감면(조특법 §77)의 이월과세 취득일을 증여자 취득일로(§77⑨) · 대토보상·개발제한구역 감면은 증여받은 날, 수용으로 인한 이월과세 배제를 고시일·증여일로 판정(소득세법 §97의2②1호), 다건 장기거주 기본공제 초과분의 감면 상한을 호별로. 15 = 토지·건물 파트 이월과세의 다건 세율 보유기간을 증여자 취득일부터(소득세법 §104②2호), 해당 호가 다른 토지·건물 파트(겸용주택의 부수토지 포함)는 세율이 우연히 같아도 따로 계산(§104⑤2호). 16 = 주택보다 나중에 따로 취득한 부수토지의 거주요건과 겸용주택 「함께 양도」 비과세 판정 정정(#4905), 겸용주택의 상가를 주택으로 바꾼 날부터의 거주 · 비과세 판정과 바꾼 부분의 중과(#4909), 인구감소지역 · 관심지역 주택의 주택 수 제외 판정(#4914), 중과 주택의 배율 초과 토지분 장기보유특별공제와 건물을 함께 양도하지 않은 주택 부수토지의 비과세 · 표2 제외(#4915), 2009.3.16.~2012.12.31. 취득 특례의 판정일과 잔금 전 용도변경 계약의 다주택 중과(#4917), §104⑤ 합산 화면이 두 계산 밖에서 이미 쓴 기본공제를 다시 빼던 것(T27-17). 17 = 토지·건물·필지 파트의 기본공제 순서를 총 부담이 작은 것으로(§103② · 자산 1건 신고의 단건 = 다건 = 함께 양도 · T27-04), 장기거주주택 초과분이 있을 때 주택 파트의 공제 합을 그 주택의 소득까지로(T27-05), 다건 · 함께 양도의 장기거주주택 초과분을 단건과 같게(건물 차손을 주택 몫 한도에서 두 번 빼지 않는다 · T27-06), 겸용주택 §104⑤2호 안의 기본공제 순서를 국세 + 지방을 합한 낼 세금 기준으로, 다건 · 함께 양도 소득금액 차감형 감면의 농어촌특별세(감면 전 산출세액의 기본공제 배분)를 자산 카드 순서와 무관하게. 18 = 공공매입임대 건설용 토지 감면(조특법 §97의10)을 받는 토지의 필지 · 부분이 세율의 두 호에 걸치면 감면세액을 합산이 아니라 호별로 산정(T27-35 — 같은 신고의 다른 감면세액도 호별 산정으로 함께 바뀐다). 19 = 피상속인 경작기간을 합산한 자경농지 감면(조특법 §69 · 영 §66⑪)도 필지 · 부분이 두 호에 걸치면 본인 경작과 똑같이 호별로 산정. 20 = 감면대상소득이 과세표준을 전부 채우는데 감면 유형 · 호별 원 미만 절사로 남는 1~2원을 다건 · 함께 양도의 §104⑤ 감면 후 비교와 §97의2②3호 이월과세 적용 판정에서 뺀다(이월과세는 결정세액도 적을 때만 배제). 감면 후 세액이 1호 · 2호에서 같으면 총 납부세액(지방소득세 · 농어촌특별세 포함)이 적은 쪽의 산출세액을 쓴다(자산 1건 신고 포함) — 그 잔액이 1호 · 2호를 골라 산출세액 · 감면세액이 달라지던 것(감면 · 결정세액의 절사 규칙은 그대로). 21 = 임대주택 · 미분양주택 감면의 양도기한(조특법 §97① · §97의2① · §98①③ — 2031.12.31., 수도권 아파트 2029.12.31. · §98의4 — 2028.12.31.). 22 = 2027.1.1. 이후 양도의 지방소득세에서, 지특법에 자체 감면 조문이 없는 감면의 10% 차감 제거(§167의2 적용기한). 23 = 조특법 §97①·§97의2①·§98①③의 양도기한이 지난 감면 임대주택을 다주택 중과 배제(영 §167의3①3호)에서 뺀다 — 양도 주택 · 보유 주택 모두. 24 = 같은 날 양도의 §103② 기본공제 순서 후보를 견줄 때 전액 감면의 원 미만 절사 잔액을 빼고, 총 부담 · 결정세액이 같으면 조특법 §133 5년 누적 대상 감면세액 → 산출세액이 적은 순서를 쓴다 — 함께 양도와 다건의 산출 · 감면세액이 갈리던 것. 25 = 함께 양도와 다건에 같은 자산을 같은 순서로 넣으면 자산별 배분도 같게 — 두 화면 모두 원 미만 잔액 · 차손 통산 행의 순서를 자산 번호로, 다건의 §103② 세액 동순위를 한계세율 → 자산 번호로(자산별 배분이 바뀌고 총 납부세액이 1~2원 달라질 수 있다. 같은 날 5건 이상은 평가하는 순서 후보가 바뀌어 산출 · 감면 · 결정 · 총 납부세액 · 농특세가 달라질 수 있다 — 총 납부세액은 줄거나 같다). 26 = 지특법 §167의2 기한 연장(법률 제22178호 — 2029.12.31. 양도분까지). 22의 차감 제거를 2029년까지 되돌림. 27 = 지방세법 §103의3⑪ 다주택 중과 완화를 지방소득세에도 적용(2027~2028년 양도 · 2026.5.10.~12.31. 소급). 28 = 다건에서 목록 순서만 바꿔도 세액이 달라지던 것 — 같은 날 예정신고(가산세 기준)는 가산세 합계가 가장 적은 순서, 동순위 순서 후보가 많을 때의 후보 집합과 원 미만 · 차손 통산 잔액의 자리는 자산 내용 순, 신고 세액이 같은 감면 선택(§127⑦)은 가산세 합계가 적은 조합(그 귀속은 자산 내용 순), §104⑤ 감면 후 비교는 원 단위가 같거나 원 미만을 버리지 않은 값이 같으면 같은 것으로(함께 양도 · 단건의 파트 비교에도 적용 — 자산별 원 미만 배분과 총 납부세액이 달라질 수 있다), §97의2②3호 이월과세 적용 판정은 두 번에서 끊지 않고 바뀌는 자산이 없을 때까지, 자산 내용 순으로(두 번에서 끊겨 «적용하면 결정세액이 적은데 적용»으로 남던 신고의 세액이 늘 수 있다 — 함께 양도에도 적용). 세액을 바꾸는 PR마다 1 올린다. 표지가 없는 옛 결과는 0으로 읽는다.
 */
export const CURRENT_LAW_REVISION_LEVEL = 28;

/** 개정이 닿는 양도인가 — 2027.1.1. 이후 양도, 또는 2026.5.10. 이후 다주택 중과가 걸린 양도(부칙 §14②). */
export function isAffectedByAmendment2027(transferDate: Date, isMultiHouseSurchargeApplied: boolean): boolean {
  const t = transferDate.getTime();
  return t >= Y2027 || (t >= SURCHARGE_RETRO_START && isMultiHouseSurchargeApplied);
}
