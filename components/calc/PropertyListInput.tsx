"use client";

/**
 * PropertyListInput — 종부세 보유 주택 목록 (요약 테이블 + 편집 모달)
 *
 * 카드 나열 → 요약 테이블(PropertyListTableView) + 행 클릭 시 Dialog 모달(PropertyCardEditor).
 * 상속재산 PropertyValuationForm과 동일한 패턴:
 *   - 추가 직후 자동 모달 오픈 (E-1) — 새 주택 id는 onAdd 후 길이 증가로 감지
 *   - 삭제 시 선택 중이면 모달 자동 닫힘 (E-2)
 * public props(onAdd/onRemove/onUpdate) 동일 → store/validation/API 무변경.
 */

import { useState } from "react";
import { parseAmount, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PropertyListTableView } from "@/components/calc/PropertyListTableView";
import { PropertyCardEditor } from "@/components/calc/PropertyCardEditor";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";

// ============================================================
// 빈 주택 판정 (추가만 하고 아무것도 입력하지 않은 카드)
// ============================================================

/**
 * 사용자가 의미 있는 입력을 전혀 하지 않은 빈 주택 — 모달 닫기 시 자동 제거 대상.
 * 공시가격·소재지·면적·합산배제/§8④·소유자분리가 모두 미입력/기본값이면 빈 것으로 본다.
 * (ownershipRatio "100" 등 기본값 필드는 판정에서 제외 — 사용자 의도 입력만 본다.)
 */
function isEmptyProperty(p: PropertyEntry): boolean {
  const blank = (s: string | undefined) => !s || !s.trim();
  return (
    blank(p.assessedValue) &&
    blank(p.jibun) &&
    blank(p.road) &&
    blank(p.building) &&
    blank(p.dong) &&
    blank(p.ho) &&
    blank(p.area) &&
    blank(p.landArea) &&
    (p.exclusionType ?? "none") === "none" &&
    (p.section8para4Type ?? "none") === "none" &&
    (p.rateCountExclusionType ?? "none") === "none" &&
    !p.appurtenantSplitEnabled
  );
}

// ============================================================
// Props
// ============================================================

interface Props {
  properties: PropertyEntry[];
  /** 법인 여부 — 법인은 §8④ 의제 비노출 (Step1 매트릭스와 동일 정책) */
  isCorporate?: boolean;
  /** 과세기준일(`${과세연도}-06-01`) — 공시가격 조회 연도 자동 매핑용 */
  referenceDate?: string;
  /** 세부담상한 모드 — "auto"일 때만 모달에 직전연도 공시가격 섹션 노출 */
  capMode: "none" | "auto";
  /** 부부 공동명의 특례(§10의2) ON — 지분율 칸에 배우자 지분 합산 안내 */
  isJointOwnership?: boolean;
  /** 새 주택 추가 후 그 id 반환 — 추가 직후 자동 모달 오픈에 사용 */
  onAdd: () => string;
  onRemove: (id: string) => void;
  onUpdate: (id: string, data: Partial<PropertyEntry>) => void;
}

// ============================================================
// 메인 컴포넌트 (오케스트레이터)
// ============================================================

