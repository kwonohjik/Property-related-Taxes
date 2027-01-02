"use client";

/**
 * PriorGiftInput — 사전증여 내역 입력 컴포넌트 (#31)
 * 상속세: 10년(상속인) / 5년(비상속인) 이내 증여 합산 (§13)
 * 증여세: 동일인 10년 이내 증여 합산 (§47)
 *
 * 800줄 분할 (PR Z, 2026-05-22) — 본 파일은 main export + 마법사 합성만 담당.
 * 행 편집·영리법인 펼침·합산 요약은 `components/calc/prior-gift/` 의 sibling 파일에서.
 */

import { useMemo, useState } from "react";
import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { NomineePriorScopeHint } from "@/components/calc/gift/NomineeAggregationNotices";
import { NomineePriorInputGuide } from "@/components/calc/gift/NomineeAggregationNotices";
import { Button } from "@/components/ui/button";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { corporateHistoryUnlinkSource } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { restoreClearedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { PriorGiftTableView } from "@/components/calc/prior-gift/PriorGiftTableView";
import { AggregationSummary } from "@/components/calc/prior-gift/AggregationSummary";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { isAggregationDonor } from "@/lib/tax-engine/gift-prior-aggregation";
import { sameDateTaxBaseNotices } from "@/lib/tax-engine/gift-prior-read-rows";
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  dropStaleValuationMethodCode,
  hasUserEditedFields,
  makeEmptyGift,
} from "@/components/calc/prior-gift/meta";
import type {
  PriorGift,
  GiftDonorRelation,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { DecedentGender } from "@/lib/calc/prior-gift-lookup";
import { hasReducedFarmlandItem } from "@/lib/tax-engine/gift-prior-round-rules";
import { currentPriorRows } from "@/lib/calc/gift-donee-minor";
import { priorDoneeAge } from "@/lib/calc/gift-donee-minor";
import { resolveIsMinorDonee } from "@/lib/calc/gift-donee-minor";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

// 헬퍼 re-export — 외부 모듈이 hasCorporatePriorGift / makeEmptyGift 등에 의존할 가능성에 대비
export {
  hasUserEditedFields,
  hasCorporatePriorGift,
  makeEmptyGift,
} from "@/components/calc/prior-gift/meta";

export interface PriorGiftInputProps {
  gifts: PriorGift[];
  onChange: (gifts: PriorGift[]) => void;
  /** "inheritance": 상속세 모드 (상속인 여부 표시) / "gift": 증여세 모드 */
  mode?: "inheritance" | "gift";
  /** 증여세 모드 — 현재 증여일 (이력 조회 필터 기준) */
  currentGiftDate?: string;
  /** 증여세 모드 — 현재 증여자 관계 (§47 표시용) */
  currentDonor?: GiftDonorRelation;
  /** 증여세 모드 — 수증자(=의뢰인) 식별자. null = 본인 (일반 납세자 모드) */
  currentClientId?: string | null;
  /** 상속세 모드 — 영리법인 사전증여 doneeId select 옵션 (PR-C) */
  heirs?: Heir[];
  /**
   * PR 1 (2026-05-22) — 상속세 모드 — 상속개시일 (deathDate).
   * 모달 활성화 + 옵션 B 전수 조회 기준일.
   */
  currentDeathDate?: string;
  /**
   * PR 1 (2026-05-22) — 영리법인 1-클릭 import 옵션 노출.
   * 영리법인 Heir 존재 시 InheritanceTaxForm 에서 자동 true.
   */
  allowCorporateImport?: boolean;
  /**
   * 증여세 모드 — 금번 신고가 2004~2018 명의신탁 증여의제만인 일반 스트림. 입력 방법 안내를 띄우고
   * 행의 ⑤·⑦ 자동 추정(§53 공제를 뺀 현행 세율 단건값)을 끈다.
   */
  nomineeAggregation?: boolean;
  /** 증여세 모드 — 수증자 나이 판정 재료. 앞 증여 때 미성년이었는지(§53 2호 단서) 정한다 */
  donee?: { doneeResidentNumber?: string; isMinorDonee: boolean };
  /** 증여세 모드 — 이번 증여재산. §71 감면 농지가 있으면 앞 감면 농지를 전액 합산한다(⑧·⑫·엔진과 같은 판정) */
  currentGiftItems?: EstateItem[];
  /**
   * 상속세 모드 — 피상속인 성별(1단계 주민등록번호에서 도출, RO2612 별건 4). 이력 조회는 반대편 부모 이력을 제외 목록으로
   * 옮기고, 표는 이미 들어간 반대편 부모 행에 안내를 띄운다. 없으면 둘 다 하지 않는다.
   */
  decedentGender?: DecedentGender;
  /** 상속세 모드 — 피상속인이 비거주자. 국내에 있는 재산을 증여한 경우에만 가산한다(상증법 §13②) */
  nonResidentDecedent?: boolean;
}

export function PriorGiftInput({
  gifts,
  onChange,
  mode = "inheritance",
  currentGiftDate,
  currentDonor,
  currentClientId = null,
  heirs,
  currentDeathDate,
  allowCorporateImport,
  nomineeAggregation = false,
  donee,
  currentGiftItems,
  decedentGender,
  nonResidentDecedent = false,
}: PriorGiftInputProps) {
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  // 편집 모달 대상 — PriorGift에 행 id가 없어 index 기반 (UI ephemeral, zustand 금지)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // 추가 직후 자동 선택(E-1) → Dialog 자동 오픈. 새 항목은 항상 배열 끝에 push.
  const handleAdd = () => {
    onChange([...gifts, makeEmptyGift()]);
    setSelectedIndex(gifts.length);
  };
  // 상속세 모드 — 앞 증여가 바뀌면 같은 수증자 뒤 회차의 자동 기납부 증여세(§47② 합산)도 다시 계산
  const commit = (next: PriorGift[]) =>
    onChange(mode === "inheritance" ? refreshAggregatedPriorGiftTaxes(gifts, next, heirs) : next);

  // 이력 1건 → 행 1~2개(조특법 특례 이력은 특례 행 + 일반 행) 한 번에 추가. 편집 대화상자는 첫 특례 행으로 연다.
  const handleAddFromHistory = (rows: PriorGift[]) => {
    commit([...gifts, ...rows]);
    setSelectedIndex(gifts.length + Math.max(0, rows.findIndex((r) => r.specialTreatmentType)));
  };

  const handleUpdate = (index: number, updated: PriorGift) => {
    const next = [...gifts];
    // 사용자가 자동 채움 후 어떤 필드라도 수정하면 sourceCalculationId 제거 (배지 자동 사라짐)
    const prev = gifts[index];
    // 증여 모드의 미성년 표시도 이력에서 옮긴 값이다(상속 모드에서는 이력 세액을 지키려고 수정으로 보지 않는다)
    const minorEdited = mode === "gift" && prev.doneeWasMinorAtGift !== updated.doneeWasMinorAtGift;
    if (prev.sourceCalculationId && (minorEdited || hasUserEditedFields(prev, updated))) {
      updated = {
        ...updated,
        sourceCalculationId: undefined,
        ...(mode === "inheritance" ? corporateHistoryUnlinkSource(prev, updated) : {}),
      };
    }
    next[index] = dropStaleValuationMethodCode(prev, updated);
    commit(next);
  };

  // 삭제는 모달 내부에서만 호출(테이블에 인라인 삭제 없음) → 항상 모달 닫힘(E-2).
  const handleRemove = (index: number) => {
    commit(gifts.filter((_, i) => i !== index));
    setSelectedIndex(null);
  };

  const selectedGift =
    selectedIndex !== null && selectedIndex < gifts.length
      ? gifts[selectedIndex]
      : null;

  // PR 1 (2026-05-22): 상속세 모드 모달 활성화 — currentDeathDate 기준
  const canLookup =
    (mode === "gift" && Boolean(currentGiftDate) && Boolean(currentDonor)) ||
    (mode === "inheritance" && Boolean(currentDeathDate));
  // 모달 useEffect dep로 들어가는 배열 — 매 렌더 새 identity면 모달 열린 동안
  // 부모 렌더마다 IndexedDB 재조회 발생 → useMemo로 identity 안정화
  const excludeIds = useMemo(
    () =>
      gifts
        .map((g) => g.sourceCalculationId)
        .filter((v): v is string => Boolean(v)),
    [gifts],
  );

  // 증여세 모드 — ⑧·엔진과 같은 행
  const residentNumber = donee?.doneeResidentNumber;
  const isMinorDonee = donee?.isMinorDonee === true;
  const currentRows = useMemo(
    () =>
      mode === "gift"
        ? currentPriorRows({ priorGifts: gifts, giftItems: currentGiftItems, giftDate: currentGiftDate, doneeResidentNumber: residentNumber, isMinorDonee })
        : gifts,
    [mode, gifts, currentGiftItems, currentGiftDate, residentNumber, isMinorDonee],
  );
  const doneeAgeOf = (row: PriorGift) =>
    priorDoneeAge(
      gifts.map((g, i) => (i === selectedIndex ? row : g)),
      selectedIndex ?? 0,
      { residentNumber, isMinorNow: resolveIsMinorDonee({ doneeResidentNumber: residentNumber, giftDate: currentGiftDate, isMinorDonee }) },
    );

  // 「그 회차 납부세액공제」 칸(겹쳐 쌓이지 않는 합산·뒤 회차가 1천만원 미달로 합산하지 않은 앞 회차 — 재산세과-602)과
  //   「그 회차 증여세 과세가액」 칸을 여는 증여일 — 가장 최근 회차(§47② 임계를 입력 행만으로 못 정할 때)·역산 공제 < 한도인 탈락 회차
  //   (⑧·⑫와 같은 판정 `r6PriorInputDates` — 양도세 부담부증여·초과배당 화면과 같다)
  const priorInputDates = useMemo(
    () =>
      mode === "gift"
        ? r6PriorInputDates(currentGiftDate, currentDonor || undefined, currentRows)
        : undefined,
    [mode, currentRows, currentGiftDate, currentDonor],
  );

  // 같은 날 행에 나눈 과세표준을 적은 것으로 보이면 알린다 — 막지 않는다(결과 「주의 사항」과 같은 함수)
  const sameDateNotices = useMemo(() => {
    if (mode !== "gift" || currentGiftDate?.length !== 10 || !currentDonor) return [];
    const rows = currentRows.filter((g) => g.giftDate.length === 10);
    return sameDateTaxBaseNotices(aggregatePriorGiftsForGift(rows, currentGiftDate, currentDonor), rows, currentGiftDate, currentDonor);
  }, [mode, currentRows, currentGiftDate, currentDonor]);

  const windowYears = mode === "inheritance" ? "10년 / 비상속인 5년" : "10년";

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">
            {mode === "inheritance"
              ? "사전증여재산 (§13)"
              : "동일인 사전증여 합산 (§47)"}
          </h3>
          <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
            {mode === "inheritance" && nonResidentDecedent
              ? `최근 ${windowYears} 이내에 국내에 있는 재산을 증여한 내역만 입력하세요 (상증법 §13②)`
              : `최근 ${windowYears} 이내 증여 내역을 입력하세요`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(mode === "gift" || mode === "inheritance") && (
            <Button
              type="button"
              variant="modalLauncher"
              size="xs"
              onClick={() => setHistoryModalOpen(true)}
              disabled={!canLookup}
              title={
                !canLookup
                  ? mode === "inheritance"
                    ? "1단계에서 상속개시일을 먼저 입력하세요"
                    : "1단계에서 증여일과 증여자 관계를 먼저 입력하세요"
                  : mode === "inheritance"
                    ? "저장된 증여세 이력에서 사전증여를 선택해 자동 입력합니다 (상속개시일 기준 10년 이내)"
                    : "현재 수증자(=의뢰인)의 저장된 증여세 이력에서 사전증여를 선택해 자동 입력합니다"
              }
            >
              📋 이력에서 조회
            </Button>
          )}
          {gifts.length > 0 && (
            <span className="text-xs text-gray-600 dark:text-gray-400">{gifts.length}건</span>
          )}
        </div>
      </div>
      {mode === "gift" && !canLookup && (
        <p className="text-caption text-gray-600 dark:text-gray-400 -mt-2">
          ※ 이력 조회는 1단계 증여일·증여자 관계가 입력된 후 활성화됩니다.
        </p>
      )}
      {/* 조특법 §71⑥ — 행에 농지 표시가 없어 예전에 불러온 행을 가려낼 수 없다. 상시 안내로 알린다 */}
      {mode === "inheritance" && (
        <p className="text-caption text-gray-600 dark:text-gray-400 -mt-2" data-testid="prior-gift-farmland-exclusion-note">
          ※ 조특법 §71로 증여세를 감면받은 영농자녀 농지는 상속세 과세가액에 가산하지 않으므로 입력하지 마세요(감면세액이 추징된 농지는 입력).
          일부만 감면받았으면 감면받은 농지가액을 뺀 금액을 입력하세요. 예전에 이력에서 불러온 행에 이런 농지가 있으면 금액을 확인하세요.
        </p>
      )}

      {mode === "gift" && <NomineePriorScopeHint />}
      {mode === "gift" && nomineeAggregation && <NomineePriorInputGuide />}

      {/* 이력 조회 모달 — 증여세: §47 동일인 매칭 / 상속세: 옵션 B 전수 조회 */}
      {mode === "gift" && canLookup && (
        <PriorGiftHistoryModal
          open={historyModalOpen}
          onOpenChange={setHistoryModalOpen}
          currentGiftDate={currentGiftDate!}
          currentDonor={currentDonor!}
          currentClientId={currentClientId}
          excludeCalculationIds={excludeIds}
          onSelect={handleAddFromHistory}
          onManualAdd={handleAdd}
          mode="gift"
        />
      )}
      {/* PR 1 (2026-05-22): 상속세 모드 모달 — currentDeathDate 기준 옵션 B 전수 조회 */}
      {mode === "inheritance" && canLookup && (
        <PriorGiftHistoryModal
          open={historyModalOpen}
          onOpenChange={setHistoryModalOpen}
          currentGiftDate={currentDeathDate!}
          // 상속세 모드에서는 currentDonor·currentClientId 무시 (필러 — 인터페이스 호환)
          currentDonor={"other" as GiftDonorRelation}
          currentClientId={null}
          excludeCalculationIds={excludeIds}
          onSelect={handleAddFromHistory}
          onManualAdd={handleAdd}
          mode="inheritance"
          enableCorporateOption={allowCorporateImport === true}
          decedentGender={decedentGender}
        />
      )}

      {/* 요약 테이블 (행 클릭 → 편집 모달) */}
      <PriorGiftTableView
        gifts={gifts}
        selectedIndex={selectedIndex}
        onSelect={(index) => setSelectedIndex(index)}
        mode={mode}
        heirs={heirs}
        currentDonor={mode === "gift" ? currentDonor : undefined}
        currentGiftDate={currentGiftDate}
        decedentGender={decedentGender}
      />

      {sameDateNotices.length > 0 && (
        <div data-testid="gift-prior-same-date-base-notice">
          <ToneCard tone="amber">
            {sameDateNotices.map((n) => (
              <p key={n} className="text-xs">{n}</p>
            ))}
          </ToneCard>
        </div>
      )}

      {/* 편집 모달 — 행 클릭 또는 추가 직후 자동 오픈. GiftRowEditor 본문 그대로(hideHeader). */}
      <Dialog
        open={selectedGift !== null}
        onOpenChange={(open) => {
          if (open) return;
          // 세액 칸을 지운 채 Esc로 닫으면 blur가 없다 — 닫을 때도 자동값을 채운다
          const restored = mode === "inheritance" ? restoreClearedPriorGiftTaxes(gifts, heirs) : gifts;
          if (restored.some((g, i) => g.giftTaxPaid !== gifts[i].giftTaxPaid)) onChange(restored);
          setSelectedIndex(null);
        }}
      >
        <DialogContent className="sm:max-w-[min(50.4rem,calc(100%-2rem))] w-full p-0" showCloseButton={false}>
          <DialogHeader className="px-4 pt-4 pb-0">
            <DialogTitle>
              증여 {selectedIndex !== null ? selectedIndex + 1 : ""}
            </DialogTitle>
          </DialogHeader>
          <div
            className="max-h-[80vh] overflow-y-auto px-4 pb-4 pt-3"
            data-testid="prior-gift-edit-dialog"
          >
            {selectedGift && selectedIndex !== null && (
              <GiftRowEditor
                gift={selectedGift}
                index={selectedIndex}
                hideHeader
                showIsHeir={mode === "inheritance"}
                showGiftPhaseA={mode === "gift"}
                showSpecialType={mode === "inheritance"}
                nomineeAggregation={mode === "gift" && nomineeAggregation}
                currentDonor={mode === "gift" ? currentDonor : undefined}
                currentGiftDate={currentGiftDate}
                currentFarmland={mode === "gift" && hasReducedFarmlandItem(currentGiftItems)}
                derivedFarmlandPortion={
                  mode === "gift" && selectedGift.farmlandTaxablePortion === undefined
                    ? currentRows[selectedIndex]?.farmlandTaxablePortion
                    : undefined
                }
                needsRoundPriorTaxCredit={priorInputDates?.roundCreditDates.includes(selectedGift.giftDate) === true}
                needsRoundGiftTaxableValue={
                  priorInputDates?.taxableValueDates.includes(selectedGift.giftDate) === true &&
                  !!currentDonor &&
                  !selectedGift.specialTreatmentType &&
                  isAggregationDonor(selectedGift, currentDonor)
                }
                doneeAgeOf={mode === "gift" ? doneeAgeOf : undefined}
                currentDeathDate={mode === "inheritance" ? currentDeathDate : undefined}
                onUpdate={(updated) => handleUpdate(selectedIndex, updated)}
                onRemove={() => handleRemove(selectedIndex)}
                heirs={heirs}
                siblings={mode === "inheritance" ? gifts : undefined}
              />
            )}
          </div>
          <div className="border-t px-4 py-3 flex justify-between">
            <button
              type="button"
              onClick={() =>
                selectedIndex !== null && handleRemove(selectedIndex)
              }
              className="px-4 py-2 rounded-md text-sm text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors dark:text-rose-400"
            >
              삭제
            </button>
            <button
              type="button"
              onClick={() => setSelectedIndex(null)}
              className="px-4 py-2 rounded-md text-sm border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              닫기
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <button
        type="button"
        onClick={handleAdd}
        className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-600 py-3 text-sm text-gray-600 dark:text-gray-400 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
      >
        <span className="text-lg">+</span>
        사전증여 추가
      </button>

      <AggregationSummary gifts={gifts} mode={mode} deathDate={currentDeathDate} heirs={heirs} />
    </div>
  );
}
