/**
 * 지식산업센터 취득세 감면 판정 — 지방세특례제한법 §58의2①(설립자)·②(최초 분양 입주자)
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §2.1·D-3·D-6·D-10 · Q-1·Q-2·Q-8)
 *
 * 경감(35%·15%)이라 §177의2 최소납부 85%는 해당 없다. 감면율은 중과 반영 세액에 건다(D-3 · 확인 필요 고지).
 * 소재지(① 2026.1.1. 이후 15% 판정)는 카드에서 따로 입력한 `knowledgeCenterRegionCode`로만 판정한다 — Step0 주소 코드는 읽지 않는다.
 * 미입력은 불성립 + 「…입력 필요」 사유(차단은 ⑧·⑫) · 자동 fallback 없음. 시점 게이트는 `acquisition-business-era.ts` 단일 소스.
 */
import { ACQUISITION_BUSINESS as L, ACQUISITION_BUSINESS_CONST as C } from "./legal-codes";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { classifyPopulationDeclineArea, toSigunguCode } from "./data/population-decline-areas";
import { resolveKnowledgeCenterRegime } from "./acquisition-business-era";
import { applyRate } from "./tax-utils";
import { isLuxuryReductionExcluded } from "./acquisition-surcharge/luxury";
import { reductionExclusionBasis } from "./acquisition-surcharge/luxury";
import { isRealIsoDate } from "./utc-date";
import { ruralDecreeListBasis } from "./acquisition-rural-decree-era";
import type { BusinessAssessArgs, BusinessReductionDetail } from "./types/acquisition-business.types";

const won = (n: number) => n.toLocaleString("ko-KR");
const pctText = (r: number) => `${Number((r * 100).toFixed(2))}%`;
const OLD_RECAPTURE_BASIS = "법률 제19232호 부칙 제10조";

