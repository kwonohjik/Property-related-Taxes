/**
 * 다주택 중과 배제 — **1세대1주택 의제** 호 판정 (Layer 2 내부 모듈 · E-14b·c)
 *
 * `multi-house-surcharge-exclusion.ts`의 「배제 1」을 옮겨 왔다(800줄 정책 — 그 파일이 686줄이었고 이 판정이
 * 호·시기 축으로 넓어졌다). 호출부는 `determineSurchargeExclusion` 하나다.
 *
 * ## 네 개의 호가 같은 문언을 쓴다 — 갈리는 것은 **주택·권리 수**와 **인용하는 특례 조문**이다
 *
 * | 세대 | 호 | 인용 특례 | 시행(양도일) |
 * |---|---|---|---|
 * | 주택 2 | 영 §167의10①15호 | 제155조 · 조특법 | 2023.2.28.(대통령령 제33267호 부칙 제10조) |
 * | 주택 3 이상 | 영 §167의3①13호 | 제155조 · 조특법 | 2021.2.17.(대통령령 제31442호 부칙 제2조②) |
 * | 주택 1 + 권리 1 | 영 §167의11①13호 | 제156조의2 · 제156조의3 · 조특법 | 2023.2.28.(제33267호 부칙 제10조) |
 * | 주택 + 권리 합 3 이상 | 영 §167의4③7호 | 제155조 · 제156조의2 · 제156조의3 · 조특법 | 2021.1.1.(제31442호 부칙 제10조②) |
 *
 * 문언(네 호 공통 꼬리): 「…에 따라 1세대가 국내에 1개의 주택을 소유하고 있는 것으로 보거나 1세대 1주택으로
 * 보아 제154조제1항이 적용되는 주택으로서 같은 항의 요건을 모두 충족하는 주택」(MST 286211 실독).
 *
 * ## 2주택 · 2023.2.28. 전 양도분 — 호가 따로였다 (연혁 MST 202148~247489 실독)
 *
 * 구 5호(동거봉양)·6호(혼인) — §154① 요건 없음 · 구 8호(일시적 2주택) · 구 13호(§155② 상속, 2021.2.17.~) ·
 * 구 14호(§155⑳ 거주주택, 2021.2.17.~). §155⑦ 농어촌주택·조특법 감면주택을 인용하는 호는 **없었다**.
 *
 * ## 구 8호 · 구 §167의11①1·6·7호 — §155 의제가 아니라 **호 자체의 요건** (E-14e·f)
 *
 * 네 호 모두 §154① 요건이 없고, 8호는 §155①을 인용하지도 않는다(1년 요건·조정 1·2년 기한 없음 · 실제 소유 2주택).
 * 요건·구간은 leaf `data/surcharge-old-clauses-era.ts`가 갖고, 여기서는 그 결과로 사유를 만든다
 * (`resolveOldClauseExclusion`). 그래서 그 기간의 `temporary_two_house` 의제는 호를 받지 않는다.
 *
 * ① 요소(의제 성립)는 caller가 비과세 정본으로 선판정해 `deemedOneHouseBy155`로 준다
 * (`resolveSurchargeDeemedOneHouse`). 여기서는 재판정하지 않고 **어느 호가 받는지**만 정한다.
 */
import { doubleMergeOrderOf } from "./one-house/merge-deeming";
import { parentalCareAgeVerdict } from "./one-house/parental-care-age";
import {
  MERGE_SURCHARGE_154_GATE_EFFECTIVE_DATE,
  CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE,
  RENTAL_RESIDENCE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE,
  HOUSE_RIGHT_3PLUS_DEEMED_EXCLUSION_EFFECTIVE_DATE,
  MULTI_HOUSE,
  TRANSFER,
} from "./legal-codes";
// 합가 기한 연수(양도일 연혁) — 비과세 판정(`matchMergeWindow`)과 같은 leaf. 배제 detail 문구용.
import { resolveMergeExemptionYears } from "./data/merge-exemption-era";
import {
  isOldSurchargeClauseEra,
  oldMergeRightCompositionVerdict,
  resolveOldMergeRightClause,
} from "./data/surcharge-old-clauses-era";
import type {
  DeemedOneHouseBasis,
  ExclusionReason,
  MultiHouseSurchargeInput,
  PresaleRight,
} from "./types/multi-house-surcharge.types";

/** 의제가 어느 특례 조문에서 왔는가 — 호마다 인용 범위가 다르다. */
type DeemedFamily = "155" | "special_act" | "right";

