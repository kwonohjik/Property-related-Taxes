/**
 * §15① 세율특례(각 호)와 §13②(대도시 법인 중과)가 함께 해당할 때의 세율 정리.
 *
 * - 공유물·합유물 분할(§15①4호, 당초 지분 이내)은 행정안전부 「지방세관계법 운영 예규」 법13-5 2호에 따라
 *   §13② 중과 대상이 아니다 → §15① 본문 특례 세율만 적용한다(예규 해석이라 확인 필요 고지).
 * - 그 밖의 각 호 + 순수 §13②(2020.8.12. 전 취득 주택의 종전 §13② 포함)는 §15① 단서 「본문의 계산방법으로 산출한
 *   세율의 100분의 300」이 정한 세율이다(비주택 (표준세율 − 2%) × 3). §16⑤ 「높은 세율」로 §13② 세율을 고르지 않는다 —
 *   단서가 §13②를 직접 지정한 특별규정이고, 단서 세율은 §13② 본문보다 항상 2%p 낮아 높은 세율을 고르면 단서가
 *   적용될 경우가 없다. §13②의 사실(지방교육세 §151①1호 가목)은 그대로 남기고 세율·사유만 바꾼다.
 */
import { ACQUISITION } from "./legal-codes";
import type { CorpSurchargeResult } from "./acquisition-corp-surcharge";
import type { SpecialRateResult, SpecialRateType } from "./acquisition-tax-rate-special";

/** 농특세법 §4 10호의4 — §15①1~3호(환매·상속·합병)는 농특세 비과세 */
const RURAL_EXEMPT_SPECIAL_TYPES: ReadonlySet<SpecialRateType> = new Set(["redemption", "inheritance_one_house", "corp_merger"]);

/** 순수 §13②(현행 본문 · 2020.8.12. 전 취득 주택의 종전 §13② 괄호·본문) — §13①이 섞인 §13⑥은 제외 */
const PURE_METRO_CORP_TYPES: ReadonlySet<CorpSurchargeResult["surchargeType"]> = new Set([
  "metro_corp_5yr",
  "pre17473_metro_corp_housing",
  "pre17473_metro_corp_gratuitous",
]);

/** §13① 단독 중과 — §13② 표시가 따로 있어도 중과 결과는 그대로 두고 §13②만 뺀다 */
const SECTION13_1_TYPES: ReadonlySet<CorpSurchargeResult["surchargeType"]> = new Set([
  "headquarters_new_build",
  "factory_metro_combined",
  "factory_land",
  "factory_building",
]);

const pct = (r: number) => `${(r * 100).toFixed(4).replace(/\.?0+$/, "")}%`;

/**
 * 공유물분할 + §13②(판정된 §13② · §13①과 겹친 §13⑥ · 대도시 법인 맥락만 남은 주택(종전 §13② 포함) · 사용자가 직접 표시한 §13②)
 * → §13② 비해당 처리. `ignoreUserMetro`이면 호출처가 사용자 표시도 §13② 판단에서 뺀다. §13①(본점·공장)은 예규 대상이 아니라 남긴다.
 * 사치성이 걸려도 같다 — §13② 비해당이라 §13⑦(②+⑤)이 성립하지 않는다(사용자 결정 2026-12-24).
 * 주택도 같다 — 공유물분할 취득의 표준세율은 §11①5호이고 §11①8호(「제7호나목에도 불구하고」)가 아니라 §13② 괄호(8호 주택 → §13의2①1호)로
 * 빠지지 않는다. §13의2(주택 중과)를 적용하지 않는 것은 `acquisition-surcharge/co-ownership-split.ts`가 맡는다.
 */
