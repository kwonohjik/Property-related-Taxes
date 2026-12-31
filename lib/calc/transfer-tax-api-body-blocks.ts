/**
 * `callTransferTaxAPI` body 조립 블록 — ④⑬ 전송 페이로드 4군
 *
 * transfer-tax-api.ts 800줄 정책에 따라 분리(2026-08-04, Phase A-0).
 * 각 함수는 body에 그대로 spread되는 **부분 객체**를 반환한다 —
 * 조건 미충족 시 `{}`를 반환해 필드를 아예 보내지 않는다(Zod optional 계약).
 * 선례: `buildReplacementHousePayload`(transfer-tax-api-helpers.ts).
 */
import { phdPriorInputs } from "@/lib/calc/phd-same-sum";
import { resolvePhdProviso } from "@/lib/calc/phd-same-sum";
import { footprintExtensionPayload } from "./house-footprint-extension";
import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TemporaryTwoHouseDelayReason } from "@/lib/tax-engine/types/transfer.types";
import { getFilingDeadline, isAllBurdenedGift } from "@/lib/calc/filing-deadline";
import { deriveStatutoryDeadline } from "@/lib/calc/transfer-amendment-helpers";
import { derivePre1990PlainHousePhdLandPricePerSqmAtAcq } from "@/lib/calc/transfer-pre1990-phd-bridge";
import { deriveOneHouseFactsFromHouses } from "@/lib/calc/one-house-row-facts";
import { isHousingLike } from "@/lib/calc/housing-like-asset";
import { housesOwnedAtTransfer, resolveTemporaryTwoHouse } from "@/lib/calc/household-house-count";
import type { TemporaryTwoHouseDates } from "@/lib/calc/household-house-count";
import { toTemporaryTwoHouseEraFacts } from "@/lib/calc/temporary-two-house-era-facts";
import { eraFormWithOriginDates } from "@/lib/calc/temporary-two-house-era-facts";
import { declaredNewHouseOriginOf } from "@/lib/calc/declared-new-house-origin";
import { householdFactsAssetOf } from "./household-facts-asset";
import { readMarriageNewAcquisition } from "@/lib/tax-engine/spouse-holding-at-transfer";
import { sameDayPriorAcquisitionDates } from "./spouse-holding-scope";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { phdPayloadActive } from "./phd-toggle-scope";
import { unpaidTaxPayload } from "./transfer-unpaid-tax-mode";
import { originalLocalTaxPayload, ruralSurtaxAmountPayload } from "./transfer-unpaid-tax-mode";
import { temporaryTwoHouseCandidateExcludedIds } from "./temp-two-house-candidate-exclusion";
import { rentalResidenceCandidateHouseIds } from "./temp-two-house-candidate-exclusion";
import { exemptionCountExcludedHouseIds } from "./temp-two-house-candidate-exclusion";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { mergeContextOf } from "@/lib/calc/merge-house-origin";
import { sellingHousePreviousDateOverride } from "@/lib/calc/selling-house-origin-scope";
import { resolveTempTwoHouseNewHouseSigunguCode } from "./temp-two-house-new-house-sigungu";

/**
 * ④⑬ 기한 후 신고 감면 축 — 「국세기본법」 §48②2호·§48②3호라목 (🔴 G-05)
 *
 * **무신고(§47의2)에만 싣는다.** 두 조문 모두 「제47조의2에 따른 가산세만 해당」이고,
 * 과소신고는 §48②**1호**(수정신고 — `amendment` 블록)가 담당한다.
 *
 * 세 날짜는 모두 **이미 있는 폼 값에서 파생**한다(신규 입력은 배제 토글 하나뿐):
 *   · 법정신고기한 = 예정신고기한 `getFilingDeadline` (소득세법 §105①1호·3호)
 *   · 실제 신고일  = `form.filingDate`
 *   · 확정신고기한 = `deriveStatutoryDeadline` (소득세법 §110① — 다음 해 5월 31일)
 *
 * 🔑 파생을 새로 짜지 않고 **기존 두 헬퍼를 그대로 재사용**한다 — `derivePenaltyFields`
 *    (양도일·신고일 자동 전이)·수정신고 경로와 같은 단일 소스라야 화면이 말하는 기한과
 *    payload 의 기한이 갈리지 않는다.
 *
 * 🔑 **단건과 다건이 같은 함수를 부른다.** 리뷰 G-11 이 정확히 「단건 빌더는 싣는데 다건
 *    빌더만 빠뜨린」 결함이었다 — 같은 규칙을 두 번 쓰지 않는다.
 */
