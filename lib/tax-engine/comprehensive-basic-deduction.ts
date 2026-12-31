/**
 * 2027 귀속부터의 주택분 납세의무 기준과 기본공제 — 종합부동산세법 §7①·§8①② (법률 제22153호, 2027.1.1. 시행)
 *
 * 2026까지는 「공제액을 넘으면 과세」였지만 2027부터 기준과 공제액이 갈라진다.
 *   - 납세의무(§7①): 공시가격 합산액이 1세대 1주택자 14억·법인 0원·그 밖 9억을 **초과**
 *   - 기본공제(§8①): 1세대 1주택자 거주 14억/비거주 12억 · 부부 공동명의 1주택(각자) 9억/6억 ·
 *     법인 9억/0원 · 그 밖 4억 + 5억 × 거주주택가액 ÷ 주택가액합계액 (4호 계산식은 법령에 그림으로 실려 있다)
 *
 * 시행령 대기(§8⑦) — 아래는 계획서 §8 결정에 따른 처리이고, 시행령이 나오면 다시 본다.
 *   - Q-3 기준과 비교하는 합산액에 합산배제 주택을 넣는다(§8③은 「§8① 과세표준 합산」에서만 뺀다).
 *   - Q-4 §8⑤(종전 §8④) 의제자의 기준은 9억(§8⑤은 「제1항을 적용할 때」만 의제). 부부 특례(§10의2)는 「§7①에도 불구하고」라 기준이 없다.
 *   - Q-5 거주주택가액·합계액은 과세표준에 들어가는 공시가격(지분·감면 반영, 합산배제 제외).
 *   - Q-6 부득이한 사유(§8②)는 비거주로 계산하고, 거주로 인정될 때의 세액을 따로 낸다.
 */
import { safeMultiplyThenDivide } from "./tax-utils";
import type { CorporateHousingClass } from "./types/comprehensive-corporate.types";
import type { HousingDeduction2027Detail, ResidenceStatus } from "./types/comprehensive-residence.types";
import type { ComprehensiveTaxInput, ComprehensiveTaxResult } from "./types/comprehensive.types";

/** 거주 여부가 공제를 가르는 첫 귀속연도 */
export const RESIDENCE_DEDUCTION_FIRST_YEAR = 2027;

export const DEDUCTION_2027 = {
  THRESHOLD_ONE_HOUSE: 1_400_000_000,
  THRESHOLD_GENERAL: 900_000_000,
  ONE_HOUSE_RESIDENT: 1_400_000_000,
  ONE_HOUSE_NON_RESIDENT: 1_200_000_000,
  JOINT_SEPARATE_RESIDENT: 900_000_000,
  JOINT_SEPARATE_NON_RESIDENT: 600_000_000,
  CORPORATE_GENERAL: 900_000_000,
  GENERAL_BASE: 400_000_000,
  GENERAL_RESIDENCE_PART: 500_000_000,
} as const;

export interface DeductionHouse {
  /** 과세표준에 들어가는 공시가격(지분·감면·부속토지 안분 반영) */
  value: number;
  residenceStatus?: ResidenceStatus;
  /** §8⑤ 의제로 지정한 주택의 유형 (일반주택이면 none/미입력) */
  section8para4Type?: string;
}

export interface Deduction2027Input {
  corporateClass?: CorporateHousingClass;
  /** 1세대 1주택자 취급의 근거. 없으면 null */
  oneHouseBasis: "actual" | "joint_special" | "deemed" | null;
  /** 부부 공동명의 1주택을 각자 납부(§8①2호) */
  isSpouseJointSeparate: boolean;
  /** 합산배제로 빠지지 않은 주택 */
  houses: DeductionHouse[];
  /** 기준과 비교하는 공시가격 합산액 — 합산배제 주택 포함, 지분·감면 반영 */
  thresholdValue: number;
}

/** 거주로 계산하는 주택인가 — 부득이한 사유·미입력은 비거주로 본다 */
const resides = (h: DeductionHouse) => h.residenceStatus === "resident";