function familyOf(deemed: DeemedOneHouseBasis): DeemedFamily {
  if (deemed === "special_act_house_exclusion") return "special_act";
  if (deemed === "house_with_redevelopment_right" || deemed === "house_with_presale_right") return "right";
  return "155";
}

const isOverlap = (d: DeemedOneHouseBasis) =>
  d === "marriage_merge_overlap" || d === "parental_care_merge_overlap";
const isMerge = (d: DeemedOneHouseBasis) =>
  d === "marriage_merge" || d === "parental_care_merge" || isOverlap(d);

/** 배제를 받는 호 — `null`이면 그 세대·시기에 이 의제를 받는 호가 없다. */
type DeemedClause =
  /** 주택 2 — 15호 또는 개정 전 호(구 5·6·8·13·14호). `oldRule`이면 §154① 요건이 없는 구 5·6호 */
  | { kind: "two_house"; oldRule: boolean }
  /** 주택 3 이상 — §167의3①13호 */
  | { kind: "three_plus" }
  /** 주택 1 + 권리 1 — §167의11①13호 */
  | { kind: "house_right_one_each" }
  /** 주택 + 권리 합 3 이상 — §167의4③7호 */
  | { kind: "house_right_three_plus" };

function resolveClause(
  deemed: DeemedOneHouseBasis,
  transferDate: Date,
  effectiveHouseCount: number,
  countedRights: number,
): DeemedClause | null {
  const family = familyOf(deemed);
  const after15 = transferDate >= MERGE_SURCHARGE_154_GATE_EFFECTIVE_DATE;

  if (countedRights > 0) {
    if (effectiveHouseCount === 2) {
      // 「제156조의2, 제156조의3 또는 「조세특례제한법」」 — 제155조는 없다.
      // 2023.2.28. 전은 구 1·6·7호(§154① 요건 없음)다 — `resolveOldClauseExclusion`(E-14f).
      return after15 && family !== "155" ? { kind: "house_right_one_each" } : null;
    }
    if (effectiveHouseCount >= 3) {
      return transferDate >= HOUSE_RIGHT_3PLUS_DEEMED_EXCLUSION_EFFECTIVE_DATE
        ? { kind: "house_right_three_plus" }
        : null;
    }
    return null;
  }

  if (effectiveHouseCount >= 3) {
    return transferDate >= CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE && family !== "right"
      ? { kind: "three_plus" }
      : null;
  }
  if (effectiveHouseCount !== 2 || family === "right") return null;
  if (after15) return { kind: "two_house", oldRule: false };

  // ── 2023.2.28. 전 양도분 — 개정 전 호 ──
  if (isMerge(deemed)) return { kind: "two_house", oldRule: true }; // 구 5·6호 (§154① 요건 없음)
  switch (deemed) {
    case "inherited_general_house": // 구 13호 — 경로 자체가 2021.2.17. 게이트(`resolveSurchargeDeemedOneHouse`)
      return { kind: "two_house", oldRule: false };
    // `temporary_two_house`는 구 8호가 받는다 — §155① 의제가 아니라 8호 요건(`oldClause8TemporaryTwoHouse`)으로
    //   판정한다(`resolveOldClauseExclusion` · E-14e). 여기서는 호가 없다.
    case "long_term_rental_residence": // 구 14호
      return transferDate >= RENTAL_RESIDENCE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE
        ? { kind: "two_house", oldRule: false }
        : null;
    default:
      // §155⑦ 농어촌주택·조특법 감면주택 — 15호 전에는 받는 호가 없었다.
      return null;
  }
}

/** 의제 근거 항 — 3주택 이상·권리 축 detail에 호와 함께 적는다. */
function deemedSourceLabel(input: MultiHouseSurchargeInput): string {
  switch (input.deemedOneHouseBy155) {
    case "temporary_two_house":
      return `일시적 2주택 1세대1주택 의제(${input.deemedOneHouseSource ?? "§155①"})`; // SR1225-04 — 권리 취득 타이밍으로 섰으면 그 조문
    case "rural_house":
      return "농어촌주택 보유 1세대1주택 의제(§155⑦)";
    case "inherited_general_house":
      return "상속주택 보유 일반주택 1세대1주택 의제(§155②)";
    case "cultural_heritage_house":
      return "문화유산 주택 보유 일반주택 1세대1주택 의제(§155⑥1호)";
    case "unavoidable_outside_capital_house":
      return "수도권 밖 부득이한 사유 주택 보유 일반주택 1세대1주택 의제(§155⑧)";
    case "long_term_rental_residence":
      return "장기임대주택 보유 거주주택 1세대1주택 의제(§155⑳)";
    case "special_act_house_exclusion":
      return `조특법 감면주택 소유주택 제외 — 1세대1주택 의제(${input.deemedOneHouseSource ?? "조세특례제한법"})`;
    case "house_with_redevelopment_right":
    case "house_with_presale_right":
      return `주택과 ${input.deemedOneHouseBy155 === "house_with_presale_right" ? "분양권" : "조합원입주권"} 보유 1세대1주택 의제(${input.deemedOneHouseSource ?? ""})`;
    default:
      return "1세대1주택 의제";
  }
}