export function buildLateFilingPayload(form: TransferFormData): object {
  if (form.filingType !== "none" || !form.transferDate || !form.filingDate) return {};
  return {
    lateFiling: {
      statutoryDeadline: getFilingDeadline(form.transferDate, isAllBurdenedGift(form.assets)),
      actualFilingDate: form.filingDate,
      finalReturnDeadline: deriveStatutoryDeadline(form.transferDate),
      priorAssessmentNotified: form.lateFilingNotified ?? false,
    },
  };
}

/** ④⑬ §155⑤ 일시적 2주택 · §155⑧ 수도권 밖 부득이 · §155⑦ 농어촌주택 (FLAT → nested) */
/** §155⑯·⑱ 위젯(`TempTwoHouseDeadlineExceptionInputs`)이 읽고 쓰는 필드 — 양도세 폼(`TransferFormData`)과 같은 이름 */
export type TempTwoHouseDeadlineExceptionFields = {
  publicInstitutionRelocation: boolean;
  relocatedInstitutionJibun: string;
  relocatedSigunguCode: string;
  newHouseJibun: string;
  newHouseSigunguCode: string;
  disposalDelayReason: string;
  /** §155⑱ 「해당 각 호의 매각 등의 방법으로 양도」 — 2022-02-15 전 양도분의 요건. 옛 record에는 없다(미확인 = 불성립) */
  disposalDelayDisposedByThatMethod?: boolean;
};

/**
 * §155① 처분기한 예외 — §155⑯(처분기한 5년 + 1년 요건 면제) · §155⑱(처분 지연 사유) 본문 조각.
 * 양도세 계산기·판정 메뉴 ④(`buildHouseholdSpecialPayload`)와 증여세 부담부증여 경로 ④가 같이 쓴다(E-1 한계 G3).
 */
export function buildTempTwoHouseDeadlineExceptionFacts(f: {
  publicInstitutionRelocation?: boolean;
  relocatedSigunguCode?: string;
  newHouseSigunguCode?: string;
  disposalDelayReason?: string;
  disposalDelayDisposedByThatMethod?: boolean;
}): object {
  return {
    // §155⑯ — 처분기한 5년 + 1년 요건 면제. false는 보내지 않는다(Zod optional).
    ...(f.publicInstitutionRelocation
      ? {
          publicInstitutionRelocation: true,
          // 연접 판정 코드 — 둘 다 있을 때만 자동 판정된다(엔진이 한쪽만 있으면 자기선언 유지).
          ...(f.relocatedSigunguCode ? { relocatedSigunguCode: f.relocatedSigunguCode } : {}),
          ...(f.newHouseSigunguCode ? { newHouseSigunguCode: f.newHouseSigunguCode } : {}),
        }
      : {}),
    // §155⑱ — 빈 문자열은 "해당 없음"이므로 미전송.
    ...(f.disposalDelayReason
      ? {
          disposalDelayReason: f.disposalDelayReason as TemporaryTwoHouseDelayReason,
          // 사유가 있을 때만(방법 선언은 사유에 딸린 사실) — false·미선언은 보내지 않는다(= 미확인).
          ...(f.disposalDelayDisposedByThatMethod ? { disposalDelayDisposedByThatMethod: true } : {}),
        }
      : {}),
  };
}

/** §155④⑤ 합가 위젯(`MergeDateSection`)이 읽고 쓰는 필드 — 양도세 폼과 증여세 부담부증여 폼이 같은 이름으로 갖는다 */
export type MergeDateFields = Pick<
  TransferFormData,
  "marriageDate" | "parentalCareMergeDate" | "parentalCareParentAge" | "isFirstTransferredInMerge"
