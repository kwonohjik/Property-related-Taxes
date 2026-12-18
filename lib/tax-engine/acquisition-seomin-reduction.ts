/**
 * 서민주택 취득세 면제 판정 — 지방세특례제한법 §33② · 같은 법 시행령 §15②③
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §3·§5 · 결정 Q-5·Q-6 2026-12-18)
 *
 * 감면 후보로 얹는다(D-2) — 감면액 = 산출세액 전액(D-12). §177의2 최소납부 85%는 적용하지 않는다(같은 조 ①2호 「제33조제2항」).
 * 면적·가액이 범위 밖이면 엔진 불성립 + 사유(Q-5 — ⑧은 미입력만 막는다). 필수 입력 미입력은 불성립 + 「(확인 필요)」 사유.
 * 시점 게이트는 `acquisition-seomin-era.ts` 단일 소스. 날짜는 문자열·`utc-date`(응당일).
 */
import { ACQUISITION_AGRI, ACQUISITION_AGRI_CONST as C } from "./legal-codes";
import { round2 } from "./area-utils";
import { acquisitionTimingToday } from "./acquisition-timing";
import { resolveSeominRegime } from "./acquisition-seomin-era";
import { addDays, format, isRealIsoDate, parseISO } from "./utc-date";
import type { SeominHouseDetail, SeominHouseReductionInput } from "./types/acquisition-seomin.types";
import type { AcquisitionTaxInput } from "./types/acquisition.types";

const won = (n: number) => n.toLocaleString("ko-KR");

export interface SeominArgs {
  input: SeominHouseReductionInput & Pick<AcquisitionTaxInput, "acquiredBy" | "areaSqm" | "houseCountAfter" | "acquisitionCause">;
  propertyType: string;
  /** 부담부증여 재정의 뒤 원인 */
  acquisitionCause: string;
  acquisitionDate: string;
  /** 지방세법 §10 취득세 과세표준 — 영 §15② 「취득가액」(확인 필요 V-4) */
  taxBase: number;
  /** 중과 반영 산출 취득세 */
  acquisitionTax: number;
}

