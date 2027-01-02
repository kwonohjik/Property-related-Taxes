/**
 * 비사업용 토지 판정 v2 엔진 — 총괄 (PDF p.1695~1697 4단계 흐름)
 *
 *   ① 사실상 지목 판정 (§168-7)
 *      ↓
 *   ② 무조건 사업용 의제 검토 (§168-14 ③)
 *      ↓  (해당 시 즉시 사업용 확정)
 *   ③ 기간기준 공통 적용 (§168-6) — 지목별 judge 내부에서 호출
 *      ↓
 *   ④ 개별 지목별 사업용 기간 판정
 */

import { NBL, TRANSFER } from "../legal-codes";
import type {
  CategoryJudgeResult,
  JudgmentStep,
  NonBusinessLandInput,
  NonBusinessLandJudgment,
  NonBusinessLandJudgmentRules,
} from "./types";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "./types";
import { classifyLandCategory, consumesGracePeriods, consumesPeriodJudgmentDate } from "./land-category";
import { deemedTransferDateIssue, deemedTransferDateIssueMessage } from "./deemed-transfer-date-range";
import { checkUnconditionalExemption } from "./unconditional-exemption";
import { judgeFarmland } from "./farmland";
import { judgeForest } from "./forest";
import { judgePasture } from "./pasture";
import { judgeHousingLand } from "./housing-land";
import { judgeBuildingSiteLand } from "./building-site-land";
import { judgeVillaLand } from "./villa-land";
import { judgeOtherLand } from "./other-land";
import { treatNegligibleExcessAsBusiness } from "./utils/area-proportioning";
import { checkIncorporationGrace } from "./period-criteria";
import { computeResidenceMatchSummary } from "./residence";
import { applyCoOwnershipRatio } from "./co-ownership";
import { isNblLthdExclusionEra } from "../data/lthd-non-business-land-era";
import { nblSurchargeRateFor } from "../data/nbl-surcharge-rate-history";

/**
 * 메인 진입점 — 기존 v1 시그니처 호환.
 */
