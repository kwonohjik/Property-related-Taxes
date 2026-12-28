/**
 * 상속세 — 엔진이 읽는데 비우면 조용히 다른 세액이 되는 입력의 **공용 게이트** (⑧·⑫ 단일 소스).
 *
 * ⑧ `lib/calc/inheritance-validate.ts`와 ⑫ `lib/validators/inheritance-gift-required-refines.ts`가
 * 같은 술어를 부른다. 조건을 두 곳에 따로 적으면 한쪽만 바뀌어 「UI 통과 ↔ API 400」 모순이 생긴다.
 *
 * 2026-09-30 Zod↔엔진 필수 점검 2차(#6·#7·#10·#11).
 */
import { isUnrealIsoDate } from "./prior-gift-date-rule";
import { parseAmount } from "./number-parse";
import {
  isShortTermReinheritPre2020Regime,
  SHORT_TERM_REINH_PRE2020_START,
} from "@/lib/tax-engine/credits/short-term-reinheritance";
import {
  parseResidentNumber,
  isCompleteResidentNumber,
} from "@/lib/calc/resident-number";
import { withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import type {
  CasualtyLossInput,
  CohabitantDependent,
  Heir,
  HeirAllocation,
  InheritanceDeductionInput,
  InheritanceTaxCreditInput,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isCohabitDeductionEligibleHeir } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { resolveCohabitShareSource } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { STOCK_FAMILY_BUSINESS } from "@/lib/tax-engine/legal-codes/stock-family-business";
import { isForProfitCorporate } from "@/lib/tax-engine/inheritance-gift-common";
import { isInheritanceTaxPayer } from "@/lib/tax-engine/inheritance-gift-common";
import { computeLegalShares } from "@/lib/tax-engine/inheritance-legal-share";
import { isRealHeir } from "@/lib/tax-engine/inheritance-legal-share";
import { isRenouncedHeir } from "@/lib/tax-engine/inheritance-legal-share";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { evaluatePresumedItem } from "@/lib/tax-engine/presumed-inheritance";
import { findExemptionRuleById } from "@/lib/tax-engine/exemption-rules";
import { INH } from "@/lib/tax-engine/legal-codes";
import { PRESUMED_CATEGORY_META } from "@/components/calc/inheritance/presumed/presumed-category-meta";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * #6 자연인 상속인의 생년월일 원천이 없다 — 생년월일도, 생년월일을 도출할 수 있는 주민등록번호도 없다.
 * 엔진은 `birthDate`로만 미성년자·연로자·장애인 공제(상속세 및 증여세법 §20①2호·3호·4호)의 만 나이를 세며,
 * 없으면 해당 공제를 조용히 건너뛴다. 법인·태아는 대상 아님(태아는 출생 전이다).
 */
export function heirLacksBirthDateSource(
  heir: Pick<Heir, "relation" | "birthDate" | "residentNumber" | "isFetus">,
): boolean {
  if (heir.relation === "corporate" || heir.birthDate || heir.isFetus) return false;
  const rrn = heir.residentNumber;
  return !(rrn && isCompleteResidentNumber(rrn) && parseResidentNumber(rrn));
}

export interface FetusBirthDateIssue {
  scope: "heirs" | "cohabitantDependents" | "priorGifts";
  index: number;
  message: string;
}

/** 태아로 표시할 수 없는 관계 — 배우자·직계존속은 태아일 수 없고 법인은 자연인이 아니다. 대습상속 배우자(substituteRole)도 같다 */
const FETUS_BARRED_RELATIONS: readonly string[] = ["spouse", "lineal_ascendant", "corporate"];

/**
 * 태아(§20①1호·2호 「태아를 포함한다」)와 생년월일의 모순 — ⑧·⑫·1단계 진행·화면 경고 공용.
 * 태아가 아닌 사람의 생년월일이 상속개시일보다 뒤이면 미성년자공제 연수가 19년을 넘는다(사용자 결정 14번).
 * 생년월일은 해석되는 주민등록번호 값이 우선이다(④·⑭와 같은 `withResidentNumberIdentity`).
 */
export function fetusAndBirthDateIssues({
  heirs,
  cohabitantDependents,
  priorGifts,
  deathDate,
}: {
  heirs: readonly Heir[];
  cohabitantDependents?: readonly CohabitantDependent[];
  priorGifts?: readonly Pick<PriorGift, "doneeId">[];
  deathDate: string | undefined;
}): FetusBirthDateIssue[] {
  const issues: FetusBirthDateIssue[] = [];
  const check = (
    scope: FetusBirthDateIssue["scope"],
    index: number,
    who: string,
    p: { relation: string; substituteRole?: string; isFetus?: boolean; birthDate?: string },
  ) => {
    let message: string | undefined;
    if (p.isFetus && (FETUS_BARRED_RELATIONS.includes(p.relation) || p.substituteRole === "spouse"))
      message = `${who}: 배우자·직계존속·법인은 태아로 표시할 수 없습니다. 관계 또는 태아 표시를 확인하세요.`;
    else if (p.relation === "corporate" || !deathDate || !p.birthDate) return;
    else if (p.isFetus && p.birthDate < deathDate)
      message = `${who}: 태아로 표시했는데 생년월일이 상속개시일보다 앞섭니다. 태아 표시 또는 생년월일을 확인하세요.`;
    else if (!p.isFetus && p.birthDate > deathDate)
      message = `${who}의 생년월일(${p.birthDate})이 상속개시일보다 뒤입니다. 생년월일·주민등록번호를 확인하세요. 상속개시일 현재 태아라면 「태아」를 선택하세요.`;
    if (message) issues.push({ scope, index, message });
  };
  heirs.forEach((h, i) => check("heirs", i, h.name?.trim() || "상속인", withResidentNumberIdentity(h)));
  (cohabitantDependents ?? []).forEach((d, i) => check("cohabitantDependents", i, d.name?.trim() || "동거가족", d));
  const fetusIds = new Set(heirs.filter((h) => h.isFetus).map((h) => h.id));
  (priorGifts ?? []).forEach((g, i) => {
    if (g.doneeId && fetusIds.has(g.doneeId))
      issues.push({
        scope: "priorGifts",
        index: i,
        message: `사전증여 ${i + 1}: 태아는 사전증여 수증자가 될 수 없습니다. 수증자 또는 태아 표시를 확인하세요.`,
      });
  });
  return issues;
}

/** 2022.12.31. 이전 상속의 태아 공제 — 법문에 「태아를 포함한다」가 없던 시기(사용자 결정 14번: 공제 + 확인 필요). 해당 없으면 null */
export function fetusPre2023Notice(deathDate: string | undefined): string | null {
  return deathDate && deathDate < "2023-01-01"
    ? "2022.12.31. 이전 상속의 태아 공제는 해석이 갈립니다(조심 2020부8164 인정 · 재삼01254-2470 불인정). 공제해 계산합니다 — 확인 필요"
    : null;
}

/**
 * #7 §23 재해손실공제 — 재난 발생일이 없다. 엔진은 날짜가 없으면 「신고기한 이내」로 가정해
 * 공제한다(상속세 및 증여세법 §23① — 신고기한 이내 재난). 「기한 밖」으로 명시(`isWithinFilingDeadline: false`)한
 * 입력은 공제가 0이라 날짜를 요구하지 않는다(화면 ④는 이 키를 싣지 않는다).
 */
export function casualtyLossDateMissing(cl: CasualtyLossInput | undefined): boolean {
  return cl !== undefined && !cl.disasterDate && cl.isWithinFilingDeadline !== false;
}

const ANCILLARY_KEYS = [
  "ancillaryLandArea",
  "buildingFootprintArea",
  "ancillaryLandRegion",
  "ancillaryLandStdPrice",
  "ancillaryBuildingStdPrice",
] as const;

export const ANCILLARY_LAND_PARTIAL_MESSAGE =
  "주택부수토지 면적한도(§23의2①)는 부수토지 면적·건물 정착 면적·지역 구분·부수토지 기준시가·건물 기준시가 다섯 항목을 모두 입력하거나 모두 비워야 합니다(0은 빈칸으로 봅니다).";


/**
 * #11 상속세 및 증여세법 §23의2① 주택부수토지 면적한도 — 다섯 항목 중 일부만 입력. 엔진은 모두 있어야 차감하므로
 * 일부만 오면 차감 없이 동거주택공제가 커진다. 전부 또는 전무여야 한다. 반환: 비어 있는 키(부분 입력일 때만).
 * 0은 입력하지 않은 것으로 본다 — 토지 기준시가 0이면 토지 몫이 0이 돼 초과분이 조용히 사라진다. 화면도 0을 빈칸으로 보낸다.
 */
export function ancillaryLandMissingKeys(
  di: Pick<InheritanceDeductionInput, (typeof ANCILLARY_KEYS)[number]> | undefined,
): (typeof ANCILLARY_KEYS)[number][] {
  const missing = ANCILLARY_KEYS.filter((k) => !di?.[k]);
  return missing.length > 0 && missing.length < ANCILLARY_KEYS.length ? missing : [];
}

/**
 * 동거 칸이 숨은 카드(공제 대상이 아니게 된 상속인 — 앞 순위 추가·상속개시일 변경)에 남은 동거기간 값을 계산 입력에서 뺀다.
 * 엔진은 그 값을 읽지 않는데 빈 날짜가 ⑧·⑫를 막으면 고칠 칸이 없다. 동거 선언은 남긴다 — 「대상 상속인이 아니다」를 알리는 데 쓴다.
 */
export function withoutHiddenCohabitPeriods(heirs: Heir[], deathDate: string | undefined): Heir[] {
  return heirs.map((h) =>
    h.cohabitReasons === undefined || (h.isCohabitant === true && isCohabitDeductionEligibleHeir(h, heirs, deathDate))
      ? h
      : { ...h, cohabitReasons: undefined },
  );
}

/**
 * 요양 사유에 「1년 이상 치료·요양이 필요한 질병인가」(상증칙 §9의2 3호)를 답하지 않았다 — 답에 따라 그 기간을 빼는지, 동거가 끊긴 것인지가
 * 갈린다. 칸이 보이는 카드(공제 대상 상속인 + 동거 선언)만 본다 — 숨은 옛 값으로 막지 않는다. 단계 진행·⑧·⑫ 공용.
 */
export function cohabitMedicalUnanswered(
  heirs: readonly Heir[],
  deathDate: string | undefined,
): { heirIndex: number; reasonIndex: number; message: string } | null {
  for (const [heirIndex, h] of heirs.entries()) {
    if (h.isCohabitant !== true || !isCohabitDeductionEligibleHeir(h, heirs, deathDate)) continue;
    const reasonIndex = (h.cohabitReasons ?? []).findIndex(
      (r) => r.type === "medical" && r.needsOverOneYearTreatment === undefined,
    );
    if (reasonIndex >= 0) {
      return {
        heirIndex,
        reasonIndex,
        message: `${h.name?.trim() || "동거 상속인"}의 요양 사유에 「1년 이상 치료·요양이 필요한 질병인가」를 답하세요 (${INH.COHABIT_REASON_RULE} 3호).`,
      };
    }
  }
  return null;
}

/**
 * 상속세 및 증여세법 §23의2 동거주택 상속공제 — 동거주택 상속인별 지분(협의분할) 미입력.
 * 엔진은 「공제요건을 충족하는 상속인의 지분 상당액」(재산세과-97)에만 공제하며, 지분이 없으면 주택 전체를
 * 동거 상속인 몫으로 보지 않고(자동 안분 금지) 0으로 둔다(`share_missing`). 같은 술어
 * `resolveCohabitShareSource`로 ⑧·⑫가 계산을 막는다. heirs는 보지 않는다(엔진 판정과 정확히 같게).
 * 비거주자는 엔진이 동거주택공제를 0으로 두므로(§23의2 거주자 전용) 막지 않는다.
 */
export function cohabitShareIssue(
  estateItems: readonly EstateItem[],
  di:
    | Pick<
        InheritanceDeductionInput,
        "cohabitHouseStdPrice" | "cohabitDirectAmount" | "cohabitHouseRightType"
      >
    | undefined,
  decedentType?: string,
): { path: (string | number)[]; message: string } | null {
  if (decedentType === "non_resident") return null;
  const src = resolveCohabitShareSource(estateItems, di ?? {});
  switch (src.status) {
    case "missing_allocation":
      return {
        path: ["estateItems", src.index, "heirAllocations"],
        message: `동거주택 상속공제(§23의2): 동거주택으로 지정한 「${src.house.name || "주택"}」에 상속인별 지분이 없습니다. 자산 카드의 「협의분할」에서 상속인별 분배 금액을 입력하세요. 공제는 공제요건을 충족하는 상속인의 지분 상당액에만 적용됩니다.`,
      };
    case "missing_house":
      return {
        path: ["deductionInput", "cohabitHouseStdPrice"],
        message:
          "동거주택 상속공제(§23의2): 상속주택가액을 입력했지만 동거주택으로 지정한 자산이 없습니다. 상속재산 단계에서 주택 자산 카드의 「동거주택 공제 대상」을 켜고 협의분할로 상속인별 지분을 입력하세요. 지분 없이 공제액을 정하려면 「동거주택공제 직접 입력」을 쓰세요.",
      };
    case "multiple_houses":
      return {
        path: ["estateItems", src.indices[1], "isCohabitantHouse"],
        message: "동거주택 상속공제(§23의2): 동거주택은 1건만 지정하세요.",
      };
    default:
      return null;
  }
}

/**
 * 상속세 및 증여세법 §29 외국납부세액공제 — 「거주자의 사망으로 상속세를 부과하는 경우」가 요건이다.
 * 피상속인이 비거주자면 엔진이 0으로 두므로, 입력이 남아 있으면 ⑧·⑫가 막아 알린다.
 * ⑧ 체크리스트 「foreignTax」를 끄면 ④가 두 필드를 빼므로 이 검증을 통과한다.
 */
export function foreignTaxResidencyIssue(
  credit: Pick<InheritanceTaxCreditInput, "foreignTaxPaid" | "foreignInheritanceTaxBase"> | undefined,
  decedentType: string | undefined,
): { path: (string | number)[]; message: string } | null {
  if (decedentType !== "non_resident" || !credit) return null;
  const path = (credit.foreignTaxPaid ?? 0) > 0
    ? ["foreignTaxPaid"]
    : (credit.foreignInheritanceTaxBase ?? 0) > 0
      ? ["foreignInheritanceTaxBase"]
      : null;
  if (!path) return null;
  return {
    path,
    message:
      "외국납부세액공제(상증법 §29)는 거주자가 사망한 경우에만 적용합니다. 피상속인이 비거주자이면 공제 항목에서 「외국납부세액공제」 선택을 해제하세요.",
  };
}

/**
 * §29 외국납부세액공제 — 외국세액이 있으면 국외 상속재산 과세표준(상증령 §21① 한도식 분자)이 필요하다. 비우면 한도가 0이 되어
 * 말없이 공제하지 않았다(세액공제 리뷰 N-28, 사용자 결정 2026-12-28). 증여세 `foreignGiftTaxBaseMissing`과 같은 조건이다.
 * 비거주자는 공제 자체가 없으므로 위 거주자 요건만 알린다.
 */
export function foreignTaxBaseMissingIssue(
  credit: Pick<InheritanceTaxCreditInput, "foreignTaxPaid" | "foreignInheritanceTaxBase"> | undefined,
  decedentType: string | undefined,
): { path: (string | number)[]; message: string } | null {
  if (!credit || decedentType === "non_resident") return null;
  if (!((credit.foreignTaxPaid ?? 0) > 0) || (credit.foreignInheritanceTaxBase ?? 0) > 0) return null;
  return {
    path: ["foreignInheritanceTaxBase"],
    message:
      "외국납부세액공제 §29: 국외 상속재산 과세표준을 입력하세요 — 공제 한도(상증령 §21①)를 정하는 값입니다. 이 공제를 받지 않으면 공제 항목에서 「외국납부세액공제」 선택을 해제하세요.",
  };
}

/**
 * ④ 재상속분 재산 목록 → 엔진 입력. 이름도 가액도 없는 행만 뺀다 — 이름만 적은 행을 지우면 「전부 재상속」으로 계산돼 버리므로
 * 가액 0으로 남겨 아래 검증이 막게 한다(세액공제 리뷰 N-21, 사용자 결정 2026-12-28).
 */
export function shortTermReinheritAssetsInput(
  rows: readonly { name: string; value: string }[],
): InheritanceTaxCreditInput["shortTermReinheritAssets"] {
  const out = rows
    .map((a) => ({ name: a.name.trim() || undefined, priorValue: parseAmount(a.value) }))
    .filter((a) => a.name !== undefined || a.priorValue > 0);
  return out.length > 0 ? out : undefined;
}

/** ⑫ 경로(`creditInput` 기준)와 ⑧ 메시지를 함께 돌려주는 §30 검증 결과 */
export interface ShortTermReinheritIssue {
  path: (string | number)[];
  message: string;
}

/**
 * #10 상속세 및 증여세법 §30② 단기재상속세액공제 교차검증 — 자동 안분 fallback 금지.
 *
 * 엔진은 전의 상속재산가액(분모)이 없으면 분수 = 1(전부재상속)로, 전의 산출세액이 없으면 공제 0으로
 * 조용히 계산한다(두 칸을 모두 비운 전부재상속은 허용하고 입력 화면·결과 「주의 사항」에 알린다). 신규 재산별 배열 모델 + legacy 단일 분수 모델 모두 처리. 첫 문제만 돌려준다.
 * ⑧ 체크리스트 「shortTermReinherit」 비활성이면 ④가 필드를 전부 빼므로 이 검증을 통과한다.
 */
export function shortTermReinheritIssue(
  credit:
    | Pick<
        InheritanceTaxCreditInput,
        | "shortTermReinheritAssets"
        | "shortTermReinheritPriorDeathDate"
        | "shortTermReinheritPriorEstateValue"
        | "shortTermReinheritAssetValue"
        | "shortTermReinheritTaxPaid"
        | "shortTermReinheritPriorTaxEquivalent"
        | "shortTermReinheritYears"
      >
    | undefined,
  deathDate: string | undefined,
): ShortTermReinheritIssue | null {
  if (!credit) return null;
  const assets = credit.shortTermReinheritAssets;
  const priorDeath = credit.shortTermReinheritPriorDeathDate;
  const priorEstate = credit.shortTermReinheritPriorEstateValue;
  const hasArrayAssets = assets != null && assets.length > 0;
  const hasLegacyAsset =
    credit.shortTermReinheritAssetValue != null && credit.shortTermReinheritAssetValue > 0;
  const hasPrior = priorEstate != null && priorEstate > 0;
  const issue = (path: (string | number)[], message: string) => ({ path, message });

  // 달력에 없는 날짜(2021-00-07) — 경과 구간이 NaN이 돼 공제가 말없이 0원이 됐다(세액공제 리뷰 N-29)
  if (isUnrealIsoDate(priorDeath)) {
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      `단기재상속 §30: 1차(전의) 상속개시일(${priorDeath})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.`,
    );
  }
  // 1차 상속개시일 없이 다른 값만 — 공제율(§30②2호)을 정할 수 없어 공제가 말없이 0원이 됐다(세액공제 리뷰 N-22).
  // 날짜 칸이 없던 때(2026-06-04 전)의 이력은 화면에 없는 「경과 연수」로 공제율을 정했다 — 2년 3개월을 2로 적으면 90%가 되지만
  // 조문(「3년 이내」)은 80%다. 햇수만으로는 구간을 가릴 수 없어 날짜를 받는다(리뷰 N-23).
  const hasOtherValue =
    (credit.shortTermReinheritTaxPaid ?? 0) > 0 ||
    hasPrior ||
    hasLegacyAsset ||
    (assets ?? []).some((a) => a.priorValue > 0);
  if (!priorDeath && hasOtherValue) {
    const legacyYears = credit.shortTermReinheritYears;
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      `단기재상속 §30: 1차(전의) 상속개시일을 입력하세요 — ${
        legacyYears === undefined
          ? ""
          : `예전 입력의 「경과 연수 ${legacyYears}년」으로는 공제율 구간을 확인할 수 없습니다. `
      }경과 기간으로 공제율(상증법 §30②2호)을 정합니다. 이 공제를 받지 않으면 공제 항목에서 「단기재상속공제」 선택을 해제하세요.`,
    );
  }

  // 1차(전의) 상속개시일 ≤ 2차 상속개시일
  if (priorDeath && deathDate && priorDeath > deathDate) {
    return issue(
      ["shortTermReinheritPriorDeathDate"],
      "단기재상속 §30: 1차(전의) 상속개시일은 상속개시일보다 이후일 수 없습니다.",
    );
  }

  // ── 시기 구분 (2차 상속개시일) ──
  const applying =
    credit.shortTermReinheritTaxPaid != null && credit.shortTermReinheritTaxPaid > 0;
  if (applying && deathDate && deathDate < SHORT_TERM_REINH_PRE2020_START) {
    return issue(
      ["shortTermReinheritTaxPaid"],
      "단기재상속 §30: 상속개시일이 2002.12.31. 이전이면 이 계산기로 계산하지 않습니다(범위 밖).",
    );
  }
  if (applying && isShortTermReinheritPre2020Regime(deathDate)) {
    // 구 §30③ — 재상속분 재산가액 = 전의 상속재산가액 − 전의 상속세 상당액 (분모 필수)
    if (!hasPrior) {
      return issue(
        ["shortTermReinheritPriorEstateValue"],
        "단기재상속 §30: 2019.12.31. 이전 상속개시분은 전의 상속재산가액을 입력해야 합니다(구 §30③).",
      );
    }
    if (credit.shortTermReinheritPriorTaxEquivalent == null) {
      return issue(
        ["shortTermReinheritPriorTaxEquivalent"],
        "단기재상속 §30: 2019.12.31. 이전 상속개시분은 전의 상속세 상당액을 입력해야 합니다(구 §30③ — 납부하지 않았어도 뺍니다).",
      );
    }
  }

  if (hasArrayAssets) {
    // ── 재산별 배열 모델 (집행 30-22-1②) ──
    const blank = assets!.findIndex((a) => a.priorValue <= 0);
    if (blank >= 0) {
      const name = assets![blank].name?.trim();
      return issue(
        ["shortTermReinheritAssets", blank, "priorValue"],
        `단기재상속 §30: 재상속분 재산 ${name ? `「${name}」` : `${blank + 1}번째 행`}의 가액(1차 상속 당시 평가액)을 입력하세요. 재상속되지 않은 재산이면 그 행을 삭제하세요.`,
      );
    }
    if (!hasPrior) {
      return issue(
        ["shortTermReinheritPriorEstateValue"],
        "단기재상속 §30: 재상속분 재산을 입력한 경우 전의 상속재산가액(분모)을 입력해야 합니다.",
      );
    }
    if (credit.shortTermReinheritTaxPaid == null || credit.shortTermReinheritTaxPaid <= 0) {
      return issue(
        ["shortTermReinheritTaxPaid"],
        "단기재상속 §30: 재상속분 재산을 입력한 경우 전의 상속세 산출세액을 입력해야 합니다.",
      );
    }
    let sum = 0;
    for (let i = 0; i < assets!.length; i++) {
      const a = assets![i];
      // 각 재산 priorValue ≤ 전의 상속재산가액 (비율≤1, 집행 30-22-1③)
      if (a.priorValue > priorEstate!) {
        return issue(
          ["shortTermReinheritAssets", i, "priorValue"],
          `단기재상속 §30: 재상속분 재산 "${a.name ?? ""}" 가액이 전의 상속재산가액을 초과할 수 없습니다.`,
        );
      }
      sum += a.priorValue;
    }
    // Σ priorValue ≤ 전의 상속재산가액 (재상속분 합 ≤ 전상속재산)
    if (sum > priorEstate!) {
      return issue(
        ["shortTermReinheritAssets"],
        "단기재상속 §30: 재상속분 재산가액 합계가 전의 상속재산가액을 초과할 수 없습니다.",
      );
    }
    return null;
  }

  // ── legacy 단일 분수 모델 (§30②1호) — 분자·분모 동반 입력 강제 ──
  if (hasLegacyAsset && !hasPrior) {
    return issue(
      ["shortTermReinheritPriorEstateValue"],
      "단기재상속 §30②1호 안분: 재상속분 재산가액을 입력한 경우 전의 상속재산가액도 함께 입력해야 합니다.",
    );
  }
  if (!hasLegacyAsset && hasPrior) {
    return issue(
      ["shortTermReinheritAssetValue"],
      "단기재상속 §30②1호 안분: 전의 상속재산가액을 입력한 경우 재상속분 재산가액도 함께 입력해야 합니다.",
    );
  }
  if (hasLegacyAsset && hasPrior && credit.shortTermReinheritAssetValue! > priorEstate!) {
    return issue(
      ["shortTermReinheritAssetValue"],
      "단기재상속 §30②1호: 재상속분 재산가액(분자)이 전의 상속재산가액(분모)을 초과할 수 없습니다.",
    );
  }
  return null;
}

