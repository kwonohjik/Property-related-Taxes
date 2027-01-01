/**
 * P5 — §98 (세율 20% 선택) + 모드 2 N-way 주택수 제외 (2026-06-12)
 *
 * - §98 (모드 1): 거주자 · 미분양 국민주택 (국민주택규모 이하 + 서울 밖 + 시장 확인 + 최초 분양 +
 *   완공 후 타인 입주사실 없음 — 령 §98①·⑤) · 취득 ① 1995.11.1~1997.12.31 / ③ 1998.3.1~12.31
 *   (계약+계약금 포함, 2-트랙 자동) · 5년 이상 보유·임대 후 양도.
 *   효과 = ①1호 선택: 양도소득세 세율 20% 단일 (§104① 불구 — 누진·단기세율 대체. 중과(§104⑦)는 대체하지 않음 — Q-11 (b)).
 *   ①2호 종합소득 합산은 범위 외 (UI 안내). 농특세 대상 아님 (농특세법 §2①2호 비열거).
 *   중과 배제 근거 = 소령 §167의3①**3호** (감면대상장기임대주택 — 5호 아님).
 * - 모드 2: 7개 조문 ②항(§98의2④·§98의3③·§98의5②·§98의6②·§98의7②·§98의8②·§99의2②) +
 *   §98 령②·⑥ + §99② + §99의3② — 감면주택 보유 중 다른 주택 양도 시 §89①3호 적용에서
 *   감면주택을 소유주택으로 보지 않음. 비과세 판정 주택수만 제외 — 중과 주택수 불변 (R-D 선례).
 *   §99②·§99의3②만 "다른 주택을 2007.12.31까지 양도"하는 경우 한정.
 *   + §97②·§97의2②(장기임대주택·신축임대주택 — 「임대주택은 그 거주자의 소유주택으로 보지 아니한다」).
 *   취득기간 판정 기준은 조문마다 다르다 — `ExclusionWindowBasis` 주석 참조.
 */

import { capitalApartmentDeadlineReasons } from "./capital-apartment-sale-deadline";
import { saleDeadlinePassed } from "./capital-apartment-sale-deadline";
import { saleDeadlinePassedMessage } from "./capital-apartment-sale-deadline";
import { UNSOLD_98_5_CONTRACT_FROM, specialHouseExclusionGateReason } from "./unsold-98-period-gates";
import { unsold98AcquisitionCauseReason, SPOUSE_SHARE_GIFT_EXCEPTION_NOTE } from "./unsold-98-acquisition-cause";
import { evaluateNew99AcquisitionGate } from "./new-99-acquisition-cause";
import { completedMonthsInclusive } from "../civil-period";
import { UNSOLD_98_FLAT_RATE, UNSOLD_98_FLAT_RATE_LABEL, UNSOLD_98_HOLDING_YEARS } from "./unsold-98-constants";
import { RENTAL_HOUSE_COUNT_EXCLUSION, TRANSFER_REDUCTION_ARTICLE } from "../legal-codes/transfer";
import { UNSOLD_98_DECREE } from "../legal-codes/transfer-house";
import { NEW_99_PERIOD_START } from "./new-99";
import { NEW_99_PERIOD_END } from "./new-99";
import { NEW_99_PERIOD_END_NATIONAL } from "./new-99";
import { evaluateNewHousingKind, usesNewHousingKind, type NewHousingKindFields } from "./special-house-exclusion-kind";
import {
  ineligibleHybrid,
  toHybridDate,
  type HybridEvalContext,
  type ReductionLike,
  type UnsoldHybridIneligibleReason,
  type UnsoldHybridResult,
} from "./unsold-hybrid";

// UTC 자정 파싱
export const UNSOLD_98_TRACK1_FROM = new Date("1995-11-01");
export const UNSOLD_98_TRACK1_TO = new Date("1997-12-31");
export const UNSOLD_98_TRACK3_FROM = new Date("1998-03-01");
export const UNSOLD_98_TRACK3_TO = new Date("1998-12-31");
export { UNSOLD_98_FLAT_RATE, UNSOLD_98_HOLDING_YEARS } from "./unsold-98-constants";

// ─────────────────────────────────────────────────────────────────
// §98 모드 1 evaluator
// ─────────────────────────────────────────────────────────────────

