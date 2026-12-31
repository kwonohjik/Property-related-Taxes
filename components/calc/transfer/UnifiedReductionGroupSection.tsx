/**
 * 감면 패널 — **분류(그룹) 섹션** 컴포넌트.
 *
 * `UnifiedReductionPanel.tsx`에서 분리했다(800줄 정책). 그 파일은 패널 전체의 조립·상태를 맡고,
 * 여기는 한 분류(펼침 헤더 + 라디오 + 조문별 입력 폼)의 렌더링만 맡는다.
 * 방향은 한쪽뿐이다(패널 → 여기).
 */
"use client";

import type { AssetReductionForm } from "@/lib/stores/calc-wizard-store";
import type { RentalReductionFormVariant } from "@/lib/stores/calc-wizard-asset-reduction";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { RedevMemberFormScope } from "@/lib/calc/redev-field-scope";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import type { ReductionPhdValue } from "@/components/calc/transfer/ReductionPhdInput";
import { New993InputForm } from "@/components/calc/transfer/New993InputForm";
import { Rental973InputForm } from "@/components/calc/transfer/rental/Rental973InputForm";
import { Rental975InputForm } from "@/components/calc/transfer/rental/Rental975InputForm";
import { Rental97MainInputForm } from "@/components/calc/transfer/rental/Rental97MainInputForm";
import { Rental972InputForm } from "@/components/calc/transfer/rental/Rental972InputForm";
import { Rental974InputForm } from "@/components/calc/transfer/rental/Rental974InputForm";
import { New99InputForm } from "@/components/calc/transfer/New99InputForm";
import { Unsold988InputForm } from "@/components/calc/transfer/Unsold988InputForm";
import { Unsold987InputForm } from "@/components/calc/transfer/Unsold987InputForm";
import { Unsold992InputForm } from "@/components/calc/transfer/Unsold992InputForm";
import { Unsold983InputForm } from "@/components/calc/transfer/Unsold983InputForm";
import { Unsold985InputForm } from "@/components/calc/transfer/Unsold985InputForm";
import { Unsold986InputForm } from "@/components/calc/transfer/Unsold986InputForm";
import { Unsold982InputForm } from "@/components/calc/transfer/Unsold982InputForm";
import { Unsold984InputForm } from "@/components/calc/transfer/Unsold984InputForm";
import { Unsold98InputForm } from "@/components/calc/transfer/Unsold98InputForm";
import {
  REDUCTION_METADATA,
  ALL_REDUCTION_IDS,
  CATEGORY_UI_SCHEMA,
  isReductionAllowedForAssetKind,
  isReductionCategoryAllowedForAssetKind,
  type TransferReductionId,
  type ReductionCategory,
  type ReductionAssetKind,
} from "@/lib/tax-engine/transfer-reductions";
import { assetKindGateReason } from "@/lib/tax-engine/transfer-reductions";
import { unsold98AcquisitionCauseReason } from "@/lib/tax-engine/transfer-reductions/unsold-98-acquisition-cause";
import { asksInheritedPresaleQuestion } from "@/lib/tax-engine/transfer-reductions/unsold-98-acquisition-cause";
import { InheritedPresaleQuestion } from "@/components/calc/transfer/InheritedPresaleQuestion";
import type { InheritedPresaleAnswer } from "@/components/calc/transfer/InheritedPresaleQuestion";
import { ROW_COUNT_EXCLUSION_TYPES } from "@/lib/calc/house-count-exclusion-rows";

// ============================================================================
// 서브 컴포넌트: 그룹 카테고리 (펼침 헤더 + 라디오)
// ============================================================================

const CATEGORY_LAW_BADGES: Record<
  ReductionCategory,
  { legalBasis: string; label: string }[]