// ============================================================
// 상속개시일 하한 (⑧·⑫·1단계 게이트·화면 고지·사후관리 계산기 단일 소스)
// ============================================================

/**
 * 상속세 계산을 지원하는 가장 이른 상속개시일 — 지원 범위(사용자 결정 2026-12-26)이며 법문이 정하는 하한이 아니다.
 * 그래서 문구에 법적 근거를 적지 않는다. 증여세 하한(`GIFT_TAX_MIN_DATE`)과는 별개다.
 * 엔진의 옛 시기 분기는 남아 있다(직접 호출 테스트가 고정).
 */
export const INHERITANCE_TAX_MIN_DATE = "2016-01-01";

export const PRE_2016_INHERITANCE_TAX_MESSAGE =
  "상속개시일이 2016.1.1. 전인 상속세 계산은 지원하지 않습니다. 이 계산기는 2016.1.1. 이후 상속개시분만 계산합니다.";

/** 가업·영농 사후관리 계산기의 같은 하한 문구 */
export const PRE_2016_POSTMGMT_MESSAGE = "상속개시일이 2016.1.1. 전인 상속의 사후관리는 계산하지 않습니다.";

/** 상속개시일이 달력에 없는 날짜일 때의 문구 — ⑧(1단계·최종)·⑫·화면 고지 공통. 해당 없으면 null */
export function unrealDeathDateMessage(deathDate: string | undefined): string | null {
  return isUnrealIsoDate(deathDate) ? `상속개시일(${deathDate})이 달력에 없는 날짜입니다 — 월·일을 확인하세요.` : null;
}

