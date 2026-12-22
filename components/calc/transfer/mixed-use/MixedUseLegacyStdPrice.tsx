"use client";

import { useMemo } from "react";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { computeDerivedAreas } from "@/lib/tax-engine/mixed-use-derived-areas";
import { isMixedUsePerPartAcq } from "@/lib/calc/mixed-use-part-acq-split";
import { isMixedBurdenedGift } from "@/lib/calc/burdened-gift-mixed-use-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { isMixedUseCaseA } from "@/lib/calc/mixed-use-case";
import { MixedUsePreHousingDisclosureSection } from "./MixedUsePreHousingDisclosureSection";
import { mixedPhdBlockedByCommercialToHouse } from "@/lib/calc/mixed-use-case";
import { MIXED_C2H_PHD_REASON } from "@/lib/calc/mixed-use-case";
import { MixedUseAcqHousingLandPriceField } from "./MixedUseAcqHousingLandPriceField";
import { MixedUseHousingBuildingStdField } from "./MixedUseHousingBuildingStdField";
import { isMixedAcqDatesSeparate } from "@/lib/calc/mixed-use-acq-date-split";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { isMixedBgDeemedPath } from "@/lib/calc/burdened-gift-mixed-use-scope";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  useEstimatedAcquisition?: boolean;
  transferSectionNum?: number;
  acqSectionNum?: number;
  /** 소재지 지번 주소 — Vworld 공시지가 조회용 */
  jibun?: string;
}

/**
 * 겸용주택 기준시가 입력 — 시점-우선 레이아웃(현행/legacy).
 * 보유 중 일부 용도변경(`hasPartialUsageChange === true`) 경로 전용
 * (Case A 4부분 안분·Case B·방향 분기). 오케스트레이터가 이 경로로 라우팅.
 * 용도변경 없는 경우는 `MixedUseAssetMajorStdPrice`(자산-우선)가 담당.
 */
