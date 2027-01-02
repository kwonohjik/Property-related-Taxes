"use client";

/**
 * 감면·환산취득가 상세 카드 묶음 (800줄 정책 분리)
 *
 * TransferTaxResultView.tsx에서 import 1줄 + 렌더 1줄로 사용.
 * 아래 detail이 있을 때 조건부 렌더:
 *   - selfFarmingReductionDetail  — 자경농지 감면 (조특법 §69)
 *   - inheritedAcquisitionDetail  — 상속 취득가액 의제 (소령 §176의2④/§163⑨)
 *   - inheritedHouseValuationDetail — 상속주택 환산취득가액
 *   - newHousingReductionDetail   — 신축주택 감면 (조특법 §99 등)
 *   - rental97LthdDetail          — §97의3 장기보유특별공제 특례 (Phase 2)
 *   - rental97TaxDetail           — §97·§97의2·§97의5 세액감면 (Phase 2)
 *   - usageConversionDetail       — 비주택→주택 용도변경 LTHD (소득세법 §95⑤·⑥)
 *     ※ 감면은 아니지만 LTHD가 낳는 echo라 `rental97LthdDetail`과 같은 계약에 실린다.
 */

import type { TransferReductionDetailSource } from "@/lib/tax-engine/types/transfer-result.types";
import { SelfFarmingReductionDetailCard } from "./SelfFarmingReductionDetailCard";
import { InheritedAcquisitionDetailCard } from "./InheritedAcquisitionDetailCard";
import { InheritedHouseValuationDetailCard } from "./InheritedHouseValuationDetailCard";
import { NewHousingReductionDetailCard } from "./NewHousingReductionDetailCard";
import { Rental97DetailCard } from "./Rental97DetailCard";
import { New994DetailCard } from "./New994DetailCard";
import { Unsold989DetailCard } from "./Unsold989DetailCard";
import { IncomeDeductionDetailCard } from "./IncomeDeductionDetailCard";
import { activeIncomeDeductionHybrid } from "@/lib/tax-engine/income-deduction-hybrid-pick";
import { SpecialHouseExclusionDetailCard } from "./SpecialHouseExclusionDetailCard";
import { countExclusionHouseRef, detailHouseId, type HouseRefRow } from "./count-exclusion-house-ref";
import {
  New993DetailCard,
  PublicExpropriationDetailCard,
} from "./TransferReductionRows";
import { ReplacementLand77_2DetailCard } from "./ReplacementLand77_2DetailCard";
import { GbDesignatedLand77_3DetailCard } from "./GbDesignatedLand77_3DetailCard";
import { PublicRentalLand97_10DetailCard } from "./PublicRentalLand97_10DetailCard";
import { UsageConversionDetailCard } from "./UsageConversionDetailCard";
import { ReductionOverlapExclusionBanner } from "./ReductionOverlapExclusionBanner";
import type { UnsoldHybridResult } from "@/lib/tax-engine/types/transfer.types";

/** 하이브리드(5년 이내 세액감면형) 카드 종류 — `IncomeDeductionDetailCard`의 `kind`. */
type HybridKind = "unsold_98_7" | "unsold_99_2" | "unsold_98_3" | "unsold_98_5" | "unsold_98_6" | "unsold_98_2" | "unsold_98_4" | "unsold_98";