export interface Unsold98Input {
  transferDate: Date;
  acquisitionDate: Date;
  /** 매매계약일 (선택 — 계약+계약금 케이스) */
  contractDate?: Date;
  /** 거주자 (법①). 기본 true */
  isResident?: boolean;
  /** 국민주택규모 이하 확인 */
  isNationalScale?: boolean;
  /** 서울특별시 외 지역 소재 확인 (령①·⑤) */
  isOutsideSeoul?: boolean;
  /** 시장·군수·구청장 미분양 확인 (1995.10.31 / 1998.2.28 현재 — 령①1호·⑤1호) */
  isUnsoldConfirmed?: boolean;
  /**
   * 민간임대주택·공공임대주택이 아님 (령 §98①1호 괄호).
   *
   * 「사업계획승인을 얻어 건설하는 주택(「민간임대주택에 관한 특별법」 제2조에 따른
   * 민간임대주택과 「공공주택 특별법」 제2조제1호가목에 따른 공공임대주택을 제외한다.
   * **이하 이 조에서 같다**)」 — 괄호의 「이하 이 조에서 같다」가 조 전체에 미치므로
   * ⑤1호(1998.3.1~12.31 트랙)에도 동일하게 적용된다.
   */
  isNotRentalHousing?: boolean;
  /** 주택건설사업자로부터 최초 분양 + 완공 후 타인 입주사실 없음 (령①2호·⑤2호) */
  isFirstBuyerNoOccupancy?: boolean;
  /** 양도기한 — 수도권에 소재하는 아파트인가 (법 §98①③ 괄호 · 2030~2031년 양도에서만 결과를 가른다) */
  isCapitalAreaApartment?: boolean;
  // 「5년 이상 보유ㆍ임대」(법 §98①)는 **보유 또는 임대**다 — 적용 요건은 보유 5년(일자 검증) 하나이고 임대 사실은
  // 여기서 묻지 않는다(리뷰 US-01: 재일46014-2551·서면4팀-1122·서면5팀-1134, 조특령 §98③은 보유기간 계산만 위임하고
  // ④ 첨부서류에 임대 증빙이 없다). 임대 사실(`rentedFor5Years98`)은 소령 §167의3①3호 중과 배제 판정에만 쓴다
  // (`income-deduction-router.ts` resolveSurchargeExclusionByReduction).
}

function withinTrack(d: Date | undefined): boolean {
  if (d === undefined) return false;
  const t = d.getTime();
  return (
    (t >= UNSOLD_98_TRACK1_FROM.getTime() && t <= UNSOLD_98_TRACK1_TO.getTime()) ||
    (t >= UNSOLD_98_TRACK3_FROM.getTime() && t <= UNSOLD_98_TRACK3_TO.getTime())
  );
}

/**
 * 「5년 이상 보유ㆍ임대」 — 보유기간은 취득일~양도일 **양끝 포함**(초일 산입, 법 §98① → 령 §98③ → 소득세법 §95④,
 * 대법원 91누8548·재산46014-205). 따라서 만 5년이 되는 날(취득일 + 5년 − 1일)의 양도가 이미 5년 이상이다 (US-14).
 *
 * 「취득일부터 5년 이내」(B 유형, §99의3 `isWithin5YearsCheck` — 초일 불산입)와 경계가 다르다. 함께 바꾸지 않는다.
 * 응당일이 없는 달은 말일 만료(민법 §160③ — 1996-02-29 취득 → 2001-02-28). UTC 달력일 계산이라 브라우저 시간대와 무관하다(US-37).
 */
function heldAtLeast5Years(acquisitionDate: Date, transferDate: Date): boolean {
  return completedMonthsInclusive(acquisitionDate, transferDate) >= UNSOLD_98_HOLDING_YEARS * 12;
}