export function judgeNonBusinessLand(
  input: NonBusinessLandInput,
  rules: NonBusinessLandJudgmentRules = DEFAULT_NON_BUSINESS_LAND_RULES,
): NonBusinessLandJudgment {
  const judgmentSteps: JudgmentStep[] = [];
  const appliedLawArticles: string[] = [NBL.MAIN, NBL.CRITERIA];
  const warnings: string[] = [];

  // 이월과세 — 소유기간 기산일이 증여자 취득일임을 밝힌다(판정식은 그대로). 법문에 명문이 없어 해석례를 따랐다.
  if (input.carryoverOwnership) {
    warnings.push(
      `이월과세(${TRANSFER.CARRYOVER_TAXATION}①) 자산이라 소유기간을 증여자 취득일(${input.acquisitionDate.toISOString().slice(0, 10)})부터 셌습니다 — ` +
        `${NBL.CRITERIA}은 「토지의 소유기간」만 정하고 이월과세 기산일을 따로 정하지 않아, 비사업용 토지 판정의 취득시기를 증여한 배우자 또는 ` +
        "직계존비속이 해당 자산을 취득한 날로 본 국세청 해석(서면인터넷방문상담4팀-2622 · 부동산거래관리과-1112 · 부동산납세과-539)을 따랐습니다. " +
        "자경·재촌 등 사용기간은 입력된 구간을 소유기간 안에서 그대로 셌고, 증여자 보유기간의 사용 사실을 이어서 세는 것에 대한 직접 해석은 확인하지 못했습니다 — 확인이 필요합니다.",
    );
  }

  // ── Step 1: 사실상 지목 판정 (§168-7) ────────────────────────────
  const category = classifyLandCategory(input);
  judgmentSteps.push({
    id: "land_category",
    label: "Step 1 사실상 지목 판정",
    status: "PASS",
    detail: category.detail,
    legalBasis: NBL.CATEGORY,
  });
  appliedLawArticles.push(NBL.CATEGORY);

  // 수유자(상속인 아닌 유증·사인증여) — 매퍼가 상속 특례 입력을 비웠다. 임야·목장 3년만 직접 해석이 없다
  // (농지 상속 3년 §168의8③2호는 기준-2019-법령해석재산-0324가 직접 답했다).
  if (input.nonHeirBequest) {
    warnings.push(
      `상속인이 아닌 사람이 유증·사인증여로 받은 토지라 상속 특례(${NBL.UNCONDITIONAL} 1호·1호의2·3호 나목 취득일 소급·4호 나목, ` +
        `농지 상속 3년(${NBL.FARMLAND_INHERIT_3Y}), 임야·목장용지 상속 3년)를 적용하지 않았습니다(서면인터넷방문상담5팀-927 · 사전-2024-법규재산-0820 · ` +
        "부동산거래관리과-0994 · 기준-2019-법령해석재산-0324)." +
        (category.categoryGroup === "forest" || category.categoryGroup === "pasture"
          ? ` ${category.categoryGroup === "forest" ? NBL.FOREST_INHERIT_3Y : NBL.PASTURE_INHERIT_3Y}(상속 3년)은 직접 해석이 없어 같은 기준으로 판정했습니다 — 확인이 필요합니다.`
          : ""),
    );
  }

  // ── Step 2: 무조건 사업용 의제 (§168-14 ③) ────────────────────────
  const uncond = checkUnconditionalExemption(input, category.categoryGroup);
  if (uncond.isExempt) {
    judgmentSteps.push({
      id: "unconditional_exemption",
      label: "Step 2 무조건 사업용 의제",
      status: "PASS",
      detail: uncond.detail,
      legalBasis: uncond.legalBasis ?? NBL.UNCONDITIONAL,
    });
    appliedLawArticles.push(uncond.legalBasis ?? NBL.UNCONDITIONAL);
    return assemble({
      isNonBusinessLand: false,
      reason: `사업용 (무조건 의제: ${uncond.detail})`,
      category: category.categoryGroup,
      categoryResult: null,
      unconditionalResult: {
        isApplied: true,
        reason: uncond.reason,
        detail: uncond.detail,
      },
      steps: judgmentSteps,
      appliedLaws: appliedLawArticles,
      warnings,
      input,
      rules,
    });
  }
  judgmentSteps.push({
    id: "unconditional_exemption",
    label: "Step 2 무조건 사업용 의제",
    status: "NOT_APPLICABLE",
    detail: "해당 사유 없음 — 개별 지목별 판정 진행",
    legalBasis: NBL.UNCONDITIONAL,
  });

  // ── Step 3 준비: 유예기간(§168의14①·§83의5①) — form-mapper에서 사유별 자동산정 완료 ──
  const engineInput: NonBusinessLandInput = input;

  // NBL2611-V2-C1 — 이 지목의 판정은 유예기간 입력을 읽지 않는다(`consumesGracePeriods`). 화면이 「사업용 사용 기간에 가산됩니다」라고
  // 안내하던 입력이 결과에 닿지 않으므로 사실대로 알린다. 기타토지는 B3(R08), 주택부수토지는 D1(R20)에서 반영했고, 남은 것은 건물(비주택) 부수토지다.
  if (input.gracePeriods.length > 0 && !consumesGracePeriods(input.landType)) {
    warnings.push(
      `부득이한 사유 유예기간(${NBL.UNAVOIDABLE_PERIOD}) 입력이 ${category.categoryLabel} 판정에는 반영되지 않았습니다 — ` +
        "해당 사유가 있으면 이 판정에 반영되지 않았음을 전제로 확인이 필요합니다(모름 = 혜택 불성립).",
    );
  }
  // NBL2611-V2-PR04 — 양도일 의제일이 취득일과 같거나 빠르거나 양도일보다 늦으면 소유일수가 0이 되어 비사업용으로 접힌다(입력 오류).
  if (
    consumesPeriodJudgmentDate(input.landType) &&
    input.deemedTransferReason &&
    input.deemedTransferReason !== "none" &&
    input.deemedTransferDate
  ) {
    const dIssue = deemedTransferDateIssue(input.deemedTransferDate, input.acquisitionDate, input.transferDate);
    if (dIssue) {
      warnings.push(
        deemedTransferDateIssueMessage(
          dIssue,
          input.deemedTransferDate.toISOString().slice(0, 10),
          input.acquisitionDate.toISOString().slice(0, 10),
          input.transferDate.toISOString().slice(0, 10),
        ),
      );
    }
  }

  // ── Step 4: 개별 지목별 judge ─────────────────────────────────────
  let catResult: CategoryJudgeResult;
  switch (category.categoryGroup) {
    case "farmland":
      catResult = judgeFarmland(engineInput, rules);
      break;
    case "forest":
      catResult = judgeForest(engineInput, rules);
      break;
    case "pasture":
      catResult = judgePasture(engineInput, rules);
      break;
    case "housing":
      catResult = judgeHousingLand(engineInput, rules);
      break;
    case "building_site":
      // 건물(비주택) 부수토지 — §101①2호. 주택 배율(§168의12)을 쓰지 않는다(A-BS-1).
      catResult = judgeBuildingSiteLand(engineInput, rules);
      break;
    case "villa": {
      const villaResult = judgeVillaLand(engineInput, rules);
      if (villaResult.action === "REDIRECT_TO_CATEGORY") {
        /**
         * 별장 비사용기간이 기간기준 충족 → 주택부수토지로 자동 재분류.
         *
         * ⚠️ 재분류 후에는 **주택 정착면적**이 판정을 좌우한다(§168의12 배율 × 정착면적).
         *    종전에는 별장 UI에 정착면적 입력란이 없어 이 경로가 **구조적으로 항상**
         *    `housing-land.ts`의 「정착면적 미입력」 분기에 떨어져 전량 비사업용으로 확정됐다
         *    (E1-02, 2026-09-02 코드리뷰). ⑤에 입력란을 추가하고 ⑧이 요구하도록 바꿨으며,
         *    여기서는 그래도 값이 비면 **무엇 때문에 그렇게 판정됐는지**를 결과에 남긴다.
         */
        catResult = judgeHousingLand(
          { ...engineInput, landType: "housing_site" },
          rules,
        );
        // NBL2611-V8-VL05 — 재분류 사실은 항상 알린다(종전에는 정착면적이 빈 경우의 경고뿐이었다).
        const reclassNotice =
          "별장 비사용기간이 기간기준을 충족해 별장이 아니므로 주택부수토지로 재분류해 판정했습니다 — " +
          "인정면적은 주택 정착면적 × 용도지역별 배율(영 §168의12)입니다.";
        const redirectWarnings =
          !engineInput.housingFootprint || engineInput.housingFootprint <= 0
            ? [
                "별장 요건 미해당으로 주택부수토지로 재분류했으나 주택 정착면적이 입력되지 않았습니다 — " +
                  "인정면적이 0이 되어 전량 비사업용으로 판정됩니다. 정착면적을 입력하세요.",
              ]
            : [];
        catResult = {
          ...catResult,
          steps: [...villaResult.steps, ...catResult.steps],
          appliedLaws: [...villaResult.appliedLaws, ...catResult.appliedLaws],
          warnings: [
            ...(villaResult.warnings ?? []),
            ...(catResult.warnings ?? []),
            reclassNotice,
            ...redirectWarnings,
          ],
        };
      } else {
        catResult = villaResult;
      }
      break;
    }
    case "other_land":
      catResult = judgeOtherLand(engineInput, rules);
      break;
    default:
      judgmentSteps.push({
        id: "category_unknown",
        label: "Step 4 지목 분류 불가",
        status: "FAIL",
        detail: "지원하지 않는 토지 유형",
        legalBasis: NBL.CATEGORY,
      });
      return assemble({
        isNonBusinessLand: true,
        reason: "지목 분류 불가 — 비사업용 간주",
        category: category.categoryGroup,
        categoryResult: null,
        steps: judgmentSteps,
        appliedLaws: appliedLawArticles,
        warnings,
        input: engineInput,
        rules,
      });
  }

  // NBL2611-V9-I · Q-7 (나) — 초과가 있어도 비율이 4자리 반올림으로 0이면 사업용(비사업용인데 비율 0 모순 방지).
  catResult = treatNegligibleExcessAsBusiness(catResult);

  judgmentSteps.push(...catResult.steps);
  appliedLawArticles.push(...catResult.appliedLaws);
  if (catResult.warnings) warnings.push(...catResult.warnings);

  const judgment = assemble({
    isNonBusinessLand: !catResult.isBusiness,
    reason: catResult.reason,
    category: category.categoryGroup,
    categoryResult: catResult,
    steps: judgmentSteps,
    appliedLaws: appliedLawArticles,
    warnings,
    input: engineInput,
    rules,
  });

  // 공동소유 지분 적용 — 지분율이 1 미만인 경우에만
  const ownershipRatio = input.ownerProfile?.ownershipRatio;
  if (ownershipRatio !== undefined && ownershipRatio < 1) {
    return applyCoOwnershipRatio(judgment, ownershipRatio);
  }

  return judgment;
}