export function MixedUseLegacyStdPrice({
  asset,
  onChange,
  transferDate,
  useEstimatedAcquisition,
  transferSectionNum,
  acqSectionNum,
  jibun,
}: Props) {
  const residential = parseDecimal(asset.residentialFloorArea);
  const commercial = parseDecimal(asset.nonResidentialFloorArea);
  const totalLand = parseDecimal(asset.mixedUseTotalLandArea);

  // 면적 안분 — leaf 헬퍼 단일 소스(dual-truth 제거). 자체 재구현은 override를 반영하지 못했다.
  // 면적 입력·수정은 섹션 ①(MixedUseAreaInputs) 단일 소스 — 여기서는 **조회만** 한다.
  // ⚠️ override 3필드를 **전부** 전달해야 한다. 하나라도 빠뜨리면 이 화면의 상가부수토지
  //    기준시가 자동계산·모달 prefill이 엔진값과 갈라진다(용도변경 ON 경로 — 섹션 ①은
  //    `MixedUseSection.tsx:115`에서 용도변경 여부와 무관하게 렌더되므로 여기서도 수정된다).
  // 부수토지 override는 PHD 무관 (2026-07-15 배타 해제 — API·UI·validate·사이드바 동일).
  const landOverrideStr = asset.mixedResidentialLandAreaOverride ?? "";
  const commLandOverrideStr = asset.mixedCommercialLandAreaOverride ?? "";
  const fpOverrideStr = asset.mixedResidentialFootprintOverride ?? "";
  const derived = computeDerivedAreas({
    residentialFloorArea: residential,
    nonResidentialFloorArea: commercial,
    buildingFootprintArea: parseDecimal(asset.buildingFootprintArea),
    totalLandArea: totalLand,
    ...(landOverrideStr.trim() !== ""
      ? { residentialLandAreaOverride: parseDecimal(landOverrideStr) }
      : {}),
    ...(commLandOverrideStr.trim() !== ""
      ? { commercialLandAreaOverride: parseDecimal(commLandOverrideStr) }
      : {}),
    ...(fpOverrideStr.trim() !== ""
      ? { residentialFootprintOverride: parseDecimal(fpOverrideStr) }
      : {}),
  });
  const commercialLandArea = derived.commercialLandArea;

  // 양도시 상가부분 자동 계산 (mixedTransfer 우선, PHD 토지가액 fallback — API 변환과 동일 우선순위)
  const transferLandPerSqm =
    parseAmount(asset.mixedTransferLandPricePerSqm) || parseAmount(asset.phdLandPricePerSqmAtTransfer);
  const transferCommercialLandStd = multiplyByArea(transferLandPerSqm, commercialLandArea);
  const transferCommercialBuilding = parseAmount(asset.mixedTransferCommercialBuildingPrice) ?? 0;
  const transferCommercialTotal = transferCommercialLandStd + transferCommercialBuilding;

  // 취득시 상가부분 자동 계산
  const acqLandPerSqm =
    parseAmount(asset.mixedAcqLandPricePerSqm) ||
    parseAmount(asset.phdLandPricePerSqmAtAcq);
  const acqCommercialLandStd = multiplyByArea(acqLandPerSqm, commercialLandArea);
  const acqCommercialBuilding = parseAmount(asset.mixedAcqCommercialBuildingPrice) ?? 0;
  const acqCommercialTotal = acqCommercialLandStd + acqCommercialBuilding;

  const fmtKrw = (v: number) => v > 0 ? `${v.toLocaleString("ko-KR")}` : "—";
  const fmtSqm = (v: number) => `${v.toFixed(2)}㎡`;

  // 취득 기준일 — 취득시 개별공시지가(건물 위치지수 산정용): 건물 취득일 기준
  // (§164⑦ 주택 환산·신축연도 이후). 토지 취득일 아님(2026-04 회귀 정정).
  const acqReferenceDate = asset.acquisitionDate;
  // 상가부수토지 개별공시지가 취득시 추천 연도 전용 기준일 — 토지값이므로 토지 취득일 기준(§166⑥).
  const acqLandReferenceDate = asset.landAcquisitionDate || asset.acquisitionDate;
  // 모달 취득 위치지수 공시지가 prefill 가능 여부 — **토지일 = 건물일일 때만**.
  // 화면 부수토지 공시지가는 토지 취득일 기준(§166⑥), 모달 취득 위치지수 칸은 건물 취득일 기준이라
  // 두 날짜가 다르면 다른 연도 값 → 주입 시 위치지수 오산(세액 영향). 상세: MixedUseAssetMajorStdPrice 동일 주석.
  const canPrefillAcqLandPrice = acqLandReferenceDate === asset.acquisitionDate;

  // 건물 기준시가 계산기 모달 소재지 prefill — GeneralBuildingBlock 패턴 복제
  const stdPriceAddress = stdPriceAddressOf(asset);
  // snapshotKey는 대상 폼 필드 기준(§4.4) — 같은 필드가 Case A/B에서 다른 컴포넌트로 렌더돼도 스냅샷 공유
  const bspPrefix = `bsp-${asset.assetId}-phd`;

  /**
   * Case A 4부분 안분 — 정본 헬퍼 `isMixedUseCaseA`를 쓴다.
   *
   * 🔴 종전에는 **같은 판정을 여기서 복제**했고 그 복제본에만 PHD 조건이 없었다. PHD를 켜서
   *    최초고시일을 채운 뒤 다시 끄면 `isCaseA`가 참으로 남아 아래 두 `{!isCaseA && …}`가
   *    상가 기준시가 칸을 지우는데 PHD 패널(대체 입력처)도 접혀 있어, 화면 어디에도 칸이
   *    없는 채로 ⑧이 그 값을 요구했다(막다른 길). 근거는 헬퍼 헤더 참조.
   */
  const isCaseA = useMemo(() => isMixedUseCaseA(asset), [asset]);

  // (Case A 양도 4부분 파생은 자산-우선 위젯으로 이관 — legacy에서 제거)

  return (
    <div className="space-y-3">
      {/* ── 취득시 기준시가 ─────────────────────────── */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-2 dark:bg-amber-950/40">
        <div className="flex items-center gap-2">
          {acqSectionNum !== undefined && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
              {acqSectionNum}
            </span>
          )}
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            {isCaseA ? "주택·상가 기준시가 (취득·최초공시·양도 3시점)" : "취득시 기준시가"}
          </p>
        </div>

        {/* PHD 토글 — 항상 표시. 체크 시 환산취득가 모드 자동 전환 */}
        <ToggleCard
          tone="amber"
          size="sm"
          data-field="usePreHousingDisclosure"
          // 겸용 × 부담부증여는 PHD와 함께 계산하지 않는다(엔진 MB-2) — 켜는 쪽만 막고 이미 켜져 있으면 끌 수 있다.
          // 상가 → 주택 용도변경도 켜는 쪽만 막는다(§164⑦은 취득 당시 주택에만 — `mixedPhdBlockedByCommercialToHouse`).
          disabled={
            ((isMixedBurdenedGift(asset) && !isMixedBgDeemedPath(asset)) || mixedPhdBlockedByCommercialToHouse(asset)) &&
            !asset.usePreHousingDisclosure
          }
          disabledReason={
            mixedPhdBlockedByCommercialToHouse(asset)
              ? MIXED_C2H_PHD_REASON
              : "겸용주택 부담부증여는 개별주택가격 미공시 환산(§164⑦)과 함께 계산할 수 없습니다"
          }
          title="취득 당시 개별주택가격 미공시 (§164⑦ 3-시점 환산)"
          description={
            useEstimatedAcquisition
              ? "개별주택가격 최초 공시 이전 취득 시 활성화"
              : "활성화 시 환산취득가 모드로 자동 전환"
          }
          checked={!!asset.usePreHousingDisclosure}
          onCheckedChange={(checked) => {
            onChange({
              usePreHousingDisclosure: checked,
              // PHD는 환산취득가 모드에서만 의미 있으므로 체크 시 자동 전환.
              // B1 — 별개 취득 파트 모델은 레거시 플래그를 쓰지 않는다(토글 OFF 복귀 후 상단 라디오가 조용히 바뀌는 것을 막는다).
              // (이 레이아웃은 보유 중 용도변경 = 파트 모델과 결합 제외(X-1)라 안내·⑧ 차단 외에는 도달하지 않는다.)
              ...(checked && !isMixedUsePerPartAcq(asset) ? { useEstimatedAcquisition: true } : {}),
            });
          }}
        >
          <MixedUsePreHousingDisclosureSection
            asset={asset}
            transferDate={transferDate ?? ""}
            onChange={onChange}
          />
        </ToggleCard>

        {/* Case A 시 모든 입력은 PHD ① 취득시 4부분 블록으로 통합 — 중복 표시 제거 */}
        {!isCaseA && (
          <>
            {/* direction === "house_to_commercial" 시 개별주택공시가격은 PHD에서 처리 또는 직접 입력 (둘 다 가능).
                direction === "commercial_to_house" 시 취득시 주택이 없었으므로 hidden. */}
            {asset.partialChangeDirection !== "commercial_to_house" &&
              !asset.usePreHousingDisclosure && (
                <StandardPriceInput
                  propertyKind="house_individual"
                  totalPrice={asset.mixedAcqHousingPrice}
                  data-field="mixedAcqHousingPrice"
                  onTotalPriceChange={(v) => onChange({ mixedAcqHousingPrice: v })}
                  jibun={jibun}
                  referenceDate={acqReferenceDate}
                  label="개별주택공시가격"
                  hint="미공시 시 비워두세요 — 위 §164⑦ 토글 사용"
                />
              )}

            {/* B0 — 토지·건물 취득일이 다를 때만(술어는 컴포넌트 내부). 취득시 면적은 엔진이 정하므로 면적 미전달 */}
            <MixedUseAcqHousingLandPriceField asset={asset} onChange={onChange} jibun={jibun} />

            {/* S3-2 — 취득시 주택건물 기준시가(나목). 용도변경 상가→주택은 술어가 거짓이라 칸이 없다(취득시 주택이 없다).
                주택→상가는 취득시 전체가 주택이었으므로 모달 연면적 prefill이 주택+상가 합이다. 이미 amber 박스 안 */}
            <MixedUseHousingBuildingStdField
              asset={asset}
              onChange={onChange}
              timePoint="acq"
              transferDate={transferDate}
              embedded
            />

            {/* 취득시 상가건물 기준시가 — 직접 입력 */}
            <FieldCard
              label="취득시 상가건물 기준시가"
              hint={
                asset.partialChangeDirection === "house_to_commercial"
                  ? "취득 당시 동일 건물의 국세청 고시 기준시가 — 직접 조회·입력 (필수)"
                  : "토지 제외 (필수)"
              }
            >
              <CurrencyInput
                label=""
                value={asset.mixedAcqCommercialBuildingPrice}
                data-field="mixedAcqCommercialBuildingPrice"
                onChange={(v) => onChange({ mixedAcqCommercialBuildingPrice: v })}
                placeholder="취득시 상가건물 기준시가 (필수)"
              />
            </FieldCard>
            <div className="flex justify-end">
              <BuildingStdPriceModalButton
                lockedTaxType="transfer"
                initialAddress={stdPriceAddress}
                snapshotKey={`${bspPrefix}-acq-commercial`}
                // onApply가 취득 칸에 고정돼 있으므로 「양도시 적용」을 숨긴다 — 미지정이면 반대 시점 값이
                // 이 칸에 들어갔다(F-25, 2026-11-30 리뷰). 형제 MixedUseHousingBuildingStdField와 같은 계약.
                applyTimePoint="acquisition"
                prefill={{
                  floorArea: asset.nonResidentialFloorArea,
                  landAreaM2: commercialLandArea > 0 ? String(commercialLandArea) : undefined,
                  acquisitionDate: asset.acquisitionDate,
                  transferDate,
                  // 양쪽 공시지가를 모두 넘긴다 — 단일시점 모드라도 §164⑧ 환산 대상이면 폼이 2시점 입력을
                  // 되살린다(BuildingStdPriceForm `singleActive`). 취득 트랙 판정은 모달 단일 게이트(§164⑤).
                  acqLandPricePerSqm: canPrefillAcqLandPrice
                    ? asset.mixedAcqLandPricePerSqm || asset.phdLandPricePerSqmAtAcq
                    : undefined,
                  acqLandPricePerSqm2001: asset.phdLandPricePerSqmAtAcq2001,
                  transferLandPricePerSqm:
                    asset.mixedTransferLandPricePerSqm || asset.phdLandPricePerSqmAtTransfer,
                }}
                onApply={(v) => onChange({ mixedAcqCommercialBuildingPrice: String(v) })}
              />
            </div>

            {isMixedAcqDatesSeparate(asset) && (
              <p className="text-caption text-slate-600 dark:text-slate-400">토지 취득일 기준</p>
            )}
            <LandPriceLookupField
              pricePerSqm={asset.mixedAcqLandPricePerSqm || asset.phdLandPricePerSqmAtAcq}
              data-field="mixedAcqLandPricePerSqm"
              onPricePerSqmChange={(v) => onChange({ mixedAcqLandPricePerSqm: v })}
              area={commercialLandArea > 0 ? commercialLandArea : undefined}
              referenceDate={acqLandReferenceDate}
              jibun={jibun}
              label="개별공시지가 (원/㎡)"
              hint={
                asset.partialChangeDirection === "house_to_commercial"
                  ? "취득 당시 동일 토지의 개별공시지가 — 직접 조회·입력 (필수)"
                  : "상가부수토지 기준시가 자동 계산용 (필수)"
              }
              placeholder="취득시 개별공시지가 /㎡"
            />

            {asset.hasPartialUsageChange && asset.partialChangeDirection === "house_to_commercial" && (
              <div className="rounded-lg bg-amber-100/60 border border-amber-200 px-3 py-2 text-xs text-amber-900 space-y-1 dark:text-amber-200 dark:bg-amber-900/40">
                <p>
                  ℹ 취득시점에는 전체가 주택이었으므로 상가 부분 기준시가가 직접 존재하지 않습니다.
                  취득 당시 동일 건물의 국세청 고시 기준시가와 개별공시지가를 <strong>직접 조회하여 입력</strong>해야 합니다.
                </p>
                <p>
                  두 값 중 하나라도 미입력이면 계산을 진행할 수 없습니다 (시행령 §166⑥ + 집행기준 99-164-10).
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <LawArticleModal legalBasis="소득세법 시행령 §166⑥" label="§166⑥ 안분" />
                </div>
              </div>
            )}
            {asset.hasPartialUsageChange && asset.partialChangeDirection === "commercial_to_house" && (
              <div className="rounded-lg bg-amber-100/60 border border-amber-200 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 dark:bg-amber-900/40">
                ℹ 취득시점에 주택이 존재하지 않음 — 개별주택공시가격 입력 불필요. 취득시 상가건물 기준시가 + 개별공시지가를 입력하면 양도시 면적비율로 안분되어 취득시 주택부분 기준시가를 산정하고, 그 토지분·건물분은 양도시 토지 기준시가 : 주택건물 기준시가 비율로 나눕니다(양도시 주택건물 기준시가 입력 필요).
              </div>
            )}

            {/* 면적 행은 시점 무관 공통값 → 첫 박스(취득)가 담는다.
                게이트는 면적 OR 자기 값 — 면적 게이트만 두면 상가부수토지 0일 때
                상가건물 기준시가가 있어도 취득 합계가 사라진다(AssetMajor와 동일 방어). */}
            {(commercialLandArea > 0 || acqCommercialLandStd > 0 || acqCommercialBuilding > 0) && (
              <div className="rounded-lg bg-amber-100/60 border border-amber-200 px-3 py-2 text-sm space-y-1 dark:bg-amber-900/40">
                {commercialLandArea > 0 && (
                  <div className="flex justify-between text-xs text-amber-700 dark:text-amber-300">
                    <span>상가부수토지 면적</span>
                    <span>{fmtSqm(commercialLandArea)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-amber-700 dark:text-amber-300">
                  <span>취득시 상가부수토지 기준시가 (자동)</span>
                  <span>{fmtKrw(acqCommercialLandStd)}</span>
                </div>
                {acqCommercialBuilding > 0 && (
                  <div className="flex justify-between text-sm font-semibold text-amber-900 dark:text-amber-200">
                    <span>취득시 상가부분 기준시가 합계 (자동)</span>
                    <span>{fmtKrw(acqCommercialTotal)}</span>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ── 양도시 기준시가 ───────────────────────────
          Case A에서 개별주택공시가격을 숨기면 헤더만 남는 빈 박스가 되므로 sub-block 전체를
          가드한다. non-Case-A는 상가 필드가 남아 정상.
          (`isCaseA`가 PHD ON을 이미 포함하므로 종전의 `&& PHD` 병기는 중복이라 지웠다.) */}
      {!isCaseA && (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 dark:bg-emerald-950/40">
        <div className="flex items-center gap-2">
          {transferSectionNum !== undefined && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-200 text-micro font-bold text-emerald-800 select-none">
              {transferSectionNum}
            </span>
          )}
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {isCaseA ? "양도시 개별주택공시가격" : "양도시 기준시가"}
          </p>
        </div>

        {/* PHD ON 시 하단 PHD 패널의 양도시 입력이 단일 소스이므로 숨김 */}
        {!asset.usePreHousingDisclosure && (
          <StandardPriceInput
            propertyKind="house_individual"
            totalPrice={asset.mixedTransferHousingPrice}
            data-field="mixedTransferHousingPrice"
            onTotalPriceChange={(v) => onChange({ mixedTransferHousingPrice: v })}
            jibun={jibun}
            referenceDate={transferDate}
            label="개별주택공시가격"
            hint="주택건물+주택부수토지 일괄"
          />
        )}

        {/* S3-2 — 양도시 주택건물 기준시가(나목). 상가→주택도 양도시 나목은 쓴다(취득시 주택 합계를 양도시 비율로 나눈다) */}
        <MixedUseHousingBuildingStdField
          asset={asset}
          onChange={onChange}
          timePoint="transfer"
          transferDate={transferDate}
          landArea={derived.residentialLandArea}
          embedded
        />

        {/* Case A(용도변경 4부분)는 자산-우선 위젯(취득시 섹션 PHD, layout=asset-major)이 양도까지 흡수 — 별도 양도 4부분 미렌더. */}
        {!isCaseA && (
          /* 일반(비-Case A) 레이아웃 — 기존 유지 */
          <>
            <FieldCard
              label="상가건물 기준시가"
              hint="토지 제외 (개별주택가격확인서에 미포함)"
            >
              <CurrencyInput
                label=""
                value={asset.mixedTransferCommercialBuildingPrice}
                onChange={(v) => onChange({ mixedTransferCommercialBuildingPrice: v })}
                placeholder="양도시 상가건물 기준시가"
              />
            </FieldCard>
            <div className="flex justify-end">
              <BuildingStdPriceModalButton
                lockedTaxType="transfer"
                initialAddress={stdPriceAddress}
                snapshotKey={`${bspPrefix}-transfer-commercial`}
                // onApply가 양도 칸에 고정 — 「취득시 적용」을 숨긴다(F-25).
                applyTimePoint="transfer"
                prefill={{
                  floorArea: asset.nonResidentialFloorArea,
                  landAreaM2: commercialLandArea > 0 ? String(commercialLandArea) : undefined,
                  acquisitionDate: asset.acquisitionDate,
                  transferDate,
                  // 취득 모달과 동일 — §164⑧ 환산 대상이면 폼이 2시점을 함께 계산하므로 양쪽 공시지가 전달.
                  acqLandPricePerSqm: canPrefillAcqLandPrice
                    ? asset.mixedAcqLandPricePerSqm || asset.phdLandPricePerSqmAtAcq
                    : undefined,
                  acqLandPricePerSqm2001: asset.phdLandPricePerSqmAtAcq2001,
                  transferLandPricePerSqm:
                    asset.mixedTransferLandPricePerSqm || asset.phdLandPricePerSqmAtTransfer,
                }}
                onApply={(v) => onChange({ mixedTransferCommercialBuildingPrice: String(v) })}
              />
            </div>
            <LandPriceLookupField
              pricePerSqm={asset.mixedTransferLandPricePerSqm || asset.phdLandPricePerSqmAtTransfer}
              data-field="mixedTransferLandPricePerSqm"
              onPricePerSqmChange={(v) => onChange({ mixedTransferLandPricePerSqm: v })}
              area={commercialLandArea > 0 ? commercialLandArea : undefined}
              referenceDate={transferDate}
              jibun={jibun}
              label="개별공시지가 (원/㎡)"
              hint="상가부수토지 산정용 (필수)"
              placeholder="양도시 개별공시지가 /㎡"
            />
            {(transferCommercialLandStd > 0 || transferCommercialBuilding > 0) && (
              <div className="rounded-lg bg-emerald-100/60 border border-emerald-200 px-3 py-2 text-sm space-y-1 dark:bg-emerald-900/40">
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-300">
                  <span>상가부수토지 기준시가 (자동)</span>
                  <span>{fmtKrw(transferCommercialLandStd)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  <span>상가부분 기준시가 합계 (자동)</span>
                  <span>{fmtKrw(transferCommercialTotal)}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      )}
    </div>
  );
}
