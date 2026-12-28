/**
 * 상속세 세대생략 할증(§27) 산출 — STEP 8.5 분자 집계 + STEP 9 per-heir/레거시 계산.
 *
 * inheritance-tax.ts 800줄 정책 준수를 위해 분리. 순수 함수.
 *
 * 분자 = 유증·상속분(비과세·불산입 제외) + 상속인이면 추정상속재산 − 맡은 공과금·장례비·채무 + §13 cutoff 내 사전증여.
 *   - 비과세·불산입 제외: 「상속재산은 상속세 과세가액 상당액」(서일46014-10683, 2003.5.28.)
 *   - 추정상속재산: 자녀가 모두 포기해 상속인이 된 손자녀의 몫만. 재삼46014-1069(1999.6.4.)는 「할증 상속세액은 추정상속재산을 포함하여 계산」한다고
 *     답했고, 「상속인이 법정상속분으로 상속받은 것으로 본다」는 §3 납부세액·연대납부의무 계산에 대한 답이다. 분자에 누구 몫으로 넣는지는 직접 답이 없어
 *     상속인별 배부표·§24 2호와 같은 몫을 넣고 「확인 필요」로 알린다.
 *   - 맡은 공과금·장례비·채무를 뺀다(사용자 결정 2026-12-26 — 별지9호 리뷰 Q-5). 직접 답한 해석례가 없어, 빼서 할증이 달라지면
 *     「확인 필요」로 알린다. 2000.1.1. 이후 개시분은 받은 재산을 넘는 금액을 사전증여에서 빼지 않는다(§13① 후단과 같은 순서 —
 *     빼면 할증이 달라질 때 이것도 알린다).
 *     20억원(40%) 판정도 뺀 금액으로 한다.
 *   - 상속받은 재산이 없으면 할증 없음(재산세과-149, 2010.3.10.)
 * 분모 = adjustedDenominator = taxableEstateValue − 영리법인 등 사전증여(nonHeirNonLegateeGifts).
 *   분자 합이 분모보다 크면 분자 합으로 나눈다 — 「차지하는 비율」의 합은 1을 넘지 않는다(분모는 채무·장례비를 뺀 금액이라 넘을 수 있다).
 * 할증율 = 미성년 && 개인재산 20억 초과 ? 0.40 : 0.30 (per-heir 각자 단일 floor).
 *
 * 단일 진실: isGenerationSkipBeneficiary 플래그. 플래그 없으면 레거시 전역 입력 경로(하위호환).
 */
import type {
  Heir,
  InheritanceTaxInput,
  PriorGift,
  CalculationStep,
  InheritanceGenerationSkipDetail,
  InheritanceGenerationSkipHeirRow,
} from "./types/inheritance-gift.types";
import { statutoryHeirIds } from "./inheritance-legal-share";
import { isDebtExcessDisregardedEra } from "./inheritance-debt-excess";
import { aggregatePriorGiftByDonee } from "./inheritance-allocation";
import { aggregatePerHeirAmounts } from "./inheritance-per-heir-amounts";
import { allocationDebtItems } from "./inheritance-tax-estate-steps";
import type { runEstateValuationSteps } from "./inheritance-tax-estate-steps";
import {
  resolveMinorBeneficiary,
  calcGenerationSkipSurcharge,
  isGenerationSkip40Era,
  isInheritanceTaxPayer,
} from "./inheritance-gift-common";
import { assignedHeirIds, corporateLegateeIds } from "./inheritance-bequest-recipients";
import { INH } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";

export interface GenerationSkipParams {
  input: InheritanceTaxInput;
  computedTax: number;
  taxBase: number;
  /** STEP 1~5 산출물 — 과세가액·§13 가산 증여·상속인별 금액의 원천 */
  estate: ReturnType<typeof runEstateValuationSteps>;
}

export interface GenerationSkipComputation {
  generationSkipSurcharge: number;
  perHeirSurcharge: Record<string, number> | undefined;
  generationSkipDetail: InheritanceGenerationSkipDetail | null;
  breakdown: CalculationStep[];
  lawApplied: boolean;
  /** 분모 보정용 영리법인 등 사전증여 합계 (summaryTable 공유) */
  nonHeirNonLegateeGifts: number;
  /** 결과 「주의 사항」에 싣는 고지 (화면·PDF 공통) */
  notices: string[];
}