interface Props {
  /**
   * 단건 `TransferTaxResult` · 일괄 `PerPropertyBreakdown` 양쪽이 만족하는 **좁은 계약**.
   * 덕분에 같은 컴포넌트를 두 모드에서 재사용한다(dual-truth 회피).
   */
  result: TransferReductionDetailSource;
  /**
   * 감면세액 산출근거(§77·§77의2·§77의3 카드)가 쓰는 기준값.
   *
   * ⚠️ `result`에서 읽지 않고 **명시 prop**으로 받는다 — 일괄 모드에서는 합산 과세표준 기준이라
   * 자산별 값이 다르고(`refCalculatedTax`·`taxBaseShare`), 이름이 같으면 의미가 뭉개진다.
   */
  calculatedTax: number;
  taxBase: number;
  /**
   * 장기보유특별공제 총액 — §95⑤ 용도변경 카드(`UsageConversionDetailCard`)의 머리글 값.
   *
   * ⚠️ `calculatedTax`·`taxBase`와 같은 이유로 **명시 prop**이다. 계약 타입
   * `TransferReductionDetailSource`에는 `longTermHoldingDeduction`이 없고(감면 detail만 모은
   * Pick), 일괄·다건에서는 자산별 값(`breakdown.longTermHoldingDeduction`)이라 의미가 다르다.
   * 필수로 둬야 호출부 누락이 컴파일 에러로 드러난다(침묵 누락 방지).
   */
  longTermHoldingDeduction: number;
  /**
   * 명부(단건·겸용·다건·일괄 결과뷰 — 다건은 그 건의 명부, 일괄은 단건과 같은 폼의 명부) — 조특법 주택 수 제외 카드에 「보유 주택 N」을 붙인다(계산기 계획서 Q-6).
   * 명부를 모르는 화면은 넘기지 않는다 — 표시만 생략된다.
   */
  houses?: readonly HouseRefRow[];
  /**
   * 다건(multi) 결과뷰 전용 — §77·§77의2·§77의3 카드에서 ⑤ 감면세액·capping을 숨기고
   * ①~④ 구성만 보인다. 최종 감면세액은 조특법 §133 **합산 재계산 카드**가 낸다.
   *
   * 단건은 기본값 `false` — 자산별 산출세액·과세표준으로 ⑤까지 표시한다.
   * (일괄도 §133 합산 재계산 경로라 `true`를 넘긴다 — #044.)
   */
  aggregatedContext?: boolean;
  /**
   * **채택된 감면 유형 식별자** — 조특법 §127⑦ 중복배제 표시의 단일 신호.
   *
   * 감면 라우터는 후보 중 하나만 채택하는데 detail은 **적격 후보 전부**를 돌려준다.
   * 이 값이 없으면 카드가 승자를 알 수 없어, 배제된 감면이 자기 감면세액을 그대로 인쇄한다
   * (결과탭 코드리뷰 #045).
   *
   * ⚠️ `result`에서 읽지 않고 **명시 prop**으로 받는다 — 단건은 `reductionTypeApplied`,
   *   집계 자산별은 `PerPropertyBreakdown.reductionType`으로 **필드 이름이 다르다**.
   */
  appliedReductionType?: string;
  /**
   * **최종 적용 감면세액**(조특법 §133 연간·5년 누적 한도 반영 후).
   *
   * §77 계열 detail의 `reductionAmount`는 **연간 한도까지만** 반영된 값이라, 5년 누적 한도가
   * 걸리면 카드가 실제 적용액보다 큰 금액을 마지막 줄로 인쇄한다 — 실측 카드 65,540,250 vs
   * 실제 50,000,000, 차액 15,540,250이 아무 설명 없이 남았다(결과탭 코드리뷰 #046).
   */
  appliedReductionAmount?: number;
  /**
   * 함께 양도·다건 자산별 — 합산 엔진이 실제로 소득금액에서 뺀 소득금액차감 감면액(`PerPropertyBreakdown.incomeDeductionReducible`, NH-64).
   * 단건 detail의 `reducibleTransferIncome`은 받은 양도차손의 감면소득 몫(소득세법 시행령 §167의2②)을 빼기 전 값이라, 넘기지 않으면
   * 카드가 적용되지 않은 금액과 단건 농어촌특별세를 찍는다. 단건은 넘기지 않는다.
   */
  incomeDeductionApplied?: number;
  /** STEP 0.45 중과 배제 근거(세대 구성별 조문) — 단건 결과만 넘긴다. 없으면 카드가 세대 구성 무관 안내를 쓴다(US-85). */
  surchargeExclusionBasis?: string;
  /** 차감형 농특세 근거(엔진 단계 `legalBasis` — 양도일별 시행령 §5①/§5②) — 단건 결과만 넘긴다. */
  ruralSurtaxBasis?: string;
}