> = {
  rental: [
    { legalBasis: "조세특례제한법 §97", label: "§97 장기임대주택" },
    { legalBasis: "조세특례제한법 §97의3", label: "§97의3" },
    { legalBasis: "조세특례제한법 §97의4", label: "§97의4" },
    { legalBasis: "조세특례제한법 §97의5", label: "§97의5" },
  ],
  new_housing: [{ legalBasis: "조세특례제한법 §99", label: "§99 시리즈 신축주택" }],
  unsold_housing: [{ legalBasis: "조세특례제한법 §98", label: "§98 시리즈 미분양주택" }],
  standalone: [],
};

/** 패널에서 뺀 조특법 주택 수 제외 유형 — 어디서 입력하는지 한 줄로 안내한다(Q-3). */
const ROW_COUNT_EXCLUSION_HINTS: Partial<Record<ReductionCategory, string>> = {
  new_housing: "농어촌주택·고향주택(§99의4)을 보유해 주택 수에서 빼려면 이 목록이 아니라",
  unsold_housing: "수도권 밖 준공후미분양주택(§98의9)을 보유해 주택 수에서 빼려면 이 목록이 아니라",
};

export function GroupCategorySection({
  category,
  isOpen,
  onToggleOpen,
  housingAllowed,
  assetKind,
  assetKindLabel,
  periodResults,
  reductions,
  onSelectId,
  new993,
  onUpdate993,
  onUpdate993Many,
  onUpdateRentalVariant,
  onUpdate99,
  onUpdate988,
  onUpdate987,
  onUpdate992,
  onUpdate983,
  onUpdate985,
  onUpdate986,
  onUpdate982,
  onUpdate984Hybrid,
  onUpdate98,
  assetContractDate,
  onAssetContractDateChange,
  assetId,
  acquisitionDate,
  transferDate,
  assetJibun,
  assetAcquisitionCause,
  assetDong,
  assetHo,
  assetPhdSnapshot,
  assetInheritedPresale,
  onAssetInheritedPresaleChange,
  redevMember,
  onRedevCompletionDateChange,
  splitLandDate973,
}: {
  category: ReductionCategory;
  isOpen: boolean;
  onToggleOpen: () => void;
  /** 자산 종류 게이트 — 주택 감면이 이 자산에 적용 가능한지 (false면 카테고리 전체 비활성) */
  housingAllowed: boolean;
  /**
   * 조문 단위 게이트용 자산 종류. 카테고리 게이트(`housingAllowed`)만으로는 부족하다 —
   * 같은 카테고리 안에서도 조문마다 대상이 다를 수 있다(예: §98의2는 조합원 취득 자산 제외).
   * ⑧ validate가 쓰는 `isReductionAllowedForAssetKind`와 **같은 술어**를 여기서도 쓴다.
   */
  assetKind: ReductionAssetKind;
  /** 비활성 사유 표시용 현재 자산 종류 한글 라벨 */
  assetKindLabel: string;
  periodResults: Record<TransferReductionId, { inPeriod: boolean; failReason?: string; periodLabel?: string }>;
  reductions: AssetReductionForm[];
  onSelectId: (id: TransferReductionId) => void;
  new993: Extract<AssetReductionForm, { type: "new_99_3" }> | undefined;
  onUpdate993: <K extends keyof Extract<AssetReductionForm, { type: "new_99_3" }>>(
    key: K,
    value: Extract<AssetReductionForm, { type: "new_99_3" }>[K],
  ) => void;
  onUpdate993Many: (patch: Partial<Extract<AssetReductionForm, { type: "new_99_3" }>>) => void;
  onUpdateRentalVariant: (
    id: RentalReductionFormVariant["type"],
    patch: Partial<RentalReductionFormVariant>,
  ) => void;
  onUpdate99: (patch: Partial<Extract<AssetReductionForm, { type: "new_99" }>>) => void;
  onUpdate988: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_8" }>>) => void;
  onUpdate987: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_7" }>>) => void;
  onUpdate992: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_99_2" }>>) => void;
  onUpdate983: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_3" }>>) => void;
  onUpdate985: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_5" }>>) => void;
  onUpdate986: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_6" }>>) => void;
  onUpdate982: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_2" }>>) => void;
  onUpdate984Hybrid: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_4" }>>) => void;
  onUpdate98: (patch: Partial<Extract<AssetReductionForm, { type: "unsold_98" }>>) => void;
  /** Round 9 (2026-05-06): 매매계약일 (자산-수준, 펼침 시 활성화) */
  assetContractDate: string;
  onAssetContractDateChange: (v: string) => void;
  /** 자산 식별자 — 감면 PHD 건물 기준시가 계산서 스냅샷 키(bsp-${assetId}-red-phd) 소속 판정용 */
  assetId?: string;
  /** Round 10 (2026-05-06): 자산 취득일 — PHD 자동 활성화 권장 판정 */
  acquisitionDate?: string;
  /** 토지·건물 취득일이 다른 주택의 토지 취득일 — §97의3 안분 E 칸 안내 */
  splitLandDate973?: string;
  /** 양도일 — 임대 기간 미리보기용 + §99의3 양도시 기준시가 조회 referenceDate */
  transferDate?: string;
  /** 양도물건(asset) 지번 주소 — §99의3 기준시가 Vworld 자동조회 소스 */
  assetJibun?: string;
  /** 자산 취득 원인 — §99·§99의3 최초 계약 여부를 묻는 범위(NH-03·NH-17) */
  assetAcquisitionCause?: string;
  /** 양도물건 공동주택 동 — 세대 식별 */
  assetDong?: string;
  /** 양도물건 공동주택 호 — 세대 식별 */
  assetHo?: string;
  /** Round 10 (2026-05-06): 자산-수준 PHD 데이터 스냅샷 — "자산 카드 PHD 가져오기" 버튼 */
  assetPhdSnapshot?: ReductionPhdValue;
  /** US-07 — 상속 자산: 상속 당시 분양권 + 상속인 잔금 취득 여부(자산-수준 `inheritedPresaleCompletedByHeir`) */
  assetInheritedPresale?: InheritedPresaleAnswer | "";
  onAssetInheritedPresaleChange?: (v: InheritedPresaleAnswer) => void;
  /** 재개발 완공 아파트 조합원 갈래(`redevMemberNewHouseScope`) — §99·§99의3을 준공일 축으로 판정한다 (NH-36) */
  redevMember?: RedevMemberFormScope;
  /** 자산-수준 준공일(`redevCompletionDate`) 변경 — 주택 출자 원조합원은 이 패널이 그 칸을 보인다 */
  onRedevCompletionDateChange?: (v: string) => void;
}) {
  const schema = CATEGORY_UI_SCHEMA[category];
  // §99의4·§98의9는 이 목록이 아니라 명부 행 ⑥에서 받는다(`transfer-calc-count-exclusion-row-link.plan.md` Q-3).
  const items = ALL_REDUCTION_IDS.filter(
    (id) => REDUCTION_METADATA[id].category === category && !ROW_COUNT_EXCLUSION_TYPES.has(id),
  );
  const rowHint = ROW_COUNT_EXCLUSION_HINTS[category];
  /**
   * 항목별 선택 가능 판정 — **헤더 「활성 N」과 목록이 같은 술어를 쓴다**.
   * 종전 헤더는 시한(`inPeriod`)만 세는 `countActiveReductionsByCategory`를 써서, 재개발 아파트의 미분양 그룹이 「활성 9 / 전체 9」인데
   * 실제 선택 가능한 것은 §98의4 하나뿐이었다(자산 종류 조문 게이트·취득 원인 게이트·미구현은 세지 않았다).
   * 이미 선택된 항목은 항상 해제할 수 있어야 하므로(D9-03) 활성으로 센다.
   */
  const gateOf = (id: (typeof items)[number]) => {
    const itemMeta = REDUCTION_METADATA[id];
    const period = periodResults[id];
    const isFullyImplemented = itemMeta.isFullyImplemented === true;
    const isSelected = reductions.some((r) => r.type === id);
    // 🔴 조문 단위 게이트 — 카테고리 게이트만 보면 ⑧이 막는 것을 ⑤가 못 막는다(US-44·§98의8·§99의2). ⑧과 같은 술어·같은 사유 문구.
    const articleAllowed = isReductionAllowedForAssetKind(id, assetKind);
    // US-07 — 취득 원인 게이트(⑧·엔진과 같은 leaf). 예외가 열려 있는 조문은 선택을 막지 않고 카드 안의 답으로 가른다.
    const causeBlocked = unsold98AcquisitionCauseReason(id, assetAcquisitionCause, {
      inheritedPresaleCompletedByHeir: "yes",
      hoType986: "buyer_rented",
    });
    const isDisabled = !isSelected && (!housingAllowed || !articleAllowed || !!causeBlocked || !period.inPeriod || !isFullyImplemented);
    return { itemMeta, period, isFullyImplemented, isSelected, articleAllowed, causeBlocked, isDisabled };
  };
  const activeCount = items.filter((id) => !gateOf(id).isDisabled).length;
  // 감면 조문 입력 폼 공통 자산 props — 기준시가 조회형 위젯 + PHD 환산용(§99·§99의2·§98의3/5/6/7/8·§99의3).
  const reductionAssetProps = {
    assetId,
    acquisitionDate,
    transferDate,
    jibun: assetJibun,
    dong: assetDong,
    ho: assetHo,
    assetPhdSnapshot,
  };

  return (
    <div className="rounded-lg border border-border bg-muted/5">
      <button
        type="button"
        onClick={onToggleOpen}
        // 펼침 상태를 접근성 트리에 노출한다 — 화면 낭독기와 테스트가 같은 사실을 본다.
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-muted/20"
      >
        <div>
          <span className="text-sm font-semibold">{schema.title}</span>
          <span className="ml-2 text-xs text-muted-foreground">{schema.subtitle}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs">
            <span className={activeCount > 0 ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
              활성 {activeCount}
            </span>
            <span className="mx-1 text-muted-foreground">/</span>
            <span className="text-muted-foreground">전체 {items.length}</span>
          </span>
          <span className={expandToggleClass("slate")}>{expandToggleLabel(isOpen)}</span>
        </div>
      </button>
      {isOpen && (
        <div className="border-t border-border px-2 sm:px-4 py-3 space-y-2">
          {CATEGORY_LAW_BADGES[category].length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_LAW_BADGES[category].map((b) => (
                <LawArticleModal key={b.legalBasis} legalBasis={b.legalBasis} label={b.label} />
              ))}
            </div>
          )}
          {rowHint && (
            <p className="text-caption text-muted-foreground leading-relaxed" data-testid={`reduction-row-count-exclusion-hint-${category}`}>
              {rowHint} 보유 주택 목록(② 보유 상황)에서 그 주택의 「편집」 → <b>⑥ 주택 수 제외(조특법)</b>로 지정하세요.
            </p>
          )}
          {/* NH-36 — 주택을 출자한 원조합원의 완공 아파트: §99·§99의3 시한·5년을 준공일로 판정한다. 그 칸이 재개발 카드에 없어 여기서 받는다
              (승계조합원·토지 출자는 재개발 카드의 준공일 칸을 같이 쓴다). 같은 자산-수준 값(`redevCompletionDate`)이다. */}
          {category === "new_housing" && redevMember?.completionFieldInPanel && onRedevCompletionDateChange && (
            <FieldCard
              label="준공일 (사용승인·사용검사일 — 사용 검사 전 사실상 사용·임시사용승인이면 그중 빠른 날)"
              field="redevCompletionDate"
              hint="조합원이 받은 신축주택은 이 날로 신축주택취득기간과 「취득일부터 5년」을 판정합니다. 신축주택 감면(§99·§99의3)을 적용할 때만 씁니다."
              trailing={<LawArticleModal legalBasis="소득세법 시행령 §162 ① 4호" label="시행령 §162①4호" />}
            >
              <DateInput value={redevMember.completionDate} onChange={onRedevCompletionDateChange} />
            </FieldCard>
          )}
          {/* Round 9 (2026-05-06): 매매계약일 입력 — 펼침 활성화 시에만 노출.
              3개 그룹(장기임대·신축·미분양) 펼침 영역 상단에 표시되며, 자산-수준 단일 필드를 공유.
              어느 그룹에서 입력하든 즉시 동기화. */}
          {/* V-11 — 상속에는 상속인의 매매계약이 없다. 칸을 숨기고 ④·엔진도 남은 값을 읽지 않는다(`assetContractDateForCause`). */}
          {assetAcquisitionCause !== "inheritance" && (
          <div className="rounded-md border border-border bg-muted/30 dark:bg-muted/10 px-3 py-2 mb-2">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-semibold whitespace-nowrap">매매계약일 (분양/매매)</span>
              <div className="flex-1 min-w-[180px]">
                <DateInput data-field="assetContractDate" value={assetContractDate} onChange={onAssetContractDateChange} />
              </div>
            </div>
            <p className="mt-1.5 text-micro text-muted-foreground leading-relaxed">
              ※ 분양·매매계약 + 계약금 납부 시점. <strong>신축·미분양·임대 감면 시한 판정의 1차 기준</strong>.
              미입력 시 자산의 취득일을 사용합니다 (조문 단서 &ldquo;매매계약 + 계약금 = 취득&rdquo;).
              단 §98·§98의2·§98의3·§98의4·§98의5·§98의7·§99의2는 이 칸을 읽지 않습니다 — 선택하면 나오는 조문 안의 <strong>최초 매매계약일</strong> 칸이 정본이며 필수입니다.
              {(assetAcquisitionCause === "gift" || assetAcquisitionCause === "carryover_gift") && (
                <> 증여받은 자산은 <strong>본인이 맺은</strong> 매매·분양계약일만 넣으세요 — 증여자의 계약일은 넣지 않습니다.</>
              )}
            </p>
          </div>
          )}

          {items.map((id) => {
            const { itemMeta, period, isFullyImplemented, isSelected, articleAllowed, causeBlocked, isDisabled } = gateOf(id);
            // ⚠ 이미 선택된 것은 항상 해제할 수 있어야 한다(D9-03) — `gateOf`가 선택 항목을 활성으로 센다. 배경: §97의4 등록일 stuck 상태(CB-01).

            // 비활성 사유 (주택 게이트 > 조문 게이트 > 시한 외 > 미구현 — 가장 근본 차단 사유 우선)
            const disabledReason = !housingAllowed
              ? `🏠 주택 양도에만 적용되는 감면입니다 (현재 자산: ${assetKindLabel})`
              : !articleAllowed
              ? `🏠 ${assetKindGateReason(id, assetKind) ?? (isReductionCategoryAllowedForAssetKind(category, assetKind) ? `이 조문은 현재 자산 종류(${assetKindLabel})에 적용되지 않습니다` : `주택 양도에만 적용되는 감면입니다 (현재 자산: ${assetKindLabel})`)}`
              : causeBlocked
              ? `🧾 ${causeBlocked.message}`
              : !period.inPeriod
                ? `⚠ ${period.failReason ?? "시한 외"}`
                : !isFullyImplemented
                  ? "📋 시한 통과 — 본격 구현 예정"
                  : undefined;

            // §97 시리즈 현재 선택된 variant 찾기
            const rentalVariantTypes = [
              "rental_97_3", "rental_97_4", "rental_97_5",
              "rental_97_main", "rental_97_proviso", "rental_97_2",
            ] as const;
            const isRentalId = (rentalVariantTypes as readonly string[]).includes(id);
            const rentalForm = isRentalId
              ? reductions.find((r) => r.type === id) as RentalReductionFormVariant | undefined
              : undefined;

            return (
              <div key={id}>
                {/* ToggleCard 그룹 — 카테고리 내 1개 강제는 parent의 toggleGroupRadio가 처리 */}
                {/* 같은 항목 재클릭 시 해제: ToggleCard onCheckedChange가 false→true, true→false 자연 동작 */}
                <ToggleCard
                  checked={isSelected}
                  onCheckedChange={() => {
                    if (!isDisabled) onSelectId(id);
                  }}
                  title={itemMeta.uiLabel}
                  description={itemMeta.effectLabel}
                  tone={schema.tone}
                  size="sm"
                  disabled={isDisabled}
                  disabledReason={disabledReason}
                >
                  {/* §99의3 본격 입력 폼 — ToggleCard children 펼침 영역 */}
                  {id === "new_99_3" && new993 && (
                    <New993InputForm
                      value={new993}
                      onUpdate={onUpdate993}
                      onUpdateMany={onUpdate993Many}
                      {...reductionAssetProps}
                      acquisitionCause={assetAcquisitionCause}
                      assetContractDate={assetContractDate}
                      redevMember={redevMember}
                    />
                  )}
                  {/* §97의3 입력 폼 */}
                  {id === "rental_97_3" && rentalForm && rentalForm.type === "rental_97_3" && (
                    <Rental973InputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_3", patch as Partial<RentalReductionFormVariant>)}
                      transferDate={transferDate}
                      acquisitionDate={acquisitionDate}
                      assetContractDate={assetContractDate}
                      acquisitionCause={assetAcquisitionCause}
                      isRightToMoveIn={assetKind === "right_to_move_in"}
                      splitLandDate={splitLandDate973}
                    />
                  )}
                  {/* §97의5 입력 폼 */}
                  {id === "rental_97_5" && rentalForm && rentalForm.type === "rental_97_5" && (
                    <Rental975InputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_5", patch as Partial<RentalReductionFormVariant>)}
                      acquisitionDate={acquisitionDate}
                      transferDate={transferDate}
                      assetContractDate={assetContractDate}
                      acquisitionCause={assetAcquisitionCause}
                    />
                  )}
                  {/* §97 본문 입력 폼 */}
                  {id === "rental_97_main" && rentalForm && rentalForm.type === "rental_97_main" && (
                    <Rental97MainInputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_main", patch as Partial<RentalReductionFormVariant>)}
                      transferDate={transferDate}
                    />
                  )}
                  {/* §97 단서 입력 폼 */}
                  {id === "rental_97_proviso" && rentalForm && rentalForm.type === "rental_97_proviso" && (
                    <Rental97MainInputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_proviso", patch as Partial<RentalReductionFormVariant>)}
                      transferDate={transferDate}
                    />
                  )}
                  {/* §97의2 입력 폼 */}
                  {id === "rental_97_2" && rentalForm && rentalForm.type === "rental_97_2" && (
                    <Rental972InputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_2", patch as Partial<RentalReductionFormVariant>)}
                      transferDate={transferDate}
                    />
                  )}
                  {/* §97의4 입력 폼 */}
                  {id === "rental_97_4" && rentalForm && rentalForm.type === "rental_97_4" && (
                    <Rental974InputForm
                      value={rentalForm}
                      onChange={(patch) => onUpdateRentalVariant("rental_97_4", patch as Partial<RentalReductionFormVariant>)}
                      transferDate={transferDate}
                    />
                  )}
                  {/* P1 (2026-06-11): §99 신축주택 IMF 1차 입력 폼 */}
                  {id === "new_99" &&
                    (() => {
                      const form99 = reductions.find((r) => r.type === "new_99");
                      return form99 && form99.type === "new_99" ? (
                        <New99InputForm value={form99} onChange={onUpdate99} {...reductionAssetProps} acquisitionCause={assetAcquisitionCause} redevMember={redevMember} />
                      ) : null;
                    })()}
                  {/* US-07 — 상속 자산 §98의3·§98의5·§98의7: 분양권 상속 후 잔금 취득만 적용(⑧이 답을 요구한다) */}
                  {isSelected && asksInheritedPresaleQuestion(id, assetAcquisitionCause) && onAssetInheritedPresaleChange && (
                    <div className="mt-2 ml-4">
                      <InheritedPresaleQuestion
                        name={`reduction-inherited-presale-${assetId ?? "asset"}-${id}`}
                        testIdPrefix={`reduction-${id}`}
                        value={assetInheritedPresale}
                        onChange={onAssetInheritedPresaleChange}
                      />
                    </div>
                  )}
                  {/* P1 (2026-06-11): §98의8 준공후미분양 50% 입력 폼 */}
                  {id === "unsold_98_8" &&
                    (() => {
                      const form988 = reductions.find((r) => r.type === "unsold_98_8");
                      return form988 && form988.type === "unsold_98_8" ? (
                        <Unsold988InputForm value={form988} onChange={onUpdate988} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {/* P2 (2026-06-11): §98의7 9억↓ 미분양 입력 폼 */}
                  {id === "unsold_98_7" &&
                    (() => {
                      const form987 = reductions.find((r) => r.type === "unsold_98_7");
                      return form987 && form987.type === "unsold_98_7" ? (
                        <Unsold987InputForm value={form987} onChange={onUpdate987} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {/* P2 (2026-06-11): §99의2 신축·미분양·1세대1주택 입력 폼 */}
                  {id === "unsold_99_2" &&
                    (() => {
                      const form992 = reductions.find((r) => r.type === "unsold_99_2");
                      return form992 && form992.type === "unsold_99_2" ? (
                        <Unsold992InputForm value={form992} onChange={onUpdate992} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {/* P3 (2026-06-12): §98의3 / §98의5 / §98의6 입력 폼 */}
                  {id === "unsold_98_3" &&
                    (() => {
                      const form983 = reductions.find((r) => r.type === "unsold_98_3");
                      return form983 && form983.type === "unsold_98_3" ? (
                        <Unsold983InputForm value={form983} onChange={onUpdate983} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {id === "unsold_98_5" &&
                    (() => {
                      const form985 = reductions.find((r) => r.type === "unsold_98_5");
                      return form985 && form985.type === "unsold_98_5" ? (
                        <Unsold985InputForm value={form985} onChange={onUpdate985} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {id === "unsold_98_6" &&
                    (() => {
                      const form986 = reductions.find((r) => r.type === "unsold_98_6");
                      return form986 && form986.type === "unsold_98_6" ? (
                        <Unsold986InputForm value={form986} onChange={onUpdate986} {...reductionAssetProps} />
                      ) : null;
                    })()}
                  {/* P5 (2026-06-12): §98 입력 폼 */}
                  {id === "unsold_98" &&
                    (() => {
                      const form98 = reductions.find((r) => r.type === "unsold_98");
                      return form98 && form98.type === "unsold_98" ? (
                        <Unsold98InputForm value={form98} onChange={onUpdate98} transferDate={transferDate} />
                      ) : null;
                    })()}
                  {/* P4 (2026-06-12): §98의2 / §98의4 입력 폼 */}
                  {id === "unsold_98_2" &&
                    (() => {
                      const form982 = reductions.find((r) => r.type === "unsold_98_2");
                      return form982 && form982.type === "unsold_98_2" ? (
                        <Unsold982InputForm value={form982} onChange={onUpdate982} />
                      ) : null;
                    })()}
                  {id === "unsold_98_4" &&
                    (() => {
                      const form984 = reductions.find((r) => r.type === "unsold_98_4");
                      return form984 && form984.type === "unsold_98_4" ? (
                        <Unsold984InputForm value={form984} onChange={onUpdate984Hybrid} />
                      ) : null;
                    })()}
                </ToggleCard>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