/** 상속개시일이 세액 계산 하한 전인가 */
export function deathDateBelowTaxFloor(deathDate: string | undefined): boolean {
  return !!deathDate && /^\d{4}-\d{2}-\d{2}$/.test(deathDate) && deathDate < INHERITANCE_TAX_MIN_DATE;
}

// ============================================================
// 2027.7.1. 이후 상속의 가업상속공제 — 개정 §18의2 미반영이라 차단 (⑧·⑫·4단계 게이트·화면 고지·사후관리 단일 소스)
// ============================================================

/** 법률 제22150호 부칙 §1 1호·§2② — 이 날 전에 상속이 개시되면 종전 규정 */
export const FAMILY_BUSINESS_AMENDED_FROM = "2027-07-01";

export const FAMILY_BUSINESS_AMENDED_MESSAGE =
  `상속개시일이 2027.7.1. 이후인 상속의 가업상속공제는 계산하지 않습니다. 2027.7.1.부터 개정 ${INH.FAMILY_BUSINESS_AMENDMENT_2027}(법률 제22150호)가 적용되어 가업 요건·공제한도·사후관리 기간이 바뀌며, 이 계산기는 개정 규정을 반영하지 않았습니다. 공제 항목 「가업상속공제」의 선택을 끄면 가업상속공제를 뺀 세액을 계산합니다.`;