/**
 * 1세대 1주택자가 「소유한 주택에 거주」하는가.
 * §8⑤ 의제에서 특례주택 거주는 일시적 2주택의 신규주택만 인정한다(재정경제부 문답자료 40쪽 — 시행령 대기).
 */
function oneHouseResident(houses: DeductionHouse[]): boolean {
  return houses.some(
    (h) => resides(h) && ((h.section8para4Type ?? "none") === "none" || h.section8para4Type === "temporary_two_house"),
  );
}

export function resolveHousingDeduction2027(input: Deduction2027Input): HousingDeduction2027Detail {
  const { corporateClass, oneHouseBasis, isSpouseJointSeparate, houses, thresholdValue } = input;
  const C = DEDUCTION_2027;
  const done = (
    d: Pick<HousingDeduction2027Detail, "kind" | "threshold" | "amount" | "isResident"> & Partial<HousingDeduction2027Detail>,
  ): HousingDeduction2027Detail => ({
    ...d,
    thresholdValue,
    exceedsThreshold: d.threshold === null || thresholdValue > d.threshold,
  });

  if (corporateClass) {
    return done({
      kind: "corporate",
      threshold: 0,
      amount: corporateClass === "corporate_special" ? 0 : C.CORPORATE_GENERAL,
      isResident: false,
    });
  }
  if (oneHouseBasis) {
    const isResident = oneHouseResident(houses);
    return done({
      kind: "one_house",
      threshold:
        oneHouseBasis === "joint_special" ? null : oneHouseBasis === "deemed" ? C.THRESHOLD_GENERAL : C.THRESHOLD_ONE_HOUSE,
      amount: isResident ? C.ONE_HOUSE_RESIDENT : C.ONE_HOUSE_NON_RESIDENT,
      isResident,
    });
  }
  if (isSpouseJointSeparate) {
    const isResident = houses.some(resides);
    return done({
      kind: "joint_separate",
      threshold: C.THRESHOLD_GENERAL,
      amount: isResident ? C.JOINT_SEPARATE_RESIDENT : C.JOINT_SEPARATE_NON_RESIDENT,
      isResident,
    });
  }
  const totalHouseValue = houses.reduce((s, h) => s + h.value, 0);
  const residenceHouseValue = houses.filter(resides).reduce((s, h) => s + h.value, 0);
  return done({
    kind: "general",
    threshold: C.THRESHOLD_GENERAL,
    amount:
      C.GENERAL_BASE +
      (totalHouseValue > 0 ? safeMultiplyThenDivide(C.GENERAL_RESIDENCE_PART, residenceHouseValue, totalHouseValue) : 0),
    isResident: residenceHouseValue > 0,
    residenceHouseValue,
    totalHouseValue,
  });
}

/** 엔진 입력·주택별 재산세 결과에서 2027 공제를 낸다. 2026 이전 귀속이거나 주택이 없으면 undefined */
export function housingDeduction2027Of(
  input: ComprehensiveTaxInput,
  ctx: Pick<Deduction2027Input, "corporateClass" | "oneHouseBasis" | "thresholdValue"> & {
    propertyResults: ComprehensiveTaxResult["properties"];
  },
): HousingDeduction2027Detail | undefined {
  if (input.assessmentYear < RESIDENCE_DEDUCTION_FIRST_YEAR || input.properties.length === 0) return undefined;
  const byId = new Map(input.properties.map((p) => [p.propertyId, p]));
  return resolveHousingDeduction2027({
    corporateClass: ctx.corporateClass,
    oneHouseBasis: ctx.oneHouseBasis,
    thresholdValue: ctx.thresholdValue,
    isSpouseJointSeparate: input.isSpouseJointSeparate === true,
    houses: ctx.propertyResults
      .filter((r) => !r.isExcluded)
      .map((r) => {
        const p = byId.get(r.propertyId);
        return {
          value: r.effectiveAssessedValue ?? r.assessedValue,
          residenceStatus: p?.residenceStatus,
          section8para4Type: p?.section8para4Type,
        };
      }),
  });
}
