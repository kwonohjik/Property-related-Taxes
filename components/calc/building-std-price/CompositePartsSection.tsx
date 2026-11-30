"use client";

/**
 * 복합구조 입력(상증·양도 공용) — 층·구역별 구조·용도·면적이 다른 건물.
 * 각 부분 독립 계산 후 합산. 공용 부속시설(주차장·기계실 등)은 종류별 면적 입력 후 주용도 면적비율로 안분.
 * 상증: 조정률(건물특성 자동 또는 % / 번호) 적용. 양도: 조정률 미적용 + 취득시 용도(연도별 체계 상이) 입력.
 *
 * 조정률 2계층(상증): 건물 전체 특성(I 지붕·II·III, 전 부분 공유) + 부분별 특성(IV~VII).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { BuildingStructureSelect } from "./BuildingStructureSelect";
import { BuildingUsageSelect } from "./BuildingUsageSelect";
import { AdjustmentRateModal } from "./AdjustmentRateModal";
import {
  emptyCompositePart,
  type CompositePartForm,
  type AncillaryAreaForm,
  type AncillaryFloorForm,
} from "@/lib/calc/building-std-price-form";
import { resolveStructureIndex } from "@/lib/tax-engine/data/building-standard-price";
import type {
  AncillaryFacilityKind,
  SpecialAdjustmentFeatures,
} from "@/lib/tax-engine/types/building-standard-price.types";

const ANCILLARY_FIELDS: { kind: AncillaryFacilityKind; label: string }[] = [
  { kind: "parking", label: "주차장" },
  { kind: "machine", label: "기계실" },
  { kind: "boiler", label: "보일러실" },
  { kind: "shelter", label: "대피소" },
  { kind: "rooftop", label: "옥탑" },
  { kind: "other", label: "기타" },
];

const parseArea = (s: string): number => parseFloat(s.replace(/,/g, "")) || 0;

interface Props {
  /** 양도시(또는 평가) 구조·용도지수표 기준 연도 */
  year: number | undefined;
  /** 양도 복합 — 취득시 용도지수표 기준 연도(≤2000=2001) */
  acqYear?: number;
  /** 양도 복합 여부(취득시 용도 입력·조정률 숨김) */
  forTransfer?: boolean;
  parts: CompositePartForm[];
  onPartsChange: (parts: CompositePartForm[]) => void;
  ancillaryAreas: AncillaryAreaForm;
  onAncillaryChange: (areas: AncillaryAreaForm) => void;
  /** 부속시설 종류별 위치 층 라벨(계산서 Ⅳ "층별") */
  ancillaryFloors: AncillaryFloorForm;
  onAncillaryFloorsChange: (floors: AncillaryFloorForm) => void;
  // 상증 조정률 — 건물 전체 특성(I 지붕·II·III). forTransfer 시 미사용.
  buildingFeatures?: SpecialAdjustmentFeatures | null;
  onBuildingFeaturesChange?: (features: SpecialAdjustmentFeatures) => void;
  isResidentialUse?: boolean;
  isApartmentUse?: boolean;
  onResidentialChange?: (v: boolean) => void;
  onApartmentChange?: (v: boolean) => void;
}