/** 4단계 화면 — 금액·요건 입력이 없으면 막지 않는다(공제 0원으로 계산). 「선택을 끄면」 안내는 막을 때만 맞다 */
export const FAMILY_BUSINESS_AMENDED_UNFILLED_MESSAGE =
  `상속개시일이 2027.7.1. 이후인 상속의 가업상속공제는 입력할 수 없습니다. 2027.7.1.부터 개정 ${INH.FAMILY_BUSINESS_AMENDMENT_2027}(법률 제22150호)가 적용되며, 이 계산기는 개정 규정을 반영하지 않았습니다. 세액은 가업상속공제를 뺀 금액으로 계산합니다.`;

export const FAMILY_BUSINESS_AMENDED_POSTMGMT_MESSAGE =
  `상속개시일이 2027.7.1. 이후인 상속의 가업상속 사후관리는 계산하지 않습니다. 개정 ${INH.FAMILY_BUSINESS_AMENDMENT_2027}(법률 제22150호)는 사후관리 기간 등이 바뀌었고, 이 계산기는 종전 5년 규정만 계산합니다.`;

/** 가업 사후관리의 양도소득세 상당액 공제 — 2027.1.1. 이후 부과분의 개정은 막지 않고 한계만 알린다 */
export const FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_NOTICE =
  `확인 필요 — 개정 ${INH.FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_2027}(법률 제22150호)는 2027.1.1. 이후 상속세를 부과하는 경우부터(상속개시일과 관계없음) ${INH.FAMILY_BUSINESS_CGT_INCOME_TAX_17_5_2}의 소득세도 소득세 상당액 공제에 넣습니다. 이 계산기의 공제 칸은 종전 문언(${STOCK_FAMILY_BUSINESS.IMPUTED_ACQUISITION_PRICE}의 양도소득세) 기준입니다.`;