>;

/**
 * 동거봉양 합가 ④ 조각 — 합가일 + 직계존속 연령 선언(결정 #9). **세 생산 지점(계산기 단건 · 다건 · 판정 메뉴 · 증여 부담부)이 이 leaf
 * 하나를 쓴다** — 한쪽만 연령 키를 빠뜨리면 그 경로는 늘 「모름 → 불성립」이 된다(`feedback_leaf_unification_leaves_one_handwritten_predicate`).
 * 빈 문자열(미선택)은 키를 만들지 않는다 — 엔진이 `undefined`를 모름으로 읽는다.
 */
export function buildParentalCareMergeFact(
  mergeDate: string | undefined,
  parentAge: string | undefined,
): { parentalCareMerge?: { mergeDate: string; parentAge?: "over_60" | "care_benefit" | "none" } } {
  if (!mergeDate) return {};
  const age = parentAge === "over_60" || parentAge === "care_benefit" || parentAge === "none" ? parentAge : undefined;
  return { parentalCareMerge: { mergeDate, ...(age ? { parentAge: age } : {}) } };
}

/**
 * ④ MHS2612-MS-15 — `marriageMerge` 와이어 조각의 **단일 생산 지점**(계산기·다건·판정 메뉴 공용).
 * - `newAcquisitionSinceMarriage`: 응답이 있으면 **게이트 없이** 싣는다(0-6 — 쓸지 말지는 엔진 게이트 한 곳이 정한다). 깨진 값은 싣지 않는다
 *   (⑫ 400을 피하는 쪽이 안전측 — 미응답과 같은 의미다).
 * - `sameDayPriorAcquisitionDates`: 명부에서 빠진 「같은 날 먼저 양도」 행 중 혼인 뒤 취득분의 취득일(사용자 입력 칸이 아니라 명부 행에서 계산).
 *   `primaryKind`가 없으면 `assets`·`assetSplitMode`로 세대 기준 자산을 도출한다 — ④ 명부(`buildHousesPayload`)가 쓰는 자산과 같다.
 */
export function marriageMergeFact(f: {
  marriageDate?: string;
  marriageNewAcquisition?: string;
  houses?: readonly HouseEntry[];
  transferDate?: string;
  assets?: readonly AssetForm[];
  assetSplitMode?: TransferFormData["assetSplitMode"];
  primaryKind?: string;
}): object {
  if (!f.marriageDate) return {};
  const primaryKind =
    f.primaryKind ?? (householdFactsAssetOf(f.assets, f.assetSplitMode) ?? f.assets?.[0])?.assetKind;
  const answer = readMarriageNewAcquisition(f.marriageNewAcquisition);
  const dates = sameDayPriorAcquisitionDates(f.houses, f.transferDate, primaryKind, f.marriageDate);
  return {
    marriageMerge: {
      marriageDate: f.marriageDate,
      ...(answer ? { newAcquisitionSinceMarriage: answer } : {}),
      ...(dates.length > 0 ? { sameDayPriorAcquisitionDates: dates } : {}),
    },
  };
}

/**
 * 「소득세법 시행령」 §155④(동거봉양)·⑤(혼인) 합가 — 본문 조각. 양도세 계산기 ④와 증여세 부담부증여 경로 ④가
 * 같이 쓴다(E-1 한계 G4). 빈 날짜·false는 싣지 않는다.
 */
export function buildMergeFacts(f: {
  marriageDate?: string;
  marriageNewAcquisition?: string;
  houses?: readonly HouseEntry[];
  transferDate?: string;
  assets?: readonly AssetForm[];
  assetSplitMode?: TransferFormData["assetSplitMode"];
  parentalCareMergeDate?: string;
  parentalCareParentAge?: string;
  isFirstTransferredInMerge?: boolean;
}): object {
  return {
    ...marriageMergeFact(f),
    ...buildParentalCareMergeFact(f.parentalCareMergeDate, f.parentalCareParentAge),
    ...(f.isFirstTransferredInMerge ? { isFirstTransferredInMerge: true } : {}),
  };
}