/**
 * §27 분모에서 빼는 사전증여 — 「상속인이나 수유자가 받은」 것이 아닌 가산 증여재산.
 * 유증이 없는 영리법인 행(유증받은 영리법인은 수유자라 남긴다 — `corporateLegatees`, 사용자 결정 2026-12-28) + 수증자(카드)를 고르지 않고 「상속인에게 증여」를 끈 행(사용자 결정 2026-12-16 D1)
 * + 상속인·수유자가 아닌 1단계 카드(며느리·후순위 형제 등 — `nonPayerCardIds`)를 고른 행(2026-12-17 — 수동 행과 같은 결과).
 */
export function isGiftToNonHeirNonLegatee(
  g: Pick<PriorGift, "beneficiaryType" | "doneeId" | "isHeir">,
  nonPayerCardIds?: ReadonlySet<string>,
  corporateLegatees?: ReadonlySet<string>,
): boolean {
  if (g.beneficiaryType === "corporate") return !(g.doneeId !== undefined && corporateLegatees?.has(g.doneeId));
  if (!g.doneeId) return !g.isHeir;
  return nonPayerCardIds?.has(g.doneeId) ?? false;
}

const MINOR_SURCHARGE_THRESHOLD = 2_000_000_000; // §27② 20억

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 상속인별 §27 분자 구성 */
function numeratorPartsOf(input: InheritanceTaxInput, estate: GenerationSkipParams["estate"]) {
  const { received, debts, exempt, presumed } = aggregatePerHeirAmounts(input, estate);
  const giftByDonee = aggregatePriorGiftByDonee(estate.cutoffFilteredGifts);
  const statutory = statutoryHeirIds(input.heirs);
  const of = (m: Map<string, number>, id: string) => m.get(id) ?? 0;
  return (heir: Heir) => {
    const receivedAmount = of(received, heir.id);
    const exemptPart = Math.min(
      receivedAmount,
      of(exempt.nonTaxableByHeir, heir.id) + of(exempt.notIncludedByHeir, heir.id),
    );
    const presumedShare = of(presumed, heir.id);
    const presumedPart = statutory.has(heir.id) ? presumedShare : 0;
    const priorGiftPart = of(giftByDonee, heir.id);
    const burden =
      of(debts.debtPrincipalByHeir, heir.id) +
      of(debts.publicChargeByHeir, heir.id) +
      of(debts.funeralByHeir, heir.id) +
      of(debts.aggregateDebtByHeir, heir.id);
    const inherited = receivedAmount - exemptPart + presumedPart;
    const burdenBase = isDebtExcessDisregardedEra(input.deathDate) ? inherited : inherited + priorGiftPart;
    /** 분자에서 실제로 뺀 금액 */
    const burdenPart = Math.min(burden, Math.max(0, burdenBase));
    return {
      numerator: inherited + priorGiftPart - burdenPart,
      burdenPart,
      /** 분자에서 다 빼지 못한 금액 — 2000.1.1. 이후 개시분은 사전증여에서 빼지 않는다 */
      burdenExcess: burden - burdenPart,
      priorGiftPart,
      exemptPart,
      presumedPart,
      /** 상속인이 아닌 수유자에게 배분한 추정상속재산 — 분자에 넣지 않는다 */
      presumedOutside: presumedShare - presumedPart,
      noInheritedProperty: receivedAmount + presumedShare <= 0,
      /** 상속인이 아닌 수유자가 재산을 받았는가 — 받는 사람을 고르지 않은 비과세·불산입 재산이 이 사람 몫일 수 있다 */
      receivedAsLegatee: receivedAmount > 0 && !statutory.has(heir.id),
    };
  };
}