export function familyBusinessAmendedEra(deathDate: string | undefined): boolean {
  return !!deathDate && /^\d{4}-\d{2}-\d{2}$/.test(deathDate) && deathDate >= FAMILY_BUSINESS_AMENDED_FROM;
}

/**
 * 개정 시기의 상속에 가업상속공제를 신청하는 입력인가 — 비거주자는 §18의2 대상이 아니다(엔진도 0).
 * 영위 연수만 있거나 재산의 가업 분류만 있으면 공제가 0원이라 막지 않는다.
 */
export function familyBusinessAmendedClaim(
  deathDate: string | undefined,
  decedentType: string | undefined,
  deduction:
    | Pick<InheritanceDeductionInput, "familyBusiness" | "familyBusinessValue" | "familyBusinessDirectAmount">
    | undefined,
): boolean {
  if (!familyBusinessAmendedEra(deathDate) || decedentType === "non_resident") return false;
  return (
    (deduction?.familyBusinessDirectAmount ?? 0) > 0 ||
    (deduction?.familyBusinessValue ?? 0) > 0 ||
    deduction?.familyBusiness !== undefined
  );
}

/**
 * 조특법 §30의6②(2019.12.31. 신설): 「주식등을 증여받고 가업을 승계한 거주자가 2인 이상인 경우에는 각 거주자가 증여받은
 * 주식등을 1인이 모두 증여받은 것으로 보아 증여세를 부과한다. 이 경우 각 거주자가 납부하여야 하는 증여세액은 대통령령으로
 * 정하는 방법에 따라 계산한 금액으로 한다.」 — 특례 공제는 수증자를 합쳐 하나다. 사전증여 과세표준 자동 도출
 * (derivePriorGiftTaxBase)은 수증자마다 특례 공제를 따로 빼므로, 가업승계 특례 수증자가 2명 이상이고 과세표준을 비운
 * 회차가 있으면 막고 직접 입력받는다(각자 몫 계산은 대통령령 위임 — 확인 필요). 수증자 구분은 엔진과 같이 doneeId
 * (없으면 회차마다 다른 수증자). ⑧·⑫ 같은 술어.
 */