/**
 * §155① 두 날짜의 **단일 생산 지점**(계산기). 명부에서 신규주택을 도출하고, 도출이 성립하지 않을
 * 때만 종전 flat 필드로 폴백한다 — 규칙과 근거는 `resolveTemporaryTwoHouse` 주석 참조.
 * ④ 변환과 ⑧ 검증(신규 주택 행의 취득 경위 필수)이 **같은 도출**을 읽는다.
 */
export function deriveCalcTemporaryTwoHouse(form: TransferFormData, primary: AssetForm | undefined) {
  return resolveTemporaryTwoHouse({
    primaryKind: primary?.assetKind,
    // 양도 주택이 기존주택의 연장이면 헐기 전 주택 취득일이 종전주택 취득일이다(결정 #43 하위 2 · ⑤⑧과 같은 leaf).
    primaryAcquisitionDate: sellingHousePreviousDateOverride(primary, form.houses?.length) ?? primaryAcquisitionDateOf(primary),
    houses: form.houses,
    transferDate: form.transferDate,
    legacyPrecedence: form.legacyHouseCountPrecedence === true,
    declaredSpecial: form.temporaryTwoHouseSpecial === true,
    declaredNewHouseDate: form.newHouseAcquisitionDate,
    declaredNewHouseOrigin: declaredNewHouseOriginOf(form), // 결정 #43-3 — 직접 선언 경로의 신규 주택 경위(미답 = not_collected)
    mergeContext: mergeContextOf(form), // D8 — 합가 세대는 같은 쪽 안에서 짝을 고른다
    excludedHouseIds: temporaryTwoHouseCandidateExcludedIds(form),
    rentalResidenceHouseIds: rentalResidenceCandidateHouseIds(form),
  });
}

/**
 * 엔진 `temporaryTwoHouse` 본문 — 도출한 짝 하나를 싣는 모양(§155⑯·⑱ 기한 예외 · ①2호 era 사실 · 신규 주택 행·경위).
 * 계산기·판정 메뉴의 엔진 입장 짝과 판정 메뉴 양론 반대 입장 짝(`contestedTemporaryTwoHouse` · 2026-11 리뷰 D-79)이 같은 모양으로 싣는다.
 */
export function temporaryTwoHousePayloadOf(form: TransferFormData, tempTwoHouse: TemporaryTwoHouseDates): object {
  return {
    previousAcquisitionDate: tempTwoHouse.previousAcquisitionDate,
    newAcquisitionDate: tempTwoHouse.newAcquisitionDate,
    // §155⑯·⑱ — 증여세 부담부증여 경로와 공용 leaf(E-1 한계 G3). 신규 주택 소재 시·군은 명부 행 주소가 정본(C-1).
    ...buildTempTwoHouseDeadlineExceptionFacts({
      ...form,
      newHouseSigunguCode: resolveTempTwoHouseNewHouseSigunguCode(
        form.newHouseSigunguCode,
        tempTwoHouse.newHouseRegionCode,
      ),
    }),
    // §155①2호 — 신규 취득 당시 두 주택의 조정 여부·계약일·전입·임차인 단서 (OH-01 A2b).
    //   ⑤ 판정 카드와 같은 leaf로 편다. 신규 주택 코드는 명부 행에서만 온다.
    ...toTemporaryTwoHouseEraFacts(
      // 권리 유래 신규 주택은 §155①1호 괄호의 「권리 취득」 시점을 행의 권리 취득일로 본다 — 폼 전역 계약일 칸은 그 행에 쓰지 않는다(결정 #43).
      eraFormWithOriginDates(form, tempTwoHouse.newHouseOrigin),
      tempTwoHouse.newHouseRegionCode,
      tempTwoHouse.newHouseInDesignatedDistrict,
      tempTwoHouse.previousHouse,
    ),
    // ④⑬ 명부에서 도출한 신규 주택 행 — 엔진이 그 행의 동일세대 상속 여부를 본다(D-76 · 사전-2023-법규재산-0464).
    ...(tempTwoHouse.newHouseRowId ? { newHouseRowId: tempTwoHouse.newHouseRowId } : {}),
    // 신규 주택 취득 경위(분양권·조합원입주권 유래 갈래) — 명부 행의 답, 직접 선언 경로는 `not_collected`(결정 #43 · G6-4).
    ...(tempTwoHouse.newHouseOrigin ? { newHouseOrigin: tempTwoHouse.newHouseOrigin } : {}),
  };
}