export function evaluateUnsold98(input: Unsold98Input): UnsoldHybridResult {
  const legalBasis = TRANSFER_REDUCTION_ARTICLE.UNSOLD_98;
  const reasons: UnsoldHybridIneligibleReason[] = [];

  if (input.isResident === false) {
    reasons.push({
      code: "NOT_RESIDENT",
      message: "거주자가 아닌 경우 §98이 적용되지 않습니다 (법 ① 본문).",
      legalBasis,
    });
  }
  if (!withinTrack(input.acquisitionDate) && !withinTrack(input.contractDate)) {
    reasons.push({
      code: "OUT_OF_CONTRACT_PERIOD",
      message: "취득일(또는 시한 내 매매계약일)이 1995.11.1~1997.12.31 또는 1998.3.1~1998.12.31 취득기간 외입니다 (법 §98①·③).",
      legalBasis,
    });
  }
  if (input.transferDate.getTime() <= input.acquisitionDate.getTime()) {
    reasons.push({
      code: "TRANSFER_BEFORE_ACQUISITION",
      message: "미분양 국민주택을 취득한 후에 양도하는 경우에만 적용됩니다 (법 §98①).",
      legalBasis,
    });
  } else if (!heldAtLeast5Years(input.acquisitionDate, input.transferDate)) {
    reasons.push({
      code: "HOLDING_PERIOD_SHORT",
      message: "5년 이상 보유·임대한 후 양도하는 경우에만 적용됩니다 — 보유기간이 5년 미만입니다 (법 §98①).",
      legalBasis,
    });
  }
  if (saleDeadlinePassed(input.transferDate)) {
    reasons.push({ code: "TRANSFER_AFTER_DEADLINE", message: `${saleDeadlinePassedMessage("§98 ①·③")}.`, legalBasis });
  }
  reasons.push(...capitalApartmentDeadlineReasons(input.transferDate, input.isCapitalAreaApartment, "§98①·③", legalBasis));
  if (input.isNationalScale !== true) {
    reasons.push({
      code: "NOT_NATIONAL_SCALE",
      message: "국민주택규모 이하의 주택임이 확인되지 않았습니다 (조특령 §98①·⑤).",
      legalBasis: UNSOLD_98_DECREE.D98_REQ,
    });
  }
  if (input.isOutsideSeoul !== true) {
    reasons.push({
      code: "NOT_OUTSIDE_SEOUL",
      message: "서울특별시 외의 지역에 소재하는 주택임이 확인되지 않았습니다 (조특령 §98①·⑤).",
      legalBasis: UNSOLD_98_DECREE.D98_REQ,
    });
  }
  if (input.isUnsoldConfirmed !== true) {
    reasons.push({
      code: "NOT_UNSOLD_CONFIRMED",
      message: "시장·군수·구청장이 1995.10.31(1998.3.1 이후 취득분은 1998.2.28) 현재 미분양주택임을 확인한 주택이 아닙니다 (조특령 §98①1호·⑤1호).",
      legalBasis: UNSOLD_98_DECREE.D98_REQ_1HO,
    });
  }
  if (input.isNotRentalHousing !== true) {
    reasons.push({
      code: "RENTAL_HOUSING_EXCLUDED",
      message:
        "민간임대주택(민간임대주택에 관한 특별법 §2)·공공임대주택(공공주택 특별법 §2 1호 가목)이 아님이 확인되지 않았습니다 (조특령 §98①1호 괄호 — 이하 이 조에서 같다).",
      legalBasis: UNSOLD_98_DECREE.D98_REQ_1HO,
    });
  }
  if (input.isFirstBuyerNoOccupancy !== true) {
    reasons.push({
      code: "NOT_FIRST_BUYER",
      message: "주택건설사업자로부터 최초로 분양받고 완공 후 다른 자가 입주한 사실이 없는 주택임이 확인되지 않았습니다 (조특령 §98①2호·⑤2호).",
      legalBasis: UNSOLD_98_DECREE.D98_REQ_2HO,
    });
  }
  if (reasons.length > 0) return ineligibleHybrid("unsold_98", reasons, legalBasis, UNSOLD_98_FLAT_RATE, true);

  return {
    id: "unsold_98",
    isEligible: true,
    ineligibleReasons: [],
    isWithin5Years: false,
    effectCategory: "flat_rate_20",
    taxReductionRate: UNSOLD_98_FLAT_RATE,
    reductionAmount: 0,
    reducibleTransferIncome: 0,
    fiveYearRatio: 0,
    signCase: "within_5_years",
    formulaSteps: [
      {
        label: `세율 특례 — 양도소득세 세율 ${UNSOLD_98_FLAT_RATE_LABEL} (§104① 불구)`,
        value: 0,
        formula: `과세표준 × ${UNSOLD_98_FLAT_RATE_LABEL} 단일세율 (§104① 누진·단기세율 대체 — 법 §98①1호). 다주택 중과(§104⑦) 대상이면 중과세율을 적용합니다. 종합소득 합산 방식(①2호) 선택은 종합소득세 신고에서 별도 검토`,
      },
    ],
    taxReductionForRuralSurtax: 0,
    ruralSurtax: 0,
    ruralSurtaxExempt: true, // 감면세액 부재 — 농특세 미발생
    legalBasis,
  };
}

export function evaluateP5FromReduction(
  r: ReductionLike,
  ctx: HybridEvalContext,
): UnsoldHybridResult | undefined {
  if (r.type === "unsold_98") {
    return evaluateUnsold98({
      transferDate: ctx.transferDate,
      acquisitionDate: ctx.acquisitionDate,
      contractDate: toHybridDate(r.contractDate98), // Q-19 — 조문 칸이 정본 (자산-수준 매매계약일 대체 제거)
      isResident: (r.isResident98 as boolean | undefined) ?? true,
      isNationalScale: r.isNationalScale98 as boolean | undefined,
      isOutsideSeoul: r.isOutsideSeoul98 as boolean | undefined,
      isUnsoldConfirmed: r.isUnsoldConfirmed98 as boolean | undefined,
      isNotRentalHousing: r.isNotRentalHousing98 as boolean | undefined,
      isFirstBuyerNoOccupancy: r.isFirstBuyerNoOccupancy98 as boolean | undefined,
      isCapitalAreaApartment: r.isCapitalAreaApartment as boolean | undefined,
    });
  }
  return undefined;
}

// ─────────────────────────────────────────────────────────────────
// 모드 2 N-way — 감면주택 보유 시 §89①3호 주택수 제외
// ─────────────────────────────────────────────────────────────────

export type SpecialHouseExclusionArticle =
  | "unsold_98"
  | "unsold_98_2"
  | "unsold_98_3"
  | "unsold_98_5"
  | "unsold_98_6"
  | "unsold_98_7"
  | "unsold_98_8"
  | "unsold_99_2"
  | "new_99"
  | "new_99_3"
  | "rental_97"
  | "rental_97_2";