export function PropertyListInput({
  properties,
  isCorporate = false,
  referenceDate,
  capMode,
  isJointOwnership = false,
  onAdd,
  onRemove,
  onUpdate,
}: Props) {
  // 편집 모달 대상 (UI ephemeral — zustand store 금지)
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);

  const selectedIndex = properties.findIndex((p) => p.id === selectedPropertyId);
  const selectedProperty = selectedIndex >= 0 ? properties[selectedIndex] : null;
  const totalAssessedValue = properties.reduce((sum, p) => sum + parseAmount(p.assessedValue), 0);
  // 1채여도 삭제 허용 → 0채(토지전용 사례10·11) 도달 가능. 0채는 명시적 삭제로만 도달
  // (closeModal 빈 주택 자동 제거는 length>1에서만 — 초기 빈 주택 침묵 소멸 방지).
  const canRemove = properties.length >= 1;

  // 추가 직후 자동 모달 오픈 (E-1) — addProperty가 새 주택 id를 반환 → 즉시 선택
  const handleAdd = () => {
    const newId = onAdd();
    setSelectedPropertyId(newId);
  };

  /** 삭제 — 삭제 후 모달 자동 닫힘 (E-2) */
  const handleRemove = () => {
    if (!selectedPropertyId) return;
    onRemove(selectedPropertyId);
    setSelectedPropertyId(null);
  };

  /**
   * 모달 닫기 (E-3) — 추가만 하고 아무것도 입력하지 않은 빈 주택은 자동 제거.
   * 빈 카드가 목록에 자동 저장되는 버그 방지. 마지막 1건(최소 보유)은 유지.
   */
  const closeModal = () => {
    const id = selectedPropertyId;
    setSelectedPropertyId(null);
    if (!id || properties.length <= 1) return;
    const target = properties.find((p) => p.id === id);
    if (target && isEmptyProperty(target)) onRemove(id);
  };

  return (
    <div className="space-y-4">
      {/* 요약 테이블 (행 클릭 → 편집 모달) — 0채면 테이블이 null이므로 빈 상태 안내 */}
      {properties.length === 0 ? (
        <div
          className="rounded-lg border border-sky-200 bg-sky-50/40 px-4 py-5 text-center text-sm text-sky-800 dark:text-sky-200 dark:bg-sky-950/40"
          data-testid="property-empty-state"
        >
          보유 주택이 없습니다. 토지만 보유한 경우 이대로 다음 단계(토지 정보)에서 입력하세요.
          주택이 있으면 아래 &lsquo;주택 추가&rsquo;를 누르세요.
        </div>
      ) : (
        <PropertyListTableView
          properties={properties}
          selectedPropertyId={selectedPropertyId}
          onSelect={setSelectedPropertyId}
        />
      )}

      {/* 편집 모달 — 행 클릭 또는 추가 직후 자동 오픈 */}
      <Dialog
        open={selectedPropertyId !== null}
        onOpenChange={(open) => {
          if (!open) closeModal();
        }}
      >
        <DialogContent
          className="sm:max-w-[min(50.4rem,calc(100%-2rem))] w-full p-0"
          showCloseButton={false}
        >
          <DialogHeader className="px-4 pt-4 pb-0">
            <DialogTitle>
              주택 {selectedIndex >= 0 ? selectedIndex + 1 : ""} 편집
            </DialogTitle>
          </DialogHeader>
          <div
            className="max-h-[80vh] overflow-y-auto px-4 pb-4 pt-3"
            data-testid="property-edit-dialog"
          >
            {selectedProperty && (
              <PropertyCardEditor
                key={selectedProperty.id}
                property={selectedProperty}
                isCorporate={isCorporate}
                referenceDate={referenceDate}
                capMode={capMode}
                isJointOwnership={isJointOwnership}
                onUpdate={(data) => onUpdate(selectedProperty.id, data)}
              />
            )}
          </div>
          <div className="border-t px-4 py-3 flex justify-between items-center">
            {canRemove ? (
              <button
                type="button"
                onClick={handleRemove}
                data-testid={`property-remove-${selectedPropertyId}`}
                className="px-4 py-2 rounded-md text-sm border border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/30 transition-colors"
              >
                삭제
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={closeModal}
              className="px-4 py-2 rounded-md text-sm border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              닫기
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 추가 버튼 */}
      <button
        type="button"
        onClick={handleAdd}
        className="w-full rounded-md border border-dashed border-muted-foreground/50 px-4 py-3 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
      >
        + 주택 추가
      </button>

      {/* 합산 공시가격 */}
      {properties.length > 1 && totalAssessedValue > 0 && (
        <div className="rounded-md bg-muted/50 border px-4 py-3 flex justify-between items-center text-sm">
          <span className="text-muted-foreground">
            전체 공시가격 합산 ({properties.length}건)
          </span>
          <span className="font-semibold">{formatKRW(totalAssessedValue)}</span>
        </div>
      )}
    </div>
  );
}