export function resolveCoOwnershipSplitMetroException(
  corp: CorpSurchargeResult,
  specialType: string | undefined,
  ctx: { userMarkedCorpMetro?: boolean; luxuryApplies?: boolean },
): { corp: CorpSurchargeResult; notice?: string; ignoreUserMetro?: boolean } {
  if (specialType !== "co_ownership_split") return { corp };
  const toggle = ctx.userMarkedCorpMetro === true;
  const judgedMetro = corp.isSurcharged && corp.surchargeType === "metro_corp_5yr";
  const factoryCombined = corp.isSurcharged && corp.surchargeType === "factory_metro_combined";
  const combined = factoryCombined || (corp.isSurcharged && corp.surchargeType === "headquarters_metro_combined");
  const markedWithSection131 = toggle && corp.isSurcharged && SECTION13_1_TYPES.has(corp.surchargeType);
  // 중과하지 않았지만 대도시 법인 맥락(종전 §13² 주택 · 8호 주택으로 넘긴 주택)이거나 사용자가 표시한 §13②
  const declaredMetro = !corp.isSurcharged && (corp.isCorpMetroContext || toggle);
  if (!judgedMetro && !combined && !markedWithSection131 && !declaredMetro) return { corp };

  const tail =
    `행정안전부 「지방세관계법 운영 예규」 법13-5 2호(「공유 부동산을 분할함에 따른 취득은 중과세 대상에 해당되지 아니한다」, ` +
    `당초 지분을 초과하는 부분 제외)에 따른 것입니다. 예규는 「중과세 대상에 해당되지 않는 지점」 항목 아래 있어 §13①·② 중 어느 쪽인지 ` +
    `적혀 있지 않으므로 §13② 배제로 읽은 것은 확인 필요입니다. 이 계산은 입력한 취득가액 전부를 당초 지분 이내로 보았고, ` +
    `당초 지분을 초과하는 부분은 특례 대상이 아니므로 따로 계산해야 합니다.`;

  if (combined || markedWithSection131) {
    const name = corp.surchargeType.startsWith("factory_") ? "공장 신설·증설 중과(§13①)" : "본점·주사무소 중과(§13①)";
    const excluded = [combined ? "§13⑥(§13①과 §13② 동시)" : "", ctx.luxuryApplies ? "§13⑦(§13②와 §13⑤ 동시)" : ""]
      .filter(Boolean)
      .join("·");
    const remain = ctx.luxuryApplies
      ? `${name}와 사치성 재산 중과(§13⑤) 중 ${ACQUISITION.RATE_APPLICATION_HIGHEST}에 따라 높은 세율을 적용하고`
      : `${name}만 남아`;
    return {
      // §13⑥은 §13①·② 동시 세율이라 §13② 비해당이면 §13① 단독 세율(표준세율 + 4%p)로 다시 정한다
      corp: corp.section13_1Only ?? corp,
      ignoreUserMetro: true,
      notice:
        // 공장 §13②2호는 개인에게도 걸린다 — 「법인」이라 부르지 않는다
        `공유물·합유물 분할(§15①4호) 취득은 대도시 ${factoryCombined ? "" : "법인 "}중과(§13②) 대상에서 제외했습니다 — ${remain}` +
        `${excluded ? ` ${excluded}은 적용하지 않았습니다` : ""}. ${tail}`,
    };
  }

  return {
    corp: {
      ...corp,
      isSurcharged: false,
      surchargeRate: undefined,
      surchargeType: "not_applicable",
      reason: `공유물·합유물 분할 취득 — ${ACQUISITION.OPERATION_RULING_CO_OWNERSHIP_SPLIT} 2호에 따라 §13② 중과 비해당`,
      legalBasis: [ACQUISITION.OPERATION_RULING_CO_OWNERSHIP_SPLIT],
      isCorpMetroContext: false,
    },
    ignoreUserMetro: true,
    notice:
      (ctx.luxuryApplies
        ? `공유물·합유물 분할(§15①4호) 취득은 대도시 법인 중과(§13②) 대상에서 제외했습니다 — 사치성 재산 중과(§13⑤)만 남아 §13⑦(§13②와 §13⑤ 동시)은 적용하지 않았습니다. `
        : `공유물·합유물 분할(§15①4호) 취득은 대도시 법인 중과(§13②) 대상에서 제외해 §15① 단서(본문 세율의 100분의 300)가 아니라 본문 특례 세율로 계산했습니다 — `) +
      tail,
  };
}

/**
 * 특례 + 순수 §13②(`special_rate_with_metro`) → 법인 중과 세율을 §15① 단서 세율로 바꾼다.
 * §13①이 섞인 경우(특례 배제)·§13의2·§13⑤⑦ 등 다른 중과는 이 함수가 건드리지 않고 기존 높은 세율 비교에 맡긴다.
 */
export function applySection15ProvisoToCorp(corp: CorpSurchargeResult, special: SpecialRateResult): CorpSurchargeResult {
  if (
    special.rateMode !== "special_rate_with_metro" ||
    !corp.isSurcharged || !PURE_METRO_CORP_TYPES.has(corp.surchargeType) || corp.excludesSpecialRate
  ) {
    return corp;
  }
  return {
    ...corp,
    surchargeRate: special.appliedRate,
    reason: `${ACQUISITION.SPECIAL_RATE_WITH_METRO_CORP} — 세율특례와 대도시 법인 중과(§13②)가 함께 해당하여 본문 계산 세율(${pct(special.appliedRate / 3)})의 300% = ${pct(special.appliedRate)} 적용`,
    legalBasis: [ACQUISITION.SPECIAL_RATE_WITH_METRO_CORP, ...corp.legalBasis],
    isSection15Proviso: true,
  };
}

/**
 * 단서 세율이 최종 세율로 남았을 때(더 높은 사치성·다주택 중과에 밀리지 않았을 때)만 농특세 §5①6호 확인 필요 고지.
 * §15①1~3호는 농특세 비과세라 고지하지 않는다.
 */
export function section15ProvisoRuralNotice(corp: CorpSurchargeResult, specialType: SpecialRateType | undefined): string | undefined {
  if (!corp.isSurcharged || !corp.isSection15Proviso || corp.surchargeRate === undefined) return undefined;
  if (specialType !== undefined && RURAL_EXEMPT_SPECIAL_TYPES.has(specialType)) return undefined;
  return `§15① 단서 세율(${pct(corp.surchargeRate)})의 농어촌특별세는 「농어촌특별세법」 §5①6호(표준세율을 100분의 2로 적용하여 산출한 취득세액)를 표준세율 2% + 중과분(적용세율 − 표준세율) 방식으로 계산했습니다. 단서 세율에 이 조항을 어떻게 적용할지는 문언만으로 갈릴 수 있어 §5①6호 적용 확인 필요입니다.`;
}