export function buildHouseholdSpecialPayload(form: TransferFormData, primary: AssetForm): object {
  const tempTwoHouse = deriveCalcTemporaryTwoHouse(form, primary);

  return {
  ...(tempTwoHouse
    ? {
        temporaryTwoHouse: temporaryTwoHousePayloadOf(form, tempTwoHouse),
      }
    : {}),
  // ④⑬ §155⑧ 수도권 밖 부득이 주택 FLAT → nested. 해소일은 미입력 시 미전송(= 미해소).
  // ④⑬ §155⑧은 아래 도출 블록이 담당한다(D-6 4 · 행 정본 + 레거시 폴백).
  /**
   * ④⑬ §155⑥1호 국가유산주택 — 요건이 boolean 하나(2·3호 삭제). false는 보내지 않는다.
   *
   * D-6: **정본은 명부 행**(`oneHouseCulturalHeritage`)이고 세대 단위 스칼라는 **레거시 폴백**이다.
   * 행 표시가 없는 옛 record는 스칼라를 그대로 써 **저장 당시와 같은 세액**을 낸다(OH-21).
   */
  ...(() => {
    // 주택 계열이 아닌 자산 양도는 명부와 같이 싣지 않는다 — 계산기 ⑧(`rosterSent`)이 이 사실의 답을 요구하지 않는 것과 같은 술어다.
    if (!isHousingLike(primary.assetKind)) return {};
    /**
     * D-6 — §155⑥1호·§155⑦은 **정본이 명부 행**이고 세대 단위 스칼라는 **레거시 폴백**이다.
     * 행 표시가 없는 옛 record는 스칼라를 그대로 써 **저장 당시와 같은 세액**을 낸다(OH-21).
     *
     * ⚠️ 유형별로 무의미한 필드를 싣지 않는 규약은 `toRuralPayload`가 이어받았다
     *    (상속 유형에 귀농 대지면적을 실어 보내면 조용한 오판정이 된다).
     */
    const derived = deriveOneHouseFactsFromHouses(housesOwnedAtTransfer(form.houses, form.transferDate, form.assets?.[0]?.assetKind), {
      culturalHeritageHouseSpecial: form.culturalHeritageHouseSpecial,
      ...(form.unavoidableOutsideCapitalSpecial
        ? {
            unavoidableOutsideCapitalHouse: {
              reason: form.unavoidableOutsideCapitalReason as
                | "study"
                | "work"
                | "illness"
                | "other",
              // 미입력 = 미해소 ⇒ 키를 만들지 않는다(기한 미기산 — 계획서 W-1).
              ...(form.unavoidableOutsideCapitalResolvedDate
                ? { resolvedDate: form.unavoidableOutsideCapitalResolvedDate }
                : {}),
            },
          }
        : {}),
      ...(form.ruralHouseSpecial && form.ruralHouseKind
        ? {
            ruralHouse: {
              kind: form.ruralHouseKind as "inherited" | "farm_exit" | "return_to_farm",
              isOutsideCapitalEupMyeon: form.ruralHouseOutsideCapitalEupMyeon,
              ...(form.ruralHouseKind === "inherited"
                ? { decedentResidenceYears: parseFloat(form.ruralHouseDecedentResidenceYears) || 0 }
                : {}),
              ...(form.ruralHouseKind === "farm_exit"
                ? { ownerResidenceYears: parseFloat(form.ruralHouseOwnerResidenceYears) || 0 }
                : {}),
              ...(form.ruralHouseKind === "return_to_farm"
                ? {
                    ...(form.ruralHouseAcquisitionDate
                      ? { acquisitionDate: form.ruralHouseAcquisitionDate }
                      : {}),
                    isHighPriceAtAcquisition: form.ruralHouseHighPriceAtAcquisition,
                    // 빈 칸은 키를 싣지 않는다 — 0㎡로 읽으면 ⑩3호(660㎡ 이내)를 조용히 통과한다(결정 #44). 새 ⑩4호·⑪ 키도 없다 → 엔진이 불성립.
                    ...(Number.isFinite(parseFloat(form.ruralHouseLandAreaSqm))
                      ? { landAreaSqm: parseFloat(form.ruralHouseLandAreaSqm) }
                      : {}),
                    wholeHouseholdMoved: form.ruralHouseWholeHouseholdMoved,
                  }
                : {}),
            },
          }
        : {}),
    }, form.transferDate,
    // NH-12 — 이미 주택 수에서 빠진 행(조특법 §99의4 등 · §155②③ 상속주택)은 §155⑥⑦⑧ 상대방으로 싣지 않는다. 판정 메뉴·거울과 같은 집합.
    exemptionCountExcludedHouseIds(form));
    return {
      ...(derived.culturalHeritageHouse ? { culturalHeritageHouse: true } : {}),
      ...(derived.culturalHeritageHouseId ? { culturalHeritageHouseId: derived.culturalHeritageHouseId } : {}),
      ...(derived.ruralHouse ? { ruralHouse: derived.ruralHouse } : {}),
      ...(derived.unavoidableOutsideCapitalHouse
        ? { unavoidableOutsideCapitalHouse: derived.unavoidableOutsideCapitalHouse }
        : {}),
    };
  })(),
  };
}