function typeOf(deemed: DeemedOneHouseBasis, input: MultiHouseSurchargeInput): ExclusionReason["type"] {
  switch (deemed) {
    case "marriage_merge":
    case "marriage_merge_overlap":
      return "marriage_merge";
    case "parental_care_merge":
    case "parental_care_merge_overlap":
      return "parental_care_merge";
    // D4 — 기한 기준인 먼저 합친 쪽으로 분류한다(라벨은 `mergeAwareLabel`이 두 합가를 함께 적는다).
    case "double_merge":
      return doubleMergeOrderOf(input)?.first === "parental_care" ? "parental_care_merge" : "marriage_merge";
    case "house_with_redevelopment_right":
    case "house_with_presale_right":
      return "right_holding_one_house";
    default:
      return deemed;
  }
}

/**
 * 합가 중첩 의제의 배제 근거 — 중과 주택 수 3 이상이면 §167의3①13호, 2이면 형제 합가 분기와 같은 §167의10①15호
 * (2023.2.28. 전은 구 5호·6호). §167의3①은 「주택을 3개 이상」 세대 조항이고 §167의3①13호는 2021.2.17.에 신설됐다(G8-5).
 */
function overlapBasis(marriage: boolean, oldRule: boolean, threePlus: boolean): string {
  if (threePlus) return MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS;
  if (marriage) return oldRule ? MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS_OLD : MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS;
  return oldRule ? MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD : MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS;
}

/** 2주택(15호·개정 전 호) 배제 사유 — 의제 근거 항마다 라벨과 근거 조문이 다르다. */
function twoHouseReason(
  input: MultiHouseSurchargeInput,
  mergeUnderOldRule: boolean,
  /** 중과 주택 수 3 이상의 합가 중첩(F-1) — §167의3①13호. 2주택이면 형제 합가 분기와 같은 15호(구 5·6호)다(G8-5). */
  overlapThreePlus = false,
): ExclusionReason {
  const before15 = input.transferDate < MERGE_SURCHARGE_154_GATE_EFFECTIVE_DATE;
  switch (input.deemedOneHouseBy155) {
    case "rural_house":
      return {
        type: "rural_house",
        detail: `농어촌주택 보유 1세대1주택 의제 (${MULTI_HOUSE.RURAL_HOUSE_2HOUSE_BASIS})`,
      };
    case "inherited_general_house":
      return {
        type: "inherited_general_house",
        detail: `상속주택 보유 일반주택 1세대1주택 의제 (${
          before15
            ? MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD
            : MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS
        })`,
      };
    case "cultural_heritage_house":
      return {
        type: "cultural_heritage_house",
        detail: `${deemedSourceLabel(input)} — 상속주택 등 제외로 1주택 (${MULTI_HOUSE.CULTURAL_HERITAGE_2HOUSE_BASIS})`,
      };
    case "unavoidable_outside_capital_house":
      return {
        type: "unavoidable_outside_capital_house",
        detail: `${deemedSourceLabel(input)} — 상속주택 등 제외로 1주택 (${MULTI_HOUSE.UNAVOIDABLE_OUTSIDE_CAPITAL_2HOUSE_BASIS})`,
      };
    case "long_term_rental_residence":
      return {
        type: "long_term_rental_residence",
        detail: `장기임대주택 보유 거주주택 1세대1주택 의제 (${
          before15 ? MULTI_HOUSE.RENTAL_RESIDENCE_2HOUSE_BASIS_OLD : MULTI_HOUSE.RENTAL_RESIDENCE_2HOUSE_BASIS
        })`,
      };
    case "special_act_house_exclusion":
      return {
        type: "special_act_house_exclusion",
        detail: `${deemedSourceLabel(input)} (${MULTI_HOUSE.SPECIAL_ACT_2HOUSE_BASIS})`,
      };
    case "marriage_merge_overlap":
    case "parental_care_merge_overlap": {
      const marriage = input.deemedOneHouseBy155 === "marriage_merge_overlap";
      const d = (marriage ? input.marriageMerge!.marriageDate : input.parentalCareMerge!.mergeDate)
        .toISOString()
        .slice(0, 10);
      const years = resolveMergeExemptionYears(marriage ? "marriage" : "parental_care", input.transferDate);
      return {
        type: marriage ? "marriage_merge" : "parental_care_merge",
        detail:
          `${marriage ? "혼인일" : "동거봉양 합가일"}(${d}) ${years}년 내 먼저 양도 + 일시적 2주택(§155①) 중첩 — ` +
          `1세대1주택 의제 중과 배제 (${overlapBasis(marriage, mergeUnderOldRule, overlapThreePlus)})`,
      };
    }
    case "marriage_merge": {
      const d = input.marriageMerge!.marriageDate.toISOString().slice(0, 10);
      const basis = mergeUnderOldRule
        ? MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS_OLD
        : MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS;
      return {
        type: "marriage_merge",
        detail: `혼인일(${d}) ${resolveMergeExemptionYears("marriage", input.transferDate)}년 내 먼저 양도 — 1세대1주택 의제 중과 배제 (${basis})`,
      };
    }
    case "parental_care_merge": {
      const d = input.parentalCareMerge!.mergeDate.toISOString().slice(0, 10);
      const basis = mergeUnderOldRule
        ? MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD
        : MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS;
      return {
        type: "parental_care_merge",
        detail: `동거봉양 합가일(${d}) ${resolveMergeExemptionYears("parental_care", input.transferDate)}년 내 먼저 양도 — 1세대1주택 의제 중과 배제 (${basis})`,
      };
    }
    // D4 — 중과 주택 수만 2(산입 제외 주택이 있는 경우)여도 같은 15호 꼬리다.
    case "double_merge": {
      const marriageFirst = doubleMergeOrderOf(input)?.first !== "parental_care";
      return {
        type: marriageFirst ? "marriage_merge" : "parental_care_merge",
        detail: `${mergeAwareLabel(input)} — 중과 배제 (${
          marriageFirst ? MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS : MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS
        })`,
      };
    }
    default:
      if (input.deemedOneHouseSource) {
        return {
          type: "temporary_two_house",
          detail: `일시적 2주택 1세대1주택 의제 — 권리로 취득한 신규 주택(${input.deemedOneHouseSource}) (${MULTI_HOUSE.RIGHT_TIMING_2HOUSE_BASIS})`,
        };
      }
      return {
        type: "temporary_two_house",
        detail: `일시적 2주택 1세대1주택 의제 — 종전주택 처분기한 이내 (${MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS})`,
      };
  }
}