export function familyBusinessMultiDoneeAutoTaxBase(gifts: readonly PriorGift[] | undefined): boolean {
  const fb = (gifts ?? []).filter((g) => g.specialTreatmentType === "family_business");
  if (!fb.some((g) => g.giftTaxBase === undefined)) return false;
  return familyBusinessMultiDonee(gifts);
}

/**
 * 가업승계 특례 수증자가 2명 이상인가(위 술어의 수증자 구분 — doneeId, 없으면 회차마다 다른 수증자).
 * 기납부 증여세 자동값(prior-gift-auto-tax.ts `specialPriorGiftDirectTaxReason`)도 2020.1.1. 이후 증여 행은 이 경우 각자 세액을
 * 계산하지 않는다 — 대통령령 위임, 확인 필요.
 */
export function familyBusinessMultiDonee(gifts: readonly PriorGift[] | undefined): boolean {
  const fb = (gifts ?? []).filter((g) => g.specialTreatmentType === "family_business");
  // 미선택 행을 회차마다 다른 수증자로 센다 — 「상속인에게 증여」 켜진 미선택 특례 행은 ⑧·⑫가 이 검사보다 먼저 막는다
  // (`checkSpecialTreatmentDoneeRule`). 토글 꺼진 행·엔진 직접 호출·이력 경로를 위해 남긴다.
  return new Set(fb.map((g, i) => g.doneeId ?? `__fb_${i}__`)).size >= 2;
}