/**
 * 세율특례(본문 단독 또는 §13② 단서) 세율보다 다른 중과(§13의2①1호 법인 주택·§13⑤⑦ 사치성 등)가 높아 그 세율이 최종이면
 * 특례 문구(「… = 2%」·「… 동시 적용 … = 6%」)에 실제 적용 세율을 덧붙인다 — 경고·세율특례 카드 문구가 결과 세율과 어긋나지 않게.
 * 경고 목록의 같은 문구는 제자리에서 바꾸고, 바꾼 특례 결과를 돌려준다.
 */
export function annotateOutrankedProvisoMessage(warnings: string[], special: SpecialRateResult, finalRate: number): SpecialRateResult {
  if (!special.isApplied || !(finalRate > special.appliedRate)) return special;
  const message = `${special.message} — 다른 중과 세율(${pct(finalRate)})이 더 높아 그 세율을 적용했습니다(${ACQUISITION.RATE_APPLICATION_HIGHEST}).`;
  const at = warnings.indexOf(special.message);
  if (at >= 0) warnings[at] = message;
  return { ...special, message };
}

/**
 * 세율특례(§15①)와 사치성 중과(§13⑤·§13⑦)가 함께 해당하고 사치성 세율이 최종 세율인지.
 * §13⑤·⑦은 §11·§12 표준세율을 기준으로 하고(§15① 특례·단서 세율을 기준으로 삼지 않는다), §15① 세율과는 §16⑤ 높은 세율로 가린다.
 */
export function isLuxuryOutrankingSpecial(
  special: SpecialRateResult,
  surcharge: { isSurcharged: boolean; appliedBranch?: string },
  finalRate: number,
): boolean {
  // §13의2③(법인·다주택·증여 중과 + 사치성 — 「제16조제5항에도 불구하고」 §13의2 세율 + 8%p)은 §13⑤·⑦ 기준 세율 문제가 아니다(세율 불변)
  return special.isApplied && surcharge.isSurcharged &&
    (surcharge.appliedBranch === "luxury_solo" || surcharge.appliedBranch === "luxury_corp") &&
    finalRate > special.appliedRate;
}

/**
 * 세율특례 × 사치성 — §16⑤ 높은 세율로 계산했고, 1~3호의 농특세 비과세는 그대로 두었다는 확인 필요 고지.
 * 합병은 운영 예규 법15-1 2호·지방세운영과-3603이 있어 「해석례가 없다」고 적지 않고 그 내용과 특례 세율을 함께 보인다(세율은 유지 — 사용자 결정 2026-12-24).
 */
export function section15LuxuryOutrankNotice(p: {
  standardRate: number; specialRate: number; finalRate: number; isLuxuryCorp: boolean; specialType: SpecialRateType | undefined;
}): string {
  const luxury = p.isLuxuryCorp ? "§13⑦(대도시 법인과 사치성 동시)" : "§13⑤(사치성 재산)";
  const rural = p.specialType !== undefined && RURAL_EXEMPT_SPECIAL_TYPES.has(p.specialType)
    ? ` 농어촌특별세는 §15①1호~3호 취득으로 보아 비과세(「농어촌특별세법」 §4 10호의4)를 그대로 적용했습니다 — 사치성 중과 세율로 정한 취득세에도 이 비과세가 미치는지는 확인 필요입니다.`
    : "";
  const authority = p.specialType === "corp_merger"
    ? `다만 합병 전부터 중과세 대상이던 소멸법인의 물건(고급오락장 등)을 합병으로 취득한 경우에는 ${ACQUISITION.OPERATION_RULING_MERGER_HEAVY_PROPERTY} 2호가 ` +
      `§15①3호 단서(특례 배제)에 해당하지 않는다고 하고, ${ACQUISITION.RULING_MERGER_LUXURY}도 §15① 세율 특례 적용대상이라고 답했습니다 — ` +
      `이를 특례 세율로 과세하라는 뜻으로 보면 특례 세율 ${pct(p.specialRate)}만 적용됩니다. 두 해석 모두 §13⑤·§16⑤와의 관계는 밝히지 않아 확인 필요입니다.`
    : `이 경우의 세율에 직접 답한 해석례가 없어 확인 필요입니다.`;
  return `세율특례(§15①)와 ${luxury} 중과가 함께 해당합니다 — ${luxury} 세율은 §15① 특례·단서 세율이 아니라 §11·§12 표준세율(${pct(p.standardRate)})을 기준으로 하고, ` +
    `§15① 세율(${pct(p.specialRate)})과 비교해 ${ACQUISITION.RATE_APPLICATION_HIGHEST}에 따라 높은 세율 ${pct(p.finalRate)}를 적용했습니다. ` +
    `${authority}${rural}`;
}
