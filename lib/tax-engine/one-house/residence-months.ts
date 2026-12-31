/**
 * §154① 거주요건에 쓰는 **거주 개월** — 통산 규칙 모음 (`transfer-tax-exemption-holding.ts`에서 800줄 정책으로 분리, 이음매는 「거주 개월을 만드는 함수」).
 *
 * - `consolidateResidenceMonths` · `resolveExemptionResidenceMonths` — §154⑧3호 동일세대 상속 통산(증여 전 거주는 포함하지 않는다).
 * - `resolveExemptionRequirementResidenceMonths` — 위 값 + 증여 전 동일세대 거주 개월(결정 #38-7). **비과세 거주요건과 표2 대상 판정(거주 2년)이 읽는 값**이다(결정 #38-9).
 *   표2 **공제율**의 보유·거주기간은 이 값이 아니라 본인의 기간(상속개시일·증여일부터)이다.
 *
 * 하위 호환: `transfer-tax-exemption-holding.ts`가 앞의 두 함수를 재수출해 기존 import 경로(`transfer-tax-exemption`·`-requirements`·`-helpers`)는 무변경이다.
 * 이 파일은 그 파일의 **타입만** 가져온다(런타임 의존은 단방향).
 */
import { selfRebuildAggregation } from "./self-rebuild-aggregation";
import type { TransferTaxInput } from "../types/transfer.types";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { ResidenceReqInput } from "../transfer-tax-exemption-holding";
import { giftHouseholdPriorResidenceMonths, maxPriorResidenceMonthsBetween } from "./gift-household-basis";
import { landPartPriorResidenceMonths } from "../transfer-split-land-residence";

/**
 * §154⑧3호 통산 거주 개월 규칙 코어 — 최소입력 pure 헬퍼 (client·engine 공용 단일 소스).
 * 동일세대 상속이면 상속개시일 이후 실거주 + 상속개시 전 동일세대 통산 거주, 그 외에는 실거주만.
 * 겸용주택 API 어댑터(`transfer-tax-api-mixed-use.ts`)도 이 함수를 재사용해 규칙 중복을 없앤다
 * (`resolveExemptionResidenceMonths`가 10-필드 Pick 인자라 어댑터에서 직접 호출 불가한 것을 우회).
 */
export function consolidateResidenceMonths(
  residencePeriodMonths: number,
  opts: {
    acquisitionCause?: TransferTaxInput["acquisitionCause"];
    decedentSameHouseholdBeforeInheritance?: boolean;
    decedentCohabitationResidenceMonths?: number;
    /** 상속개시 전 동일세대 거주 개월 상한(`cohabitationResidenceMonthsCap`) — 있으면 그 값으로 자른다(2026-11 리뷰 D-12). */
    cohabitationCap?: number;
  },
): number {
  if (
    opts.acquisitionCause === "inheritance" &&
    opts.decedentSameHouseholdBeforeInheritance === true
  ) {
    const months = opts.decedentCohabitationResidenceMonths ?? 0;
    return residencePeriodMonths + (opts.cohabitationCap === undefined ? months : Math.min(months, opts.cohabitationCap));
  }
  return residencePeriodMonths;
}

/**
 * §154⑧3호 「상속개시 전에 상속인과 피상속인이 동일세대로서 거주하고 보유한 기간」의 상한 — 동일세대 개시일부터 상속개시일까지의 개월
 * (2026-11 리뷰 D-12 — 상한이 없어 999개월로 거주요건을 채웠다). 증여 전 동일세대 거주(`maxPriorResidenceMonthsBetween`)와 같은 셈.
 * 엔진 클램프·⑧(`cohabitationResidenceMonthsError`)·⑫ refine이 같은 값을 쓴다. 날짜가 없으면 `undefined`(⑧이 개시일을 먼저 받는다).
 */
export function cohabitationResidenceMonthsCap(
  start: Date | string | undefined,
  inheritanceDate: Date | string | undefined,
): number | undefined {
  // 화면 leaf(판정 카드 등)가 문자열 날짜로 엔진 입력을 만들어 부르는 경로가 있다 — 같은 값으로 읽는다.
  const s = toOptionalDate(start);
  const i = toOptionalDate(inheritanceDate);
  return s && i ? maxPriorResidenceMonthsBetween(s, i) : undefined;
}