export const FAMILY_BUSINESS_MULTI_DONEE_MESSAGE =
  `가업승계 특례 증여를 받은 수증자가 2명 이상이면 과세표준을 자동 도출하지 않습니다. 이 경우 1인이 모두 증여받은 것으로 보아 증여세를 부과하고 각자 세액은 대통령령으로 정하는 방법으로 나누므로(${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE}) 수증자마다 특례 공제를 따로 뺄 수 없습니다. 가업승계 특례 증여의 과세표준을 증여세 신고서대로 직접 입력하세요.`;

// ============================================================
// 상속인·수유자가 아닌 사람에게 배분 (⑧·단계 진행·⑫·배분 화면 단일 소스 — N-07, 사용자 결정 2026-12-25)
// ============================================================

/**
 * 납부의무자가 아닌 자연인 카드의 id — 며느리·사위 등 「기타」, 선순위 상속인이 있는 형제자매·직계존속.
 * 배부 엔진의 비납부 자연인(`inheritance-allocation.ts` nonPayerNaturals)과 같은 판정이다. 엔진은 이 사람에게 배분한
 * 재산·채무·추정상속재산·비과세를 0으로 두므로 그 몫의 세액이 다른 상속인에게 간다 — 그래서 배분을 막는다.
 * 상속포기자·대습상속인·수유자·비영리법인은 납부의무자이고 영리법인은 면제 경로가 따로 있어 들어가지 않는다.
 */
export function nonPayerNaturalIds(heirs: readonly Heir[]): Set<string> {
  return new Set(
    heirs.filter((h) => !isForProfitCorporate(h) && !isInheritanceTaxPayer(h, heirs)).map((h) => h.id),
  );
}

/** 대습상속인으로 넣었지만 원래 상속순위를 고르지 않아 법정상속분에 들어가지 못한 카드 */
const isSubstituteRankMissing = (h: Heir) => h.substituteGroupId != null && !h.substituteForRelation;

/** 카드에 「상속포기」 칸이 있는 관계인가 — 배우자·자녀·직계존속·형제자매(`isRenouncedHeir`). 4촌·대습상속인·손자녀 수유자 카드에는 없다 */
const hasRenounceToggle = (h: Heir) => isRenouncedHeir({ ...h, isHeir: false });

/** 배우자가 포기하지 않은 경우 — 직계존속은 배우자와 함께 상속하는 순위라 판례로만, 그 뒤 순위는 민법 문언으로 상속인이 아니다 */
function spouseHeirNote(h: Heir, seniors: readonly Heir[]): string {
  if (h.relation !== "lineal_ascendant") return `배우자가 상속하면 후순위는 상속인이 되지 않습니다(${INH.CIVIL_SPOUSE_RANK}).`;
  return (
    "자녀가 모두 포기해도 배우자가 상속하면 배우자가 단독상속인입니다(대법원 2020그42)." +
    (seniors.some((x) => x.substituteGroupId != null) ? " 대습상속인이 포기한 경우도 같은지는 확인 필요입니다." : "")
  );
}

/**
 * 선순위 상속인의 상속포기로 상속인이 된 사람에게 하는 안내 — 지금 상속인인 사람(`computeLegalShares`)이 앞 순위다.
 * 칸이 없는 앞 순위는 카드를 지운다. 그러면 포기로 받은 재산(§24 2호)을 알 수 없는 경우가 있어 직접 넣게 한다(비우면 공제가 남는다 —
 * 카드를 지우면 이 안내도 사라지므로 5단계가 다시 알린다: `mayNeedTypedHeirWaiver`).
 */
function renouncedSeniorGuide(h: Heir, heirs: readonly Heir[]): string {
  if (!isRealHeir(h)) return "";
  const seniorIds = new Set(computeLegalShares([...heirs]).shares.map((s) => s.heirId));
  const seniors = heirs.filter((x) => seniorIds.has(x.id));
  const steps = [
    seniors.some(hasRenounceToggle) ? "1단계 「상속인 편집」에서 선순위 상속인의 「상속포기」를 켜세요." : "",
    seniors.some((x) => !hasRenounceToggle(x))
      ? "「상속포기」 칸이 없는 선순위 상속인은 1단계에서 카드를 지우고, 5단계 「상속포기 후순위 상속」에 자동 반영 금액이 없으면 후순위가 상속받은 재산가액을 넣으세요. 지우는 선순위 상속인에게 사전증여·유증이 있으면 이 계산기로는 계산할 수 없습니다."
      : "",
    seniors.some((x) => x.relation === "spouse") ? spouseHeirNote(h, seniors) : "",
  ];
  return ` 선순위 상속인이 모두 상속을 포기해 상속인이 됐으면 ${steps.filter(Boolean).join(" ")}`;
}

/**
 * 손자녀(수유자 + 세대생략)로 바꾸면 상속인이 되는 카드에만 — 자녀가 모두 포기했고 배우자 등 앞 순위가 상속하지 않는 경우.
 * 배우자가 상속하면 켜도 상속인이 되지 않는다(대법원 2020그42).
 */
export function presumedGrandchildHint(h: Heir, heirs: readonly Heir[]): string {
  const isOther = h.relation === "other";
  if (!isOther && (h.relation !== "legatee" || h.isGenerationSkipBeneficiary)) return "";
  const asGrandchild = heirs.map((x): Heir =>
    x.id === h.id ? { ...x, relation: "legatee", isGenerationSkipBeneficiary: true } : x,
  );
  if (!statutoryHeirIds(asGrandchild).has(h.id)) return "";
  const how = isOther
    ? "1단계 「상속인 편집」의 「관계 변경」에서 수유자로 바꾼 뒤 「세대생략 할증 대상」을 켜세요."
    : "그 손자녀(수유자) 카드에서 「세대생략 할증 대상」을 켜세요.";
  return ` 자녀가 모두 상속을 포기해 손자녀가 상속인이면 ${how}`;
}

