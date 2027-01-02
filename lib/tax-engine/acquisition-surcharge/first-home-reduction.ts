import { resolveFirstHomeRegime } from "../acquisition-first-home-era";
import { judgeFirstHomeEligibility } from "../acquisition-first-home-era";
import { calcFirstHomeReductionAmount } from "../acquisition-first-home-era";
import { reductionWholeHouseValue, reductionWholeHouseValueNotice, wholeHouseShare } from "../acquisition-reduction-whole-value";
import { FIRST_HOME_ONEROUS_CAUSES } from "../acquisition-first-home-era";
import { isFirstHomeTargetProperty } from "../acquisition-first-home-era";
import { ACQUISITION } from "../legal-codes";
import { applyRate } from "../tax-utils";
import type { ExtendedSurchargeDecision, SurchargeCheckInput } from "./index";

/**
 * 생애최초 주택 감면 계산 (지방세특례제한법 §36의3)
 */
export function calcFirstHomeReduction(
  input: Pick<SurchargeCheckInput,
    | "isFirstHome" | "propertyType" | "acquisitionCause" | "acquisitionValue" | "acquisitionTax"
    | "acquisitionDate" | "balanceDate" | "isMetropolitanRegion" | "firstHomeIncomeWithin70M" | "isSmallHouseFirstHome"
    | "isDepopulationAreaFirstHome" | "isUnder40FirstHome" | "isOfficetelFirstHome" | "areaSqm" | "acquisitionOwnershipShare" | "acquiredBy"
    | "isHouseLandOnly" | "standardValue" | "wholeHouseStandardValue"
  >,
): ExtendedSurchargeDecision["firstHomeReduction"] {
  if (!input.isFirstHome) return undefined;
  if (!isFirstHomeTargetProperty(input)) return undefined;
  const isOfficetel = input.propertyType === "building";

  // §36의3① 「주택 취득일 현재 본인(대한민국 국민으로 한정한다) 및 배우자 … 가 주택 … 을 소유한 사실이 없는 경우」 — 개인만.
  // 법인·비영리에 성립시키면 아래 §13의2 중과 해제(「제13조의2의 세율을 적용하지 아니한다」)까지 따라온다.
  if (input.acquiredBy !== "individual") {
    return {
      isEligible: false,
      reductionAmount: 0,
      warnings: [
        `생애최초 감면 미적용 — ${ACQUISITION.FIRST_HOME_REDUCTION}①은 본인(대한민국 국민) 및 배우자가 주택을 소유한 사실이 없는 개인이 취득하는 경우에만 감면합니다.`,
      ],
    };
  }

  if (!FIRST_HOME_ONEROUS_CAUSES.includes(input.acquisitionCause)) {
    return {
      isEligible: false,
      reductionAmount: 0,
      warnings: [
        `생애최초 감면 미적용 — ${ACQUISITION.FIRST_HOME_REDUCTION}①은 ${isOfficetel ? "오피스텔" : "주택"}을 유상거래(부담부증여는 제외한다)로 취득하는 경우에만 감면합니다.`,
      ],
    };
  }

  // §20 취득일 — 미전달 시 잔금일 → 오늘(엔진 취득시기 기본값과 같은 규약)
  const acquisitionDate = input.acquisitionDate ?? input.balanceDate ?? new Date().toISOString().slice(0, 10);
  const regime = resolveFirstHomeRegime(acquisitionDate);
  // 가액 요건(12억·소형 3억/6억·종전 3억/4억·1.5억)은 공유지분이어도 주택 전체 가액으로 판정 — 조세심판원 2025지2487
  const wholeShare = wholeHouseShare(input);
  const wholeValue = reductionWholeHouseValue(input.acquisitionValue, wholeShare);
  const shareNotice = reductionWholeHouseValueNotice({
    reductionName: "생애최초 감면", legalBasis: `${ACQUISITION.FIRST_HOME_REDUCTION}①`,
    shareValue: input.acquisitionValue, share: wholeShare, byAnalogy: false,
  });
  const shareNotices = shareNotice ? [shareNotice] : [];
  const judged = judgeFirstHomeEligibility({
    regime,
    acquisitionDate,
    acquisitionValue: wholeValue,
    isMetropolitanRegion: input.isMetropolitanRegion,
    incomeWithin70M: input.firstHomeIncomeWithin70M,
    isSmallHouseFirstHome: input.isSmallHouseFirstHome,
    isDepopulationAreaFirstHome: input.isDepopulationAreaFirstHome,
    isUnder40FirstHome: input.isUnder40FirstHome,
    isOfficetel,
    areaSqm: input.areaSqm,
  });
  if (!judged.isEligible) {
    return { isEligible: false, reductionAmount: 0, maxReductionAmount: judged.maxReductionAmount, regime, warnings: [...shareNotices, ...judged.warnings] };
  }

  // §36의3② 「2인 이상이 공동으로 주택을 취득하는 경우에는 해당 주택에 대한 … 총 감면액은 300만원(200만원) 이하」
  //   — 2022.6.21. 이후 취득(법률 제19232호 부칙 제5조) = 한도가 있는 구간. 취득자별 한도 = 총 한도 × 취득 지분.
  //   다른 공동취득자의 감면 여부와 무관하다(조세심판원 2025지2487, 2026.5.28. — 행정안전부 지방세특례제도과-1198, 2023.5.11.).
  let maxReductionAmount = judged.maxReductionAmount;
  const warnings = [...shareNotices, ...judged.warnings];
  const share = input.acquisitionOwnershipShare;
  if (maxReductionAmount !== undefined && share !== undefined && share > 0 && share < 1) {
    const total = maxReductionAmount;
    maxReductionAmount = applyRate(total, share);
    warnings.push(`공동취득 — 그 ${isOfficetel ? "오피스텔" : "주택"}의 총 감면액 한도 ${total.toLocaleString("ko-KR")}원에 취득 지분 ${share}를 곱한 ${maxReductionAmount.toLocaleString("ko-KR")}원이 이 취득자의 한도입니다. 다른 공동취득자가 감면을 받는지와 관계없습니다 (${ACQUISITION.FIRST_HOME_JOINT_CAP} · 조세심판원 2025지2487).`);
    if (judged.smallTierBasis === "under_40") {
      warnings.push("공동취득자 가운데 40세 이상인 사람이 있을 때 300만원 총 한도를 어떻게 나누는지는 법문이 따로 정하지 않았습니다 — 이 취득자의 지분 비례 한도로 계산했습니다(확인 필요).");
    }
  }

  // §36의3① 단서 「취득자가 미성년자인 경우는 제외한다」(2022.1.1.~ · 그 전은 「20세 미만」) — 입력 칸이 없어 성년 취득으로 계산(리뷰 AR-10)
  warnings.push(acquisitionDate.slice(0, 10) >= "2022-01-01"
    ? `생애최초 감면은 취득자가 미성년자인 경우 제외합니다(${ACQUISITION.FIRST_HOME_REDUCTION}① 단서) — 성년 취득으로 계산했습니다.`
    : `생애최초 감면은 취득자가 20세 미만인 경우 제외합니다(종전 ${ACQUISITION.FIRST_HOME_REDUCTION}① 단서) — 20세 이상 취득으로 계산했습니다.`);

  const acquisitionTax = input.acquisitionTax ?? 0;
  const reductionAmount = calcFirstHomeReductionAmount({
    regime,
    acquisitionTax,
    acquisitionValue: wholeValue,
    maxReductionAmount,
  }).amount;

  return {
    isEligible: true,
    reductionAmount,
    maxReductionAmount,
    smallTierBasis: judged.smallTierBasis,
    regime,
    warnings,
  };
}