/**
 * §154⑧3호 — 상속주택 자체 양도 시 (비과세 거주요건·§95② 표2 대상 판정용) 통산 거주 개월.
 * 동일세대 상속이면 상속개시일 이후 실거주(residencePeriodMonths) + 상속개시 전 동일세대 통산 거주
 * (decedentCohabitationResidenceMonths). 그 외에는 실거주만.
 * ⚠️ 대상 판정 전용 — 표2 "거주분 공제율"은 residencePeriodMonths(상속개시일부터 실거주)를 별도 사용
 *    (사전법령해석재산 2021-202: 통산은 표2 대상 판정 한정, 공제율은 상속개시일 기산).
 * 두 기간은 disjoint(상속개시 이전/이후)라 단순 합산이 정확.
 *
 * ⚠️ **비주택 → 주택 용도변경(§154⑤ 단서)이면 통산하지 않는다.** §154⑧3호는
 *    "**상속받은 주택**으로서"가 전제라 상속개시 당시 주택이어야 하는데, 용도변경 토글이
 *    켜졌다는 것은 취득 당시 비주택이었다는 뜻이다 — C-8이 이중으로
 *    (`transfer-tax-validate-usage-conversion.ts` · `usage-period-info.ts`)
 *    용도변경일 > 취득일을 강제하고, 상속의 취득일은 **상속개시일**이기 때문이다
 *    (피상속인 취득일은 `decedentAcquisitionDate` 별도 필드).
 *    ⇒ 통산 요건 자체가 성립하지 않는다. 「명문 부재 = 유리」는 **불리한 적용을 막는 원칙**이지
 *      **없는 혜택을 만드는 근거가 아니다**.
 *    설계: `docs/02-design/features/non-housing-to-housing-conversion-inheritance-c21.plan.md` D-1
 *
 * 게이트를 `consolidateResidenceMonths`가 아니라 여기에 둔 이유 — 그쪽은 호출부가 인자를
 * 직접 넘기는 최소입력 헬퍼라 6개 호출부의 인자 동일성에 의존하게 된다. 여기서는
 * `ResidenceReqInput`이 이미 담고 있는 필드로 **내부 도출**해 호출부가 값을 고를 여지를 없앤다.
 * (겸용주택 어댑터가 `consolidateResidenceMonths`를 직접 호출하지만, 그 경로는
 *  `nonHousingToHousingConversion`을 아예 전달하지 않고 C-14가 조합을 차단해 우회가 불가능하다.)
 *
 * ⭐ **여기 들어오는 `residencePeriodMonths`는 이미 클램프된 값**이다(API 변환 계층
 *    `clampResidenceToHousingPeriod` — 주거용 사용일 이전 거주를 잘라냈다). 그 클램프의 근거는
 *    **§154① 괄호의 「그 보유기간 중 거주기간이 2년 이상」 + §154⑤ 단서**(그 보유기간을
 *    주거용 사용일부터로 재정의)다 — 문언 그대로이지 창작이 아니다.
 *    종전 계획서 R-G의 「명문 없는 불리 적용」 서술은 ①의 「그 보유기간 중」을 놓친 것이었다.
 *    세액 anchor: `non-housing-to-housing-conversion.engine.test.ts` R-G-1~R-G-3.
 */
export function resolveExemptionResidenceMonths(input: ResidenceReqInput): number {
  if (input.nonHousingToHousingConversion) return input.residencePeriodMonths;
  return (
    consolidateResidenceMonths(input.residencePeriodMonths, {
      ...input,
      cohabitationCap: cohabitationResidenceMonthsCap(input.decedentCohabitationHoldingStartDate, input.acquisitionDate),
    }) + (selfRebuildAggregation(input)?.residenceMonths ?? 0) // §154⑧1호
  );
}