/** 자경농지 감면의 식별자 3종 — 상속인 합산·편입일 부분감면 변형까지 **같은 감면**이다. */
const SELF_FARMING_TYPES = ["self_farming", "self_farming_inherited", "self_farming_incorp"];

/**
 * 이 카드 묶음이 **하나라도 렌더되는가** — 렌더 게이트와 「출력 항목 선택」 가용성이
 * **같은 술어**를 부르게 하려고 export한다.
 *
 * 🔴 종전에는 이 판정이 컴포넌트 안의 지역 `const`였고, 결과뷰의 `availablePrintIds`는
 *   손으로 쓴 Set이었다. 두 곳이 어긋나면 「목록에 있는데 화면에 없다」(또는 그 반대)가
 *   생기는데, 그 방향을 잡는 테스트가 저장소에 0건이었다 (결과탭 코드리뷰 #089).
 */
export function hasReductionDetailCards(
  result: TransferReductionDetailSource,
): boolean {
  return (
    !!result.usageConversionDetail ||
    !!result.selfFarmingReductionDetail ||
    !!result.inheritedAcquisitionDetail ||
    !!result.inheritedHouseValuationDetail ||
    !!result.newHousingReductionDetail ||
    !!result.rental97LthdDetail ||
    !!result.rental97TaxDetail ||
    !!result.new994Detail ||
    !!result.unsold989Detail ||
    !!result.new99Detail ||
    !!result.unsold988Detail ||
    !!result.unsold987Detail ||
    !!result.unsold992Detail ||
    !!result.unsold983Detail ||
    !!result.unsold985Detail ||
    !!result.unsold986Detail ||
    !!result.unsold982Detail ||
    !!result.unsold984Detail ||
    !!result.unsold98Detail ||
    !!result.new993Detail ||
    !!result.publicExpropriationDetail ||
    !!result.replacementLandDetail ||
    !!result.gbDesignatedLandDetail ||
    !!result.publicRentalLandDetail ||
    !!(result.specialHouseExclusionDetail &&
      result.specialHouseExclusionDetail.entries.length > 0)
  );
}