/** ⑬ 무신고·과소신고 가산세 · 납부지연 가산세 · 수정신고(경정) — 「국세기본법」 §45·§48 */
export function buildPenaltyAmendmentPayload(form: TransferFormData): object {
  return {
  // 수정신고 모드에서는 무신고/과소신고 가산세 블록을 전송하지 않음 (상호배타)
  ...(!form.amendmentMode && form.enablePenalty && form.filingType !== "correct"
    ? {
        filingPenaltyDetails: {
          determinedTax: 0,
          reductionAmount: 0,
          priorPaidTax: parseAmount(form.priorPaidTax),
          /**
           * 🔴 G-10: **신고 유형별 게이트.** ⑤ UI 는 이 두 칸을 조건부로만 노출하는데
           * (`Step6.tsx` — 당초 신고세액은 과소·초과환급, 환급세액은 초과환급에서만)
           * ④ 변환은 유형과 무관하게 무조건 실어 **stale 값이 가산세 base 를 움직였다**.
           *
           * 실측(토지 10억/2억 무신고, 기준금액 211,650,000 · 가산세 42,330,000):
           *   · `originalFiledTax` 1억 잔존 → 22,330,000 (**20,000,000 과소**)
           *   · `excessRefundAmount` 5천만 잔존 → 52,330,000 (**10,000,000 과대**)
           * 「무신고납부세액」(국세기본법 §47의2①)은 「그 신고로 납부하여야 할 세액」이고
           * 당초 신고세액을 빼라는 문언이 없다.
           *
           * 🔑 도달 경로는 라디오 전환만이 아니다 — `lib/calc/filing-deadline.ts`의
           *    `derivePenaltyFields`가 양도일·신고일 변경만으로 `filingType`을 자동 전이시킨다.
           * 형제 축(주식)은 이미 ④·⑤ 양쪽에서 막는다(`stock-transfer-tax-api.ts`).
           */
          originalFiledTax:
            form.filingType === "under" || form.filingType === "excess_refund"
              ? parseAmount(form.originalFiledTax)
              : 0,
          excessRefundAmount:
            form.filingType === "excess_refund" ? parseAmount(form.excessRefundAmount) : 0,
          interestSurcharge: parseAmount(form.interestSurcharge),
          // 빈 문자열이면 키 자체를 넣지 않는다 — 미입력 = 전액 부정(종전 동작).
          // 0 은 「부정행위분이 없다」는 유효한 선언이라 0도 보낸다.
          ...((form.fraudulentPortion ?? "").trim() !== ""
            ? { fraudulentPortion: parseAmount(form.fraudulentPortion) }
            : {}),
          filingType: form.filingType,
          penaltyReason: form.penaltyReason,
          ...buildLateFilingPayload(form),
        },
      }
    : {}),
  ...(!form.amendmentMode && form.enablePenalty && form.paymentDeadline
    ? {
        delayedPaymentDetails: {
          // PEN-C — 모드를 함께 싣는다(auto는 값 0). 다건 ④와 같은 leaf.
          ...unpaidTaxPayload(form),
          // NH-38 — 기납부 농특세(빈 값 = 0 → 키 생략)
          ...ruralSurtaxAmountPayload("paidRuralSurtax", form.priorPaidRuralSurtax),
          paymentDeadline: form.paymentDeadline,
          actualPaymentDate: form.actualPaymentDate || undefined,
        },
      }
    : {}),
  // 수정신고(경정) — 국세기본법 §45·§48
  ...(form.amendmentMode
    ? {
        amendment: {
          correctionKind: form.correctionKind,
          originalDeterminedTax: parseAmount(form.originalDeterminedTax),
          // NH-39 — 당초 농특세(빈 값 = 0 → 키 생략)
          ...ruralSurtaxAmountPayload("originalRuralSurtax", form.originalRuralSurtax),
          ...originalLocalTaxPayload(form.originalLocalDeterminedTax),
          // [F6] 경정청구(refund)는 가산세 없음 → 플래그 강제 false(stale 누출 차단)
          applyUnderReportingPenalty:
            form.correctionKind === "refund_claim" ? false : form.applyUnderReportingPenalty,
          underReportingReason: form.underReportingReason,
          underReductionMode: form.underReductionMode,
          ...(form.statutoryFilingDeadline ? { statutoryFilingDeadline: form.statutoryFilingDeadline } : {}),
          ...(form.amendedFilingDate ? { amendedFilingDate: form.amendedFilingDate } : {}),
          priorAssessmentNotified: form.priorAssessmentNotified,
          applyLatePaymentPenalty:
            form.correctionKind === "refund_claim" ? false : form.applyLatePaymentPenalty,
          ...(form.amendedPaymentDate ? { amendedPaymentDate: form.amendedPaymentDate } : {}),
          // 경정청구 전용 — §45의2
          ...(form.correctionKind === "refund_claim" ? { claimReasonType: form.claimReasonType } : {}),
          ...(form.posteriorEventDate ? { posteriorEventDate: form.posteriorEventDate } : {}),
        },
      }
    : {}),
  };
}

