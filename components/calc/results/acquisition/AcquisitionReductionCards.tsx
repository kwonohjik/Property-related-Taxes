import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import { ACQUISITION_REDUCTION_NAMES } from "@/lib/tax-engine/acquisition-reduction-names";
import { SelfCultivationDetailCard } from "./SelfCultivationDetailCard";
import { RentalReductionDetailCard } from "./RentalReductionDetailCard";
import { ReplacementReductionDetailCard } from "./ReplacementReductionDetailCard";
import { UrbanRedevReductionDetailCard } from "./UrbanRedevReductionDetailCard";
import { AgriFacilityDetailCard, ReturnFarmerDetailCard, SeominHouseDetailCard } from "./AgriSeominDetailCards";
import { CalamityDetailCard } from "./VeteranCalamityDetailCards";
import { VeteranLoanDetailCard } from "./VeteranCalamityDetailCards";
import { PopDeclineDetailCard } from "./LocalReductionDetailCards";
import { RuralHousingDetailCard } from "./LocalReductionDetailCards";
import { UnsoldAptDetailCard } from "./LocalReductionDetailCards";
import { VacantHouseDetailCard } from "./LocalReductionDetailCards";
import { KnowledgeCenterDetailCard } from "./BusinessReductionDetailCards";
import { StartupDetailCard } from "./BusinessReductionDetailCards";
import { FactoryRelocDetailCard } from "./BusinessReductionDetailCards";
import { TaxRow } from "./AcquisitionTaxRow";

/**
 * 감면 세액 행 — 감면 합계·지방교육세·농어촌특별세 조정·감면 후 최종 납부세액
 * 순차 적용(§180 종전 단서)이면 1차 감면(`reductionType` — 대체취득 또는 주거환경개선·재개발)과 남은 세액에 건 다른 감면 1건을 나눠 보인다.
 */
export function ReductionAmountRows({ result }: { result: AcquisitionTaxResult }) {
  if (!(result.reductionAmount > 0)) return null;
  return (
    <>
      {result.stackedReduction ? (
        <>
          {/* 지방세특례제한법 §180 단서 — §73 면제 먼저, 남은 초과액 세액에 다른 감면 1건 */}
          <TaxRow
            label={`${ACQUISITION_REDUCTION_NAMES[result.reductionType ?? "replacement"]} 감면 — 취득세 (-)`}
            amount={result.reductionAmount - result.stackedReduction.amount}
            sub
          />
          <TaxRow
            label={`${ACQUISITION_REDUCTION_NAMES[result.stackedReduction.type]} 감면 — ${result.reductionType === "urban_redev" ? "남은 세액" : "남은 초과액 세액"} (-)`}
            amount={result.stackedReduction.amount}
            sub
          />
          <TaxRow label="감면 합계 — 취득세 (-)" amount={result.reductionAmount} sub />
        </>
      ) : (
        <TaxRow
          label={`${result.reductionType ? ACQUISITION_REDUCTION_NAMES[result.reductionType] : "감면"} 감면 — 취득세 (-)`}
          amount={result.reductionAmount}
          sub
        />
      )}
      {/* 지방세법 §151①1호 다목1) — 취득세 감면율로 지방교육세 감면 */}
      {(result.localEducationTaxReduction ?? 0) > 0 && (
        <TaxRow label="지방교육세 감면 (-)" amount={result.localEducationTaxReduction ?? 0} sub />
      )}
      {/* 농어촌특별세법 §5①6호 — 2% 치환 세액에 같은 감면(생애최초·출산·양육·전세사기)을 재적용(신고서 「부과분」 ②감면세액) */}
      {(result.ruralSpecialTaxReduction ?? 0) > 0 && (
        <TaxRow label="농어촌특별세 부과분 감면 (-)" amount={result.ruralSpecialTaxReduction ?? 0} sub />
      )}
      {/* 농어촌특별세법 §5①1호 — 감면세액 × 20% */}
      {(result.ruralSpecialTaxOnReduction ?? 0) > 0 && (
        <TaxRow label="감면분 농어촌특별세 (+)" amount={result.ruralSpecialTaxOnReduction ?? 0} sub />
      )}
      <TaxRow
        label="감면 후 최종 납부세액"
        amount={result.totalTaxAfterReduction}
        highlight
      />
    </>
  );
}