/**
 * 1세대1주택 의제에 따른 중과 배제 사유 — 받는 호가 없거나 요건이 모자라면 `undefined`.
 *
 * @param effectiveHouseCount 중과 주택 수(산입 주택 + 산입 권리)
 * @param countedRightCount 그중 산입된 조합원입주권·분양권 수 — 0이면 주택만의 세대(15호·13호),
 *   1 이상이면 법 §104⑦2호·4호 세대(§167의11①13호·§167의4③7호)
 * @param marriageSubtractionApplied §167의3⑨·§167의4⑤ 배우자 차감이 일어났는가 — 2023.2.28. 전 양도의 차감 뒤 2주택은 구 6호가 받지 않는다(`resolveDeemedAfterSubtraction` · SR1225-61)
 * @param countedRightList 산입된 권리 목록 — 구 §167의11①6·7호 「합침으로써」 판정(E-14f). 미제공은 빈 목록.
 * @returns `reason` 배제 사유(없으면 `undefined`) · `notices` 판정이 갈린 바로 그 분기에서 만든 설명(MS-10) —
 *   종단(`determineSurchargeExclusion`)이 중과 배제 여부가 갈릴 때와 이 의제로 배제했을 때(SR1225-04) `warnings`에 합친다.
 */
export function resolveDeemedSurchargeExclusion(
  input: MultiHouseSurchargeInput,
  effectiveHouseCount: number,
  countedRightCount: number,
  marriageSubtractionApplied: boolean,
  countedRightList: readonly PresaleRight[] = [],
): { reason: ExclusionReason | undefined; notices: string[] } {
  // MHS2612-MS-09 — 구 6·7호의 혼인 축은 §167의3⑨·§167의4⑤ 배우자 차감이 일어난 세대에 적용하지 않는다(가드 순서: 구 호 판정 앞에서 값을 넘긴다).
  const old = resolveOldClauseExclusion(input, effectiveHouseCount, countedRightCount, countedRightList, marriageSubtractionApplied);
  if (old.reason) return old;
  const rest = resolveDeemedAfterOldClause(input, effectiveHouseCount, countedRightCount, marriageSubtractionApplied);
  return rest.reason ? rest : { reason: undefined, notices: [...old.notices, ...rest.notices] };
}