export interface SpecialHouseExclusionInput extends NewHousingKindFields {
  article: SpecialHouseExclusionArticle;
  /** 판정 메뉴 명부 행 id — 「어느 주택인가」(평가에는 쓰지 않고 결과에 되돌려 준다) */
  houseId?: string;
  /** 감면주택 취득일 (시한 판정 — D-1' 패턴: 양도 자산이 아닌 보유 감면주택 기준) */
  houseAcquisitionDate?: Date;
  /** 감면주택 매매계약일 (계약 기준 조문 — 계약+계약금 케이스) */
  houseContractDate?: Date;
  /**
   * §99 전용 — 국민주택 여부. 신축주택취득기간의 **종기**가 갈린다
   * (법 §99①1호 괄호: 1998.5.22~1999.6.30, 국민주택은 1998.5.22~1999.12.31).
   * 감면 본판정 `new-99.ts`가 이미 같은 축으로 갈라 두고 있어 단일 소스를 재사용한다.
   */
  isNationalHousing?: boolean;
  /**
   * §97·§97의2 전용 — 그 임대주택의 **임대개시일**(조특령 §97⑤1호 「주택임대기간의 기산일은 주택의 임대를
   * 개시한 날」). §97①의 시한(「2000년 12월 31일 이전에 임대를 개시하여」)과 의제 시점(임대개시 후 양도)을 이것으로 본다.
   */
  houseRentalStartDate?: Date;
  /** 해당 조문 본 요건 충족 확인 (상세 판정은 그 주택 양도 시 모드 1 입력) */
  requirementsConfirmed: boolean;
  /**
   * 명부 행이 상속주택인가(US-06). 상속받은 감면주택은 상속인의 소유주택에서 빠지지 않는다 — 조심 2017중1433(§98의3③ 주택 수 제외 청구 기각) ·
   * 부동산거래관리과-337 · 대법원 2014두35126(구 §99). 예외는 `unsold-98-acquisition-cause.ts`와 같다(분양권 상속 후 상속인 잔금 취득 —
   * §98의3·§98의5·§98의7). §98의6은 행에 1호/2호 구분이 없어 판정하지 않는다(2호 상속은 적용 — 조특령 §98의5⑤2호).
   */
  isInherited?: boolean;
  /** 상속 당시 분양권이었고 상속인이 잔금을 내고 취득했는가 — `isInherited`이고 §98의3·§98의5·§98의7일 때만 읽는다 */
  inheritedPresaleCompletedByHeir?: "yes" | "no" | "unknown";
  /** 증여(이월과세 대상 증여 포함)로 취득한 감면주택 — §98 시리즈(§98의6 포함)·§99·§99의3은 주택 수에서 빠지지 않는다 */
  acquiredByGift?: boolean;
}

/**
 * 취득기간 판정 기준 — 조문마다 다르다.
 *
 * · `acquisition_or_contract` — 조문이 「기간 중에 취득(기간 내 매매계약 체결+계약금 납부
 *   포함)」 또는 「최초로 매매계약을 체결하거나 그 계약에 따라 취득」으로 두 날짜를 함께
 *   허용하는 경우 (§98 령②·⑥ · §98의2① · §98의3① · §98의5① · §98의7①).
 *   §99①·§99의3①은 호마다 기준일이 **하나**다 — 유형(매수 = 매매계약일 / 자기건설 = 사용승인일)별로
 *   `special-house-exclusion-kind.ts`가 판정한다(NH-24). 이 값은 창 선택의 표지로만 남는다.
 * · `contract_only` — 조문의 기간이 **매매계약 체결**만 지배하는 경우.
 *   §98의5①(2010.5.14. 이후 최초 계약 — 법률 제10285호 부칙 제2조, US-05)·§98의8①「2015.1.1부터 2015.12.31까지 최초로 매매계약을 체결하고 5년 이상 임대한 주택」,
 *   §99의2①「2013.4.1부터 2013.12.31까지 … 최초로 매매계약을 체결하여 **그 계약에 따라**
 *   취득」 — 둘 다 취득일 기준 창이 없다.
 * · `none` — 조문에 매수자 취득기간 자체가 없는 경우. §98의6①의 유일한 기한은 **임대계약
 *   체결일**(1호는 사업주체등이 2011.12.31까지, 2호는 매수자가 2011.12.31 이전)이고
 *   매수자의 매매계약·취득일에는 기한이 없다. ②에도 취득기간 문언이 없다.
 * · `rental_start` — §97②·§97의2②. 「임대주택」은 §97①(§97의2①)이 정의한 주택이고 그 시점 문언은
 *   취득이 아니라 **임대개시**다(§97①「2000년 12월 31일 이전에 임대를 개시하여 5년 이상 임대한 후 양도하는
 *   경우에는 그 주택(이하 "임대주택"이라 한다)」). 판정은 `evaluateRentalStart` 주석 참조.
 */
type ExclusionWindowBasis = "acquisition_or_contract" | "contract_only" | "none" | "rental_start";

interface ExclusionWindow {
  label: string;
  windows: Array<[Date, Date]>;
  basis: ExclusionWindowBasis;
  legalBasis: string;
  /** §99② · §99의3② — 다른 주택 양도시한 */
  transferDeadline?: Date;
  /** §99 전용 — 국민주택일 때 적용할 창 (종기 연장) */
  nationalHousingWindows?: Array<[Date, Date]>;
  /** `rental_start` 전용 — 임대개시 종기 (§97① 「2000년 12월 31일 이전에 임대를 개시하여」) */
  rentalStartDeadline?: Date;
  /** 본 요건 확인 토글이 꺼졌을 때의 사유 — 조문군마다 요건이 다르다 */
  requirementsReason?: string;
}

const D = (s: string) => new Date(s);