/**
 * 배분할 수 없는 사람을 고치는 방법 — 차단 문구와 배분 화면이 같이 쓴다.
 * `heirsOnly`(추정상속재산)는 수유자에게도 배분할 수 없어 「수유자로 바꾸세요」를 말하지 않고, 상속인이 되는 길만 알린다.
 */
export function nonPayerFixGuide(h: Heir, heirs: readonly Heir[], heirsOnly = false): string {
  if (isSubstituteRankMissing(h)) {
    return "대습상속인의 원래 상속순위를 고르지 않아 상속인으로 볼 수 없습니다. 1단계 「상속인 편집」에서 사망한 자녀·형제자매 중 하나를 고르세요.";
  }
  const heirToggle =
    h.relation !== "other" || h.substituteGroupId != null
      ? ""
      : h.isHeir === false
        ? " 상속인이면 같은 창에서 「상속인 여부」나 「대습상속인」을 켜세요."
        : " 대습상속인이면 같은 창에서 「대습상속인」을 켜세요.";
  if (heirsOnly) return `${presumedGrandchildHint(h, heirs)}${heirToggle}${renouncedSeniorGuide(h, heirs)}`.trim();
  // 「기타」로 넣은 손자녀는 상속인이 돼도 세대생략 할증(§27)이 붙지 않는다
  const grandchild = heirToggle && " 손자녀이면 수유자로 바꾼 뒤 「세대생략 할증 대상」도 켜세요.";
  return `유증·사인증여 등을 받은 사람이면 1단계 「상속인 편집」의 「관계 변경」에서 수유자로 바꾸세요.${grandchild}${heirToggle}${renouncedSeniorGuide(h, heirs)}`;
}

const NON_PAYER_RELATION: Partial<Record<Heir["relation"], string>> = {
  spouse: "배우자",
  child: "자녀",
  lineal_ascendant: "직계존속",
  sibling: "형제자매",
};

export interface NonPayerAllocationIssue {
  /** ⑫ 경로(상속세 입력 루트 기준) */
  path: (string | number)[];
  message: string;
}

/**
 * 상속인·수유자가 아닌 사람에게 금액을 배분한 항목 — 자산·채무(공과금·장례비 포함)·추정상속재산·비과세(불산입 포함).
 * 추정상속재산은 가산액이 있을 때만 본다 — 가산액이 0이면 엔진이 배분을 읽지 않고 화면에도 배분 칸이 없다.
 */
export function nonPayerAllocationIssues(
  input: Partial<Pick<InheritanceTaxInput, "estateItems" | "debtItems" | "presumedItems" | "exemptions" | "deathDate">> & {
    heirs: readonly Heir[];
  },
): NonPayerAllocationIssue[] {
  const ids = nonPayerNaturalIds(input.heirs);
  if (ids.size === 0) return [];
  const issues: NonPayerAllocationIssue[] = [];
  const check = (
    key: "estateItems" | "debtItems" | "presumedItems" | "exemptions",
    index: number,
    allocations: readonly HeirAllocation[] | undefined,
    label: string,
    otherwise: string,
    heirsOnly = false,
  ) => {
    for (const a of allocations ?? []) {
      const h = a.amount > 0 && ids.has(a.heirId) ? input.heirs.find((x) => x.id === a.heirId) : undefined;
      if (!h) continue;
      const relation = NON_PAYER_RELATION[h.relation] ?? "기타";
      const who = h.name?.trim() ? `「${h.name.trim()}」(${relation})` : `「${relation}」(이름 없음)`;
      issues.push({
        path: [key, index, "heirAllocations"],
        message: isSubstituteRankMissing(h)
          ? `${label}: 배분받은 ${who}은(는) ${nonPayerFixGuide(h, input.heirs)}`
          : `${[`${label}: 배분받은 ${who}은(는) 이 상속의 상속인·수유자가 아닙니다.`, nonPayerFixGuide(h, input.heirs, heirsOnly), otherwise].filter(Boolean).join(" ")} (${INH.LEGATEE_DEFINITION} · ${INH.TAXPAYER_SHARE})`,
      });
    }
  };
  const TO_PAYER = "그 밖에는 상속인·수유자에게 배분하세요.";
  input.estateItems?.forEach((it, i) =>
    check(
      "estateItems",
      i,
      it.heirAllocations,
      `자산 「${it.name?.trim() || "이름 없음"}」`,
      "상속인이 받은 재산을 넘겨준 것이면 그 상속인에게 배분하세요.",
    ),
  );
  input.presumedItems?.forEach((it, i) => {
    if (evaluatePresumedItem(it, input.deathDate).addedAmount <= 0) return;
    check(
      "presumedItems",
      i,
      it.heirAllocations,
      `추정상속재산 「${PRESUMED_CATEGORY_META[it.category].label}」`,
      // 추정상속재산은 수유자도 받을 수 없다(`presumedNonHeirAllocationIssues`)
      "추정상속재산은 수유자에게도 배분할 수 없으니 상속인에게 배분하세요.",
      true,
    );
  });
  input.exemptions?.forEach((it, i) =>
    check(
      "exemptions",
      i,
      it.heirAllocations,
      `비과세·불산입 「${findExemptionRuleById(it.ruleId)?.name ?? it.ruleId}」`,
      TO_PAYER,
    ),
  );
  input.debtItems?.forEach((it, i) =>
    check(
      "debtItems",
      i,
      it.heirAllocations,
      `${it.category === "funeral" ? "장례비" : it.category === "tax" ? "공과금" : "채무"} 「${it.name?.trim() || "이름 없음"}」`,
      TO_PAYER,
    ),
  );
  return issues;
}