function resolveDeemedAfterOldClause(
  input: MultiHouseSurchargeInput,
  effectiveHouseCount: number,
  countedRightCount: number,
  marriageSubtractionApplied: boolean,
): { reason: ExclusionReason | undefined; notices: string[] } {
  const deemed = input.deemedOneHouseBy155;
  if (!deemed) return { reason: undefined, notices: [] };
  const countedRights = Math.max(countedRightCount, 0);
  if (marriageSubtractionApplied && effectiveHouseCount === 2 && input.transferDate < MERGE_SURCHARGE_154_GATE_EFFECTIVE_DATE) {
    const subtracted = resolveDeemedAfterSubtraction(input, countedRights);
    if (subtracted) return subtracted;
  }
  const clause = resolveClause(deemed, input.transferDate, effectiveHouseCount, countedRights);
  if (!clause) return { reason: undefined, notices: [] };

  // MHS2612-MS-10 — 구 §167의10①5호(2023.2.28. 전 동거봉양 합가 2주택)는 60세 이상 직계존속만 정하고 요양급여 갈래가 없다.
  //   상류 의제(`merge-deeming`)는 §155④ 경로(`"155_4"`)라 요양급여 갈래를 받아 서므로 여기서 구 5호 경로(`"156_2_8"` = 60세 이상만)로 다시 거른다.
  if (
    clause.kind === "two_house" &&
    clause.oldRule &&
    (deemed === "parental_care_merge" || deemed === "parental_care_merge_overlap") &&
    parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "156_2_8", input.transferDate) !== "met"
  ) {
    return {
      reason: undefined,
      notices: input.parentalCareMerge?.parentAge === "care_benefit" ? [OLD_CLAUSE_5_CARE_BENEFIT_NOTICE] : [],
    };
  }

  // ② 요소 — 「같은 항의 요건을 모두 충족」. 구 5·6호(합가)만 이 요건이 없다. 미제공(?? true)은 충족 간주.
  const oldRule = clause.kind === "two_house" && clause.oldRule;
  if (!oldRule && !(input.sellingHouseMeetsOneHouseRequirements ?? true)) return { reason: undefined, notices: [] };

  // 권리를 아직 가진 세대의 호(`house_right_*`)는 §156의2·§156의3을 인용하므로 고지하지 않는다.
  const rightTimingNotices =
    deemed === "temporary_two_house" && input.deemedOneHouseSource && (clause.kind === "two_house" || clause.kind === "three_plus")
      ? [rightTimingClauseNotCitedNotice(input.deemedOneHouseSource, clause.kind === "two_house" ? MULTI_HOUSE.RIGHT_TIMING_2HOUSE_BASIS : MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS)]
      : [];
  if (clause.kind === "two_house") return { reason: twoHouseReason(input, oldRule), notices: rightTimingNotices };
  const basis =
    clause.kind === "three_plus"
      ? MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS
      : clause.kind === "house_right_one_each"
        ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_DEEMED_BASIS
        : MULTI_HOUSE.HOUSE_RIGHT_3PLUS_DEEMED_BASIS;
  // 합가 중첩(F-1)은 종전 문구를 그대로 둔다(3주택 13호 — 종전 anchor가 이 문장을 본다).
  if (clause.kind === "three_plus" && isOverlap(deemed)) return { reason: twoHouseReason(input, false, true), notices: [] };
  return { reason: { type: typeOf(deemed, input), detail: `${mergeAwareLabel(input)} — 중과 배제 (${basis})` }, notices: rightTimingNotices };
}

/**
 * SR1225-04(결정 Q-3) — 신규 주택이 권리로 완공된 주택이라 영 §156의2③·④(분양권이면 §156의3②·③)로 1세대1주택으로 본 의제로 중과를 배제했다는 확인 필요.
 * §167의10①15호·§167의3①13호는 「제155조 또는 「조세특례제한법」에 따라」만 인용한다(MST 292131). 권리를 아직 가진 세대의 §167의11①13호·§167의4③7호는
 * 그 조문을 인용하므로 대상이 아니다. 판정 메뉴·단건·함께 양도·겸용이 모두 이 문장을 쓴다.
 */
