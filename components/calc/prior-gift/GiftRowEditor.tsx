"use client";

/**
 * GiftRowEditor — 개별 사전증여 행 편집기.
 *
 * PriorGiftInput.tsx 800줄 분할 (PR Z, 2026-05-22).
 * 2-B (2026-05-29): 수증자(Heir) select 추가 — doneeId + isHeir 동시 동기화.
 * [B+C] 2026-06-07: 과세표준 산정 방식(B)·증여 당시 미성년 토글(C) 추가.
 *   sub-components: GiftTaxBaseModeBlock, MinorAtGiftToggleBlock (800줄 정책 준수).
 * 2026-12-11 (RO2612 별건 M): 수증자 드롭다운·상속 모드 세액 칸·§30 특례 카드를 GiftRowDoneeSelect·GiftRowInheritanceTaxField·GiftRowSpecialTypeCard로 분리(동작 변경 없음).
 */

import { useState } from "react";
import {
  CurrencyInput,
  parseAmount,
} from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import {
  GIFT_DONOR_LABELS,
  GIFT_DONOR_LIST,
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
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputeEditedPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { isReplaceablePriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftBaseTax } from "@/lib/calc/prior-gift-auto-tax";
import { isUserEnteredPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { priorGiftTaxSourceIsAuto } from "@/lib/calc/prior-gift-auto-tax";
import { restoreClearedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { priorGiftTaxSourceBeforeDoneeClear } from "@/lib/calc/prior-gift-auto-tax";
import { isInheritancePriorGiftMarriageBirthEligible } from "@/lib/calc/prior-gift-marriage-birth-rule";
import { isAutoPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { applySpecialPriorGiftTaxMigration } from "@/lib/calc/prior-gift-auto-tax";
import { specialPriorGiftDirectTaxReason } from "@/lib/calc/prior-gift-auto-tax";
import { familyBusinessPre2020OtherDoneeNotice } from "@/lib/calc/special-treatment-era-rule";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import { needsSameDonorAnswer } from "@/lib/tax-engine/gift-prior-aggregation";
import { GiftRowSameDonorBlock } from "@/components/calc/prior-gift/GiftRowSameDonorBlock";
import { GiftRowMarriageBirthBlock } from "@/components/calc/prior-gift/GiftRowMarriageBirthBlock";
import { GiftRowRoundMarriageBirthBlock } from "@/components/calc/prior-gift/GiftRowRoundMarriageBirthBlock";
import { roundMarriageBirthShouldClear } from "@/lib/calc/gift-round-marriage-birth";
import { MinorAtGiftToggleBlock } from "@/components/calc/prior-gift/MinorAtGiftToggleBlock";
import { GiftRowManualDoneeBlock } from "@/components/calc/prior-gift/GiftRowManualDoneeBlock";
import { isManualMinorAnswerRequired } from "@/lib/calc/prior-gift-manual-row-rule";
import { manualDoneeNameRequired } from "@/lib/calc/prior-gift-manual-row-rule";
import { GiftRowBesshiSection } from "@/components/calc/prior-gift/GiftRowBesshiSection";
import { GiftRowSpecialTypeCard } from "@/components/calc/prior-gift/GiftRowSpecialTypeCard";
import type { PriorGiftSpecialTypeOption } from "@/components/calc/prior-gift/GiftRowSpecialTypeCard";
import { GiftRowDoneeSelect } from "@/components/calc/prior-gift/GiftRowDoneeSelect";
import { GiftRowOtherParentBlock } from "@/components/calc/prior-gift/GiftRowOtherParentBlock";
import { GiftRowInheritanceTaxField } from "@/components/calc/prior-gift/GiftRowInheritanceTaxField";
import { GiftRowPre1999Notice } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { GiftRowDateNotice } from "@/components/calc/prior-gift/GiftRowDateNotice";
import { GiftRowTaxBaseBlock } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { GiftRowGenerationSkipBlock } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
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
  /** 증여세 모드 — 이번 증여가 §71 감면 농지(혼인·출산 칸 안내가 ⑧과 같은 판정) */
  currentFarmland?: boolean;
  /** 증여세 모드 — ㉯를 비운 감면 농지 단독 회차에서 계산에 쓰는 과세부분(`priorRowsForCurrentRound`) */
  derivedFarmlandPortion?: number;
  /** 증여세 모드 — 이 행이 겹쳐 쌓이지 않는 합산(재산세과-602)의 합산 회차: 「그 회차 납부세액공제」 칸을 연다 */
  needsRoundPriorTaxCredit?: boolean;
  /** 증여세 모드 — 이 행이 역산 공제가 한도보다 작은 탈락 회차: 「그 회차 증여세 과세가액」 칸을 연다 */
  needsRoundGiftTaxableValue?: boolean;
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
  currentFarmland = false,
  derivedFarmlandPortion,
  needsRoundPriorTaxCredit = false,
  needsRoundGiftTaxableValue = false,
  currentDeathDate,
}: GiftRowEditorProps) {
  const set = (patch: Partial<PriorGift>) => onUpdate({ ...gift, ...patch });

  // 세액 입력란(giftTaxPaid·corporateGiftComputedTax 공통) 사용자 수동 수정 여부 — 자동 덮어쓰기 차단.
  // 카드-local useState (showAutoBadge가 render에 영향 → ref 아닌 state. useEffect→store 미러링 아님).
  // 대화상자를 닫으면 언마운트돼 초기화되므로 초기값은 저장값 판정(지연 초기화) — 다시 열어도 직접 친 값을 덮지 않는다(RO2612 별건 L1).
  const [userTouchedTax, setUserTouchedTax] = useState(() =>
    !showGiftPhaseA && (siblings && index < siblings.length ? isUserEnteredPriorGiftTax(siblings, index, heirs) : isUserEnteredPriorGiftTax([gift], 0, heirs)),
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
  // 수증자 선택이 관계를 상속인 기준으로 바꾸는 것은 수정으로 보지 않는다(`hasUserEditedFields`). 이력에서 불러온 영리법인 행도 같다 —
  // 법인 상속인을 고르기만 해서는 이력 ⑩a를 단건 추정값으로 덮지 않고 「자동계산」 안내도 붙이지 않는다(사용자 결정 M-3).
  // 예외: 같은 법인 행이 둘 이상이면 목록 갱신이 합산값으로 다시 계산하고 auto 표지를 붙인다(N-36 `isRecomputedCorporateHistoryRow`).
  // 영리법인 ↔ 일반 수증자 전환은 그 칸이 쓰이지 않게 되므로 잠그지 않는다(computeTaxPatch force).
  const historyTaxLocked = Boolean(gift.sourceCalculationId);
  // 상속 모드 자동 산식이 쓴 세액 칸 표지 — 증여 모드 행에는 쓰지 않는다(RO2612 별건 M)
  const autoSource: Partial<PriorGift> = showGiftPhaseA ? {} : { priorGiftTaxSource: "auto" };

  /**
   * 자동계산 세액 patch (mirror) — userTouchedTax 미터치 시에만 적용. force: 영리법인 ↔ 일반 수증자 전환 — 직접 친 칸(giftTaxPaid·⑩a)이 쓰이지 않게 되므로 정리·자동값을 적용(별건 L1 리뷰).
   *   영리법인: corporateGiftComputedTax(§3의2② 산출세액 상당액)·giftTaxPaid=0·giftTaxBase=undefined
   *   그 외(상속인·수유자·비영리법인): giftTaxPaid
   */
  function computeTaxPatch(next: PriorGift, force = false): Partial<PriorGift> {
    if (userTouchedTax && !force) return {};
    if (historyTaxLocked && (next.beneficiaryType === "corporate") === isCorporate && !hasUserEditedFields(gift, next)) return {};
    // 같은 수증자 앞 증여가 목록에 있으면 §47② 합산 세액 − 앞 회차 세액 (서면4팀-1833)
    const tax = siblings
      ? autoComputeEditedPriorGiftTax(siblings, index, next, heirs)
      : autoComputePriorGiftTax(next.giftAmount ?? 0, next.doneeRelation, next.giftDate, next.marriageBirthDeduction);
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
        ...autoSource,
      };
    }
    return { giftTaxPaid: tax, ...autoSource };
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
   * 상속 모드는 가액을 고칠 때와 같은 규칙이다: 직접 친 세액(userTouchedTax)만 지키고, 이력에서 불러온 세액·과세표준도 다시 계산한다
   * (세액공제 리뷰 N-40, 사용자 결정 2026-12-28). 날짜를 치는 중(빈 값)에도 auto 표지를 남겨야 완성된 날짜에서 다시 계산한다.
   * 세액은 과세표준을 「자동 도출」로 되돌린 행으로 계산한다 — 옛 과세표준이 남으면 §53 공제 상한으로 쓰여 한 번에 친 날짜만 값이 달라진다.
   * 증여 모드는 이력에서 채운 행과, 어느 시기의 추정값도 아닌 값(신고서에서 옮긴 값)을 덮지 않는다. 가액 경로와 달리 자동 채움 표지
   * (baseTaxPrefilled)를 보지 않는다 — 낡은 자동 채움 값은 ⑧ 조건 3이 막고 그 안내대로 가액을 다시 입력하면 갱신(의도된 차이, 별건 L1).
   */
  function handleGiftDateChange(giftDate: string) {
    // 증여일이 2024.1.1. 전이 되면 「그 회차 혼인·출산 공제액」 칸이 사라지므로 같은 onChange에서 비운다(useEffect 미러링 아님)
    const clearRound = roundMarriageBirthShouldClear({ ...gift, giftDate }) ? { roundMarriageBirthDeduction: undefined } : {};
    const next = { ...gift, giftDate, ...clearRound };
    if (!showGiftPhaseA) {
      if (giftDate === gift.giftDate) return;
      const tax: Partial<PriorGift> = userTouchedTax
        ? {}
        : { priorGiftTaxSource: "auto", ...(giftDate ? computeTaxPatch({ ...next, ...staleTaxBaseReset }) : {}) };
      set({ giftDate, ...clearRound, ...staleTaxBaseReset, ...tax });
      return;
    }
    const replaceable =
      Boolean(giftDate) && !gift.sourceCalculationId && isReplaceablePriorGiftBaseTax(gift, gift.donor, gift.giftAmount ?? 0);
    set({ giftDate, ...clearRound, ...(replaceable ? computeBaseTaxPatch(next) : {}) });
  }

  // ============================================================
  // 수증자 select onChange — doneeId·isHeir·beneficiaryType·doneeRelation 4필드 + 자동계산 단일 set
  // (useEffect → store 미러링 금지 정책 준수).
  // ============================================================
  function handleDoneeSelect(heirId: string) {
    if (!heirId) {
      // "선택 안 함" → doneeId 제거, 나머지 기존값 유지 (수동 경로 복귀). 지우기 전 목록으로 옛 저장분 자동값에 auto 표지(사용자 결정 M-1).
      const inList = siblings !== undefined && index < siblings.length;
      const before = inList ? siblings.map((g, i) => (i === index ? gift : g)) : [gift];
      set({ doneeId: undefined, ...(showGiftPhaseA ? {} : priorGiftTaxSourceBeforeDoneeClear(before, inList ? index : 0, heirs)) });
      return;
    }
    const selectedHeir = (heirs ?? []).find((h) => h.id === heirId);
    if (!selectedHeir) {
      set({ doneeId: heirId });
      return;
    }
    const corePatch: Partial<PriorGift> = {
      doneeId: heirId,
      // 수증자를 고르면 수동 행 이름은 쓰이지 않는다(묶음 키는 doneeId) — 숨은 값이 남지 않게 같은 patch에서 비운다
      manualDoneeName: undefined,
      isHeir: deriveIsHeirFromHeir(selectedHeir, heirs ?? []),
      beneficiaryType: deriveBeneficiaryTypeFromHeir(selectedHeir, heirs ?? []),
      doneeRelation: deriveDoneeRelationFromHeir(selectedHeir),
    };
    const crossesCorporate = (corePatch.beneficiaryType === "corporate") !== isCorporate;
    if (crossesCorporate) setUserTouchedTax(false);
    // §53 관계가 달라지면 링크 없는 행의 과세표준은 옛 관계 기준이다 — 관계를 직접 고치는 경로와 같이 되돌린다(K4-1).
    // 이력 행은 과세표준·세액이 이력의 한 짝이라 지킨다(결정 1-1). 법인 ↔ 일반 전환은 그 짝이 쓰이지 않으므로 되돌린다.
    // 관계 미입력 수유자·비영리법인은 법인과 똑같이 §53 관계가 없어, 전환은 관계 비교와 따로 본다.
    const keepsHistoryPair = historyTaxLocked && !crossesCorporate;
    const relationMoved = corePatch.doneeRelation !== gift.doneeRelation || crossesCorporate;
    const baseReset = relationMoved && !keepsHistoryPair ? staleTaxBaseReset : {};
    set({
      ...corePatch,
      ...marriageBirthCleanup(corePatch.doneeRelation),
      ...baseReset,
      ...computeTaxPatch({ ...gift, ...baseReset, ...corePatch }, crossesCorporate),
    });
  }

  // 상속세 모드 — 모드 없이 남은 과세표준(이력 불러오기·옛 저장분)은 불러올 때의 가액 기준이다. 가액·관계·증여일을 고치는 같은 onChange에서
  // 「자동 도출」 라디오와 같은 patch로 되돌린다(판정은 수정 전 gift · 「직접 입력」 모드 값은 유지 — RO2612 남은 별건 4 K4-1).
  // 영리법인 행은 모드와 무관하게 과세표준과 모드를 함께 비운다(RO2612 별건 N, 사용자 결정 N-1로 K4-1 범위를 넓힘). 영리법인 증여에는
  // §53 공제가 없어(§53 「거주자가 … 증여를 받은 경우」, 거주자는 사람 — §2 8호) 과세표준 상당액은 가액이다(§55①4호,
  // 감정평가 수수료가 없는 경우). ⑩a를 직접 친 행은 computeTaxPatch가 조기 반환해 영리법인 분기가 돌지 않으므로 여기서 비운다.
  // 영리법인 행에는 모드 라디오·과세표준 칸이 없다(GiftTaxBaseModeBlock 게이트) — 옛 저장분에 남은 「직접 입력」 모드도 함께 지운다(IG-065).
  // 과세표준 없이 모드만 남은 행(IG-065 전 자연인 「직접 입력」 행을 법인으로 바꾼 저장분)도 지운다 — 남으면 ⑧ 「직접 입력 모드」에 막힌다.
  // 불변식: 영리법인 patch는 computeTaxPatch 영리법인 분기의 giftTaxBase·priorGiftTaxBaseInputMode 정리와 같아야 한다.
  // 엔진 입력의 영리법인 과세표준은 이 편집기를 거치지 않은 행도 ④ 정제본(`applyCorporateGiftTaxBase`)이 가액으로 정리한다(별건 Q) — 여기는 store 값을 맞춘다.
  const staleTaxBaseReset: Partial<PriorGift> = showGiftPhaseA
    ? {}
    : isCorporate
      ? gift.giftTaxBase != null || gift.priorGiftTaxBaseInputMode !== undefined
        ? { giftTaxBase: undefined, priorGiftTaxBaseInputMode: undefined }
        : {}
      : gift.giftTaxBase != null && gift.priorGiftTaxBaseInputMode === undefined
        ? { priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined }
        : {};

  // 증여재산가액 onChange — 가액 반영 후 자동 세액 재계산 (단일 set)
  //   증여세 모드: ⑤·⑦ prefill(store commit) / 상속세 모드: 기납부 증여세 자동계산
  function handleGiftAmountChange(v: string) {
    const giftAmount = parseAmount(v);
    // 상속 모드 — 같은 금액(콤마째 붙여넣기 등)은 수정이 아니다. 과세표준을 비우면 이력 잠금이 풀려 이력 세액이 자동값으로 덮인다
    if (!showGiftPhaseA && giftAmount === gift.giftAmount) return;
    // 세액은 과세표준을 「자동 도출」로 되돌린 행으로 계산한다(증여일 경로와 같다) — 옛 과세표준이 남으면 §53 공제 상한으로 쓰여
    // 붙여넣기처럼 한 번에 바꾼 가액만 값이 달라진다.
    const next = { ...gift, ...staleTaxBaseReset, giftAmount };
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
      ...computeTaxPatch({ ...gift, ...staleTaxBaseReset, doneeRelation: rel }),
    });
  }

  // 특례 행에 남은 예전 일반 산식 자동값은 특례 자동값으로 표시한다 — ④ buildInput과 같은 헬퍼(store 불변, 결정 2-2 ②).
  // 직접 친 값(userTouchedTax)은 그대로 표시한다 — ④도 manual 표지 행은 바꾸지 않아 칸 = 계산 값(RO2612 별건 O)
  const displayGiftTaxPaid =
    siblings && !userTouchedTax && index < siblings.length
      ? restoreClearedPriorGiftTaxes(applySpecialPriorGiftTaxMigration(siblings.map((g, i) => (i === index ? gift : g))), heirs)[index].giftTaxPaid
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
  // 표지: 친 값(0 포함 — §54 재해손실공제로 0원인 회차) → manual, 빈칸 → auto(입력 중에는 채우지 않고 칸을 벗어날 때 자동값 복귀 —
  // `handleTaxAmountBlur`). 영리법인 ⑩a는 0도 auto(0원 복원 — 결정 L1).
  function handleTaxAmountChange(v: string) {
    setUserTouchedTax(true);
    const amount = parseAmount(v);
    const priorGiftTaxSource = (isCorporate ? amount > 0 : v.trim() !== "") ? "manual" : "auto";
    set(isCorporate ? { corporateGiftComputedTax: amount, priorGiftTaxSource } : { giftTaxPaid: amount, priorGiftTaxSource });
  }

  // 지운 채 칸을 벗어나면 자동값으로 되돌린다. 영리법인 ⑩a는 수동 플래그만 풀면 진입 fallback이 표시된다
  function handleTaxAmountBlur() {
    const value = isCorporate ? gift.corporateGiftComputedTax : gift.giftTaxPaid;
    if (showGiftPhaseA || gift.priorGiftTaxSource !== "auto" || value) return;
    setUserTouchedTax(false);
    if (isCorporate) return;
    const inList = siblings !== undefined && index < siblings.length;
    const list = inList ? siblings.map((g, i) => (i === index ? gift : g)) : [gift];
    const giftTaxPaid = restoreClearedPriorGiftTaxes(list, heirs)[inList ? index : 0].giftTaxPaid;
    if (giftTaxPaid) set({ giftTaxPaid });
  }

  // §30 과세특례 구분 라디오 onChange
  function handleSpecialTypeChange(v: PriorGiftSpecialTypeOption) {
    const typePatch: Partial<PriorGift> = {
      specialTreatmentType: v === "none" ? undefined : v,
      // 특례 타입 초기화 시 priorSpecialTaxPaid도 초기화 · 가업승계가 아니면 영위기간 칸이 사라진다
      ...(v === "none" ? { priorSpecialTaxPaid: undefined } : {}),
      ...(v !== "family_business" ? { familyBusinessYears: undefined } : {}),
      ...(v !== "startup" ? { startupNewHiresAtLeast10: undefined } : {}),
      // 특례 행에는 혼인·출산 증여재산공제가 없다(칸이 사라진다) — 같은 onChange에서 비운다
      ...(v !== "none" ? { roundMarriageBirthDeduction: undefined } : {}),
      // 특례 행은 이름으로 묶지 않는다(§30의5·§30의6 — priorGiftDoneeKey 범위 밖) — 같은 onChange에서 비운다
      ...(v !== "none" ? { manualDoneeName: undefined } : {}),
    };
    // 상속세 모드 — 일반 산식 ↔ 특례 산식이 바뀌므로 기납부 증여세 자동값을 다시 계산한다.
    // 이력 채움 행·직접 입력값은 덮지 않는다 — 바꾸기 전 행으로 판정(수정하면 sourceCalculationId가 지워진다).
    const recompute =
      !showGiftPhaseA &&
      !isCorporate &&
      siblings !== undefined &&
      !gift.sourceCalculationId &&
      (!gift.giftTaxPaid || (priorGiftTaxSourceIsAuto(gift) ?? isAutoPriorGiftTax(siblings, index, heirs)));
    set({ ...typePatch, ...(recompute ? computeTaxPatch({ ...gift, ...typePatch }) : {}) });
  }

  // 특례 행 세액 칸 onChange — 증여세 모드: 그 회차 납부 특례세액 / 상속세 모드: 기납부 증여세(수동 수정 → 자동 덮어쓰기 차단)
  function handleSpecialTaxChange(v: string) {
    if (showGiftPhaseA) {
      set({ priorSpecialTaxPaid: parseAmount(v) || undefined });
      return;
    }
    setUserTouchedTax(true);
    set({ giftTaxPaid: parseAmount(v), priorGiftTaxSource: v.trim() !== "" ? "manual" : "auto" });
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
              // 직계존속이 아닌 증여자로 바꾸면 「그 회차 혼인·출산 공제액」 칸이 사라지므로 같은 onChange에서 비운다
              const clearRound = roundMarriageBirthShouldClear({ ...gift, donor })
                ? { roundMarriageBirthDeduction: undefined }
                : {};
              set({
                donor,
                sameDonorAsCurrent: undefined,
                ...(donor ? {} : { donorDeceasedDate: undefined }),
                ...clearRound,
                ...computeBaseTaxPatch({ ...gift, donor, ...clearRound }),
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
      {showIsHeir && (heirs ?? []).length > 0 && (
        <GiftRowDoneeSelect gift={gift} heirs={heirs ?? []} onSelect={handleDoneeSelect} />
      )}

      {/* 수동 경로(상속세 모드·수증자 미선택) — 수증자 이름 → 상속인에게 증여(§13 게이트) → 수증인과의 관계(§53). 관계 선택 시 자동계산(P6 경로2).
       *  이름은 같은 수증자 회차끼리 §53·§53의2 한도 통산 키(사용자 결정 2026-12-16) — 바꾸면 같은 onChange에서 이 행 자동 기납부를 다시 계산하고,
       *  같은 이름 다른 행은 목록 갱신(refreshAggregatedPriorGiftTaxes)이 따라온다. */}
      {showIsHeir && !isCorporate && !gift.doneeId && (
        <GiftRowManualDoneeBlock
          gift={gift}
          index={index}
          list={siblings && index < siblings.length ? siblings.map((g, i) => (i === index ? gift : g)) : [gift]}
          heirs={heirs ?? []}
          deathDate={currentDeathDate}
          onNameChange={(name) => set({ manualDoneeName: name, ...computeTaxPatch({ ...gift, manualDoneeName: name }) })}
          onIsHeirChange={(v) => set({ isHeir: v, beneficiaryType: v ? "heir" : "legatee" })}
          onRelationChange={handleManualRelationChange}
        />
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
      {/* §13③ — 합산배제증여재산은 상속세 과세가액에 가산하지 않는다. 직접 입력 행은 가려낼 수 없어 안내로 알린다 */}
      {showIsHeir && (
        <p className="text-xs text-muted-foreground" data-testid="prior-gift-aggregation-excluded-note">
          ※ 상장·합병상장 이익(상증법 §41의3·§41의5) 같은 합산배제증여재산(§47①)은 넣지 않습니다(§13③). 증여 시기에 따라
          합산배제가 아니었던 항목도 있으니 확인하세요.
        </p>
      )}

      {/* 그 회차 혼인·출산 공제액(부표 3 ⑨) — 증여세 모드 전용. 노출 조건(2024.1.1. 이후·직계존속 증여자·비특례)은 블록 안.
       *  ⑤·⑦ 자동 채움이 이 값을 읽으므로 같은 onChange에서 prefill을 다시 계산한다(userTouchedBaseTax 미터치 시만). */}
      {showGiftPhaseA && (
        <GiftRowRoundMarriageBirthBlock
          gift={gift}
          derivedFarmlandPortion={derivedFarmlandPortion}
          set={(patch) => set({ ...patch, ...computeBaseTaxPatch({ ...gift, ...patch }) })}
          currentDonor={currentDonor}
          currentGiftDate={currentGiftDate}
          nomineeAggregation={nomineeAggregation}
          currentFarmland={currentFarmland}
        />
      )}

      {/* ⑤·⑦·§71 — 증여세 모드 전용. D2: 조특법 특례 회차는 §47 합산 제외 → 숨김.
       *  prefill(store commit)·userTouchedBaseTax는 이 Editor가 유지. */}
      {showGiftPhaseA && !gift.specialTreatmentType && (
        <GiftRowTaxBaseBlock
          gift={gift}
          derivedFarmlandPortion={derivedFarmlandPortion}
          set={set}
          onBaseTouched={() => setUserTouchedBaseTax(true)}
          needsRoundPriorTaxCredit={needsRoundPriorTaxCredit}
          needsRoundGiftTaxableValue={needsRoundGiftTaxableValue}
        />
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
              // 증여 당시 미성년 여부는 그 회차 §53 한도(기납부 증여세)를 바꾼다 — 같은 onChange에서 자동 기납부 재계산(사용자 결정 2026-12-16)
              set={(patch) => set({ ...patch, ...computeTaxPatch({ ...gift, ...patch }) })}
              heirBirthDate={matchedHeir?.birthDate}
              manual={!gift.doneeId}
              groupName={`doneeWasMinorAtGift-${index}`}
              answerRequired={(() => {
                if (gift.doneeId) return false;
                const inList = siblings !== undefined && index < siblings.length;
                const list = inList ? siblings.map((g, i) => (i === index ? gift : g)) : [gift];
                if (!isManualMinorAnswerRequired(list, inList ? index : 0, undefined)) return false;
                return manualDoneeNameRequired(list) ? "all" : "inWindow";
              })()}
            />
          );
        })()}

      {/* §53의2 혼인·출산 증여재산공제 — 상속세 모드 전용. 노출 조건(수증자 관계·증여일)은 블록 안 */}
      {/* §53의2 공제는 그 회차 증여세(§28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」)를 바꾼다 — 같은 onChange에서 자동 기납부 재계산 */}
      {showIsHeir && (
        <GiftRowMarriageBirthBlock gift={gift} set={(patch) => set({ ...patch, ...computeTaxPatch({ ...gift, ...patch }) })} />
      )}

      {!showGiftPhaseA && (
        <GiftRowOtherParentBlock
          gift={gift}
          index={index}
          siblings={siblings}
          set={(patch) => set({ ...patch, ...computeTaxPatch({ ...gift, ...patch }) })}
        />
      )}

      {/* 세액 입력란 — 자동계산(수정 가능). 영리법인은 §3의2② 산출세액 상당액, 그 외는 기납부 증여세(§28 증여세액공제용).
       * userTouchedTax 미터치 시 giftAmount·doneeRelation 변경마다 자동 재계산. 수동 수정 시 고정.
       * 상속세 모드 전용 — 증여세 모드는 §58이 ⑦(computedTax)을 쓰므로 숨김. 진입 fallback은 GiftRowInheritanceTaxField. */}
      {!showGiftPhaseA && (
        <GiftRowInheritanceTaxField
          gift={gift}
          userTouchedTax={userTouchedTax}
          historyTaxLocked={historyTaxLocked && !(isCorporate && gift.priorGiftTaxSource === "auto")}
          displayGiftTaxPaid={displayGiftTaxPaid}
          specialDirectTaxReason={specialDirectTaxReason}
          corporateFallbackTax={
            !isCorporate
              ? 0
              : siblings && index < siblings.length
                ? autoComputePriorGiftTaxInList(siblings.map((g, i) => (i === index ? gift : g)), index, heirs)
                : autoComputePriorGiftTax(gift.giftAmount ?? 0, gift.doneeRelation, gift.giftDate)
          }
          onChange={handleTaxAmountChange}
          onBlur={handleTaxAmountBlur}
        />
      )}

      {/* §28① 단서 전단 — 증여세 부과제척기간 만료(국기법 §26의2④⑤) 시 증여세액공제 제외.
       *  상속세 모드 전용. 영리법인 행도 같다(사용자 결정 2026-12-13 — 집행기준 28-0-2 ②는 사전증여재산 전체에 대한 문장). */}
      {!showGiftPhaseA && (
        <ToggleCard
          tone="amber"
          title="증여세 부과제척기간 만료 (증여세액공제 제외)"
          description="이 사전증여의 증여세 부과제척기간(국기법 §26의2④⑤ — 10년, 무신고·부정·거짓누락 15년)이 만료되어 증여세를 부과할 수 없는 경우 선택. 상증법 §28① 단서 전단에 따라 상속세 증여세액공제에서 제외됩니다(§13 상속재산 가산은 유지)."
          checked={gift.giftTaxTimeBarred === true}
          onCheckedChange={(v) => set({ giftTaxTimeBarred: v ? true : undefined })}
        />
      )}

      {/* §58① 단서 — 증여세 모드. 같은 필드(giftTaxTimeBarred)를 증여세 계산 시점 기준으로 쓴다(엔진 gift-prior-aggregation.ts·
       *  gift-special-prior-credit.ts). 합산(§47②·조특법 §30의5① 후단)은 그대로, 그 회차 세액만 납부세액공제에서 뺀다. */}
      {showGiftPhaseA && (
        <ToggleCard
          tone="amber"
          title="증여세 부과제척기간 만료 (납부세액공제 제외)"
          description={`이 회차 증여세가 부과되지 않은 채 부과제척기간(국기법 §26의2④ — 10년, 무신고·부정행위·거짓·누락신고 15년. ⑤에 해당하면 과세관청이 안 날부터 1년)이 지났으면 선택하세요. ${GIFT.PRIOR_TAX_CREDIT_PROVISO}에 따라 이 회차 세액은 이번 증여세 납부세액공제에서 빼고, 합산은 그대로 합니다. 이미 신고·결정된 회차는 해당하지 않습니다.`}
          checked={gift.giftTaxTimeBarred === true}
          onCheckedChange={(v) => set({ giftTaxTimeBarred: v ? true : undefined })}
          data-testid="gift-prior-time-barred-toggle"
        />
      )}

      {/* 과세특례 구분 — §30의5·§30의6 해당 여부.
       * 증여세 모드(showGiftPhaseA): 기존 §47 합산 제외, 특례 스트림 분리 안내.
       * 상속세 모드(showSpecialType): §30의5⑨·§30의6⑤ — 기간 무관 가산 안내.
       * donor·⑤·⑦·할증·⑫ 블록(§47 카드)은 showGiftPhaseA 단독 유지(상속 모드 숨김).
       */}
      {(showGiftPhaseA || showSpecialType) && (
        <GiftRowSpecialTypeCard
          gift={gift}
          index={index}
          heirs={heirs}
          showGiftPhaseA={showGiftPhaseA}
          showSpecialType={showSpecialType}
          specialDirectTaxReason={specialDirectTaxReason}
          pre2020OtherDoneeNotice={pre2020OtherDoneeNotice}
          displayGiftTaxPaid={displayGiftTaxPaid}
          deathDate={currentDeathDate}
          onTypeChange={handleSpecialTypeChange}
          onSpecialTaxChange={handleSpecialTaxChange}
          onSpecialTaxBlur={handleTaxAmountBlur}
          onFamilyBusinessYearsChange={(familyBusinessYears) => set({ familyBusinessYears })}
          onStartupNewHiresChange={(startupNewHiresAtLeast10) => set({ startupNewHiresAtLeast10 })}
        />
      )}

      {/* 세대생략 할증 — 증여세 모드 전용, §30 다음 독립 배치 (구 §47 카드에서 분리).
       *  D2: 조특법 특례 회차는 §47 합산 제외 → 숨김. */}
      {showGiftPhaseA && !gift.specialTreatmentType && (
        <GiftRowGenerationSkipBlock gift={gift} set={set} />
      )}

      {/* 신고서 부표 1 (별지 제10호서식 부표 1) 표시 메타 — 800줄 분할로 GiftRowBesshiSection 추출 */}
      <GiftRowBesshiSection gift={gift} set={set} index={index} forInheritance={showIsHeir} />

    </div>
  );
}