/** 아래 묶음이 그리는 상세 키 — 출력 선택 항목의 노출 판정과 함께 쓴다 */
const REDUCTION_DETAIL_KEYS = [
  "selfCultivationReductionDetail", "privateRentalDetail", "replacementDetail", "urbanRedevDetail", "agriFacilityDetail",
  "returnFarmerDetail", "seominHouseDetail", "calamityDetail", "veteranLoanDetail", "popDeclineDetail", "unsoldAptDetail",
  "ruralHousingDetail", "vacantHouseDetail", "knowledgeCenterDetail", "startupDetail", "factoryRelocDetail",
] as const satisfies readonly (keyof AcquisitionTaxResult)[];

export const hasReductionDetail = (result: AcquisitionTaxResult) => REDUCTION_DETAIL_KEYS.some((k) => result[k] !== undefined);

/**
 * 감면 상세 카드 묶음 — 자경농지·민간임대사업자·토지수용 대체취득·주거환경개선·재개발·농업용 시설·귀농인·서민주택·천재지변 피해·국가유공자 대부금·인구감소지역 주택·지방 미분양 아파트·농어촌 주택개량·빈집 정비·지식산업센터·창업중소기업·공장 지방 이전
 * 순차 적용(§180 종전 단서)의 「다른 감면 1건」(`stackedReduction`)은 1차 감면 카드(`reductionType`)에만 보인다.
 */
export function ReductionDetailCards({ result }: { result: AcquisitionTaxResult }) {
  const stacked = result.stackedReduction;
  return (
    <>
      {result.selfCultivationReductionDetail && <SelfCultivationDetailCard detail={result.selfCultivationReductionDetail} />}
      {result.privateRentalDetail && <RentalReductionDetailCard detail={result.privateRentalDetail} />}
      {result.replacementDetail && (
        <ReplacementReductionDetailCard detail={result.replacementDetail} stacked={result.reductionType === "urban_redev" || result.reductionType === "calamity" ? undefined : stacked} />
      )}
      {result.urbanRedevDetail && (
        <UrbanRedevReductionDetailCard detail={result.urbanRedevDetail} stacked={result.reductionType === "urban_redev" ? stacked : undefined} />
      )}
      {result.agriFacilityDetail && <AgriFacilityDetailCard detail={result.agriFacilityDetail} />}
      {result.returnFarmerDetail && <ReturnFarmerDetailCard detail={result.returnFarmerDetail} />}
      {result.seominHouseDetail && <SeominHouseDetailCard detail={result.seominHouseDetail} />}
      {result.calamityDetail && <CalamityDetailCard detail={result.calamityDetail} stacked={result.reductionType === "calamity" ? stacked : undefined} />}
      {result.veteranLoanDetail && <VeteranLoanDetailCard detail={result.veteranLoanDetail} />}
      {result.popDeclineDetail && <PopDeclineDetailCard detail={result.popDeclineDetail} />}
      {result.unsoldAptDetail && <UnsoldAptDetailCard detail={result.unsoldAptDetail} />}
      {result.ruralHousingDetail && <RuralHousingDetailCard detail={result.ruralHousingDetail} />}
      {result.vacantHouseDetail && <VacantHouseDetailCard detail={result.vacantHouseDetail} />}
      {result.knowledgeCenterDetail && <KnowledgeCenterDetailCard detail={result.knowledgeCenterDetail} />}
      {result.startupDetail && <StartupDetailCard detail={result.startupDetail} />}
      {result.factoryRelocDetail && <FactoryRelocDetailCard detail={result.factoryRelocDetail} />}
    </>
  );
}