export function computeGenerationSkipSurcharge(
  params: GenerationSkipParams,
): GenerationSkipComputation {
  const { input, computedTax, taxBase, estate } = params;
  const { taxableEstateValue, cutoffFilteredGifts } = estate;

  const breakdown: CalculationStep[] = [];
  const notices: string[] = [];
  let lawApplied = false;

  const hasGenSkipBeneficiaries = input.heirs.some(
    (h) => h.isGenerationSkipBeneficiary,
  );

  // ── 분모 = 상속세 과세가액 − 상속인·수유자가 아닌 자가 받은 사전증여 (PDF 책 1864) ──────
  // §27 본칙 괄호: 이 조의 상속재산은 「제13조에 따라 상속재산에 가산한 증여재산 중 상속인이나 수유자가 받은 증여재산을 포함」 —
  //   그 밖의 사람이 받은 가산 증여재산은 분모에서 뺀다(서면4팀-1447 2008.6.17. · 상속증여세과-1016 2016.9.20. 재인용).
  //   대상: 영리법인 행(종전) + 수증자를 고르지 않은 「상속인에게 증여」 꺼진 행(사용자 결정 2026-12-16 D1 — 유증받는 사람은
  //   1단계 카드가 있으므로 수동 비상속인 행 = 상속인·수유자 아님. 그 행 이름이 어느 카드와 같으면(2026-12-17부터 모든 사건)
  //   ⑧·⑫·단계 오류가 막는다 — prior-gift-manual-row-rule.ts `manualNameCardBlock`). 수동 행의 beneficiaryType은 화면이 isHeir에서
  //   붙인 값이라 보지 않는다. 남은 한계: 채무가 재산 이상이고 상속인·수유자가 아닌 사람의 증여만 과세가액에 남으면
  //   분모가 0 이하가 될 수 있다(모든 개시 시기) — 그때 할증 0(종전 영리법인 행과 같음, 안분 근거 확인 필요 — 고지한다).
  // §27 본칙: "제13조에 따라 상속재산에 가산한 증여재산" — cutoff 내 분만.
  // taxableEstateValue는 cutoffFilteredGifts 기준으로 산출되므로 분모도 동일 기준으로 정합.
  // M-4 수정: preGifts(raw) → cutoffFilteredGifts(§13 cutoff 내 분만) 적용.
  //   카드 판정은 배부 엔진의 비납부 자연인(inheritance-allocation.ts nonPayerNaturals)과 같은 isInheritanceTaxPayer.
  //   유증 없이 사전증여만 받은 「수유자」·비영리법인 카드도 수유자가 아니다(상증법 §2 5호, 사용자 결정 2026-12-28).
  const assigned = assignedHeirIds({ ...input, debtItems: allocationDebtItems(input, estate.collateralDebts) });
  const nonPayerCardIds = new Set(
    input.heirs.filter((h) => !isInheritanceTaxPayer(h, input.heirs, assigned)).map((h) => h.id),
  );
  const corporateLegatees = corporateLegateeIds(input.heirs, input);
  const nonHeirNonLegateeGifts = (cutoffFilteredGifts ?? []).reduce(
    (sum, g) => sum + (isGiftToNonHeirNonLegatee(g, nonPayerCardIds, corporateLegatees) ? g.giftAmount : 0),
    0,
  );
  const adjustedDenominator = taxableEstateValue - nonHeirNonLegateeGifts;

  let generationSkipSurcharge: number;
  let perHeirSurcharge: Record<string, number> | undefined;
  let generationSkipDetail: InheritanceGenerationSkipDetail | null = null;

  if (hasGenSkipBeneficiaries) {
    // ── per-heir 경로 (C-1~C-5) ──────────────────────────
    const rows: InheritanceGenerationSkipHeirRow[] = [];
    const perHeirMap: Record<string, number> = {};
    const partsOf = numeratorPartsOf(input, estate);
    const candidates = input.heirs
      .filter((h) => h.isGenerationSkipBeneficiary && h.relation !== "corporate")
      .map((heir) => ({ heir, parts: partsOf(heir), isMinor: resolveMinorBeneficiary(heir, input.deathDate) }));
    const surcharged = candidates.filter(
      ({ heir, parts }) => !heir.isSubstituteInheritance && !parts.noInheritedProperty,
    );
    // 「차지하는 비율」의 합 ≤ 1 — 손자녀가 여러 명이면 각자가 아니라 합계로 막는다
    const divisorOf = (numerators: number[]) => Math.max(adjustedDenominator, numerators.reduce((s, n) => s + n, 0));
    // §27②: 미성년 + 개인재산 20억 초과 → 40%, 그 외 30% — 40%는 2016.1.1. 이후 상속개시분부터(IB-3)
    // 할증율을 정수(×10)로 올려 safeMultiplyThenDivide(BigInt 단일 floor)로 계산 —
    // 정본 calcGenerationSkipSurcharge(안분 경로)와 동일 패턴. 부동소수 rate 곱 제거 (L-1).
    const surchargesOf = (numerators: number[]) =>
      numerators.map((n, i) => {
        const rateTenths =
          surcharged[i].isMinor && isGenerationSkip40Era(input.deathDate) && n > MINOR_SURCHARGE_THRESHOLD ? 4 : 3;
        return {
          rate: rateTenths / 10, // 표시용 echo (0.3 / 0.4)
          surcharge:
            adjustedDenominator > 0
              ? safeMultiplyThenDivide(computedTax * rateTenths, n, divisorOf(numerators) * 10)
              : 0,
        };
      });
    const numerators = surcharged.map((c) => c.parts.numerator);
    const ratioDenominator = divisorOf(numerators);
    const ratioCapped = adjustedDenominator > 0 && ratioDenominator > adjustedDenominator;
    const surcharges = surchargesOf(numerators);
    const surchargeById = new Map(surcharged.map((c, i) => [c.heir.id, surcharges[i]]));

    for (const { heir, parts, isMinor } of candidates) {
      const { numerator, priorGiftPart, exemptPart, presumedPart, burdenPart, noInheritedProperty } = parts;
      const base = {
        heirId: heir.id,
        heirName: heir.name,
        numerator,
        priorGiftPart,
        ...(exemptPart > 0 ? { exemptPart } : {}),
        ...(presumedPart > 0 ? { presumedPart } : {}),
        ...(burdenPart > 0 ? { burdenPart } : {}),
        isMinor,
      };

      // §27 단서: 「민법」 §1001 대습상속 → 할증 전액 배제(30%·40% 모두) · 상속받은 재산이 없으면 할증 없음(재산세과-149)
      if (heir.isSubstituteInheritance || noInheritedProperty) {
        rows.push({
          ...base,
          rate: 0,
          surcharge: 0,
          ...(heir.isSubstituteInheritance ? { excludedBySubstitution: true } : { noInheritedProperty: true }),
        });
        perHeirMap[heir.id] = 0;
        continue;
      }

      const { rate, surcharge } = surchargeById.get(heir.id)!;
      rows.push({ ...base, rate, surcharge });
      perHeirMap[heir.id] = surcharge;
    }

    if (computedTax > 0) {
      const beforeBurden = surchargesOf(surcharged.map((c) => c.parts.numerator + c.parts.burdenPart));
      const excessDeducted = surchargesOf(surcharged.map((c) => Math.max(0, c.parts.numerator - c.parts.burdenExcess)));
      const differs = (other: typeof surcharges) => surcharges.some((x, i) => Math.abs(x.surcharge - other[i].surcharge) > 1);
      const recognized = new Map((estate.exemptionDetail?.itemResults ?? []).map((r) => [r.ruleId, r.exemptAmount]));
      // N-36: 2016년 상속분은 20억원 판정에 사전증여를 넣는지 문언상 갈린다 — 계산은 그대로 두고 알린다
      if (input.deathDate?.startsWith("2016-")) {
        for (const c of surcharged) {
          const { numerator, priorGiftPart } = c.parts;
          if (!c.isMinor || numerator <= MINOR_SURCHARGE_THRESHOLD || numerator - priorGiftPart > MINOR_SURCHARGE_THRESHOLD)
            continue;
          notices.push(
            generationSkip2016ThresholdNotice(
              c.heir.name?.trim() || "세대생략 상속인·수유자",
              safeMultiplyThenDivide(computedTax * 3, numerator, ratioDenominator * 10),
            ),
          );
        }
      }
      notices.push(
        ...generationSkipNotices(
          surcharged.map(({ heir, parts }) => ({ name: heir.name?.trim() || "세대생략 상속인·수유자", ...parts })),
          {
            noDenominator: adjustedDenominator <= 0,
            burdenMatters: differs(beforeBurden),
            excessMatters: differs(excessDeducted),
            unassignedExempt: (input.exemptions ?? [])
              .filter((e) => (e.heirAllocations?.length ?? 0) === 0)
              .reduce((sum, e) => sum + (recognized.get(e.ruleId) ?? 0), 0),
          },
        ),
      );
    }

    const totalSurcharge = rows.reduce((s, r) => s + r.surcharge, 0);
    const hasExcluded = rows.some((r) => r.excludedBySubstitution || (r.noInheritedProperty && (r.priorGiftPart ?? 0) > 0));
    generationSkipSurcharge = totalSurcharge;
    perHeirSurcharge = perHeirMap;
    // prorationActive: true — per-heir 경로. 산식 = computedTax × numerator × rate / denominator
    generationSkipDetail =
      rows.length > 0
        ? {
            denominator: adjustedDenominator,
            ...(ratioCapped ? { cappedDenominator: ratioDenominator } : {}),
            ...(nonHeirNonLegateeGifts > 0 ? { excludedGifts: nonHeirNonLegateeGifts } : {}),
            computedTax,
            rows,
            total: totalSurcharge,
            prorationActive: true,
          }
        : null;

    // 전원 대습·증여만 받은 손자녀(totalSurcharge 0)여도 hasExcluded면 안내 step push (할증이 없는 이유 노출)
    if (totalSurcharge > 0 || hasExcluded) {
      breakdown.push({
        label: "세대생략 할증 (§27 상속인별)",
        amount: totalSurcharge,
        lawRef: INH.GENERATION_SKIP,
        note: rows
          .map((r) =>
            r.excludedBySubstitution
              ? `${r.heirName ?? r.heirId}: 대습상속(민법§1001) §27 단서 배제`
              : r.noInheritedProperty
                ? `${r.heirName ?? r.heirId}: 상속받은 재산이 없어 할증 없음(재산세과-149)`
                : `${r.heirName ?? r.heirId}: ${r.numerator.toLocaleString("ko-KR")} × ${r.rate * 100}% / ${ratioDenominator.toLocaleString("ko-KR")} = ${r.surcharge.toLocaleString("ko-KR")}`,
          )
          .join("; "),
      });
      lawApplied = true;
    }
  } else {
    // ── 레거시 단일 경로 (C-7: 전역 입력만) ──────────────────
    const surchargeDenominator = taxableEstateValue;
    const genSkipResult = calcGenerationSkipSurcharge(
      computedTax,
      input.isGenerationSkip ?? false,
      input.isMinorHeir ?? false,
      taxBase,
      "inheritance",
      input.generationSkipAssetAmount,
      surchargeDenominator,
      nonHeirNonLegateeGifts,
      undefined,
      input.deathDate,
    );
    generationSkipSurcharge = genSkipResult.surchargeAmount;
    perHeirSurcharge = undefined;

    if (genSkipResult.breakdown.length > 0) {
      breakdown.push(...genSkipResult.breakdown);
      lawApplied = true;
    }

    // 레거시: 할증이 있으면 rows 1행으로 표시 (결과 카드 공통)
    // L-3: prorationActive=false — 레거시 경로는 applyRate(computedTax, rate) 전액 할증.
    //   generationSkipAssetAmount 입력 여부에 관계없이 분모(adjustedDenominator)를
    //   산식에 사용하지 않음. 결과 카드(GenerationSkipFormulaRows)는 이 플래그로
    //   "전액 할증(안분 미적용)" 표시로 분기해야 함.
    if (generationSkipSurcharge > 0) {
      const surchargeRate =
        (input.isMinorHeir ?? false) &&
        isGenerationSkip40Era(input.deathDate) &&
        (input.generationSkipAssetAmount ?? 0) > MINOR_SURCHARGE_THRESHOLD
          ? 0.4
          : 0.3;
      generationSkipDetail = {
        denominator: adjustedDenominator,
        computedTax,
        rows: [
          {
            heirId: "legacy",
            heirName: "세대생략 상속재산",
            numerator: input.generationSkipAssetAmount ?? 0,
            rate: surchargeRate,
            isMinor: input.isMinorHeir ?? false,
            surcharge: generationSkipSurcharge,
          },
        ],
        total: generationSkipSurcharge,
        prorationActive: false,
      };
    }
  }

  return {
    generationSkipSurcharge,
    perHeirSurcharge,
    generationSkipDetail,
    breakdown,
    lawApplied,
    nonHeirNonLegateeGifts,
    notices,
  };
}