// ============================================================
// 결과 조립 헬퍼
// ============================================================

interface AssembleArgs {
  isNonBusinessLand: boolean;
  reason: string;
  category: string;
  categoryResult: CategoryJudgeResult | null;
  unconditionalResult?: {
    isApplied: boolean;
    reason: import("./types").UnconditionalExemptionReason;
    detail: string;
  };
  steps: JudgmentStep[];
  appliedLaws: string[];
  warnings: string[];
  input: NonBusinessLandInput;
  rules: NonBusinessLandJudgmentRules;
}

function assemble(args: AssembleArgs): NonBusinessLandJudgment {
  const {
    reason,
    categoryResult,
    unconditionalResult,
    steps,
    appliedLaws,
    warnings,
    input,
    rules,
  } = args;

  // [Bug-01 fix] REDIRECT 경로에서는 비사업용으로 조립하지 말 것.
  // 별장 비사용기간이 기간기준을 충족하면 실제 용도 재입력이 필요하므로
  // 중과세가 잘못 부과되지 않도록 isNonBusinessLand를 false로 강제한다.
  const needsRedirect = categoryResult?.action === "REDIRECT_TO_CATEGORY";
  const isNonBusinessLand = needsRedirect ? false : args.isNonBusinessLand;

  // 전체 소유기간 등 기간 분석 정보 추출
  const totalOwnershipDays = categoryResult?.totalOwnershipDays ?? 0;
  const effectiveBusinessDays = categoryResult?.effectiveBusinessDays ?? (unconditionalResult?.isApplied ? totalOwnershipDays : 0);
  const gracePeriodDays = categoryResult?.gracePeriodDays ?? 0;
  const businessUseRatio = categoryResult?.businessUseRatio ?? (unconditionalResult?.isApplied ? 1 : 0);
  const criteria = categoryResult?.criteria ?? {
    rule2of3Years: unconditionalResult?.isApplied ?? false,
    rule5Years: false,
    rule80Percent: unconditionalResult?.isApplied ?? false,
  };

  // 편입유예 요약 (농지·목장에서 기록된 정보를 재구성)
  let urbanIncorporationGrace: NonBusinessLandJudgment["urbanIncorporationGrace"];
  if (input.urbanIncorporationDate) {
    const g = checkIncorporationGrace(input.urbanIncorporationDate, input.transferDate, rules);
    urbanIncorporationGrace = {
      isApplied: g.isApplied,
      graceYears: g.graceYears,
      graceEndDate: g.graceEndDate,
    };
  }

  // REDIRECT 전파 (needsRedirect는 상단에서 이미 계산)
  const action = categoryResult?.action;
  const redirectHint = categoryResult?.redirectHint;

  // 재촌 인정 근거 (echo — 표시 전용, 판정 로직 무영향). 재촌 판정 대상인 농지·임야만.
  const residenceMatchRaw =
    input.landType === "farmland" || input.landType === "forest"
      ? computeResidenceMatchSummary(input.ownerProfile?.residenceHistories, input.landLocation, {
          adjacentSigunguCodes: input.adjacentSigunguCodes,
          reorgAdjacentSigunguCodes: input.reorgAdjacentSigunguCodes,
          distanceLimitKm: rules.farmlandDistanceKm,
          requireResidentRegistration: input.landType === "forest",
        })
      : undefined;
  // 근거 조문이 지목마다 다르므로 지목을 함께 싣는다 (U3-02 — 농지 §153③ / 임야 §168조의9②)
  const residenceMatch = residenceMatchRaw
    ? { ...residenceMatchRaw, landCategory: input.landType as "farmland" | "forest" }
    : undefined;

  return {
    isNonBusinessLand,
    judgmentReason: reason,
    action,
    redirectHint,
    needsRedirect,
    totalOwnershipDays,
    businessUseDays: categoryResult?.effectiveBusinessDays ?? 0,
    gracePeriodDays,
    effectiveBusinessDays,
    businessUseRatio,
    criteria,
    areaProportioning: categoryResult?.areaProportioning,
    // NBL2611-V10-P — 기간기준 처리 방식 echo(표시 전용). 지목별 judge가 채우지 않은 지목(농지·임야·목장)은 사용기간으로 실제 판정한다.
    // 무조건 사업용 의제 조기 확정·판정 불가(지목 분류 불가)는 기간기준을 보지 않는다.
    periodEvaluation: categoryResult
      ? (categoryResult.periodEvaluation ?? { basis: "usage_periods" })
      : { basis: "not_judged" },
    propertyTaxBasis: categoryResult?.propertyTaxBasis,
    /**
     * 양도일 의제(§168의14②) echo — **실제로 판정에 쓰인 경우에만** 싣는다 (F-1).
     *
     * 결과 카드는 이 값을 받아 「…을 양도일로 보아 기간기준(§168의6)을 판정했습니다」라고
     * **단정**한다. 그러므로 두 조건을 함께 본다:
     *   · `categoryResult` 존재 — 무조건 사업용 의제(§168의14③)로 Step 2에서 조기반환하면
     *     지목별 judge가 아예 돌지 않는다.
     *   · `consumesPeriodJudgmentDate(landType)` — 주택·건물 부수토지 judge는 현행 구현상
     *     양도일 의제를 받지 않는다(주택부수토지는 유예(§168의14①)만 반영하는 Q-3a (나) 범위이고
     *     건물부수토지는 배율 판정만 한다 — 어느 쪽도 법령 구조가 아니다, NBL2611-V2-C2 · D1).
     * 종전에는 둘 다 보지 않아 적용되지 않은 의제를 적용했다고 표시했다.
     */
    deemedTransfer:
      categoryResult &&
      consumesPeriodJudgmentDate(input.landType) &&
      input.deemedTransferReason && input.deemedTransferReason !== "none" && input.deemedTransferDate
        ? { reason: input.deemedTransferReason, date: input.deemedTransferDate }
        : undefined,
    revenueTestDetail: categoryResult?.revenueTestDetail,
    ...(categoryResult?.revenueParcelDetail ? { revenueParcelDetail: categoryResult.revenueParcelDetail } : {}),
    surcharge: {
      surchargeType: "non_business_land",
      additionalRate: isNonBusinessLand ? nblSurchargeRateFor(input.transferDate) : 0,
      // 부분 면적안분(목장 §168의10③·기타토지 §168의11①·복합용도 §168의11⑥·연접 다필지 §168의11⑤·바닥면적 외 §101①2호나목) — 면적안분 산출 시 그 비율, 없으면 전량(1)
      nonBusinessAreaRatio: isNonBusinessLand ? (categoryResult?.areaProportioning?.nonBusinessRatio ?? 1) : 0,
      /**
       * 「소득세법」 §95② 장기보유특별공제 배제 여부 — **양도일 축이 필요하다**
       * (E6-04 · U3-03 및 2차 검증 E6-04-V · U3-03-V).
       *
       * 현행 §95② 괄호의 제외 열거는 「미등기양도자산(§104③)과 같은 조 **제7항** 각 호에 따른
       * 자산」뿐이고 비사업용 토지는 §104**①8호**라 열거에 없다 — 즉 **표1 공제가 적용된다**.
       * 종전에는 이 echo가 `isNonBusinessLand`를 그대로 실어 현행법과 어긋났다(소비처가 0이라
       * 세액에는 영향이 없었고, 결과 카드의 「표1 적용」 표시가 맞았다).
       * 2016.1.1. 전 양도분에는 실제로 배제였으므로 연혁 leaf로 판정한다.
       */
      longTermDeductionExcluded: isNonBusinessLand && isNblLthdExclusionEra(input.transferDate),
      basicDeductionApplied: true,
    },
    unconditionalExemption: unconditionalResult,
    urbanIncorporationGrace,
    appliedLawArticles: appliedLaws,
    warnings,
    judgmentSteps: steps,
    residencePeriodsUsed: categoryResult?.residencePeriodsUsed,
    residenceMatch,
  };
}

