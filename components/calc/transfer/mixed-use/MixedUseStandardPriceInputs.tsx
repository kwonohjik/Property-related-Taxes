"use client";

import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { MixedUseLegacyStdPrice } from "./MixedUseLegacyStdPrice";
import { MixedUseAssetMajorStdPrice } from "./MixedUseAssetMajorStdPrice";
import { MixedUseInheritanceIncidentalCostFields } from "./MixedUseInheritanceIncidentalCostFields";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  useEstimatedAcquisition?: boolean;
  transferSectionNum?: number;
  acqSectionNum?: number;
  /** 소재지 지번 주소 — Vworld 공시지가 조회용 */
  jibun?: string;
  /** 축 B 둘째 이후 지분 카드 — 양도시 칸은 물건 단위라 자산 1에서 입력한다(`mixed-use-share-object-fields.ts`). 취득 쪽 칸만 연다. */
  shareCard?: boolean;
  /** 지분 분할 취득(축 B — 첫 카드 포함). 부담부증여 시가 모드 담보 승을 물건 전체로 판정한다(`isMixedBgMarketCollateralWin`). */
  fractionalSplit?: boolean;
}

/**
 * 겸용주택 기준시가 입력 — 레이아웃 오케스트레이터.
 *
 * - 용도변경 없음(`hasPartialUsageChange === false`) → 자산-우선(주택/상가) 레이아웃.
 *   상가건물은 한 번 계산으로 취득·양도 동시 입력(onApplyBoth), 오적용 footgun 제거.
 * - 보유 중 일부 용도변경(`hasPartialUsageChange === true`) → 현행 시점-우선(legacy) 레이아웃 유지
 *   (Case A 4부분 안분·Case B·방향 분기).
 *
 * 두 경로 모두 동일 폼 필드에 read/write → 엔진 페이로드 불변(API 변환 무관).
 *
 * 섹션 번호: 시점-우선 ②취득/③양도, 자산-우선 ②주택/③상가 (parent 전달값 재사용).
 * ⚠️ parent(`MixedUseSection`)는 `transferSectionNum={2}`/`acqSectionNum={3}`을 하드코딩해
 *    **양쪽 분기에 같은 쌍**을 넘긴다(자산-우선은 이를 ②주택/③상가로 재사용).
 *    legacy가 취득→양도 시계열이 되면서 번호도 ②취득/③양도가 되어야 하는데,
 *    parent의 숫자를 바꾸면 자산-우선이 ③주택/②상가로 깨진다
 *    → **legacy 분기에서만 스왑**한다.
 */
export function MixedUseStandardPriceInputs({
  asset,
  onChange,
  transferDate,
  useEstimatedAcquisition,
  transferSectionNum,
  acqSectionNum,
  jibun,
  shareCard = false,
  fractionalSplit = false,
}: Props) {
  if (asset.hasPartialUsageChange) {
    return (
      <MixedUseLegacyStdPrice
        asset={asset}
        onChange={onChange}
        transferDate={transferDate}
        useEstimatedAcquisition={useEstimatedAcquisition}
        // 시계열(취득→양도) 순서에 맞춰 번호 스왑 — 취득이 ②, 양도가 ③.
        // parent 값을 바꾸지 않는 이유는 위 주석 참조(자산-우선 분기 파손).
        transferSectionNum={acqSectionNum}
        acqSectionNum={transferSectionNum}
        jibun={jibun}
      />
    );
  }

  return (
    <>
      <MixedUseAssetMajorStdPrice
        asset={asset}
        onChange={onChange}
        transferDate={transferDate}
        useEstimatedAcquisition={useEstimatedAcquisition}
        housingSectionNum={transferSectionNum}
        commercialSectionNum={acqSectionNum}
        jibun={jibun}
        shareCard={shareCard}
        fractionalSplit={fractionalSplit}
      />
      {/* 주택분·상가분 상속·증여 부대비용(3차 C-2) — 평가액 칸 아래. 보유 중 용도변경(위 분기)은 상속·증여 계산 자체를 지원하지 않는다. */}
      <MixedUseInheritanceIncidentalCostFields asset={asset} onChange={onChange} />
    </>
  );
}