/**
 * N-36 고지 — 2016.1.1. 시행본 §27의 괄호(가산 증여 포함)에는 「이하 이 조에서 같다」가 없다.
 * 그 문구는 법률 제14388호가 넣었고 2017.1.1. 이후 상속개시분부터다. 직접 답한 해석례는 찾지 못했다.
 */
function generationSkip2016ThresholdNotice(name: string, surchargeAt30: number): string {
  return `세대생략 할증(${INH.GENERATION_SKIP}): ${name}은(는) 사전증여를 더해야 받은 재산이 20억원을 넘어 40%로 계산했습니다. 2016년 상속분의 20억원 판정에 사전증여를 넣는지는 당시 법 문언으로 분명하지 않고 직접 답한 해석례를 찾지 못했습니다(확인 필요). 상속받은 재산만으로 판정하면 30%이고 할증세액은 ${won(surchargeAt30)}입니다.`;
}

/** §27 고지 — 결과 「주의 사항」. 계산에 따라 할증이 달라질 수 있는 것만 알린다(비율 상한 자체는 산식 카드가 적는다). */
function generationSkipNotices(
  people: Array<{ name: string } & ReturnType<ReturnType<typeof numeratorPartsOf>>>,
  ctx: { noDenominator: boolean; burdenMatters: boolean; excessMatters: boolean; unassignedExempt: number },
): string[] {
  const head = `세대생략 할증(${INH.GENERATION_SKIP}): `;
  const total = (of: (p: (typeof people)[number]) => number) => people.reduce((sum, p) => sum + of(p), 0);
  const out: string[] = [];
  if (total((p) => p.numerator) > 0 && ctx.noDenominator) {
    out.push(
      `${head}과세가액에서 상속인·수유자가 아닌 사람이 받은 사전증여를 빼면 남는 금액이 없어 할증을 계산하지 않았습니다. 이때 비율을 어떻게 보는지 답한 해석례를 찾지 못했습니다(확인 필요).`,
    );
    return out;
  }
  if (ctx.burdenMatters)
    out.push(
      `${head}할증 대상자가 맡은 공과금·장례비·채무 ${won(total((p) => p.burdenPart))}을 받은 재산에서 빼고 계산했습니다. 빼지 않으면 할증이 달라지는데, 빼는지를 직접 답한 해석례를 찾지 못했습니다(확인 필요).`,
    );
  if (ctx.excessMatters)
    out.push(
      `${head}할증 대상자가 맡은 공과금·장례비·채무 중 받은 재산(비과세·불산입 제외)을 넘는 ${won(total((p) => (p.priorGiftPart > 0 ? p.burdenExcess : 0)))}은 사전증여에서 빼지 않았습니다. 빼면 할증이 달라지는데, 빼는지를 직접 답한 해석례를 찾지 못했습니다(확인 필요).`,
    );
  if (total((p) => p.priorGiftPart) > 0)
    out.push(
      `${head}할증 대상자가 받은 사전증여를 비율의 분자에 넣었습니다 — 본문 괄호(「상속재산에 가산한 증여재산 중 상속인이나 수유자가 받은 증여재산을 포함한다」)에 따른 계산입니다. ` +
        "국세청 서면4팀-1447(2008.6.17.)은 분자에서 사전증여를 빼는 것으로 회신해 결과가 다릅니다(확인 필요).",
    );
  if (total((p) => p.presumedPart) > 0)
    out.push(
      `${head}상속인이 된 손자녀가 추정상속재산 ${won(total((p) => p.presumedPart))}을 받은 것으로 보고 비율의 분자에 넣었습니다. 할증세액은 추정상속재산을 넣어 계산한다는 회신(재삼46014-1069, 1999.6.4.)은 있으나, 자녀가 상속을 포기했을 때 누구 몫으로 보는지는 직접 답한 해석례를 찾지 못했습니다(확인 필요).`,
    );
  for (const p of people)
    if (p.presumedOutside > 0)
      out.push(
        `${head}${p.name}에게 배분한 추정상속재산 ${won(p.presumedOutside)}은 비율의 분자에 넣지 않았습니다 — 상속인이 아닌 사람입니다. 상속인별 납부세액을 계산할 때 추정상속재산은 상속인이 법정상속분으로 받은 것으로 봅니다(재삼46014-1069, 1999.6.4.). 배분이 맞는지 확인하세요.`,
      );
  if (ctx.unassignedExempt > 0 && people.some((p) => p.receivedAsLegatee))
    out.push(
      `${head}받는 사람을 고르지 않은 비과세·불산입 재산 ${won(ctx.unassignedExempt)}은 상속인의 법정상속분으로 나눴습니다. 할증 대상자가 받은 재산이면 그 항목의 「협의분할」에서 받는 사람으로 고르세요 — 고르지 않으면 할증 대상 재산에서 빠지지 않습니다.`,
    );
  return out;
}