// ============================================================
// 외부 테스트·레거시 호환용 팩토리
// ============================================================

type PartialJudgment = Omit<NonBusinessLandJudgment, "isNonBusinessLand" | "judgmentReason" | "surcharge">;

function makeSurchargeResult(
  isNonBusinessLand: boolean,
  judgmentReason: string,
  partial: PartialJudgment,
): NonBusinessLandJudgment {
  return {
    isNonBusinessLand,
    judgmentReason,
    ...partial,
    surcharge: {
      surchargeType: "non_business_land",
      additionalRate: isNonBusinessLand ? 0.10 : 0,
      // 레거시 팩토리(면적안분 정보 없음) — 비사업용이면 전량(1)
      nonBusinessAreaRatio: isNonBusinessLand ? 1 : 0,
      // 레거시 팩토리에는 양도일 축이 없다 — **현행법 기준(false)** 으로 둔다 (E6-04).
      // 현행 §95② 괄호의 제외 열거에 비사업용 토지가 없으므로 표1 공제가 적용된다.
      // 2016.1.1. 전 양도분 판정이 필요하면 `judgeNonBusinessLand`(양도일을 받는 정본)를 쓸 것.
      longTermDeductionExcluded: false,
      basicDeductionApplied: true,
    },
  };
}

export function createBusinessResult(
  reason: string,
  partial: Partial<PartialJudgment> &
    Pick<PartialJudgment, "judgmentSteps" | "appliedLawArticles" | "warnings">,
): NonBusinessLandJudgment {
  const defaults: PartialJudgment = {
    totalOwnershipDays: 0,
    businessUseDays: 0,
    gracePeriodDays: 0,
    effectiveBusinessDays: 0,
    businessUseRatio: 1,
    criteria: { rule80Percent: true, rule5Years: false, rule2of3Years: false },
    areaProportioning: undefined,
    unconditionalExemption: undefined,
    urbanIncorporationGrace: undefined,
    ...partial,
  };
  return makeSurchargeResult(false, reason, defaults);
}

export function createNonBusinessResult(
  reason: string,
  partial: Partial<PartialJudgment> &
    Pick<PartialJudgment, "judgmentSteps" | "appliedLawArticles" | "warnings">,
): NonBusinessLandJudgment {
  const defaults: PartialJudgment = {
    totalOwnershipDays: 0,
    businessUseDays: 0,
    gracePeriodDays: 0,
    effectiveBusinessDays: 0,
    businessUseRatio: 0,
    criteria: { rule80Percent: false, rule5Years: false, rule2of3Years: false },
    areaProportioning: undefined,
    unconditionalExemption: undefined,
    urbanIncorporationGrace: undefined,
    ...partial,
  };
  return makeSurchargeResult(true, reason, defaults);
}