export function assessSeominHouseReduction(args: SeominArgs): SeominHouseDetail {
  const { input, acquisitionDate, taxBase, acquisitionTax } = args;
  const L = ACQUISITION_AGRI.SECTION_33_2;
  const legalBasis: string[] = [L, ACQUISITION_AGRI.DECREE_15_2, ACQUISITION_AGRI.DECREE_15_3];
  const reasons: string[] = [];
  const warnings: string[] = [];
  const acq = acquisitionDate.slice(0, 10);
  const regime = resolveSeominRegime(acq);
  const fail = (): SeominHouseDetail => ({ isEligible: false, amount: 0, warnings, ineligibleReasons: reasons, legalBasis });

  if (regime.outOfRange === "before_2011") {
    reasons.push(`취득일(${acq})이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정합니다(확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L}는 2027년 12월 31일까지 취득하는 주택에 적용합니다 (취득일 ${acq})`);
  }
  if (input.acquiredBy !== undefined && input.acquiredBy !== "individual") {
    reasons.push(`${L}는 1가구 1주택을 취득하는 개인에게 적용합니다.`);
  }
  if (args.propertyType !== "housing") {
    reasons.push(`${L}는 주택(서민주택)이 대상입니다 — 물건 유형 「주택」으로 계산해야 합니다.`);
  }

  // 취득 원인(D-13) — 상속·원시취득 제외 · 증여는 2019.1.1.부터 제외 · 부담부증여는 Q-6 불성립 + 고지
  const cause = args.acquisitionCause;
  if (input.acquisitionCause === "burdened_gift" || cause === "burdened_gift") {
    reasons.push(`${L}는 부담부증여를 대상으로 보지 않고 계산했습니다 — 채무 인수분(유상취득)에 대한 감면 여부는 해석례를 찾지 못했습니다(확인 필요).`);
  } else if (cause === "inheritance" || cause === "inheritance_farmland") {
    reasons.push(`${L}는 상속으로 인한 취득을 제외합니다.`);
  } else if (["new_construction", "extension", "reconstruction", "reclamation"].includes(cause)) {
    reasons.push(`${L}는 원시취득(신축·증축·개축·매립)을 제외합니다.`);
  } else if (cause.startsWith("deemed_")) {
    reasons.push(`${L}는 주택을 취득하는 경우에 적용합니다 — 간주취득은 대상이 아닙니다.`);
  } else if ((cause === "gift" || cause === "donation") && regime.giftExcluded) {
    // 기부도 무상 증여(민법 §554) — 증여와 같이 본다
    reasons.push(`${L}는 2019.1.1. 이후 취득분부터 증여(기부 포함)로 인한 취득을 제외합니다 (취득일 ${acq}).`);
  }

  // 서민주택(영 §15②) — 연면적·전용면적 40㎡ 이하 · 취득가액 1억원 미만
  if (input.areaSqm === undefined || input.areaSqm <= 0) {
    reasons.push(`(확인 필요) 전용면적(단독주택은 연면적)이 입력되지 않아 40㎡ 이하 요건을 판정할 수 없습니다 (${ACQUISITION_AGRI.DECREE_15_2})`);
  } else if (round2(input.areaSqm) > C.SEOMIN_MAX_AREA_SQM) {
    reasons.push(`서민주택 면적 초과 — 연면적 또는 전용면적 ${input.areaSqm}㎡는 40㎡ 이하가 아닙니다 (${ACQUISITION_AGRI.DECREE_15_2})`);
  }
  if (taxBase >= C.SEOMIN_PRICE_UNDER) {
    reasons.push(`서민주택 가액 초과 — 취득세 과세표준 ${won(taxBase)}원은 1억원 미만이 아닙니다 (${ACQUISITION_AGRI.DECREE_15_2})`);
  }

  // 1가구 1주택(영 §15③)
  if (!input.seominHousehold) {
    reasons.push(`(확인 필요) 1가구 1주택 여부(취득일 현재 1주택 · 60일 이내 종전 주택 매각 · 그 밖)가 선택되지 않았습니다 (${ACQUISITION_AGRI.DECREE_15_3})`);
  } else if (input.seominHousehold === "other") {
    reasons.push(`1가구 1주택에 해당하지 않습니다 — 취득일 현재 세대가 국내에 1개의 주택(부속토지만 소유해도 주택으로 봅니다)을 소유하는 경우여야 합니다 (${ACQUISITION_AGRI.DECREE_15_3})`);
  } else if (input.seominHousehold === "sell_prior_within_60d") {
    const sale = input.seominPriorSaleDate && input.seominPriorSaleDate !== "" ? input.seominPriorSaleDate.slice(0, 10) : undefined;
    if (sale === undefined) {
      reasons.push("(확인 필요) 종전 주택 매각일이 입력되지 않았습니다 — 취득한 날부터 60일 이내 매각이어야 합니다.");
    } else if (!isRealIsoDate(sale)) {
      reasons.push(`종전 주택 매각일(${sale})이 달력에 없는 날짜입니다.`);
    } else {
      const limit = format(addDays(parseISO(acq), C.WITHIN_DAYS), "yyyy-MM-dd");
      if (sale < acq || sale > limit) {
        reasons.push(`종전 주택 매각일(${sale})이 취득일(${acq})부터 60일(${limit}) 이내가 아닙니다 — 「해당 주택을 취득한 날부터 60일 이내에 종전 주택을 증여 외의 사유로 매각하여 1가구 1주택이 되는 경우」 요건 미충족 (${L})`);
      } else if (sale > acquisitionTimingToday()) {
        warnings.push("종전 주택 매각일이 오늘 이후입니다 — 매각 예정일 기준으로 계산했습니다. 실제 매각(증여 외의 사유)이 이뤄졌는지 확인 필요입니다.");
      }
    }
  }

  // 상시거주 목적(2019.1.1. 이후 취득)
  if (regime.resideIntentRequired && input.seominResideIntent !== true) {
    reasons.push(`(확인 필요) 상시거주(취득일 이후 전입신고를 하고 계속 거주 · 취득일 전 전입신고를 하고 취득일부터 계속 거주)할 목적인지 확인되지 않았습니다 (${L})`);
  }

  if (reasons.length > 0) return fail();

  if (input.seominHousehold === "one_house" && (input.houseCountAfter ?? 1) >= 2) {
    warnings.push(`취득 후 주택 수가 ${input.houseCountAfter}채로 입력되어 있습니다 — 「1가구 1주택」 선택과 어긋납니다. 영 §15③의 세대 범위(미혼 30세 미만 직계비속·부양 직계존속 별도 가구·부속토지만 소유도 주택)로 다시 확인하세요(확인 필요).`);
  }
  if (cause === "gift" || cause === "donation") warnings.push("2019.1.1. 전 증여 취득 — 당시 §33②는 상속·원시취득만 제외했습니다(증여 허용).");
  warnings.push(
    `서민주택 면제 적용 — ${L}(최소납부 85% 적용 제외 — ${ACQUISITION_AGRI.MIN_TAX_EXCLUDED_33_2}). ` +
    `취득 가액은 취득세 과세표준 기준으로 판정했습니다 — 신고가액과 다를 수 있어 확인 필요입니다. ` +
    (regime.resideIntentRequired
      ? "정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 상시 거주 2년 전에 거주하지 않게 되거나, 2년 미만 거주 상태에서 매각·증여·다른 용도(임대 포함) 사용이면 면제된 취득세를 추징합니다(§33③)."
      : "2019.1.1. 전 취득 — 추징 규정(§33③)은 2019.1.1. 이후 감면분부터 적용됩니다."),
  );
  legalBasis.push(ACQUISITION_AGRI.MIN_TAX_EXCLUDED_33_2);
  return {
    isEligible: true,
    amount: acquisitionTax,
    reductionRate: 1,
    formula: `서민주택 면제 — 산출 취득세 ${won(acquisitionTax)}원 전액 면제(최소납부 85% 적용 제외) (${L})`,
    warnings,
    ineligibleReasons: [],
    legalBasis,
  };
}