/**
 * §154① **비과세 거주요건**과 §95② **표2 대상 판정**(시행령 §159의4 — 보유기간 중 거주기간 2년 이상)에 쓰는 거주 개월
 * = §154⑧3호 통산값(`resolveExemptionResidenceMonths`) + 증여 전 동일세대 거주 개월 (결정 #38-7 · #38-9).
 *
 * 증여받은 주택을 증여자와 계속 같은 세대로 보유한 것으로 확인된 경우(`giftHouseholdConsolidationStart`)에만 증여 전 거주 개월을 더한다 —
 * 보유기간 통산(`giftHouseholdHoldingStart`)과 같은 성립 조건이다. 두 기간은 증여일을 경계로 겹치지 않아 단순 합산이 정확하다.
 * 동일세대원으로서 **함께 거주한 기간만** 통산한다 — 증여자의 거주기간이 무조건 통산되는 것이 아니다.
 *
 * 🔴 **표2 공제율(보유기간별·거주기간별 공제율) 계산에는 이 함수를 쓰지 않는다** — 그쪽은 본인의 보유·거주기간이고 기산일은
 *    상속개시일·증여일이다(`residencePeriodMonths`·취득일). 대상 판정과 공제율을 같은 값으로 읽으면 공제율이 늘어난다.
 *
 * 근거(표2): 사전-2025-법규재산-0506(2025.6.25.) — 질의1: 표2 적용 여부 판단 시 동일세대원으로서 보유·거주한 기간 통산 /
 *   질의2: 공제율 계산 시 피상속인·증여자의 기간 통산 안 함(상속개시일·증여받은 날부터 실제 거주한 기간). 상속은 사전-2021-법령해석재산-202도 같다.
 * 근거(비과세): 서면인터넷방문상담4팀-912(2005.6.10.) — 동일세대원에게 증여한 뒤 수증자가 양도하면 증여자의 보유기간 및 거주기간을 통산해 비과세 여부를 판정.
 * ⚠️ 비과세 쪽 회신은 배우자 지분 증여를 다룬 2005년 사안이라 주택 전부 증여·현행 조정대상지역 거주요건의 정면 해석은 확인하지 못했다.
 */
export function resolveExemptionRequirementResidenceMonths(input: ResidenceReqInput): number {
  return resolveExemptionResidenceMonths(input) + giftHouseholdPriorResidenceMonths(input.giftHouseholdBasis);
}


/**
 * §95② **표2 대상 판정**(시행령 §159의4 — 보유기간 중 거주기간 2년 이상)에만 쓰는 거주 개월
 * = 비과세 거주요건 값(`resolveExemptionRequirementResidenceMonths`) + 건물 증여 전 동일세대 거주 개월(`landPartPriorHouseholdResidenceMonths` — 서면-2025-법규재산-4289).
 *
 * 4289는 「[표2]의 공제를 적용하는 경우」를 전제로 부수토지의 거주기간별 공제율을 정한다 — 건물 증여 전 같은 세대 거주가 없으면 표1로 떨어져 그 전제가 서지 않으므로
 * 대상 판정에도 같은 개월을 더한다(사전-2025-법규재산-0506 질의1과 같은 방향).
 *
 * 🔴 **비과세 거주요건(§154①)·§155⑳ 요건에는 쓰지 않는다**(4289는 공제율만 다룬다 — 계획서 Q-3·V-5). 그쪽 소비처는 `resolveExemptionRequirementResidenceMonths`를 그대로 읽는다.
 * 표2 **공제율**의 토지 파트 거주 연수는 이 값이 아니라 `본인 거주 + 새 개월`(`transfer-tax-lthd.ts`의 토지 전용 클로저)이다.
 * 함께 양도한 부수토지 카드는 짝 주택을 배우자에게 증여받았으면 그 주택의 증여 전 거주도 더한다 — 대상 판정은 주택과 딸린 토지가 한 결론이다(한 자산의 토지 파트와 같다).
 * 새 입력이 없으면 `resolveExemptionRequirementResidenceMonths`와 값이 같다.
 */
export function resolveTable2SubjectResidenceMonths(input: ResidenceReqInput & Pick<TransferTaxInput, "appurtenantHouseVerdict">): number {
  return resolveTable2SubjectBaseResidenceMonths(input) + landPartPriorResidenceMonths(input) + (input.appurtenantHouseVerdict?.houseSpouseGift?.priorResidenceMonths ?? 0);
}

/**
 * 표2 대상 판정의 기본값 — 비과세 거주요건 값에서 원조합원의 헐린 주택 거주를 뺀다. 청산금 납부분은 신축주택 거주만으로 판정하는데
 * (대법원 2025두34147) 「주택」 입력은 기존 건물분과 나누지 않으므로 더하지 않고, 갈리면 확인 필요를 낸다. 자가 재건축은 그대로 더한다.
 */
export function resolveTable2SubjectBaseResidenceMonths(input: ResidenceReqInput): number {
  const member = !input.nonHousingToHousingConversion && input.selfRebuiltHouse?.originalMember;
  return resolveExemptionRequirementResidenceMonths(input) - (member ? (selfRebuildAggregation(input)?.residenceMonths ?? 0) : 0);
}