export function rightTimingClauseNotCitedNotice(rightClause: string, exclusionBasis: string): string {
  const article = rightClause.includes(TRANSFER.PRESALE_ONE_HOUSE_SPECIAL) ? "제156조의3을" : "제156조의2를";
  return (
    `신규 주택을 조합원입주권·분양권으로 취득해 ${rightClause}의 요건으로 1세대1주택으로 보고 중과를 배제했습니다 — ` +
    `${exclusionBasis}는 제155조와 「조세특례제한법」을 인용하고 ${article} 직접 인용하지 않습니다(확인 필요).`
  );
}

/**
 * SR1225-61 · SR1225-129 — 배우자 주택 차감(§167의3⑨) 뒤 2주택이 된 세대의 합가 의제, 2023.2.28. 전 양도. 다른 의제면 `undefined`(그 뒤 판정이 이어진다).
 *
 * 구 6호(혼인)는 1주택자와 1주택자의 혼인으로 2주택이 된 세대만 받으므로(MHS2612-MS-09) `resolveClause`로 넘기지 않는다. 2023.2.28. 이후(15호)와
 * 차감 뒤 3주택 이상(13호)은 「제155조에 따라 1세대 1주택으로 보는 주택」 문언이라 차감 여부로 갈리지 않는다 — 여기로 오지 않는다.
 *
 * 상속주택 제외 위에 선 혼인 의제(`mergeRestsOnInheritedExclusion`)는 남은 2채가 상속주택과 일반주택이라 구 13호로 본다: 차감 전 3주택으로 읽어도 §167의3①13호로
 * 배제라 결론이 갈리지 않는다. 두 호 모두 2021.2.17. 이후 양도분부터이고 §154① 요건이 있다. 그 밖의 중첩은 의제를 버린다(중과 유지).
 * 그 밖의 중첩은 읽기가 갈린다 — (가) ⑨ 차감이 먼저라 2주택 중과 (나) 차감 전 3주택으로 §167의3①13호 (다) 차감 뒤 2주택으로 구 8호. 사용자 결정(00-main §6 질문 3)대로
 * (가)로 계산하고 2021.2.17. 이후 양도는 (나)·(다)를 확인 필요로 알린다.
 */
function resolveDeemedAfterSubtraction(
  input: MultiHouseSurchargeInput,
  countedRights: number,
): { reason: ExclusionReason | undefined; notices: string[] } | undefined {
  const deemed = input.deemedOneHouseBy155;
  const clause13Era = input.transferDate >= CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE;
  if (deemed === "marriage_merge" || deemed === "marriage_merge_overlap") {
    if (countedRights > 0 || !clause13Era) return { reason: undefined, notices: [] };
    const meets154 = input.sellingHouseMeetsOneHouseRequirements ?? true;
    if (input.mergeRestsOnInheritedExclusion !== true) {
      const readings = [
        ...(meets154 ? [`배우자 주택을 빼기 전 3주택으로 보면 1세대1주택으로 보아 §154①이 적용되는 주택(${MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS})`] : []),
        ...(deemed === "marriage_merge_overlap"
          ? [`뺀 뒤 2주택으로 보면 다른 주택을 취득한 날부터 3년이 지나지 않은 종전 주택(${MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS_OLD})`]
          : []),
      ];
      return { reason: undefined, notices: readings.length > 0 ? [marriageSubtractionReadingsNotice(readings)] : [] };
    }
    if (!meets154) return { reason: undefined, notices: [] };
    return {
      reason: {
        type: "inherited_general_house",
        detail:
          `${mergeAwareLabel(input)} · 배우자 보유 주택 차감(${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}) 뒤 상속주택 보유 일반주택 — ` +
          `중과 배제 (${MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD})`,
      },
      notices: [],
    };
  }
  if (deemed === "double_merge" && countedRights === 0) {
    // SR1225-129(결정 Q-51 b) — 결론은 두고 구 5호 해당 여부를 확인 필요로 알린다. 구 5호는 60세 이상 직계존속만 정한다(MHS2612-MS-10).
    const clauses = [
      ...(parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "156_2_8", input.transferDate) === "met" ? [MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD] : []),
      ...(clause13Era && (input.sellingHouseMeetsOneHouseRequirements ?? true) ? [MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS] : []), // 13호는 §154① 요건이 있다
    ];
    return { reason: undefined, notices: clauses.length > 0 ? [doubleMergeOldClauseNotice(clauses)] : [] };
  }
  return undefined;
}