export function CompositePartsSection({
  year,
  acqYear,
  forTransfer = false,
  parts,
  onPartsChange,
  ancillaryAreas,
  onAncillaryChange,
  ancillaryFloors,
  onAncillaryFloorsChange,
  buildingFeatures,
  onBuildingFeaturesChange,
  isResidentialUse = false,
  isApartmentUse = false,
  onResidentialChange,
  onApartmentChange,
}: Props) {
  const hasShared = ANCILLARY_FIELDS.some((a) => parseArea(ancillaryAreas[a.kind]) > 0);
  const [buildingModalOpen, setBuildingModalOpen] = useState(false);
  const [openPartIdx, setOpenPartIdx] = useState<number | null>(null);

  const update = (i: number, patch: Partial<CompositePartForm>) =>
    onPartsChange(parts.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  const add = () => onPartsChange([...parts, emptyCompositePart()]);
  const remove = (i: number) => onPartsChange(parts.filter((_, idx) => idx !== i));
  const setAnc = (kind: AncillaryFacilityKind, v: string) => onAncillaryChange({ ...ancillaryAreas, [kind]: v });
  const setAncFloor = (kind: AncillaryFacilityKind, v: string) =>
    onAncillaryFloorsChange({ ...ancillaryFloors, [kind]: v });

  // II 연면적용 건물 전체 연면적 = 부분 면적 합 + 부속 면적 합(엔진 buildingTotalArea와 동일)
  const buildingTotalArea =
    parts.reduce((s, p) => s + parseArea(p.floorArea), 0) +
    ANCILLARY_FIELDS.reduce((s, a) => s + parseArea(ancillaryAreas[a.kind]), 0);

  const buildingFeatureCount = buildingFeatures ? Object.keys(buildingFeatures).length : 0;
  const editingPart = openPartIdx !== null ? parts[openPartIdx] : null;
  const partStructureIndex =
    editingPart && year ? (resolveStructureIndex(year, editingPart.structureKey) ?? 0) : 0;

  return (
    <div className="space-y-2.5">
      {/* 건물 전체 특성(상증) — I 지붕·II·III, 전 부분 공유 */}
      {!forTransfer && onBuildingFeaturesChange && (
        <div className="rounded-md border border-violet-200 bg-violet-50/40 p-2.5 space-y-2 dark:bg-violet-950/40">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-violet-800 dark:text-violet-200">건물 전체 특성 (전 부분 공통)</p>
            <Button
              variant="modalLauncher"
              size="sm"
              onClick={() => setBuildingModalOpen(true)}
              className="shrink-0"
            >
              {buildingFeatureCount > 0 ? "다시 계산" : "건물 특성으로 계산"}
            </Button>
          </div>
          <p className="text-caption text-violet-700 dark:text-violet-300/80">
            최고층수·연면적·지능형·주택유형·지붕 등 건물 단위 특성. 연면적은 부분 면적 합계 + 부속으로 자동 적용됩니다.
          </p>
          {buildingFeatureCount > 0 && (
            <span className="inline-block rounded-full bg-violet-100 dark:bg-violet-950/30 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300">
              건물 특성 {buildingFeatureCount}개 적용
            </span>
          )}
        </div>
      )}

      {parts.map((p, i) => (
        <div key={i} className="rounded-md border border-violet-200 bg-white/60 dark:bg-white/5 p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">부분 {i + 1}</span>
            {parts.length > 1 && (
              <button
                type="button"
                onClick={() => remove(i)}
                className="text-caption text-rose-700 underline underline-offset-2 hover:no-underline dark:text-rose-400"
              >
                삭제
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <FieldCard label="부분 명칭" hint="예: 지상1, 지하1 점포(선택)" className="grid sm:grid-cols-[76px_1fr]">
              <input
                type="text"
                value={p.label}
                onChange={(e) => update(i, { label: e.target.value })}
                placeholder="부분 명칭 (선택)"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </FieldCard>
            <FieldCard label="면적" hint="해당 부분 연면적" className="grid sm:grid-cols-[76px_1fr]">
              <DecimalInput value={p.floorArea} onChange={(v) => update(i, { floorArea: v })} unit="㎡" placeholder="부분 면적" />
            </FieldCard>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <FieldCard label="구조" className="grid sm:grid-cols-[76px_1fr]">
              <BuildingStructureSelect year={year} value={p.structureKey} onChange={(v) => update(i, { structureKey: v })} />
            </FieldCard>
            <FieldCard label={forTransfer ? "양도시 용도" : "용도"} className="grid sm:grid-cols-[76px_1fr]">
              <BuildingUsageSelect year={year} value={p.usageNo} onChange={(v) => update(i, { usageNo: v })} />
            </FieldCard>
          </div>
          {forTransfer && (
            <FieldCard label="취득시 용도" hint="연도별 용도체계 상이 — 취득시점 기준 선택">
              <BuildingUsageSelect year={acqYear} value={p.acqUsageNo} onChange={(v) => update(i, { acqUsageNo: v })} />
            </FieldCard>
          )}
          {!forTransfer && (
            <>
              <FieldCard label="부분 조정률">
                <RadioCardGroup
                  name={`partAdjMode-${i}`}
                  tone="violet"
                  layout="inline"
                  value={p.adjustmentMode ?? "manual"}
                  onChange={(v) => update(i, { adjustmentMode: v as CompositePartForm["adjustmentMode"] })}
                  options={[
                    { value: "features", label: "특성으로 계산" },
                    { value: "manual", label: "직접 입력(%·번호)" },
                  ]}
                />
              </FieldCard>
              {p.adjustmentMode === "features" ? (
                (p.specialFeatures && Object.keys(p.specialFeatures).length > 0) ? (
                  <div className="flex flex-wrap items-center gap-3 pl-1">
                    <span className="rounded-full bg-violet-100 dark:bg-violet-950/30 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300">
                      부분 특성 {Object.keys(p.specialFeatures).length}개 적용
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenPartIdx(i)}
                      className="text-xs font-medium text-green-700 underline underline-offset-2 hover:text-green-900 dark:text-green-300"
                    >
                      다시 계산
                    </button>
                  </div>
                ) : (
                  <Button variant="modalLauncher" size="sm" onClick={() => setOpenPartIdx(i)}>
                    부분 특성으로 계산 열기
                  </Button>
                )
              ) : (
                <>
                  <FieldCard label="조정률(%)" hint="100 = 1.0(미적용). 번호 입력 시 무시. 값을 입력하면 건물 전체 특성 대신 이 값이 적용됩니다(완전 수동). 비우면 건물 전체 특성이 적용됩니다">
                    <DecimalInput value={p.adjustmentRate} onChange={(v) => update(i, { adjustmentRate: v })} unit="%" data-testid={`bsp-part-adjustment-rate-${i}`} />
                  </FieldCard>
                  <FieldCard label="조정률 번호" hint="쉼표로 구분(예: 9,20). 입력 시 % 대신 번호 지수 곱">
                    <input
                      type="text"
                      value={p.adjustmentNos}
                      onChange={(e) => update(i, { adjustmentNos: e.target.value })}
                      placeholder="조정률 번호 (선택)"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </FieldCard>
                </>
              )}
              {hasShared && (
                <>
                  <FieldCard label="공용 조정률(%)" hint="이 부분 귀속 공용시설분(100=1.0). 비우면 공용 안분 제외">
                    <DecimalInput
                      value={p.sharedAdjustmentRate}
                      onChange={(v) => update(i, { sharedAdjustmentRate: v })}
                      unit="%"
                      data-testid={`bsp-part-shared-adjustment-rate-${i}`}
                    />
                  </FieldCard>
                  <FieldCard label="공용 조정률 번호" hint="쉼표 구분(예: 9,24)">
                    <input
                      type="text"
                      value={p.sharedAdjustmentNos}
                      onChange={(e) => update(i, { sharedAdjustmentNos: e.target.value })}
                      placeholder="공용 조정률 번호 (선택)"
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </FieldCard>
                </>
              )}
            </>
          )}
        </div>
      ))}

      <Button
        variant="outline"
        size="sm"
        onClick={add}
        className="w-full border-violet-300 bg-violet-100 font-semibold text-violet-800 hover:bg-violet-200 hover:text-violet-900 dark:border-violet-800 dark:bg-violet-950/30 dark:text-violet-200 dark:hover:bg-violet-900/50 dark:hover:text-violet-100"
      >
        + 부분 추가
      </Button>

      {/* 부속시설 종류별 면적 — 계산서 Ⅳ·Ⅴ */}
      <div className="rounded-md border border-violet-200 bg-violet-50/40 p-2.5 space-y-2 dark:bg-violet-950/40">
        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">부속시설 면적 (주차장·기계실 등 — 선택)</p>
        {/* 375에서는 한 열 — 면적을 넣으면 나타나는 층 칸(96px)이 2열 카드(안쪽 85px)를 넘어 페이지 가로 스크롤을 만들었다. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ANCILLARY_FIELDS.map((a) => {
            const hasArea = parseArea(ancillaryAreas[a.kind]) > 0;
            return (
              <FieldCard key={a.kind} label={a.label} className="grid sm:grid-cols-[72px_1fr]">
                <div className="flex items-center gap-1.5">
                  <DecimalInput value={ancillaryAreas[a.kind]} onChange={(v) => setAnc(a.kind, v)} unit="㎡" placeholder={`${a.label} 면적`} />
                  {hasArea && (
                    <input
                      type="text"
                      value={ancillaryFloors[a.kind]}
                      onChange={(e) => setAncFloor(a.kind, e.target.value)}
                      placeholder="층(예 지하1)"
                      className="w-24 shrink-0 rounded-md border border-input bg-background px-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  )}
                </div>
              </FieldCard>
            );
          })}
        </div>
        {hasShared && !forTransfer && (
          <p className="rounded-md bg-violet-50 dark:bg-violet-950/30 px-2.5 py-1.5 text-caption text-violet-700 dark:text-violet-300">
            부속시설은 각 부분 주용도 면적비율로 안분됩니다. 안분받을 부분에 위 「공용 조정률」을 입력하세요.
          </p>
        )}
        {hasShared && forTransfer && (
          <p className="rounded-md bg-violet-50 dark:bg-violet-950/30 px-2.5 py-1.5 text-caption text-violet-700 dark:text-violet-300">
            부속시설은 전 부분 주용도 면적비율로 안분됩니다(양도 조정률 미적용).
          </p>
        )}
      </div>

      {/* 건물 전체 특성 모달(I·II·III) — 지붕은 부분 구조지수<100 부분에만 적용되므로 미리보기 structureIndex=100 */}
      {!forTransfer && onBuildingFeaturesChange && (
        <AdjustmentRateModal
          open={buildingModalOpen}
          onOpenChange={setBuildingModalOpen}
          categoryScope="building"
          structureIndex={100}
          floorArea={buildingTotalArea}
          isResidential={isResidentialUse}
          isApartment={isApartmentUse}
          initial={buildingFeatures ?? null}
          onApply={(features, res, apt) => {
            onBuildingFeaturesChange(features);
            onResidentialChange?.(res);
            onApartmentChange?.(apt);
          }}
        />
      )}

      {/* 부분 특성 모달(IV~VII) — II 연면적 오발동 방지 위해 floorArea=0 */}
      {!forTransfer && editingPart && (
        <AdjustmentRateModal
          open={openPartIdx !== null}
          onOpenChange={(v) => !v && setOpenPartIdx(null)}
          categoryScope="part"
          structureIndex={partStructureIndex}
          structureKey={editingPart.structureKey}
          floorArea={0}
          isResidential={isResidentialUse}
          isApartment={isApartmentUse}
          initial={editingPart.specialFeatures ?? null}
          onApply={(features) => {
            if (openPartIdx !== null) update(openPartIdx, { specialFeatures: features });
          }}
        />
      )}
    </div>
  );
}
