"use client";

/**
 * GiftRowEditor — 개별 사전증여 행 편집기.
 *
 * PriorGiftInput.tsx 800줄 분할 (PR Z, 2026-05-22).
 * 2-B (2026-05-29): 수증자(Heir) select 추가 — doneeId + isHeir 동시 동기화.
 * [B+C] 2026-06-07: 과세표준 산정 방식(B)·증여 당시 미성년 토글(C) 추가.
 *   sub-components: GiftTaxBaseModeBlock, MinorAtGiftToggleBlock (800줄 정책 준수).
 */

import { useState } from "react";
import {
  CurrencyInput,
  parseAmount,
} from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import {
  DONOR_RELATION_LABELS,
  DONOR_RELATION_LIST,
  GIFT_DONOR_LABELS,
  GIFT_DONOR_LIST,
  donorSummaryLabel,
} from "@/components/calc/prior-gift/meta";
import type {
  PriorGift,
  DonorRelation,
  GiftDonorRelation,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import {
  deriveIsHeirFromHeir,
  deriveBeneficiaryTypeFromHeir,
  deriveDoneeRelationFromHeir,
} from "@/lib/calc/prior-gift-donee-derive";
import { buildPriorBaseTaxPrefillPatch } from "@/lib/calc/gift-prior-prefill-gate";
import {
  autoComputePriorGiftTax,
} from "@/lib/calc/prior-gift-auto-tax";
import { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { isReplaceablePriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { isInheritancePriorGiftMarriageBirthEligible } from "@/lib/calc/prior-gift-marriage-birth-rule";
import { SPECIAL_PRIOR_AUTO_TAX_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { isAutoPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { familyBusinessPre2020OtherDoneeNotice } from "@/lib/calc/special-treatment-era-rule";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import { GiftRowSameDonorBlock } from "@/components/calc/prior-gift/GiftRowSameDonorBlock";
import { GiftRowMarriageBirthBlock } from "@/components/calc/prior-gift/GiftRowMarriageBirthBlock";
import { MinorAtGiftToggleBlock } from "@/components/calc/prior-gift/MinorAtGiftToggleBlock";
import { GiftRowBesshiSection } from "@/components/calc/prior-gift/GiftRowBesshiSection";
import { GiftRowSpecialNotices } from "@/components/calc/prior-gift/GiftRowSpecialNotices";
import { GiftRowPre1999Notice } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { GiftRowDateNotice } from "@/components/calc/prior-gift/GiftRowDateNotice";
import { GiftRowTaxBaseBlock } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { GiftRowGenerationSkipBlock } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { hasUserEditedFields } from "@/components/calc/prior-gift/meta";
import { PRIOR_GIFT_NET_AMOUNT_HINT } from "@/components/calc/prior-gift/meta";

// ============================================================
// 수증자 select 헬퍼 — 파생 로직은 lib/calc/prior-gift-donee-derive.ts 단일 진실,
// 요약 라벨(donorSummaryLabel)은 meta.ts 단일 진실 (PriorGiftTableView 공용).
// ============================================================

export interface GiftRowEditorProps {
  gift: PriorGift;
  index: number;
  /** 모달 내부 렌더 시 헤더부(번호·배지·삭제) 숨김 — DialogTitle·푸터와 중복 방지 */
  hideHeader?: boolean;
  /** 상속세 모드: 상속인 여부 선택 표시 / 증여세 모드: 숨김 */
  showIsHeir: boolean;
  /** 증여세 모드: donor·⑤·⑦·⑫ Phase A 필드 표시 */
  showGiftPhaseA: boolean;
  /**
   * 상속 모드 전용 — 조특법 특례 구분(specialTreatmentType)·기납부 특례세액(priorSpecialTaxPaid) 표시.
   * §30의5⑨·§30의6⑤: 특례 prior는 §13 기간 무관 가산 → 상속세 모드에서도 입력 필요.
   * donor·⑤·⑦·할증·⑫ 블록은 증여세 모드 전용(showGiftPhaseA) 그대로 유지.
   */
  showSpecialType?: boolean;
  onUpdate: (updated: PriorGift) => void;
  onRemove: () => void;
  /** 상속세 모드 — 영리법인 doneeId select 옵션 (PR-C) */
  heirs?: Heir[];
  /** 상속세 모드 — 사전증여 목록 전체. 같은 수증자 앞 증여의 §47② 합산 세액 자동계산용 */
  siblings?: PriorGift[];
  /** 증여세 모드 — 금번이 2004~2018 명의신탁 증여의제 일반 스트림: ⑤·⑦ 자동 추정을 끈다 */
  nomineeAggregation?: boolean;
  /** 증여세 모드 — 이번 증여자·증여일. «같은 사람인가» 질문의 노출 조건 */
  currentDonor?: GiftDonorRelation;
  currentGiftDate?: string;
  /** 상속세 모드 — 상속개시일. 증여일 칸 아래 개시일 뒤·같은 날 안내 */
  currentDeathDate?: string;
}

export function GiftRowEditor({
  gift,
  index,
  hideHeader = false,
  showIsHeir,
  showGiftPhaseA,
  showSpecialType = false,
  onUpdate,
  onRemove,
  heirs,
  siblings,
  nomineeAggregation = false,
  currentDonor,
  currentGiftDate,
  currentDeathDate,
}: GiftRowEditorProps) {
  const set = (patch: Partial<PriorGift>) => onUpdate({ ...gift, ...patch });

  // 세액 입력란(giftTaxPaid·corporateGiftComputedTax 공통) 사용자 수동 수정 여부 — 자동 덮어쓰기 차단.
  // 카드-local useState (showAutoBadge가 render에 영향 → ref 아닌 state. useEffect→store 미러링 아님).
  // 대화상자를 닫으면 언마운트돼 초기화되므로 초기값은 저장값 판정(지연 초기화) — 다시 열어도 직접 친 값을 덮지 않는다(RO2612 별건 L1).
  const [userTouchedTax, setUserTouchedTax] = useState(() =>
    !showGiftPhaseA && (siblings && index < siblings.length ? isUserEnteredPriorGiftTax(siblings, index) : isUserEnteredPriorGiftTax([gift], 0)),
  );

  // 증여세 모드 ⑤·⑦ prefill 수동 수정 여부 — 자동 덮어쓰기 차단.
  // 이력 채움 행(sourceCalculationId)은 초기 true로 prefill이 이력 ⑤·⑦을 덮지 않게 보호 (R6). 신고서에서 옮긴 ⑤·⑦도 초기 true(별건 L1).
  const [userTouchedBaseTax, setUserTouchedBaseTax] = useState(
    () => Boolean(gift.sourceCalculationId) || isUserEnteredPriorGiftBaseTax(gift),
  );

  const isCorporate = gift.beneficiaryType === "corporate";

  // 이력에서 불러온 행 — 기납부 증여세는 그 회차 값이다: 특례 행은 실제로 낸 특례세액(§30의5⑩, 2회차 이상은 앞 회차 합산 후 세액),
  // 일반 행은 「그 회차 증여세산출세액」(상증법 §28① 괄호 — `lib/calc/prior-gift-round-tax.ts`, RO2612 별건 1 사용자 결정 1-1).
  // 「📋 이력 기반」 배지가 남는 동안만 지킨다(렌더 시점 판정 — 가액·관계 등을 고쳐 배지가 지워지면 종전대로 자동 재계산).
  // 수증자 선택이 관계를 상속인 기준으로 바꾸는 것은 수정으로 보지 않는다(`hasUserEditedFields`). 영리법인 선택은 자동 patch.
  const historyTaxLocked = Boolean(gift.sourceCalculationId) && !isCorporate;

  /**
   * 자동계산 세액 patch (mirror) — userTouchedTax 미터치 시에만 적용. force: 영리법인 ↔ 일반 수증자 전환 — 직접 친 칸(giftTaxPaid·⑩a)이 쓰이지 않게 되므로 정리·자동값을 적용(별건 L1 리뷰).
   *   영리법인: corporateGiftComputedTax(§3의2② 산출세액 상당액)·giftTaxPaid=0·giftTaxBase=undefined
   *   그 외(상속인·수유자·비영리법인): giftTaxPaid
   */
  function computeTaxPatch(next: PriorGift, force = false): Partial<PriorGift> {
    if (userTouchedTax && !force) return {};
    if (historyTaxLocked && next.beneficiaryType !== "corporate" && !hasUserEditedFields(gift, next)) return {};
    // 같은 수증자 앞 증여가 목록에 있으면 §47② 합산 세액 − 앞 회차 세액 (서면4팀-1833)
    const tax = siblings
      ? autoComputePriorGiftTaxInList(siblings.map((g, i) => (i === index ? next : g)), index)
      : autoComputePriorGiftTax(next.giftAmount ?? 0, next.doneeRelation, next.giftDate);
    if (next.beneficiaryType === "corporate") {
      // 세액 0(가액 미입력 등)이면 cgct를 undefined로 — 0 store 잔재 예방(빈칸 버그 발생 경로 차단).
      return {
        corporateGiftComputedTax: tax > 0 ? tax : undefined,
        giftTaxPaid: 0,
        giftTaxBase: undefined,
        // 값과 «모드 플래그»를 항상 같은 층에서 정리한다 (IG-065).
        // GiftTaxBaseModeBlock은 `showIsHeir && !isCorporate` 게이트라 이 순간
        // 언마운트되는데, 플래그만 남으면 「직접 입력 모드: 과세표준을 입력하세요」로
        // 차단되면서 그 입력칸도 모드 라디오도 화면에 없다.
        priorGiftTaxBaseInputMode: undefined,
      };
    }
    return { giftTaxPaid: tax };
  }

  /**
   * 증여세 모드 ⑤·⑦ prefill patch (store commit — D1).
   *   donor + 증여재산가액에서 §53 관계 도출 → 단순 1건 ⑤·⑦ 추정값을 실제 store에 반영.
   *   표시 fallback이 아니라 store commit이라야 validate(동일그룹 ⑤·⑦ 필수)를 통과한다.
   *   게이트: 증여세 모드 + 미터치 + 비특례 + donor·가액 존재 (buildPriorBaseTaxPrefillPatch).
   *   공제 이하 회차도 0으로 채우고 `baseTaxPrefilled` 표시 — ⑧이 앞 회차 합산·2000.1.1. 전·미성년 회차면
   *   신고서 값 입력을 요구한다(`lib/calc/gift-prior-prefill-gate.ts`).
   *   명의신탁 일반 스트림은 추정하지 않는다 — 추정값은 §53 공제를 뺀 현행 세율 단건값이라 누적 ⑤·⑦이 아니다.
   */
  function computeBaseTaxPatch(next: PriorGift): Partial<PriorGift> {
    if (!showGiftPhaseA || nomineeAggregation || userTouchedBaseTax) return {};
    if (next.specialTreatmentType) return {}; // 특례는 §47 합산 제외 → prefill 불필요
    return buildPriorBaseTaxPrefillPatch(next);
  }

  /**
   * 증여일 onChange — §53 한도가 증여일마다 달라 추정값을 다시 계산한다.
   * 이력에서 채운 행과, 어느 시기의 추정값도 아닌 값(신고서에서 옮긴 값)은 덮지 않는다. 가액 경로와 달리 자동 채움 표지는 보지 않는다 — 낡은 자동 채움 값은 ⑧ 조건 3이 막고 그 안내대로 가액을 다시 입력하면 갱신(의도된 차이, 별건 L1).
   */
  function handleGiftDateChange(giftDate: string) {
    const next = { ...gift, giftDate };
    const replaceable =
      Boolean(giftDate) &&
      !gift.sourceCalculationId &&
      (showGiftPhaseA
        ? isReplaceablePriorGiftBaseTax(gift, gift.donor, gift.giftAmount ?? 0)
        : isCorporate
          ? isReplaceablePriorGiftTax(gift.corporateGiftComputedTax, gift.giftAmount ?? 0, gift.doneeRelation)
          : isReplaceablePriorGiftTax(gift.giftTaxPaid, gift.giftAmount ?? 0, gift.doneeRelation) ||
            (siblings !== undefined && gift.giftTaxPaid === autoComputePriorGiftTaxInList(siblings, index)));
    const patch = !replaceable ? {} : showGiftPhaseA ? computeBaseTaxPatch(next) : computeTaxPatch(next);
    set({ giftDate, ...patch });
  }

  // ============================================================
  // 수증자 select onChange — doneeId·isHeir·beneficiaryType·doneeRelation 4필드 + 자동계산 단일 set
  // (useEffect → store 미러링 금지 정책 준수).
  // ============================================================
  function handleDoneeSelect(heirId: string) {
    if (!heirId) {
      // "선택 안 함" → doneeId 제거, 나머지 기존값 유지 (수동 경로 복귀)
      set({ doneeId: undefined });
      return;
    }
    const selectedHeir = (heirs ?? []).find((h) => h.id === heirId);
    if (!selectedHeir) {
      set({ doneeId: heirId });
      return;
    }
    const corePatch: Partial<PriorGift> = {
      doneeId: heirId,
      isHeir: deriveIsHeirFromHeir(selectedHeir),
      beneficiaryType: deriveBeneficiaryTypeFromHeir(selectedHeir),
      doneeRelation: deriveDoneeRelationFromHeir(selectedHeir.relation),
    };
    const crossesCorporate = (corePatch.beneficiaryType === "corporate") !== isCorporate;
    if (crossesCorporate) setUserTouchedTax(false);
    set({
      ...corePatch,
      ...marriageBirthCleanup(corePatch.doneeRelation),
      ...computeTaxPatch({ ...gift, ...corePatch }, crossesCorporate),
    });
  }

  // 상속세 모드 — 모드 없이 남은 과세표준(이력 불러오기·옛 저장분)은 불러올 때의 가액 기준이다. 가액·관계를 고치는 같은 onChange에서
  // 「자동 도출」 라디오와 같은 patch로 되돌린다(판정은 수정 전 gift · 「직접 입력」 모드 값·영리법인 제외 — RO2612 남은 별건 4 K4-1).
  const staleTaxBaseReset: Partial<PriorGift> =
    !showGiftPhaseA && !isCorporate && gift.priorGiftTaxBaseInputMode === undefined && gift.giftTaxBase != null
      ? { priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined }
      : {};

  // 증여재산가액 onChange — 가액 반영 후 자동 세액 재계산 (단일 set)
  //   증여세 모드: ⑤·⑦ prefill(store commit) / 상속세 모드: 기납부 증여세 자동계산
  function handleGiftAmountChange(v: string) {
    const giftAmount = parseAmount(v);
    const next = { ...gift, giftAmount };
    set({
      giftAmount,
      ...staleTaxBaseReset,
      ...(showGiftPhaseA
        ? computeBaseTaxPatch(next)
        : computeTaxPatch(next)),
    });
  }

  /**
   * 게이트가 닫힐 때 함께 정리해야 하는 값 (IG-064).
   *
   * §53의2 입력 카드는 `isInheritancePriorGiftMarriageBirthEligible(doneeRelation)` 게이트
   * 안에만 있다. 관계를 배우자·수유자·영리법인으로 바꾸면 카드만 언마운트되고 값은 store에
   * 남아, validate·Zod가 「§53의2는 …직계비속에만 적용됩니다」로 계산을 차단하는데
   * 그 값을 지울 입력칸이 화면에 없다.
   * §30 라디오가 priorSpecialTaxPaid를 정리하는 같은 파일의 형제 관례와 동형이다.
   */
  function marriageBirthCleanup(rel: DonorRelation | undefined): Partial<PriorGift> {
    return isInheritancePriorGiftMarriageBirthEligible(rel)
      ? {}
      : { marriageBirthDeduction: undefined };
  }

  // 수동 경로 관계 onChange — doneeRelation 반영 후 자동 세액 재계산 (P6 경로2)
  function handleManualRelationChange(rel: DonorRelation | undefined) {
    set({
      doneeRelation: rel,
      ...marriageBirthCleanup(rel),
      ...staleTaxBaseReset,
      ...computeTaxPatch({ ...gift, doneeRelation: rel }),
    });
  }

  // 특례 행에 남은 예전 일반 산식 자동값은 특례 자동값으로 표시한다 — ④ buildInput과 같은 헬퍼(store 불변, 결정 2-2 ②)
  const displayGiftTaxPaid =
    siblings && !userTouchedTax && index < siblings.length
      ? applySpecialPriorGiftTaxMigration(siblings.map((g, i) => (i === index ? gift : g)))[index].giftTaxPaid
      : gift.giftTaxPaid;
  // 특례 행인데 자동값을 계산하지 않는 이유(§30의6② 다수 수증자·수증자 미선택) — ⑧·⑫가 같은 술어로 직접 입력을 요구한다
  const specialDirectTaxReason =
    !showGiftPhaseA && siblings && index < siblings.length
      ? specialPriorGiftDirectTaxReason(siblings.map((g, i) => (i === index ? gift : g)), index)
      : null;
  // §30의6② 1인 의제 한도 누적에 2020.1.1. 전 다른 수증자 가업승계 특례 행을 넣지 않는다는 안내(사용자 결정 2-1)
  const pre2020OtherDoneeNotice =
    !showGiftPhaseA && siblings && index < siblings.length
      ? familyBusinessPre2020OtherDoneeNotice(siblings.map((g, i) => (i === index ? gift : g)), index)
      : null;

  // 세액 입력란 수동 수정 — userTouchedTax 플래그 set 후 자동 덮어쓰기 차단
  function handleTaxAmountChange(v: string) {
    setUserTouchedTax(true);
    const amount = parseAmount(v);
    set(isCorporate ? { corporateGiftComputedTax: amount } : { giftTaxPaid: amount });
  }

  return (
    <div
      className={
        hideHeader
          ? "space-y-3"
          : "border rounded-lg p-4 space-y-3 bg-white dark:bg-gray-900"
      }
    >
      {/* 헤더 — 모달 내부(hideHeader)에서는 DialogTitle·푸터 삭제 버튼과 중복이라 숨김 */}
      {!hideHeader && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-gray-700 dark:text-gray-200">
              증여 {index + 1}
            </span>
            {gift.sourceCalculationId && (
              <span
                className="inline-flex items-center gap-1 text-micro bg-violet-100 text-violet-800 rounded px-2 py-0.5"
                title="이 사전증여는 저장된 증여세 이력에서 자동 입력되었습니다. 필드를 수정하면 배지가 사라집니다."
              >
                📋 이력 기반
              </span>
            )}
            {isCorporate && (
              <span
                className="inline-flex items-center gap-1 text-micro bg-violet-100 text-violet-800 rounded px-2 py-0.5"
                title="영리법인 사전증여 — 상증법 §13①2호 5년 합산 · §28 증여세액공제(상속증여세과-544)"
                aria-label="영리법인 사전증여 — 상증법 §13① · §28"
              >
                🏢 영리법인
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onRemove}
            className="text-xs text-red-700 hover:text-red-800 dark:hover:text-red-300 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 dark:text-red-400"
          >
            삭제
          </button>
        </div>
      )}

      {/* 영리법인 토글 폐지 (donee-phase2) — 영리법인 여부는 Step1에서 결정,
       * 수증인은 아래 드롭다운에서 영리법인 포함 통일 선택. */}

      {/* 증여일 */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          증여일 <span className="text-destructive">*</span>
        </label>
        <DateInput
          value={gift.giftDate}
          onChange={handleGiftDateChange}
        />
      </div>
      <GiftRowDateNotice giftDate={gift.giftDate} baseDate={showGiftPhaseA ? currentGiftDate : currentDeathDate} mode={showGiftPhaseA ? "gift" : "inheritance"} />
      {showGiftPhaseA && <GiftRowPre1999Notice giftDate={gift.giftDate} />}

      {/* 증여자(donor) — 증여세 모드 전용. 증여일 직후 배치 = "누가 줬나" 단일 입력.
       *  §47 동일인 합산 그룹 판정 + §53 증여재산공제 관계(deriveDonorRelation)를 모두 이 값에서 도출.
       *  구 "수증인과의 관계"(doneeRelation) Select 폐지 — donor와 중복·증여세 엔진 미사용. */}
      {showGiftPhaseA && (
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            증여자 (동일인 그룹 판정) <span className="text-destructive">*</span>
          </label>
          <select
            data-testid="gift-prior-donor-select"
            value={gift.donor ?? ""}
            onChange={(e) => {
              const donor = (e.target.value || undefined) as
                | GiftDonorRelation
                | undefined;
              // 증여자 사망 ToggleCard는 `showGiftPhaseA && gift.donor` 게이트 안에 있다.
              // 증여자를 「선택」으로 되돌리면 카드가 언마운트되는데 종전엔 `donorDeceasedDate`가
              // `""`로 남아 서버 Zod가 「증여자 사망일을 입력하세요」로 400을 냈다 —
              // 그 날짜를 넣거나 토글을 끌 UI가 화면에 없는 상태로. (IG-139)
              set({
                donor,
                sameDonorAsCurrent: undefined,
                ...(donor ? {} : { donorDeceasedDate: undefined }),
                ...computeBaseTaxPatch({ ...gift, donor }),
              });
            }}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">선택</option>
            {GIFT_DONOR_LIST.map((d) => (
              <option key={d} value={d}>
                {GIFT_DONOR_LABELS[d]}
              </option>
            ))}
          </select>
          <p className="text-caption text-gray-600 dark:text-gray-400">
            §47② 합산은 같은 사람(직계존속은 그 배우자 포함)의 증여만 대상입니다. §53 증여재산공제 관계도 이 값에서 자동 도출됩니다.
          </p>
        </div>
      )}

      {showGiftPhaseA && (
        <GiftRowSameDonorBlock
          gift={gift}
          index={index}
          currentDonor={currentDonor}
          currentGiftDate={currentGiftDate}
          set={set}
        />
      )}

      {/* 증여자 사망 합산제외 (재산-58·재삼46014-1228·서일46014-11750) — 증여세 모드 전용.
       *  금번 증여일 전에 이 회차 증여자가 사망하면 사망자 생전 증여재산은 §47② 합산 제외.
       *  부·모 동일그룹이라도 사망자분만 선별 제외 → 기납부세액공제는 곱셈 안분. */}
      {showGiftPhaseA && gift.donor && (
        <ToggleCard
          tone="rose"
          title="이 증여자가 금번 증여 전 사망"
          description="사망자 생전 증여재산은 §47② 합산에서 제외 (재산-58). 부·모 중 사망자분만 선별 제외되고, 기납부세액공제는 부·모 합산 산출세액 중 생존자분으로 안분됩니다 (서일46014-11750)."
          checked={gift.donorDeceasedDate !== undefined}
          onCheckedChange={(v) =>
            set({ donorDeceasedDate: v ? "" : undefined })
          }
        >
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              증여자 사망일 <span className="text-destructive">*</span>
            </label>
            <DateInput
              value={gift.donorDeceasedDate ?? ""}
              onChange={(v) =>
                set({
                  donorDeceasedDate: v,
                  // 사망일 때문에 «같은 사람인가» 질문이 사라지면 낡은 답을 남기지 않는다
                  ...(currentDonor &&
                  !needsSameDonorAnswer({ ...gift, donorDeceasedDate: v }, currentDonor, currentGiftDate ?? "")
                    ? { sameDonorAsCurrent: undefined }
                    : {}),
                })
              }
            />
          </div>
        </ToggleCard>
      )}

      {/* ③ 수증자 드롭다운 — 상속세 모드 최상단 (증여일 직후).
       * 도메인: 증여인=피상속인(고정), 수증인=Step1 heirs 전체 중 선택(영리법인 포함 — donee-phase2).
       * doneeId 선택 시 isHeir·beneficiaryType·doneeRelation + 자동계산 세액 도출.
       * orphan(Step1 삭제) 가드: matchedHeir 없으면 amber 안내 + select value="".
       */}
      {showIsHeir && (heirs ?? []).length > 0 && (() => {
        const matchedHeir = (heirs ?? []).find((h) => h.id === gift.doneeId);
        return (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              수증자 (상속인·수유자·법인)
            </label>
            <select
              data-testid="gift-donee-select"
              value={matchedHeir ? gift.doneeId : ""}
              onChange={(e) => handleDoneeSelect(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">선택 안 함 (인별 배부 생략)</option>
              {(heirs ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {donorSummaryLabel(h)}
                  {h.name ? ` (${h.name})` : ""}
                  {h.relation !== "corporate" && !deriveIsHeirFromHeir(h)
                    ? " — 비상속인"
                    : ""}
                </option>
              ))}
            </select>

            {/* ④ 요약 배지 (read-only) — doneeId 선택 + 매칭 Heir 존재 */}
            {gift.doneeId && matchedHeir && (
              <div
                data-testid="gift-donee-summary"
                className="rounded-md bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-700 px-3 py-2 text-caption text-violet-700 dark:text-violet-300"
              >
                {donorSummaryLabel(matchedHeir)}
                {matchedHeir.name ? ` (${matchedHeir.name})` : ""}
                {" · "}
                {deriveBeneficiaryTypeFromHeir(matchedHeir) === "heir"
                  ? "상속인 · §13①1호 10년 합산"
                  : "비상속인 · §13①2호 5년 합산"}
              </div>
            )}

            {/* ④' orphan 안내 — doneeId 있으나 매칭 Heir 삭제됨 */}
            {gift.doneeId && !matchedHeir && (
              <p
                data-testid="gift-donee-orphan"
                className="text-caption text-amber-700 dark:text-amber-400"
              >
                ⚠️ 지정한 수증자가 상속인 목록에서 삭제되었습니다 — 수증자를 다시 선택하세요.
              </p>
            )}

            {/* 미선택 안내 */}
            {!gift.doneeId && (
              <p className="text-caption text-sky-700 dark:text-sky-400">
                ⓘ 수증자를 지정하면 상속인별 배부표 ② 사전증여 열에 반영됩니다. (미지정 시 합산만)
              </p>
            )}
          </div>
        );
      })()}

      {/* ⑤ 상속인에게 증여 토글 + ⑥ 수증인과의 관계 — 상속세 모드 doneeId 미선택 시에만 (수동 경로).
       * isHeir(§13 게이트)가 doneeRelation(§53 관계)보다 위 — 사용자 지적 반영.
       * 관계 수동 선택 시 자동계산(P6 경로2).
       */}
      {showIsHeir && !isCorporate && !gift.doneeId && (
        <>
          <ToggleCard
            tone="violet"
            title="상속인에게 증여"
            description="상속인: 10년 이내 합산 (§13①1호) / 비상속인: 5년 이내 합산 (§13①2호)"
            checked={gift.isHeir}
            onCheckedChange={(v) =>
              set({ isHeir: v, beneficiaryType: v ? "heir" : "legatee" })
            }
          />
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              수증인과의 관계
            </label>
            <select
              value={gift.doneeRelation ?? ""}
              onChange={(e) =>
                handleManualRelationChange(
                  (e.target.value || undefined) as DonorRelation | undefined,
                )
              }
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">선택</option>
              {DONOR_RELATION_LIST.map((r) => (
                <option key={r} value={r}>
                  {DONOR_RELATION_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {/* 증여가액 — 입력 시 자동 세액 재계산. hint = 합산·가산하는 값은 그 회차 과세가액 중 이번 회차분(상증법 §47① — 인수 채무 차감,
       *  이력 불러오기와 같은 값 · RO2612 남은 별건 2). 명의신탁 합산은 누적 아님 안내 유지. 영리법인 행은 총액 경로라 종전 hint. */}
      <CurrencyInput
        label="증여재산가액"
        value={gift.giftAmount > 0 ? String(gift.giftAmount) : ""}
        onChange={handleGiftAmountChange}
        required
        hint={
          !showGiftPhaseA
            ? isCorporate
              ? "증여 당시 평가액 (시가 기준)"
              : `증여 당시 평가액 (시가 기준) — ${PRIOR_GIFT_NET_AMOUNT_HINT}`
            : nomineeAggregation
              ? "그 회차에 증여(의제)받은 가액만 입력합니다. 누적 금액이 아닙니다."
              : PRIOR_GIFT_NET_AMOUNT_HINT
        }
      />

      {/* ⑤·⑦·§71 — 증여세 모드 전용. D2: 조특법 특례 회차는 §47 합산 제외 → 숨김.
       *  prefill(store commit)·userTouchedBaseTax는 이 Editor가 유지. */}
      {showGiftPhaseA && !gift.specialTreatmentType && (
        <GiftRowTaxBaseBlock gift={gift} set={set} onBaseTouched={() => setUserTouchedBaseTax(true)} />
      )}

      {/* [B] 과세표준 산정 방식 — 상속세 모드(showIsHeir) 전용.
       * 위치: 증여가액 다음, §53의2 직전 (§53 도출 직전 = 계산 로직 순서).
       * auto 복귀 시 marriageBirthDeduction 보존(초기화 금지). */}
      {showIsHeir && !isCorporate && (
        <GiftTaxBaseModeBlock
          gift={gift}
          set={set}
          groupName={`priorGiftTaxBaseInputMode-${index}`}
        />
      )}

      {/* [C] 증여 당시 미성년 토글 — 상속세 모드 + 자녀(lineal_descendant) 수증 시.
       * birthDate 있으면 자동 판정 안내만 표시, 없으면 토글.
       * doneeRelation=lineal_descendant: 피상속인 관점 자녀 = §53 직계존속 공제 대상.
       * 영리법인·증여세 모드는 미적용. */}
      {showIsHeir &&
        !isCorporate &&
        gift.doneeRelation === "lineal_descendant" && (() => {
          const matchedHeir = (heirs ?? []).find((h) => h.id === gift.doneeId);
          return (
            <MinorAtGiftToggleBlock
              gift={gift}
              set={set}
              heirBirthDate={matchedHeir?.birthDate}
            />
          );
        })()}

      {/* §53의2 혼인·출산 증여재산공제 — 상속세 모드 전용. 노출 조건(수증자 관계·증여일)은 블록 안 */}
      {showIsHeir && <GiftRowMarriageBirthBlock gift={gift} set={set} />}

      {/* 세액 입력란 — 자동계산(수정 가능). 영리법인은 §3의2② 산출세액 상당액, 그 외는 기납부 증여세.
       * userTouchedTax 미터치 시 giftAmount·doneeRelation 변경마다 자동 재계산. 수동 수정 시 고정.
       * ★ 진입 fallback(phase2-후속): 영리법인 cgct 미설정(undefined)이고 가액 있으면, onChange 트리거 없이도
       *   표시값을 autoComputePriorGiftTax로 derive (기존 데이터·진입 시점 빈칸 해소). store mirror 아님(표시 전용).
       *   계산 정합은 lib/calc/inheritance-api.ts API fallback이 동일 산식으로 보장(mirror 3중). */}
      {/* 기납부 증여세 — 상속세 모드 전용(§28 증여세액공제용).
       *  증여세 모드는 §58이 ⑦(computedTax)을 쓰므로 미사용 → 숨김. */}
      {!showGiftPhaseA && (() => {
        const corpNeedsFallback =
          isCorporate &&
          (gift.corporateGiftComputedTax === undefined ||
            gift.corporateGiftComputedTax <= 0) &&
          (gift.giftAmount ?? 0) > 0 &&
          !userTouchedTax;
        const taxValue = corpNeedsFallback
          ? autoComputePriorGiftTax(gift.giftAmount ?? 0, gift.doneeRelation, gift.giftDate)
          : isCorporate
            ? gift.corporateGiftComputedTax ?? 0
            : displayGiftTaxPaid;
        const showAutoBadge = !userTouchedTax && !historyTaxLocked && taxValue > 0 && specialDirectTaxReason === null;
        return (
          <div className="space-y-1">
            <CurrencyInput
              label={
                isCorporate
                  ? "⑩a 상속인외 증여세 산출세액"
                  : "기납부 증여세 (자동·수정 가능)"
              }
              value={taxValue > 0 ? String(taxValue) : ""}
              onChange={handleTaxAmountChange}
              hint={
                isCorporate
                  ? "영리법인 증여세는 비과세(§4의2③). §28 증여세액공제의 증여세 산출세액 상당액 — 증여일·증여재산가액·관계로 자동 산출(수정 가능)."
                  : "§28 증여세액공제 계산 — 증여일·증여재산가액·수증자 관계로 자동 산출(수정 가능). 이 증여 전 합산기간(10년, 1999.1.1. 전 증여는 5년) 안에 피상속인에게서 받은 앞 증여가 있으면 상속개시 10년 전 증여라도 함께 입력하세요. 앞 증여와 합산한 세액에서 앞 회차 세액을 뺀 값으로 계산합니다(서면4팀-1833)."
              }
            />
            {showAutoBadge && (
              <p className="text-caption text-emerald-700 dark:text-emerald-400">
                {gift.specialTreatmentType && !isCorporate
                  ? SPECIAL_PRIOR_AUTO_TAX_NOTE
                  : "🧮 자동계산 (증여재산가액 − 증여일의 §53 공제 → §56 세율 · 같은 수증자의 앞 증여가 있으면 합산 세액 − 앞 회차 세액). 직접 입력 시 자동 갱신 중지."}
              </p>
            )}
          </div>
        );
      })()}

      {/* §28① 단서 전단 — 증여세 부과제척기간 만료(국기법 §26의2④⑤) 시 증여세액공제 제외.
       *  상속세 모드·비영리법인 전용(영리법인은 증여세 비과세라 §28 대상 아님). */}
      {!showGiftPhaseA && !isCorporate && (
        <ToggleCard
          tone="amber"
          title="증여세 부과제척기간 만료 (증여세액공제 제외)"
          description="이 사전증여의 증여세 부과제척기간(국기법 §26의2④⑤ — 10년, 무신고·부정·거짓누락 15년)이 만료되어 증여세를 부과할 수 없는 경우 선택. 상증법 §28① 단서 전단에 따라 상속세 증여세액공제에서 제외됩니다(§13 상속재산 가산은 유지)."
          checked={gift.giftTaxTimeBarred === true}
          onCheckedChange={(v) => set({ giftTaxTimeBarred: v ? true : undefined })}
        />
      )}

      {/* 과세특례 구분 — §30의5·§30의6 해당 여부.
       * 증여세 모드(showGiftPhaseA): 기존 §47 합산 제외, 특례 스트림 분리 안내.
       * 상속세 모드(showSpecialType): §30의5⑨·§30의6⑤ — 기간 무관 가산 안내.
       * donor·⑤·⑦·할증·⑫ 블록(§47 카드)은 showGiftPhaseA 단독 유지(상속 모드 숨김).
       */}
      {(showGiftPhaseA || showSpecialType) && (
        <ToneCard tone="emerald" sectionNum="§30" title="이 사전증여의 조특법 과세특례 여부" bodyClassName="space-y-2">
          <RadioCardGroup<"none" | "startup" | "family_business">
            name={`priorGiftSpecialType-${index}`}
            tone="emerald"
            layout="inline"
            value={gift.specialTreatmentType ?? "none"}
            onChange={(v) => {
              const typePatch: Partial<PriorGift> = {
                specialTreatmentType: v === "none" ? undefined : (v as "startup" | "family_business"),
                // 특례 타입 초기화 시 priorSpecialTaxPaid도 초기화
                ...(v === "none" ? { priorSpecialTaxPaid: undefined } : {}),
              };
              // 상속세 모드 — 일반 산식 ↔ 특례 산식이 바뀌므로 기납부 증여세 자동값을 다시 계산한다.
              // 이력 채움 행·직접 입력값은 덮지 않는다 — 바꾸기 전 행으로 판정(수정하면 sourceCalculationId가 지워진다).
              const recompute =
                !showGiftPhaseA &&
                !isCorporate &&
                siblings !== undefined &&
                !gift.sourceCalculationId &&
                (!gift.giftTaxPaid || isAutoPriorGiftTax(siblings, index));
              set({ ...typePatch, ...(recompute ? computeTaxPatch({ ...gift, ...typePatch }) : {}) });
            }}
            options={[
              { value: "none", label: "일반 증여" },
              { value: "startup", label: "창업자금 §30의5" },
              { value: "family_business", label: "가업승계 §30의6" },
            ]}
          />
          <GiftRowSpecialNotices
            gift={gift}
            heirs={heirs}
            showGiftPhaseA={showGiftPhaseA}
            showSpecialType={showSpecialType}
            specialDirectTaxReason={specialDirectTaxReason}
            pre2020OtherDoneeNotice={pre2020OtherDoneeNotice}
          />
          {/* 기납부 특례세액 — 특례 타입 선택 시 노출 (증여세 모드: §30의5①후단 차감 / 상속세 모드: §30의5⑩ 공제 분자) */}
          {gift.specialTreatmentType && (
            <CurrencyInput
              label={
                showGiftPhaseA
                  ? "그 회차에 납부한 특례세액 (기납부 특례세액 차감용)"
                  : "기납부 증여세 (§30의5⑩ — 자동·수정 가능)"
              }
              value={
                showGiftPhaseA
                  ? (gift.priorSpecialTaxPaid && gift.priorSpecialTaxPaid > 0
                      ? String(gift.priorSpecialTaxPaid)
                      : "")
                  : (displayGiftTaxPaid > 0 ? String(displayGiftTaxPaid) : "")
              }
              onChange={(v) =>
                showGiftPhaseA
                  ? set({ priorSpecialTaxPaid: parseAmount(v) || undefined })
                  : (() => {
                      setUserTouchedTax(true);
                      set({ giftTaxPaid: parseAmount(v) });
                    })()
              }
              hint={
                showGiftPhaseA
                  ? "§30의5①후단 합산 시 기납부 특례세액 차감 (합산기준특례산출세액 − 기납부액 합계, 음수면 0)."
                  : "§30의5⑩ — 증여 당시 납부한 창업자금·가업승계 증여세액 (안분 없이 상속세 산출세액에서 직접 전액 공제, 초과환급 없음). 기납부 증여세 란에서 입력한 값과 동일합니다."
              }
            />
          )}
        </ToneCard>
      )}

      {/* 세대생략 할증 — 증여세 모드 전용, §30 다음 독립 배치 (구 §47 카드에서 분리).
       *  D2: 조특법 특례 회차는 §47 합산 제외 → 숨김. */}
      {showGiftPhaseA && !gift.specialTreatmentType && (
        <GiftRowGenerationSkipBlock gift={gift} set={set} />
      )}

      {/* 신고서 부표 1 (별지 제10호서식 부표 1) 표시 메타 — 800줄 분할로 GiftRowBesshiSection 추출 */}
      <GiftRowBesshiSection gift={gift} set={set} index={index} />

    </div>
  );
}