/** SR1225-61 — 지금 결론(중과)을 두고 다른 읽기를 함께 적는 확인 필요 고지. */
function marriageSubtractionReadingsNotice(readings: readonly string[]): string {
  return (
    `혼인 합가 특례(${TRANSFER.MARRIAGE_MERGE_EXEMPT})와 다른 특례가 겹친 세대입니다. 배우자가 보유한 주택을 빼고(${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}) 남은 2주택으로 중과를 적용했습니다. ` +
    `이 구성은 읽기가 갈립니다 — ${readings.join(", ")}에 해당해 중과 대상에서 빠질 수 있습니다. 직접 다룬 해석은 확인하지 못했습니다(확인 필요).`
  );
}

function doubleMergeOldClauseNotice(clauses: readonly string[]): string {
  return (
    `동거봉양 합가와 혼인 합가가 겹친 세대입니다. 배우자가 보유한 주택을 빼고(${MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS}) 남은 2주택으로 중과를 적용했습니다 — ` +
    `${clauses.join(" 또는 ")}에 해당하는지 확인이 필요합니다(이 구성을 직접 다룬 해석은 확인하지 못했습니다).`
  );
}

/** MHS2612-MS-10 — 구 5호 요양급여 갈래 없음 설명(확정 사실 — 「확인 필요」 문구를 쓰지 않는다). */
export const OLD_CLAUSE_5_CARE_BENEFIT_NOTICE =
  `${MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD}는 60세 이상의 직계존속(어느 한 사람이 60세 미만인 경우 포함)만 정하고 ` +
  "요양급여를 받는 60세 미만 갈래가 없어 중과 배제를 적용하지 않았습니다 — " +
  `1세대1주택 비과세(${TRANSFER.PARENTAL_CARE_MERGE_EXEMPT})는 이 갈래로 판정합니다. ` +
  "직계존속 중 1명이라도 합가일 현재 만 60세 이상이었다면 「60세 이상」 갈래를 고르세요.";

/** 합가 의제는 기한 문구까지 적는다(2주택 문구와 같은 정보). */
function mergeAwareLabel(input: MultiHouseSurchargeInput): string {
  const d = input.deemedOneHouseBy155;
  if (d === "marriage_merge" || d === "marriage_merge_overlap") {
    const at = input.marriageMerge!.marriageDate.toISOString().slice(0, 10);
    return `혼인일(${at}) ${resolveMergeExemptionYears("marriage", input.transferDate)}년 내 먼저 양도 — 1세대1주택 의제(§155⑤)`;
  }
  if (d === "parental_care_merge" || d === "parental_care_merge_overlap") {
    const at = input.parentalCareMerge!.mergeDate.toISOString().slice(0, 10);
    return `동거봉양 합가일(${at}) ${resolveMergeExemptionYears("parental_care", input.transferDate)}년 내 먼저 양도 — 1세대1주택 의제(§155④)`;
  }
  if (d === "double_merge") {
    const order = doubleMergeOrderOf(input)!;
    const ymd = (x: Date) => x.toISOString().slice(0, 10);
    const years = resolveMergeExemptionYears(order.first, input.transferDate);
    return order.first === "marriage"
      ? `혼인일(${ymd(order.firstDate)}) ${years}년 내 먼저 양도 · 동거봉양 합가(${ymd(order.secondDate)}) — ` +
          "1세대1주택 의제(§155⑤·④ — 서면인터넷방문상담4팀-598)"
      : `동거봉양 합가일(${ymd(order.firstDate)}) ${years}년 내 먼저 양도 · 혼인(${ymd(order.secondDate)}) — ` +
          "1세대1주택 의제(§155④·⑤ — 서면인터넷방문상담4팀-598의 순서를 바꿔 적용)";
  }
  return deemedSourceLabel(input);
}

/**
 * 2023.2.28. 전 양도분의 구 호 — 구 §167의10①8호(주택 2) · 구 §167의11①1·6·7호(주택 1 + 권리 1). §154① 요건이 없다
 * (E-14e·f · 요건·구간 leaf `data/surcharge-old-clauses-era.ts`). 해당이 없으면 `undefined` — 그 뒤 의제 호 판정이 이어진다.
 */