/** ④⑬ 개별주택가격 미공시 취득 환산 §164⑦ (일반 자산 전용 — 겸용주택은 mixedUse 경로) */
export function buildPreHousingDisclosurePayload(
  primary: AssetForm,
  isMixed: boolean,
  /** 양도일 — 영 §164④ 등급가액 환산 파생에 필요(1990.8.30. 이전 취득 주택) */
  transferDate: string,
): object {
  return {
  // ── 개별주택가격 미공시 취득 환산 §164⑦ (일반 자산 전용) ──
  // 겸용주택은 mixedUse.preHousingDisclosure에서 별도 전송하므로 여기 송신 금지.
  // hasSeperateLandAcquisitionDate 무관 — 취득일 동일(공동주택 사례 23 등)도 PHD 전송.
  // 🔴 자산 종류 축 — ⑤ 토글이 닿지 않는 종류에서는 보내지 않는다(2026-09-07). 11칸을 다 채운
  //    뒤 종류를 바꾸면 ⑧이 통과하고 여기서 그대로 실어 **토지·상가에 주택 3-시점 환산 산식**이
  //    적용됐다 — 차단이 아니라 조용한 오산이다.
  //    🔴 이월과세(증여) 축도 함께 본다(H3) — `CarryoverEstimationSection`은 store의
  //       `usePreHousingDisclosure`를 **일부러 안 켜므로**, 그것만 보면 ⑤가 렌더하고 ⑧이
  //       요구하는 3-시점 값이 여기서 통째로 버려진다(증여자 취득가액 0).
  ...(!isMixed &&
  phdPayloadActive(primary) &&
  primary.phdFirstDisclosureDate &&
  parseAmount(primary.phdFirstDisclosureHousingPrice) > 0
    ? {
        preHousingDisclosure: {
          firstDisclosureDate: primary.phdFirstDisclosureDate,
          firstDisclosureHousingPrice: parseAmount(primary.phdFirstDisclosureHousingPrice),
          landArea: parseFloat(primary.acquisitionArea) || 0,
          // 1990.8.30. 이전 취득 주택 — 그날 이전에는 개별공시지가가 고시되지 않았다.
          // 영 §164④ 등급가액 환산이 §164⑦ 분자의 「가목 가액」을 채운다(법 §99③2호가 토지·주택을
          // 한 호에서 위임). ⑤·⑧과 **같은 파생 함수**를 쓴다(3중 패턴 — 한쪽만 열면 침묵 불일치).
          landPricePerSqmAtAcquisition:
            parseAmount(primary.phdLandPricePerSqmAtAcq) ||
            (derivePre1990PlainHousePhdLandPricePerSqmAtAcq(primary, transferDate) ?? 0),
          buildingStdPriceAtAcquisition: parseAmount(primary.phdBuildingStdPriceAtAcq) || 0,
          landPricePerSqmAtFirstDisclosure: parseAmount(primary.phdLandPricePerSqmAtFirst) || 0,
          buildingStdPriceAtFirstDisclosure: parseAmount(primary.phdBuildingStdPriceAtFirst) || 0,
          transferHousingPrice: parseAmount(primary.phdTransferHousingPrice) || 0,
          landPricePerSqmAtTransfer: parseAmount(primary.phdLandPricePerSqmAtTransfer) || 0,
          buildingStdPriceAtTransfer: parseAmount(primary.phdBuildingStdPriceAtTransfer) || 0,
          // §164⑦ 산식 괄호 단서(§164⑧ 준용) 전기 자료 — 적용될 때만 싣는다(⑤·⑧과 같은 판정)
          ...(resolvePhdProviso(primary, transferDate).kind === "applied" ? phdPriorInputs(primary) : {}),
        },
      }
    : {}),
  };
}