export function ReductionDetailCards({
  result,
  calculatedTax,
  taxBase,
  longTermHoldingDeduction,
  aggregatedContext = false,
  appliedReductionType,
  appliedReductionAmount,
  houses,
  incomeDeductionApplied,
  surchargeExclusionBasis,
  ruralSurtaxBasis,
}: Props) {
  /**
   * 이 카드가 §127⑦로 **배제된 후보인가** — 승자 식별자가 자기 것이 아니면 배제다.
   * 승자를 모르면(prop 미전달) 판정하지 않는다 — 근거 없이 「적용 불가」를 찍는 쪽이 더 위험하다.
   */
  const excludedByOverlap = (...ownTypes: string[]) =>
    !!appliedReductionType && !ownTypes.includes(appliedReductionType);
  /**
   * §127⑦ **후보였는가** — 엔진은 적격이고 감면세액 > 0인 detail만 후보에 넣는다(`calcReductions`).
   * 부적격 detail도 사유 표시용으로 실리므로, 이 조건 없이 배너를 붙이면 요건 미충족을 중복배제로 적는다(R-c08-06).
   */
  const wasCandidate = (d: { isEligible: boolean; reductionAmount: number }) => d.isEligible && d.reductionAmount > 0;
  const sf = result.selfFarmingReductionDetail;
  const sfExcluded = !!sf && sf.qualifies && sf.reducibleIncome > 0 && excludedByOverlap(...SELF_FARMING_TYPES);
  const r97 = result.rental97TaxDetail;
  const r97Excluded = !!r97 && r97.isEligible && r97.effectCategory === "tax_amount" && wasCandidate(r97) && excludedByOverlap(r97.id);
  const peExcluded = !!result.publicExpropriationDetail && wasCandidate(result.publicExpropriationDetail) && excludedByOverlap("public_expropriation");
  const rlExcluded = !!result.replacementLandDetail && wasCandidate(result.replacementLandDetail) && excludedByOverlap("replacement_land_comp");
  const gbExcluded = !!result.gbDesignatedLandDetail && wasCandidate(result.gbDesignatedLandDetail) && excludedByOverlap("gb_designated_land");
  const prlExcluded = !!result.publicRentalLandDetail && wasCandidate(result.publicRentalLandDetail) && excludedByOverlap("public_rental_land", "public_rental_land_prior");
  const hasAny = hasReductionDetailCards(result);
  if (!hasAny) return null;
  /**
   * 합산 경로에서만 합산 엔진 적용액으로 카드 금액을 바꾼다(NH-64). 단건은 undefined — 종전 표시.
   * 적용액은 엔진이 고른 detail 하나의 값이다(`incomeDeductionReducibleOf` — §127⑦ 택일 순서) — 그 카드에만 넘긴다.
   */
  const incomeDeductionOwner = aggregatedContext && incomeDeductionApplied !== undefined
    ? (result.new993Detail ?? result.new99Detail ?? result.unsold988Detail ?? activeIncomeDeductionHybrid(result))
    : undefined;
  const appliedOf = (d: unknown) => (d !== undefined && d === incomeDeductionOwner ? incomeDeductionApplied : undefined);
  /**
   * 하이브리드 카드 — 5년 이내 세액감면형이면 §127⑦ 후보다. 진 후보의 detail은 감면세액 0으로 남으므로(`mergeHybridTaxDetail`은 승자만 채운다)
   * 배너를 붙이고 카드의 「× 감면율 = 0」 산식을 배제 문구로 바꾼다(R-c08-07).
   */
  const hybridCard = (kind: HybridKind, d: UnsoldHybridResult) => {
    const excluded = d.isEligible && d.effectCategory === "tax_amount" && excludedByOverlap(d.id);
    return (
      <>
        {excluded && <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />}
        <IncomeDeductionDetailCard kind={kind} result={d} calculatedTax={calculatedTax} aggregateApplied={appliedOf(d)} surchargeExclusionBasis={surchargeExclusionBasis} ruralSurtaxBasis={ruralSurtaxBasis} aggregatedContext={aggregatedContext} excludedByOverlap={excluded} />
      </>
    );
  };

  return (
    <>
      {/* 비주택 → 주택 용도변경 §95⑤·⑥ — 보유분이 표1+표2로 나뉜 근거.
          미적용(토글 없음·2025-01-01 전 양도·표2 대상 아님)이면 필드 자체가 없다. */}
      {result.usageConversionDetail && (
        <UsageConversionDetailCard
          detail={result.usageConversionDetail}
          deduction={longTermHoldingDeduction}
        />
      )}
      {result.selfFarmingReductionDetail && (
        <>
          {sfExcluded && (
            <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />
          )}
          <SelfFarmingReductionDetailCard detail={result.selfFarmingReductionDetail} />
        </>
      )}
      {result.inheritedAcquisitionDetail && (
        <InheritedAcquisitionDetailCard detail={result.inheritedAcquisitionDetail} />
      )}
      {result.inheritedHouseValuationDetail && (
        <InheritedHouseValuationDetailCard
          detail={result.inheritedHouseValuationDetail}
          /* 환산취득가 적용 여부는 옆 카드와 **같은 결과**에서 읽는다(Q18 — 판정 복제 금지). */
          acquisitionDetail={result.inheritedAcquisitionDetail}
        />
      )}
      {result.newHousingReductionDetail && (
        <NewHousingReductionDetailCard detail={result.newHousingReductionDetail} aggregatedContext={aggregatedContext} />
      )}
      {/* §97 시리즈 Phase 2 — 정밀 계산 결과 카드 */}
      {/* 🔴 `rental97LthdDetail`은 **§97의3(대체율)과 §97의4(추가율) 둘 다**를 담는다
          (`transfer-tax-lthd.ts` — `effectCategory`가 `long_term_holding_special` / `long_term_holding_additional`).
          라벨을 §97의3으로 하드코딩해 두면 §97의4 결과 카드가 **다른 조문을 근거로 제시**한다
          (2026-09-07 대장 재대조). 축은 `effectCategory` 하나다. */}
      {result.rental97LthdDetail && (
        <Rental97DetailCard
          detail={result.rental97LthdDetail}
          effectLabel={
            result.rental97LthdDetail.effectCategory === "long_term_holding_additional"
              ? `${result.lthdName ?? "장기보유특별공제"} 추가공제율 (§97의4)`
              : `${result.lthdName ?? "장기보유특별공제"} 특례 (§97의3)`
          }
          calculatedTax={calculatedTax}
          aggregatedContext={aggregatedContext}
        />
      )}
      {/* §127⑦ 배너는 이 카드의 조문 id(`rental_97_main`·`rental_97_proviso`·`rental_97_2`·`rental_97_5`)로 판정한다 —
          `calcReductions` 후보 type이 곧 `rental97TaxDetail.id`다. 종전 `"long_term_rental"` 비교는 §97이 승자여도 배너를 붙였다. */}
      {r97Excluded && (
        <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />
      )}
      {result.rental97TaxDetail && (
        <Rental97DetailCard
          detail={result.rental97TaxDetail}
          effectLabel="장기임대주택 세액감면"
          calculatedTax={calculatedTax}
          aggregatedContext={aggregatedContext}
          excludedByOverlap={r97Excluded}
        />
      )}
      {/* §99의4 농어촌·고향주택 주택수 제외 (2026-06-11) */}
      {/* §99의4·§98의9 — 선언 전건(`houseCountExclusionDetails`, 계산기 계획서 Q-6). 이 필드가 없는 옛 결과는
          종전처럼 유형별 첫 선언(`new994Detail`·`unsold989Detail`)만 그린다. */}
      {result.houseCountExclusionDetails?.length ? (
        result.houseCountExclusionDetails.map((d, i) =>
          d.id === "unsold_98_9" ? (
            <Unsold989DetailCard key={i} detail={d} houseRef={countExclusionHouseRef(houses, d.houseId)} />
          ) : (
            <New994DetailCard key={i} detail={d} houseRef={countExclusionHouseRef(houses, d.houseId)} />
          ),
        )
      ) : (
        <>
          {result.new994Detail && (
            <New994DetailCard
              detail={result.new994Detail}
              houseRef={countExclusionHouseRef(houses, detailHouseId(result.new994Detail))}
            />
          )}
          {/* §98의9 수도권 밖 준공후미분양 주택수 제외 (2026-06-11) */}
          {result.unsold989Detail && (
            <Unsold989DetailCard
              detail={result.unsold989Detail}
              houseRef={countExclusionHouseRef(houses, detailHouseId(result.unsold989Detail))}
            />
          )}
        </>
      )}
      {/* P1 차감형 (2026-06-11): §99 신축주택 IMF 1차 · §98의8 준공후미분양 50% */}
      {result.new99Detail && <IncomeDeductionDetailCard kind="new_99" result={result.new99Detail} calculatedTax={calculatedTax} aggregateApplied={appliedOf(result.new99Detail)} surchargeExclusionBasis={surchargeExclusionBasis} ruralSurtaxBasis={ruralSurtaxBasis} aggregatedContext={aggregatedContext} />}
      {result.unsold988Detail && (
        <IncomeDeductionDetailCard kind="unsold_98_8" result={result.unsold988Detail} calculatedTax={calculatedTax} aggregateApplied={appliedOf(result.unsold988Detail)} surchargeExclusionBasis={surchargeExclusionBasis} ruralSurtaxBasis={ruralSurtaxBasis} aggregatedContext={aggregatedContext} />
      )}
      {/* P2 하이브리드 (2026-06-11): §98의7 9억↓ 미분양 · §99의2 신축·미분양·1세대1주택 */}
      {result.unsold987Detail && hybridCard("unsold_98_7", result.unsold987Detail)}
      {result.unsold992Detail && hybridCard("unsold_99_2", result.unsold992Detail)}
      {/* P3 하이브리드 (2026-06-12) */}
      {result.unsold983Detail && hybridCard("unsold_98_3", result.unsold983Detail)}
      {result.unsold985Detail && hybridCard("unsold_98_5", result.unsold985Detail)}
      {result.unsold986Detail && hybridCard("unsold_98_6", result.unsold986Detail)}
      {/* P4 (2026-06-12) */}
      {result.unsold982Detail && hybridCard("unsold_98_2", result.unsold982Detail)}
      {result.unsold984Detail && hybridCard("unsold_98_4", result.unsold984Detail)}
      {/* P5 (2026-06-12) */}
      {result.unsold98Detail && hybridCard("unsold_98", result.unsold98Detail)}
      {/* §99의3 신축주택 과세특례 — 양도소득금액 차감 방식 5년 안분 산식 */}
      {result.new993Detail && <New993DetailCard detail={result.new993Detail} aggregateApplied={appliedOf(result.new993Detail)} />}
      {/* 비자발적 양도 감면 §77·§77의2·§77의3 — 감면세액 산출근거(변수값).
          적용 불가여도 렌더한다 — 카드가 사유를 표시한다(§77의2·§77의3과 동일).
          detail은 §77 감면을 입력했을 때만 생성되므로(transfer-tax-reductions-calc.ts:171)
          미입력 시 카드가 뜨지 않는다. */}
      {result.publicExpropriationDetail && (
        <>
          {peExcluded && (
            <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />
          )}
          <PublicExpropriationDetailCard
            detail={result.publicExpropriationDetail}
            calculatedTax={calculatedTax}
            taxBase={taxBase}
            aggregatedContext={aggregatedContext}
            excludedByOverlap={peExcluded}
            appliedReductionAmount={appliedReductionAmount}
          />
        </>
      )}
      {result.replacementLandDetail && (
        <>
          {rlExcluded && (
            <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />
          )}
          <ReplacementLand77_2DetailCard
            detail={result.replacementLandDetail}
            calculatedTax={calculatedTax}
            taxBase={taxBase}
            aggregatedContext={aggregatedContext}
            excludedByOverlap={rlExcluded}
            appliedReductionAmount={appliedReductionAmount}
          />
        </>
      )}
      {result.gbDesignatedLandDetail && (
        <>
          {gbExcluded && (
            <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />
          )}
          <GbDesignatedLand77_3DetailCard
            detail={result.gbDesignatedLandDetail}
            calculatedTax={calculatedTax}
            taxBase={taxBase}
            aggregatedContext={aggregatedContext}
            excludedByOverlap={gbExcluded}
            appliedReductionAmount={appliedReductionAmount}
          />
        </>
      )}
      {result.publicRentalLandDetail && (
        <>
          {prlExcluded && <ReductionOverlapExclusionBanner appliedType={appliedReductionType!} />}
          <PublicRentalLand97_10DetailCard
            detail={result.publicRentalLandDetail}
            calculatedTax={calculatedTax}
            taxBase={taxBase}
            aggregatedContext={aggregatedContext}
            excludedByOverlap={prlExcluded}
            appliedReductionAmount={appliedReductionAmount}
          />
        </>
      )}
      {/* P5 모드 2 — 보유 감면주택 주택수 제외 (2026-06-12 리뷰 H-2) */}
      {result.specialHouseExclusionDetail &&
        result.specialHouseExclusionDetail.entries.length > 0 && (
          <SpecialHouseExclusionDetailCard detail={result.specialHouseExclusionDetail} houses={houses} />
        )}
    </>
  );
}