function resolveOldClauseExclusion(
  input: MultiHouseSurchargeInput,
  effectiveHouseCount: number,
  countedRightCount: number,
  countedRights: readonly PresaleRight[],
  marriageSubtractionApplied: boolean,
): { reason: ExclusionReason | undefined; notices: string[] } {
  const NONE = { reason: undefined, notices: [] as string[] };
  if (!isOldSurchargeClauseEra(input.transferDate) || effectiveHouseCount !== 2) return NONE;
  const rights = Math.max(countedRightCount, 0);

  if (rights === 0) {
    if (input.oldClause8TemporaryTwoHouse !== true) return NONE;
    return {
      reason: {
        type: "temporary_two_house",
        detail: `일시적 2주택 종전 주택 — 다른 주택 취득일부터 3년 이내 (${MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS_OLD})`,
      },
      notices: [],
    };
  }
  if (rights !== 1) return NONE;

  // 구 1호 — 「제156조의2제3항부터 제5항까지 또는 제156조의3제2항ㆍ제3항에 따라 … 양도소득세가 과세되는 주택」
  const deemed = input.deemedOneHouseBy155;
  if (
    (deemed === "house_with_redevelopment_right" || deemed === "house_with_presale_right") &&
    input.rightDeemingCitedByOldClause1 === true
  ) {
    return {
      reason: {
        type: "right_holding_one_house",
        detail: `${deemedSourceLabel(input)} — 중과 배제 (${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_DEEMED_BASIS_OLD})`,
      },
      notices: [],
    };
  }

  // 구 6호(동거봉양)·7호(혼인) — 합침으로써 주택 1 + 권리 1
  //   MHS2612-MS-09: 「각자 1주택 또는 1권리」 구성은 합가 전 보유 구성 선언(`mergedHouseholdFirstHouse`)으로 판정한다 — 미선택은 모름 = 불성립.
  //   혼인 축은 §167의3⑨·§167의4⑤ 배우자 차감이 일어난 세대(`marriageSubtractionApplied`)에는 적용하지 않는다(동거봉양 축에는 차감이 없다).
  const mergeArgs = {
    transferDate: input.transferDate,
    sellingHouseAcquisitionDate: input.houses.find((x) => x.id === input.sellingHouseId)?.acquisitionDate,
    countedRightAcquisitionDates: countedRights.map((r) => r.acquisitionDate),
    marriageDate: input.marriageMerge?.marriageDate,
    // 구 6호(동거봉양 합가 + 주택 1 + 권리 1)는 §156의2⑧2호 경로라 60세 이상만 인정한다(요양급여 갈래 없음) — 결정 #9.
    //   연령 요건이 충족되지 않았거나 모름이면 이 합가 의제는 서지 않는다.
    parentalCareMergeDate:
      parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "156_2_8", input.transferDate) === "met"
        ? input.parentalCareMerge?.mergeDate
        : undefined,
    skipMarriageAxis: marriageSubtractionApplied,
  };
  const composition = oldMergeRightCompositionVerdict(input.mergedHouseholdFirstHouse);
  const merge = resolveOldMergeRightClause({ ...mergeArgs, composition });
  if (!merge) {
    // 선택하면 결론이 바뀔 때만 고지한다 — 같은 인자 객체에서 composition만 met으로 바꿔 다시 부른다(판정·고지 조건이 갈라지지 않는다).
    const ifDeclared = composition === "unknown" ? resolveOldMergeRightClause({ ...mergeArgs, composition: "met" }) : undefined;
    return { reason: undefined, notices: ifDeclared ? [oldMergeCompositionNotice(ifDeclared.kind)] : [] };
  }
  const marriage = merge.kind === "marriage";
  return {
    reason: {
      type: marriage ? "marriage_merge" : "parental_care_merge",
      detail:
        `${marriage ? "혼인일" : "동거봉양 합가일"}(${merge.mergeDate.toISOString().slice(0, 10)}) ${merge.years}년 이내 — ` +
        `합가로 주택 1 + 권리 1 · 중과 배제 (${
          marriage ? MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD : MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD
        })`,
    },
    notices: [],
  };
}

/**
 * MHS2612-MS-09 — 구 6·7호 합가 전 보유 구성 미선택 고지(확인 필요). 채널 중립: 다주택 중과 판정 메뉴도 1주택 메뉴와 같은
 * 「합가 전 보유 구성」 카드를 자기 「보유 주택·권리」 단계에 그린다(계산기에는 그 카드가 없다).
 */
function oldMergeCompositionNotice(kind: "marriage" | "parental_care"): string {
  const basis =
    kind === "marriage" ? MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD : MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD;
  return (
    `합가(${kind === "marriage" ? "혼인" : "동거봉양"}) 전 보유 구성을 선택하지 않아 ${basis} 중과 배제를 적용하지 않았습니다(확인 필요). ` +
    "합가 전 이 주택을 소유하던 사람이 1주택만 갖고 있었는지 판정 메뉴(1세대1주택 비과세·다주택 중과 공용 입력)의 " +
    "「보유 주택·권리」 단계 「합가 전 보유 구성」에서 사실대로 선택하면 판정합니다."
  );
}