export function assessKnowledgeCenterReduction(args: BusinessAssessArgs): BusinessReductionDetail {
  const { input, acquisitionDate, acquisitionTax } = args;
  const acq = acquisitionDate.slice(0, 10);
  const regime = resolveKnowledgeCenterRegime(acq);
  const legalBasis: string[] = [];
  const warnings: string[] = [];
  const reasons: string[] = [];
  const fail = (path?: BusinessReductionDetail["path"]): BusinessReductionDetail => ({ isEligible: false, amount: 0, path, warnings, ineligibleReasons: reasons, legalBasis });

  if (regime.outOfRange === "before_start") {
    reasons.push(`취득일(${acq})이 2017.1.1. 전입니다 — 이 계산기는 지방세특례제한법 §58의2의 현행 구조(2017.1.1. 시행)부터만 판정합니다(확인 필요).`);
    return fail();
  }
  if (regime.outOfRange === "sunset") {
    reasons.push(`감면 기한 경과 — ${L.SECTION_58_2_1}·②는 2028년 12월 31일까지 경감합니다 (취득일 ${acq})`);
    return fail();
  }
  if (input.acquiredBy !== "individual" && input.acquiredBy !== "corporation") {
    reasons.push(`${L.SECTION_58_2_1}·② 감면은 개인·법인이 취득하는 경우만 판정합니다.`);
  }
  if (isLuxuryReductionExcluded(input, acquisitionDate)) {
    reasons.push(`고급주택·골프장·고급오락장·고급선박 등 사치성 재산은 ${reductionExclusionBasis(acquisitionDate)}에 따라 감면 대상에서 제외됩니다.`);
  }

  // 경로 — 원인·물건에서 파생(D-10 · Q-8)
  const cause = args.acquisitionCause;
  let path: BusinessReductionDetail["path"];
  if (args.propertyType === "building" && (cause === "new_construction" || cause === "extension")) path = "founder";
  else if (args.propertyType === "land" && cause === "purchase") path = "founder";
  else if (args.propertyType === "building" && cause === "purchase") path = "first_buyer";
  else reasons.push("설립자(건축물 신축·증축 또는 건축할 토지 매매)나 최초 분양 입주자(건축물 매매·분양)가 아니면 지식산업센터 감면 대상이 아닙니다.");
  if (reasons.length > 0) return fail(path);

  // 추징 문구는 취득 시점 시행본 — 2023.1.1. 전 경감분은 종전 규정(법률 제19232호 부칙 제10조)
  const oldRecapture = acq < C.KC_RECAPTURE_NEW_FROM;
  let rate: number;
  if (path === "founder") {
    legalBasis.push(L.SECTION_58_2_1);
    rate = regime.founderRate;
    if (!input.knowledgeCenterPurpose) reasons.push("(입력 필요) 용도(직접 사용 · 중소기업 대상 분양·임대)를 선택해야 합니다.");
    if (input.knowledgeCenterBusinessFacility === undefined) reasons.push("(입력 필요) 사업시설용(산집법 §28의5①1·2호) 여부가 입력되지 않았습니다.");
    else if (!input.knowledgeCenterBusinessFacility) reasons.push("사업시설용(산집법 §28의5①1·2호)이 아니면 감면 대상이 아닙니다.");
    if (input.knowledgeCenterPurpose === "lease_sale_to_sme") {
      if (input.knowledgeCenterSme === undefined) reasons.push("(입력 필요) 분양·임대 대상이 「중소기업기본법」 §2 중소기업인지 입력되지 않았습니다.");
      else if (!input.knowledgeCenterSme) reasons.push("분양·임대는 중소기업을 대상으로 하는 경우로 한정합니다.");
    }
    // 2026.1.1. 이후 취득 — 수도권(인구감소지역 제외) 15%는 소재지·설립승인일로 판정
    if (regime.capitalTierApplies) {
      const sgg = toSigunguCode(input.knowledgeCenterRegionCode);
      if (sgg === null) {
        reasons.push("(입력 필요) 지식산업센터 소재지(시·군·구)가 입력되지 않아 수도권 15% 여부를 판정할 수 없습니다.");
      } else {
        const inCapital = isCapitalAreaByRegionCode(sgg) === true;
        const isDecline = classifyPopulationDeclineArea(sgg, acq).kind === "decline";
        if (inCapital && !isDecline) {
          const approval = input.knowledgeCenterApprovalDate?.slice(0, 10);
          if (!approval) reasons.push("(입력 필요) 수도권 소재는 설립승인일(산집법 §28의2)을 입력해야 15%·35%를 판정할 수 있습니다.");
          else if (!isRealIsoDate(approval)) reasons.push(`설립승인일(${approval})이 달력에 없는 날짜입니다.`);
          else if (approval >= C.KC_CAPITAL_FROM) {
            rate = C.KC_RATE_15;
            legalBasis.push(`${L.SECTION_58_2_1} 수도권(인구감소지역 제외) 100분의 15`);
          } else {
            warnings.push(`수도권이지만 설립승인일(${approval})이 2026.1.1. 전이라 종전 규정에 따라 35%를 적용했습니다(법률 제21309호 부칙 제10조②).`);
          }
          // 설립승인은 신설·증설 전에 받는다(산집법 §28의2①이 준용하는 §13①) — 신축·증축(취득일=사용승인일) 뒤 승인일은 입력 모순, 일몰 뒤 승인일도 확인
          if (approval && isRealIsoDate(approval) && args.propertyType === "building" && approval > acq) {
            warnings.push(`설립승인일(${approval})이 사용승인일(취득일 ${acq}) 뒤입니다 — 지식산업센터 설립승인은 신축·증축 전에 받으므로 날짜를 확인하세요(확인 필요).`);
          } else if (approval && isRealIsoDate(approval) && approval > C.KC_UNTIL) {
            warnings.push(`설립승인일(${approval})이 감면 기한(2028.12.31.) 뒤입니다 — 입력한 날짜를 확인하세요(확인 필요).`);
          }
        }
      }
    }
    warnings.push(
      oldRecapture
        ? `추징 사유(2023.1.1. 전 취득 — 종전 규정, ${OLD_RECAPTURE_BASIS}): 정당한 사유 없이 취득일부터 1년 내 미착공 · 취득일부터 5년 이내 매각·증여하거나 다른 용도로 분양·임대(계산에 반영하지 않음).`
        : "추징 사유(직접 사용): 취득일부터 1년 내 미착공 · 1년 내 미사용 · 직접 사용 4년 미만 매각·증여·다른 용도 사용 / (분양·임대): 1년 내 미착공 · 5년 이내 미분양·미임대·다른 용도 사용(계산에 반영하지 않음).",
    );
    if (args.propertyType === "land") {
      warnings.push("건축 전 취득한 토지를 설립자 경로로 판정했습니다 — 신축 예정 부속토지를 「신축 또는 증축하여 취득하는 부동산」에 포함하는 것으로 본 것입니다(확인 필요).");
    }
  } else {
    legalBasis.push(L.SECTION_58_2_2);
    rate = regime.firstBuyerRate;
    if (input.knowledgeCenterFirstSale === undefined) reasons.push("(입력 필요) 설립자로부터 최초 분양받은 것인지 입력되지 않았습니다.");
    else if (!input.knowledgeCenterFirstSale) reasons.push("지식산업센터를 설립한 자로부터 최초로 분양받은 입주자만 대상입니다.");
    if (input.knowledgeCenterSme === undefined) reasons.push("(입력 필요) 「중소기업기본법」 §2 중소기업을 영위하는지 입력되지 않았습니다.");
    else if (!input.knowledgeCenterSme) reasons.push("입주자는 중소기업을 영위하는 자로 한정합니다.");
    if (input.knowledgeCenterBusinessFacility === undefined) reasons.push("(입력 필요) 사업시설용 직접 사용 여부가 입력되지 않았습니다.");
    else if (!input.knowledgeCenterBusinessFacility) reasons.push("사업시설용으로 직접 사용하기 위한 취득이 아니면 대상이 아닙니다.");
    warnings.push(
      oldRecapture
        ? `추징 사유(2023.1.1. 전 취득 — 종전 규정, ${OLD_RECAPTURE_BASIS}): 정당한 사유 없이 취득일부터 1년 내 해당 용도로 미사용 · 취득일부터 5년 이내 매각·증여하거나 다른 용도로 사용(계산에 반영하지 않음).`
        : "추징 사유: 취득일부터 1년 내 미사용 · 직접 사용 4년 미만 매각·증여·다른 용도 사용(계산에 반영하지 않음).",
    );
  }
  if (reasons.length > 0) return fail(path);

  const amount = applyRate(acquisitionTax, rate!);
  if (args.isSurcharged) {
    warnings.push("중과세율이 함께 걸려 감면율을 중과 반영 세액에 적용했습니다 — 중과분에도 감면율을 거는지는 직접 해석례를 찾지 못했습니다(확인 필요).");
  }
  const ruralExempt = ruralDecreeListBasis(acq, L.RURAL_EXEMPT_DECREE_4_7_5_58_2_80, L.RURAL_EXEMPT_DECREE_4_6_5_58_2_80);
  warnings.push(`지식산업센터 감면 적용 — 지방세특례제한법 §180에 따라 다른 감면과 겹치면 감면세액이 큰 1건만 적용합니다. 감면분 농어촌특별세는 비과세입니다(${ruralExempt}).`);
  legalBasis.push(ruralExempt);
  return {
    isEligible: true, amount, reductionRate: rate!, path,
    formula: `취득세 ${won(acquisitionTax)}원 × ${pctText(rate!)} = ${won(amount)}원`,
    warnings, ineligibleReasons: [], legalBasis,
  };
}