/** 사유 문구용 — UTC 기준 YYYY.M.D */
const fmtDate = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`;

export const SPECIAL_HOUSE_EXCLUSION_WINDOWS: Record<SpecialHouseExclusionArticle, ExclusionWindow> = {
  unsold_98: {
    label: "§98 미분양 국민주택",
    windows: [[D("1995-11-01"), D("1997-12-31")], [D("1998-03-01"), D("1998-12-31")]],
    basis: "acquisition_or_contract",
    legalBasis: UNSOLD_98_DECREE.D98_HOUSE_COUNT,
  },
  unsold_98_2: {
    label: "§98의2 지방 미분양주택",
    windows: [[D("2008-11-03"), D("2010-12-31")]],
    basis: "acquisition_or_contract",
    legalBasis: "조특법 §98의2④",
  },
  unsold_98_3: {
    label: "§98의3 미분양주택",
    windows: [[D("2009-02-12"), D("2010-02-11")]],
    basis: "acquisition_or_contract",
    legalBasis: "조특법 §98의3③",
  },
  unsold_98_5: {
    label: "§98의5 수도권 밖 미분양주택",
    // 시작일 = 법률 제10285호 부칙 제2조(2010.5.14. 이후 최초 계약, US-05). 계약일만 기준 — 취득일만 창 안인 통과 차단.
    windows: [[UNSOLD_98_5_CONTRACT_FROM, D("2011-04-30")]],
    basis: "contract_only",
    legalBasis: "조특법 §98의5②",
  },
  unsold_98_6: {
    label: "§98의6 준공후미분양주택",
    // 🔴 양도일 하한도 두지 않는다(사용자 결정 2026-11-09 — 부칙 제10631호 제4조에 「시행 후」 문언 없음,
    // `unsold-98-period-gates.ts` unsold_98_6 case 주석). 취득 2011.4.15. + 같은 기간(2011.5.10.) 양도도 주택 수에서 뺀다.
    // 매수자 취득기간 창 없음 (D5-01) — ①의 유일한 기한은 임대계약 체결일이고 ②에는
    // 취득기간 문언이 없다. 종전 [2011-03-29, 2011-12-31]은 ①1호(사업주체 2년 임대 후
    // 매수 ⇒ 아무리 빨라도 2013년 취득)를 구조적으로 탈락시켰다.
    windows: [],
    basis: "none",
    legalBasis: "조특법 §98의6②",
  },
  unsold_98_7: {
    label: "§98의7 미분양주택 (9억 이하)",
    windows: [[D("2012-09-24"), D("2012-12-31")]],
    basis: "acquisition_or_contract",
    legalBasis: "조특법 §98의7②",
  },
  unsold_98_8: {
    label: "§98의8 준공후미분양주택",
    windows: [[D("2015-01-01"), D("2015-12-31")]],
    basis: "contract_only", // 법 §98의8① — 취득일 기준 창 없음 (D4-09)
    legalBasis: "조특법 §98의8②",
  },
  unsold_99_2: {
    label: "§99의2 신축주택등",
    windows: [[D("2013-04-01"), D("2013-12-31")]],
    basis: "contract_only", // 법 §99의2① — 「최초로 매매계약을 체결하여 그 계약에 따라 취득」 (D4-09)
    legalBasis: "조특법 §99의2②",
  },
  new_99: {
    label: "§99 — 신축주택의 취득자에 대한 양도소득세의 감면",
    // 신축주택취득기간 — 비국민주택 ~1999.6.30 / 국민주택 ~1999.12.31 (법 §99①1호 괄호).
    // 감면 본판정 new-99.ts와 상수를 공유한다 (D3-08 — 두 소비 지점의 기준 분열 해소).
    windows: [[NEW_99_PERIOD_START, NEW_99_PERIOD_END]],
    nationalHousingWindows: [[NEW_99_PERIOD_START, NEW_99_PERIOD_END_NATIONAL]],
    basis: "acquisition_or_contract", // 1호=사용승인일 / 2호=매매계약일
    legalBasis: "조특법 §99②",
    transferDeadline: D("2007-12-31"), // 다른 주택을 2007.12.31까지 양도하는 경우만
  },
  new_99_3: {
    label: "§99의3 — 신축주택의 취득자에 대한 양도소득세의 과세특례",
    // 법 §99의3①「2001년 5월 23일부터 2003년 6월 30일까지의 기간」 —
    // 1호=매매계약+계약금 / 2호=사용승인. ②의 문언·양도시한은 §99②와 동일 (D4-06).
    windows: [[D("2001-05-23"), D("2003-06-30")]],
    basis: "acquisition_or_contract",
    legalBasis: "조특법 §99의3②",
    transferDeadline: D("2007-12-31"),
  },
  rental_97: {
    label: "§97 장기임대주택",
    windows: [],
    basis: "rental_start",
    rentalStartDeadline: D("2000-12-31"), // 법 §97① 「2000년 12월 31일 이전에 임대를 개시하여」
    legalBasis: RENTAL_HOUSE_COUNT_EXCLUSION.RENTAL_97,
    requirementsReason:
      "§97①의 임대주택 요건(같은 항 각 호의 국민주택 · 양도일 현재 사실상 임대주택 5호 이상 임대 — 같은 법 시행령 §97①, 국세청 재산46014-259) 충족이 확인되지 않았습니다.",
  },
  rental_97_2: {
    label: "§97의2 신축임대주택",
    // 법 §97의2①의 시한은 호마다 축이 다르다(1호 신축일 · 2호 매매계약일 — 1999.8.20~2001.12.31).
    // 임대개시일에는 종기가 없어 날짜 창으로 판정하지 않고 본 요건 확인에 둔다.
    windows: [],
    basis: "rental_start",
    legalBasis: RENTAL_HOUSE_COUNT_EXCLUSION.RENTAL_97_2,
    requirementsReason:
      "§97의2①의 신축임대주택 요건(같은 항 각 호의 국민주택 — 신축·매매계약 1999.8.20~2001.12.31 · 신축임대주택 1호 이상을 포함한 임대주택 2호 이상 임대 — 같은 법 시행령 §97의2①) 충족이 확인되지 않았습니다.",
  },
};

/** 임대개시일로 판정하는 조문(§97·§97의2) — ⑤ 입력 칸·④ 전송·⑧ 필수값이 같은 술어를 쓴다. */
export function usesRentalStartDate(article: string): boolean {
  return (SPECIAL_HOUSE_EXCLUSION_WINDOWS as Record<string, ExclusionWindow | undefined>)[article]?.basis === "rental_start";
}

/**
 * 명부 행 ⑥ 감면주택의 「최초 매매계약일」을 **필수**로 받는 조문인가(Q-19 · US-46) — ⑤ 라벨·⑧ 필수값이 같은 술어.
 * 계약일만 기준(§98의5·§98의8·§99의2)에 더해 「취득일 또는 계약일」 조문(§98·§98의2·§98의3·§98의7)도 포함한다.
 * §99·§99의3(유형별 기준일)·임대개시일 조문·기간 창 없는 §98의6은 각자 다른 칸이 정본이라 제외한다.
 */
export function requiresRowContractDate(article: string): boolean {
  const w = (SPECIAL_HOUSE_EXCLUSION_WINDOWS as Record<string, ExclusionWindow | undefined>)[article];
  if (!w) return false;
  return w.basis === "contract_only" || (w.basis === "acquisition_or_contract" && !usesNewHousingKind(article));
}

/** 취득기간을 **최초 매매계약일만**으로 판정하는 조문인가(§98의8·§99의2) — ⑤ 라벨·⑧ 필수값이 같은 술어. */
export function usesContractDateOnly(article: string): boolean {
  return (SPECIAL_HOUSE_EXCLUSION_WINDOWS as Record<string, ExclusionWindow | undefined>)[article]?.basis === "contract_only";
}


/** 선언이 아니라 **명부에서 도출**하는 조특법 의제 조문 — 조특법 §71의2① 인구감소지역주택(`population-decline-71-2.ts`). */
export type DerivedSpecialHouseExclusionArticle = "pop_decline_71_2";

export interface SpecialHouseExclusionEntryResult {
  article: SpecialHouseExclusionArticle | DerivedSpecialHouseExclusionArticle;
  /** 「모름」·미답·해석 미확보 때문에 불성립으로 본 도출 항목(§71의2) — 결론을 가를 때 확인 필요를 알린다. 선언 항목에는 없다. */
  unconfirmed?: boolean;
  /** §71의2①3호 — 시행령 미공포라 답과 무관하게 판정할 수 없는 후보. 명세·카드에는 싣지 않고 결론을 가를 때 확인 필요로만 알린다(`withoutDecreePending`). */
  pendingDecree?: boolean;
  /** 적용됐을 때 함께 알릴 안내(§71의2 과세특례신고서 제출 등) — 판정 메뉴 명세 라벨과 계산기 결과 카드에 붙는다. */
  notice?: string;
  /** 선언의 명부 행 id (있을 때만) */
  houseId?: string;
  articleLabel: string;
  eligible: boolean;
  reason?: string;
  legalBasis: string;
}

export interface SpecialHouseExclusionResolution {
  entries: SpecialHouseExclusionEntryResult[];
  /** 적격 감면주택 수 — 비과세(§89①3호) 판정 주택수에서 차감 */
  excludedCount: number;
}

/** 결과·명세에 실을 항목 — §71의2①3호 후보(시행령 대기)를 뺀다. 인구감소지역이 아닌 집에 특례 카드가 뜨지 않게 한다. */
export function withoutDecreePending(r: SpecialHouseExclusionResolution): SpecialHouseExclusionResolution {
  return { ...r, entries: r.entries.filter((e) => !e.pendingDecree) };
}

/**
 * 모드 2 — 보유 감면주택 N건 일괄 판정 (STEP 0.9 합류).
 * 비과세 판정 주택수만 제외 — 다주택 중과 주택수는 불변 (소령 §167의3 별개, R-D 선례).
 */
export function resolveSpecialHouseExclusions(
  exclusions: SpecialHouseExclusionInput[] | undefined,
  transferDate: Date,
): SpecialHouseExclusionResolution {
  if (!exclusions || exclusions.length === 0) return { entries: [], excludedCount: 0 };

  const entries: SpecialHouseExclusionEntryResult[] = exclusions.map((e) => ({
    ...evaluateSpecialHouseExclusion(e, transferDate),
    ...(e.houseId ? { houseId: e.houseId } : {}),
  }));

  return { entries, excludedCount: entries.filter((x) => x.eligible).length };
}

/**
 * 그 주택이 해당 조문 **제1항의 감면 요건**을 갖췄는가 — 선언의 취득기간·임대개시·본 요건 확인을 보되,
 * §99②·§99의3②의 「다른 주택을 2007년 12월 31일까지 양도하는 경우에만」(`transferDeadline`)은 보지 않는다.
 * 그 시한은 「소득세법」 §89①3호 적용(소유주택 의제)에만 붙은 요건이고 감면 자체의 요건이 아니다
 * (조특법 §99①·② MST 284389 실독) — 영 §167의3①5호 「…에 따라 양도소득세가 감면되는 주택」 판정용이다
 * (`surcharge-tax-incentive-house-link.ts`).
 */
export function meetsSpecialHouseReductionRequirements(e: SpecialHouseExclusionInput, transferDate: Date): boolean {
  return evaluateSpecialHouseReductionRequirements(e, transferDate).eligible;
}

/**
 * `meetsSpecialHouseReductionRequirements`의 항목 전체 — 불성립 사유와 「모름」·미답 때문인지(`unconfirmed`)를 함께 돌려준다.
 * 영 §167의3①5호 판정이 「모름」으로 불성립일 때 확인 필요를 알리는 재료다(`surcharge-tax-incentive-house-link.ts`).
 */
export function evaluateSpecialHouseReductionRequirements(
  e: SpecialHouseExclusionInput,
  transferDate: Date,
): SpecialHouseExclusionEntryResult {
  return evaluateSpecialHouseExclusion(e, transferDate, { ignoreTransferDeadline: true });
}

function evaluateSpecialHouseExclusion(
  e: SpecialHouseExclusionInput,
  transferDate: Date,
  opts: { ignoreTransferDeadline?: boolean } = {},
): SpecialHouseExclusionEntryResult {
  const w = SPECIAL_HOUSE_EXCLUSION_WINDOWS[e.article];
  const windows = e.isNationalHousing && w.nationalHousingWindows ? w.nationalHousingWindows : w.windows;
  const inWindow = (d: Date | undefined) =>
    d !== undefined && windows.some(([from, to]) => d.getTime() >= from.getTime() && d.getTime() <= to.getTime());

  if (!opts.ignoreTransferDeadline && w.transferDeadline && transferDate.getTime() > w.transferDeadline.getTime()) {
    return {
      article: e.article,
      articleLabel: w.label,
      eligible: false,
      reason: `${w.legalBasis}는 다른 주택을 ${fmtDate(w.transferDeadline)}까지 양도하는 경우에만 감면주택을 소유주택으로 보지 않습니다 — 양도일이 시한 이후입니다.`,
      legalBasis: w.legalBasis,
    };
  }
  // 시행일·「현재 미분양」 경계 게이트(US-17·US-22·US-75) — ignoreTransferDeadline(영 §167의3①5호 판정)에서도 무시하지 않는다
  const gateReason = specialHouseExclusionGateReason(e.article, {
    transferDate,
    houseContractDate: e.houseContractDate,
    houseAcquisitionDate: e.houseAcquisitionDate,
  });
  if (gateReason) return { article: e.article, articleLabel: w.label, eligible: false, reason: gateReason, legalBasis: w.legalBasis };
  if (w.basis === "rental_start") {
    const fail = evaluateRentalStart(e, w, transferDate);
    if (fail) return { article: e.article, articleLabel: w.label, eligible: false, reason: fail, legalBasis: w.legalBasis };
  }
  // §99·§99의3 — 호마다 기준일이 하나다(매수 = 최초 매매계약일 · 자기건설 = 사용승인일). «취득일 또는 계약일 중 하나만»은 NH-24 결함이었다.
  if (usesNewHousingKind(e.article)) {
    const fail = evaluateNewHousingKind(e, windows, w.legalBasis);
    if (fail) {
      return {
        article: e.article,
        articleLabel: w.label,
        eligible: false,
        reason: fail.reason,
        legalBasis: fail.legalBasis ?? w.legalBasis,
        ...(fail.unconfirmed ? { unconfirmed: true } : {}),
      };
    }
  }
  // 취득기간 창이 없는 조문(§98의6)은 날짜 판정을 건너뛴다 (D5-01) · 임대개시 조문은 위에서 판정했다 · §99·§99의3은 위에서 유형별로 판정했다
  if (w.basis !== "none" && w.basis !== "rental_start" && !usesNewHousingKind(e.article)) {
    const contractOnly = w.basis === "contract_only";
    const required = contractOnly ? e.houseContractDate : (e.houseAcquisitionDate ?? e.houseContractDate);
    if (!required) {
      return {
        article: e.article,
        articleLabel: w.label,
        eligible: false,
        reason: contractOnly
          ? "감면주택의 최초 매매계약일이 입력되지 않았습니다 (이 조문은 매매계약일만을 기준으로 취득기간을 판정합니다)."
          : "감면주택의 취득일 또는 매매계약일이 입력되지 않았습니다 (취득기간 판정에 필요).",
        legalBasis: w.legalBasis,
      };
    }
    const ok = contractOnly
      ? inWindow(e.houseContractDate)
      : inWindow(e.houseAcquisitionDate) || inWindow(e.houseContractDate);
    if (!ok) {
      return {
        article: e.article,
        articleLabel: w.label,
        eligible: false,
        reason: contractOnly
          ? "감면주택의 최초 매매계약일이 해당 조문의 취득기간 외입니다 (취득일은 기준이 아닙니다)."
          : "감면주택의 취득일·매매계약일이 해당 조문의 취득기간 외입니다.",
        legalBasis: w.legalBasis,
      };
    }
  }
  const inheritedFail =
    e.isInherited === true ? inheritedSpecialHouseReason(e) : e.acquiredByGift === true ? giftSpecialHouseReason(e) : undefined;
  if (inheritedFail) {
    return {
      article: e.article,
      articleLabel: w.label,
      eligible: false,
      reason: inheritedFail.message,
      legalBasis: w.legalBasis,
      ...(inheritedFail.unconfirmed ? { unconfirmed: true } : {}),
    };
  }
  if (e.requirementsConfirmed !== true) {
    return {
      article: e.article,
      articleLabel: w.label,
      eligible: false,
      reason: w.requirementsReason ?? "해당 조문의 본 요건(미분양 확인·최초계약·가액·면적 등) 충족이 확인되지 않았습니다.",
      legalBasis: w.legalBasis,
    };
  }
  return { article: e.article, articleLabel: w.label, eligible: true, legalBasis: w.legalBasis };
}

/** 상속 행 — §98 시리즈(§98의6 제외)·§99·§99의3 감면주택은 상속인의 소유주택에서 빠지지 않는다(US-06). */
function inheritedSpecialHouseReason(e: SpecialHouseExclusionInput): { message: string; unconfirmed?: boolean } | undefined {
  if (e.article === "unsold_98_6") return undefined;
  if (e.article === "new_99" || e.article === "new_99_3") {
    const gate = evaluateNew99AcquisitionGate({ article: e.article, acquisitionType: "from_builder", acquisitionCause: "inheritance" });
    return gate ? { message: gate.message } : undefined;
  }
  const r = unsold98AcquisitionCauseReason(e.article, "inheritance", {
    inheritedPresaleCompletedByHeir: e.inheritedPresaleCompletedByHeir,
  });
  return r ? { message: r.message, ...(r.unconfirmed ? { unconfirmed: true } : {}) } : undefined;
}

/** 증여 취득 행 — §98 시리즈 6조문(§98의6 포함 — 2호 예외는 상속에만)·§99·§99의3 감면주택은 소유주택에서 빠지지 않는다. */
function giftSpecialHouseReason(e: SpecialHouseExclusionInput): { message: string; unconfirmed?: boolean } | undefined {
  if (e.article === "new_99" || e.article === "new_99_3") {
    const gate = evaluateNew99AcquisitionGate({ article: e.article, acquisitionType: "from_builder", acquisitionCause: "gift" });
    return gate ? { message: gate.message } : undefined;
  }
  const r = unsold98AcquisitionCauseReason(e.article, "gift");
  // 행 ⑥(주택 수 제외)에서만 쓰는 경로라 배우자 지분 증여 예외(기준-2025-법규재산-0033)를 함께 안내한다 — 감면주택 자체의 양도 쪽 문구에는 붙이지 않는다.
  return r ? { message: `${r.message} ${SPOUSE_SHARE_GIFT_EXCEPTION_NOTE}` } : undefined;
}

/**
 * §97②·§97의2② — 임대개시일 판정. 실패 사유 문구, 통과면 `undefined`.
 *
 * 1. 임대개시일 필수.
 * 2. §97만 — 임대개시 ≤ 2000.12.31.(법 §97① 「2000년 12월 31일 이전에 임대를 개시하여」). 경계일 포함.
 * 3. **임대개시일 ≤ 양도일** — 국세청 재산46014-259(2001.03.10.): 「장기임대주택을 당해 내국인의 소유주택으로
 *    보지 않는 시점은 사실상 5호 이상의 주택임대를 개시한 때부터인 것」. ⇒ 5년 임대를 채우기 **전에도**
 *    임대를 개시한 뒤 양도한 다른 주택에는 의제가 작동한다(5년 경과는 요구하지 않는다 — 사용자 결정 2026-10-02).
 *    같은 날은 포함한다 — 「개시한 때부터」이고, 임대기간 기산일도 「주택의 임대를 개시한 날」(조특령 §97⑤1호,
 *    초일 산입)이다. 이 파일의 다른 날짜 창도 양 끝을 포함한다(`inWindow`).
 * 「사실상 5호 이상」(§97의2는 령 §97의2① 2호 이상)은 날짜로 보지 않고 본 요건 확인 토글로 받는다.
 */
function evaluateRentalStart(
  e: SpecialHouseExclusionInput,
  w: ExclusionWindow,
  transferDate: Date,
): string | undefined {
  const start = e.houseRentalStartDate;
  if (!start) return "임대주택의 임대개시일이 입력되지 않았습니다 (임대개시 시한·의제 시점 판정에 필요).";
  if (w.rentalStartDeadline && start.getTime() > w.rentalStartDeadline.getTime()) {
    return `${w.legalBasis}의 임대주택은 ${fmtDate(w.rentalStartDeadline)} 이전에 임대를 개시한 주택입니다 — 임대개시일이 그 이후입니다.`;
  }
  if (start.getTime() > transferDate.getTime()) {
    return "임대주택을 소유주택으로 보지 않는 시점은 임대를 개시한 때부터입니다(국세청 재산46014-259, 2001.03.10.) — 임대개시일이 양도일 이후입니다.";
  }
  return undefined;
}