/** ④⑬ 신축(자가건축) 취득일 4-시점(영 §162①4호) + 부수토지 한도 산정(영 §167의5) */
export function buildNewConstructionPayload(primary: AssetForm): object {
  return {
  // ④⑬ 사례 28 + G-5 — 신축(자가건축) 취득일 4-시점 + 부수토지 한도 산정 (영 §162①4호, 영 §167의5)
  // acquisitionCause === "newConstruction" 시 4-시점 날짜 전송.
  // buildingFootprintArea / isUrbanArea는 신축 여부와 무관하게 값이 있으면 전송.
  ...(primary.acquisitionCause === "newConstruction"
    ? {
        occupancyApprovalDate: primary.occupancyApprovalDate || undefined,
        approvalCertificateDate: primary.approvalCertificateDate || undefined,
        temporaryApprovalDate: primary.temporaryApprovalDate || undefined,
        actualUseDate: primary.actualUseDate || undefined,
      }
    : {}),
  ...(parseFloat(primary.buildingFootprintArea) > 0
    ? { buildingFootprintArea: parseFloat(primary.buildingFootprintArea) }
    : {}),
  ...(primary.isUrbanArea !== undefined
    ? { isUrbanArea: primary.isUrbanArea }
    : {}),
  ...(primary.appurtenantLandZone !== undefined
    ? { appurtenantLandZone: primary.appurtenantLandZone }
    : {}),
  // 보유 중 수평 증축(정착면적 증가) — ⑤·⑧과 같은 술어(`footprintExtensionActive`). 첫 자산 전용 블록이다.
  ...footprintExtensionPayload(primary),
  };
}
