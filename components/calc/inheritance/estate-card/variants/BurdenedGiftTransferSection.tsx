"use client";

/**
 * BurdenedGiftTransferSection — 부담부증여 양도소득세 함께 계산 입력 섹션
 *
 * 설계: docs/02-design/features/gift-burdened-transfer-tax.ui.design.md §1
 * 위치: EstateBodyRealEstate.tsx §47③ 안내 이후 (mode==="gift" && assumedDebtForGift>0)
 *
 * 정책:
 *   - feedback_three_state_optional_mode_toggle: burdenedGiftTransferTax !== undefined = ON
 *   - mirror-pattern: onChange 핸들러로 동기화 (useEffect→store 미러링 금지)
 *   - feedback_dialog_data_discard_confirm: OFF 전환 시 shadcn Dialog (window.confirm 금지)
 *   - feedback_land_price_lookup_field: land 개별공시지가는 조회+연도선택+단가×면적 총액계산을 갖춘
 *     위젯 필수. 여기서는 `StandardPriceInput`(area-mode)을 쓴다 — store에 «총액»을 넣어야 하는데
 *     `LandPriceLookupField`는 단가 콜백만 주기 때문이다(형제: EstateBodySupplementaryValuation).
 *   - feedback_no_silent_apportion_fallback: 미입력=차단 (validate에서 처리)
 *   - feedback_tailwind_static_tone_mapping: 정적 클래스 매핑
 */

import { nblSurchargeText } from "@/lib/tax-engine/data/nbl-surcharge-rate-history";
import { useState } from "react";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { DateInput } from "@/components/ui/date-input";
import { ValuationModeSection } from "./BurdenedGiftValuationModeSection";
import { NblDesignatedAreaQuestion } from "@/components/calc/transfer/nbl/NblDesignatedAreaQuestion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";
import { dateToStr, strToDate } from "./burdened-gift-dates";
import { HousingFieldSet } from "./BurdenedGiftHousingFieldSet";
import { BurdenedGiftReceivedByGiftField } from "./BurdenedGiftReceivedByGiftField";
import type { BurdenedTransferContext } from "./types";
import { InheritedSameHouseholdField } from "@/components/calc/transfer/InheritedSameHouseholdField";
import { giftBurdenedInheritanceSlice } from "@/lib/calc/gift-burdened-one-house";
import { giftBurdenedValuationBasis } from "@/lib/calc/gift-burdened-valuation-basis";
import { giftBgPreDeemedUsesThreeWay } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPreDeemedInScope } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPre1990LandApplies } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPre1990LandStd } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgPre1990Slice } from "@/lib/calc/gift-burdened-pre-deemed";
import { giftBgCommercial164Std } from "@/lib/calc/gift-burdened-pre-deemed";
import { BurdenedGiftCommercial164Fields } from "./BurdenedGiftCommercial164Fields";
import { Pre1990LandValuationInput } from "@/components/calc/inputs/Pre1990LandValuationInput";


/** housing 전용 1세대1주택 후속 입력(E-1 후속)을 비운 patch — 주택 여부를 끌 때 함께 비운다 */
const CLEARED_ONE_HOUSE_FOLLOWUPS: Partial<BurdenedGiftTransferTaxInput> = {
  surchargeReliefHouse: undefined,
  filedFrom2027: undefined,
  provisoReason: undefined,
  provisoDepartureDate: undefined,
  provisoDepartureOnlyHouse: undefined,
  provisoExpropriationDate: undefined,
  provisoBusinessApprovalDate: undefined,
  provisoPreContractNoHouse: undefined,
  proviso4hoBusinessRegDate: undefined,
  proviso4hoRentalRegDate: undefined,
  proviso4hoRegulatedOneHouse: undefined,
  proviso4hoStatus: undefined,
  proviso4hoDuringMandatory: undefined,
  proviso4hoRentOver5: undefined,
  proviso4hoRentOver5ContractDate: undefined,
  proviso4hoGiftSeparated: undefined,
  finalHouseRestartHistory: undefined,
  finalHouseRestartDisposals: undefined,
  // E-1 잔여 D — 상속받은 주택의 §154⑧3호 동일세대 통산(주택 전용). 원인·피상속인 취득일(§104②1호)은
  //   비주택 건물에도 같은 위젯으로 남으므로 비우지 않는다(E-1 한계 G1).
  decedentSameHouseholdBeforeInheritance: undefined,
  decedentCohabitationHoldingStartDate: undefined,
  decedentCohabitationResidenceMonths: undefined,
  // E-1 잔여 C — §155⑳ 거주주택 특례
  rentalHousingException: undefined,
  // E-1 한계 G2 — §155의3 상생임대주택
  winWinRentalSpecial: undefined,
  winWinRentalContractDate: undefined,
  winWinRentalIncreaseRatePct: undefined,
  winWinRentalPriorLeaseMonths: undefined,
  winWinRentalLeaseMonths: undefined,
  winWinRentalLeaseEndDate: undefined,
  // E-1 한계 G4 — §155④⑤ 합가
  marriageDate: undefined,
  parentalCareMergeDate: undefined,
  parentalCareParentAge: undefined,
  isFirstTransferredInMerge: undefined,
  // 받는 사람의 세대 — 1세대1주택 의제 판정 전용
  doneeSameHousehold: undefined,
};

/** 초기 빈 객체 — 토글 ON 시 생성 */
function createEmptyBgt(): BurdenedGiftTransferTaxInput {
  return {
    acquisitionDate: undefined as unknown as Date,
    standardPriceAtAcquisition: 0,
    // K-4/K-5 — 평가방식·양도 시 시가는 증여세 평가에서 파생한다(1h-G1-2): `valuationMode`·`marketValueAtTransfer`·
    // `landStdPriceAtTransfer`(옛 독립 입력)는 새 기록에 쓰지 않는다. 시가 평가일 때의 산정방식·실지취득가액·실비만 입력받는다.
    acquisitionMethod: undefined,
    actualAcquisitionTotal: undefined,
    presumedAcquisitionTotal: undefined,
    presumedExtensionAppraisal: undefined,
    capitalExpenditure: undefined,
    transferExpense: undefined,
    // §114조의2 신축·증축 가산세 (K-5 + 건물 전용)
    isSelfBuilt: undefined,
    buildingType: undefined,
    constructionDate: undefined,
    extensionFloorArea: undefined,
    extensionStdPriceAtAcquisition: undefined,
  };
}

/** 이미 값이 입력된 상태인지 (OFF 전환 시 경고 표시 여부) */
function hasData(bgt: BurdenedGiftTransferTaxInput): boolean {
  return (
    !!bgt.acquisitionDate ||
    bgt.standardPriceAtAcquisition > 0 ||
    bgt.isHousing !== undefined ||
    bgt.isOneHousehold !== undefined ||
    bgt.isPartialOwnershipGift === true ||
    bgt.acquisitionCause === "inheritance" ||
    bgt.receivedByGift === true ||
    bgt.doneeSameHousehold !== undefined ||
    (bgt.reportedValueAtInheritance ?? 0) > 0 ||
    bgt.preDeemedClauseAUnconfirmed === true ||
    bgt.pre1990Enabled === true ||
    bgt.rentalHousingException?.applyException === true ||
    bgt.winWinRentalSpecial === true ||
    !!bgt.marriageDate ||
    !!bgt.parentalCareMergeDate ||
    !!bgt.residencePeriodMonths ||
    !!bgt.householdHousingCount ||
    !!bgt.householdRightCount ||
    bgt.surchargeReliefHouse !== undefined ||
    bgt.filedFrom2027 !== undefined ||
    bgt.acquisitionMethod !== undefined ||
    !!bgt.actualAcquisitionTotal ||
    !!bgt.presumedAcquisitionTotal ||
    !!bgt.presumedExtensionAppraisal ||
    !!bgt.capitalExpenditure ||
    !!bgt.transferExpense ||
    bgt.isSelfBuilt === true ||
    !!bgt.constructionDate ||
    (bgt.extensionFloorArea ?? 0) > 0 ||
    bgt.extensionStdPriceAtAcquisition != null
  );
}

// ─── Props ──────────────────────────────────────────────────────────────────

interface Props {
  item: EstateItem;
  /** 이 아이템의 필드 업데이트 핸들러 */
  onChange: (patch: Partial<EstateItem>) => void;
  /** 같은 마법사 내 다른 자산 중 이미 토글 ON인 자산이 있는지 */
  hasOtherBurdenedGiftTransfer: boolean;
  /** 자산 소재지 jibun (LandPriceLookupField 조회용) */
  jibun?: string;
  /** 증여일(= 양도일) — §155①2호 새 입력 노출 게이트(E-1) */
  transferDate?: string;
  /** 이 카드가 놓인 증여 건 — 동시증여 추가 건(`extra`)은 양도소득세를 함께 계산하지 않아 토글 대신 안내를 보인다 */
  context?: BurdenedTransferContext;
}

// ─── 컴포넌트 ────────────────────────────────────────────────────────────────

export function BurdenedGiftTransferSection({
  item,
  onChange,
  hasOtherBurdenedGiftTransfer,
  jibun,
  transferDate,
  context,
}: Props) {
  const [discardOpen, setDiscardOpen] = useState(false);
  // 개별공시지가 «단가» local state — store에는 총액만 넣는다.
  // `standardPriceAtAcquisition`·`item.standardPrice` 둘 다 타입 주석이
  // 「real_estate_land: 개별공시지가 **총액**(원)」이고, 엔진도 총액으로 소비한다
  // (resolve-estate-item-value.ts:153-154가 면적 곱셈 없이 그대로 평가액으로 반환).
  // 형제 경로(EstateBodySupplementaryValuation.tsx:153-155)와 동일한 패턴.
  const [acqPricePerSqm, setAcqPricePerSqm] = useState("");
  const [transferPricePerSqm, setTransferPricePerSqm] = useState("");

  const bgt = item.burdenedGiftTransferTax;
  const isOn = bgt !== undefined;
  const assumedDebt = item.assumedDebtForGift ?? 0;

  // 토글 노출 조건
  if (assumedDebt <= 0) return null;

  const category = item.category;
  const isLand = category === "real_estate_land";
  const isBuilding = category === "real_estate_building";
  const isApartment = category === "real_estate_apartment";

  if (!isLand && !isBuilding && !isApartment) return null;

  // housing 여부 파생
  const isHousingType =
    isApartment || (isBuilding && (bgt?.isHousing ?? false));

  // ─── 핸들러 ────────────────────────────────────────────────────────────────

  const set = (patch: Partial<BurdenedGiftTransferTaxInput>) => {
    if (!bgt) return;
    onChange({ burdenedGiftTransferTax: { ...bgt, ...patch } });
  };

  const handleToggleOn = () => {
    onChange({ burdenedGiftTransferTax: createEmptyBgt() });
  };

  const handleToggleOff = () => {
    if (bgt && hasData(bgt)) {
      setDiscardOpen(true);
    } else {
      onChange({ burdenedGiftTransferTax: undefined });
    }
  };

  const handleToggle = (checked: boolean) => {
    if (checked) {
      handleToggleOn();
    } else {
      handleToggleOff();
    }
  };

  const confirmDiscard = () => {
    setDiscardOpen(false);
    onChange({ burdenedGiftTransferTax: undefined });
  };

  // ─── 동시증여 추가 건 ── 계산·검증이 첫 번째 증여 건만 본다. 토글을 열면 켜도 결과가 나오지 않는다.
  if (context?.scope === "extra") {
    return (
      <ToneCard tone="sky" className="py-2">
        <p className="text-xs" data-testid="bg-transfer-extra-gift-notice">
          「양도소득세 함께 계산」은 첫 번째 증여 건에서만 됩니다. 이 건의 채무인수분 양도소득세는 양도소득세 계산기(양도 유형 「부담부증여」)에서 계산하세요.
        </p>
      </ToneCard>
    );
  }

  // ─── 다자산 차단 배너 ──────────────────────────────────────────────────────

  if (hasOtherBurdenedGiftTransfer && !isOn) {
    return (
      <div className="rounded-md border border-rose-200 bg-rose-50/70 dark:border-rose-700 dark:bg-rose-900/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
        <strong>양도소득세 동시 계산</strong>은 현재 부담부증여 자산 1건만
        지원합니다. 이미 다른 자산에서 계산이 켜져 있습니다.
        (여러 건은 양도소득세 계산기를 직접 이용하세요)
      </div>
    );
  }

  // ─── 취득시 기준시가 레이블/힌트 ────────────────────────────────────────────

  // 의제취득일(1985.1.1.) 전 상속 — 취득시기가 1985.1.1.로 의제되므로 이 칸은 그날 현재 기준시가다(PR-7b-3 · ④⑧과 같은 술어)
  const preDeemed = giftBgPreDeemedInScope(bgt);
  const landGradeStd = giftBgPre1990LandStd(item, transferDate);
  const acqTimeLabel = preDeemed ? "의제취득일(1985.1.1.)" : "취득시";
  const stdPriceLabel = isLand
    ? `${acqTimeLabel} 개별공시지가 (원/㎡)`
    : isApartment
      ? `${acqTimeLabel} 공동주택공시가격 (원)`
      : `${acqTimeLabel} 건물 기준시가 (원)`;

  const stdPriceHint = preDeemed
    ? "1984.12.31. 이전에 상속받은 자산은 취득시기가 1985.1.1.로 의제됩니다 — 그날 현재 기준시가. 기준시가 평가면 이 금액 × 채무비율이 취득가액, 시가 평가면 ③ 환산취득가액의 분자입니다 (소득세법 시행령 §159①1호·§176조의2④)."
    : isLand
      ? "취득 당시 공시지가 (원/㎡). §159①1호 안분 분자로 사용됩니다."
      : "취득 당시 기준시가. §159①1호 안분 분자로 사용됩니다.";

  // ─── 양도시(증여시) 기준시가 — item.standardPrice (평가 '보충적 평가'와 동일 필드, 양방향 read/write) ───
  // §159 양도차익 안분에 필요. 감정평가액으로 평가하면 평가 섹션 '보충적 평가'를 열지 않아 0이 되는 함정 방지.
  const transferStdPriceLabel = isApartment
    ? "양도시 공동주택공시가격 (원)"
    : "양도시 건물 기준시가 (원)";
  const transferStdPrice = item.standardPrice;
  const onTransferStdPriceChange = (v: number | undefined) =>
    onChange({ standardPrice: v });

  // ─── 렌더 ──────────────────────────────────────────────────────────────────

  return (
    <>
      {/* 토글 카드 */}
      <ToggleCard
        tone="sky"
        size="sm"
        title="양도소득세 함께 계산 (소득세법 §88)"
        description="부담부증여 채무인수분은 유상양도로 보아 증여자에게 양도소득세가 과세됩니다. (소득세법 §88·소령 §159)"
        checked={isOn}
        onCheckedChange={handleToggle}
        data-testid="bg-transfer-toggle"
      >
        {/* 안내 문구 */}
        <div className="rounded-md border border-sky-200 bg-sky-50/60 dark:border-sky-700 dark:bg-sky-900/20 px-3 py-2 text-xs text-sky-700 dark:text-sky-300 mb-2">
          채무인수분은 유상양도로 취급 → 증여자 과세 (소득세법 §88·소령 §159)
        </div>

        {/* ── land ── */}
        {isLand && bgt && (
          <div className="space-y-2">
            {/* 취득일 */}
            <FieldCard label="취득일 (증여자 당초 취득일)" required>
              <DateInput
                value={dateToStr(bgt.acquisitionDate)}
                onChange={(v) => set({ acquisitionDate: strToDate(v) })}
                data-testid="bg-transfer-acq-date"
              />
            </FieldCard>

            {/* 상속받은 토지(E-1 한계 G1 — §104②1호) — 주택과 같은 위젯의 비주택 모드. 취득일 바로 뒤(상속개시일 안내). */}
            <InheritedSameHouseholdField
              isHousing={false}
              asset={giftBurdenedInheritanceSlice(bgt)}
              onChange={(patch) => set(patch)}
            />
            <BurdenedGiftReceivedByGiftField bgt={bgt} set={set} giftDate={transferDate} isHousing={false} />

            {/* 의제취득일(1985.1.1.) 전 상속 토지 — 그날 현재 개별공시지가가 없어(최초 고시 1990.8.30.) §164④ 토지등급 환산이 의제취득일 기준시가이자 ②다(PR-7b-3 · Q-32) */}
            {giftBgPre1990LandApplies(item) && (
              <div className="space-y-1" data-testid="bg-pre-deemed-land-grade">
                <p className="text-xs text-muted-foreground">
                  1985.1.1. 현재 개별공시지가는 고시되지 않았습니다(최초 고시 1990.8.30.). 토지등급으로 환산하면 그 값을 의제취득일 기준시가로 쓰고,
                  시가 평가에서는 ② §164④ 기준시가로도 비교합니다 (소득세법 시행령 §164④). 환산하지 않으면 아래 칸에 직접 입력하세요.
                </p>
                <Pre1990LandValuationInput
                  form={giftBgPre1990Slice(bgt)}
                  onChange={(patch) => set(patch)}
                  acquisitionArea={item.areaSqm != null ? String(item.areaSqm) : ""}
                  jibun={jibun}
                  acquisitionDate={dateToStr(bgt.acquisitionDate)}
                  transferDate={transferDate}
                />
              </div>
            )}

            {/* 취득시 개별공시지가 — 단가는 local, store에는 «총액». 등급 환산이 서면 그 값을 쓴다(④⑧과 같은 leaf) */}
            {landGradeStd !== null ? (
              <FieldCard
                label="의제취득일(1985.1.1.) 개별공시지가 총액 — 토지등급 환산"
                hint="위 등급 환산값을 씁니다. 직접 입력하려면 등급 환산을 끄세요."
              >
                <p data-testid="bg-transfer-acq-stdprice-grade" className="font-mono tabular-nums text-sm">
                  {landGradeStd.toLocaleString("ko-KR")}
                </p>
              </FieldCard>
            ) : (
            <div data-testid="bg-transfer-acq-stdprice">
              <StandardPriceInput
                propertyKind="land"
                totalPrice={
                  bgt.standardPriceAtAcquisition > 0
                    ? String(bgt.standardPriceAtAcquisition)
                    : ""
                }
                onTotalPriceChange={(v) =>
                  set({ standardPriceAtAcquisition: parseAmount(v) || 0 })
                }
                pricePerSqm={acqPricePerSqm}
                onPricePerSqmChange={setAcqPricePerSqm}
                // 면적은 «자산 전체 면적»(item.areaSqm) 단일 소스를 양방향 read/write 한다
                // — 취득시·양도시 두 위젯이 각자 내부 state를 갖게 두면 같은 토지 면적을
                //   두 번 입력해야 하고 값이 갈린다(components/calc/CLAUDE.md 「양방향 read/write 통합」).
                area={item.areaSqm != null ? String(item.areaSqm) : ""}
                onAreaChange={(v) => onChange({ areaSqm: parseDecimal(v) || undefined })}
                referenceDate={dateToStr(bgt.acquisitionDate)}
                jibun={jibun}
                label={stdPriceLabel}
                hint={stdPriceHint}
              />
            </div>
            )}

            {/* 평가방식·취득가액 산정 (K-4/K-5) — 평가방식은 증여세 평가에서 파생(읽기 전용) */}
            <ValuationModeSection
              bgt={bgt}
              set={set}
              item={item}
              isLandType={true}
              transferDate={transferDate}
            />

            {/* 양도시 개별공시지가 — 단가는 local, store(item.standardPrice)에는 «총액». 증여재산 평가의 «보충적 평가» 한 칸이며
                기준시가 안분·담보평가 승·환산(K-5) 분모에 쓰인다(시가 평가여도 총액 한 칸 — 1h-G1-2 토지 단위 결함 정정) */}
            <div data-testid="bg-transfer-transfer-stdprice-land">
              <StandardPriceInput
                propertyKind="land"
                totalPrice={
                  item.standardPrice && item.standardPrice > 0
                    ? String(item.standardPrice)
                    : ""
                }
                onTotalPriceChange={(v) =>
                  onTransferStdPriceChange(parseAmount(v) || undefined)
                }
                pricePerSqm={transferPricePerSqm}
                onPricePerSqmChange={setTransferPricePerSqm}
                area={item.areaSqm != null ? String(item.areaSqm) : ""}
                onAreaChange={(v) => onChange({ areaSqm: parseDecimal(v) || undefined })}
                // 증여일(= 양도일) 기준 — 기본 조회 연도·당해분 재조회·미고시 경고가 이 날짜로 동작한다(종전엔 빠져 오늘 기준)
                referenceDate={transferDate}
                jibun={jibun}
                label="양도시(증여시) 개별공시지가"
                hint="증여일(양도일) 기준 공시지가 총액. §159 안분·환산(K-5) 분모로 사용됩니다."
              />
            </div>

            {/* 비사업용 토지 여부 */}
            <ToggleCard
              tone="rose"
              size="sm"
              title="비사업용 토지 (소득세법 §104의3)"
              description={`비사업용 토지이면 ON — 기본세율 ${nblSurchargeText(transferDate)} 중과 적용됩니다.`}
              checked={bgt.isNonBusinessLand ?? false}
              onCheckedChange={(v) =>
                set({ isNonBusinessLand: v || undefined })
              }
              data-testid="bg-transfer-nonbiz-land"
            />
            {/* NBL2611-Q-13 — 전량 on/off 선택일 뿐이라 부분 비사업용·건물 부수토지 초과분을 반영하지 못한다(리뷰 §5.2). 고지 먼저. */}
            <ToneCard tone="amber" className="py-2">
              <p className="text-xs leading-snug text-amber-800 dark:text-amber-300" data-testid="bg-transfer-nonbiz-scope-notice">
                이 선택은 토지 전량을 비사업용으로 보거나 보지 않는 단순 선택입니다. 토지의 일부만 비사업용인 경우(면적 안분)와
                건물 부수토지의 배율 초과분은 반영하지 않습니다 — 확인 필요. 정밀한 판정은 양도소득세 계산기의 비사업용 토지 판정에서 합니다.
              </p>
            </ToneCard>
            {/* 양도(증여)일 2009.3.16.~2015.12.31.의 비사업용 토지 — 8호 중과 유예 요건(지정지역 여부). 그 기간에만 뜬다. */}
            {bgt.isNonBusinessLand && (
              <NblDesignatedAreaQuestion
                transferDate={transferDate}
                value={bgt.isDesignatedArea}
                onChange={(isDesignatedArea) => set({ isDesignatedArea })}
                idSuffix="bg-transfer"
              />
            )}

          </div>
        )}

        {/* ── building ── */}
        {isBuilding && bgt && (
          <div className="space-y-2">
            {/* 주택 여부 선행 분기 */}
            <ToggleCard
              tone="violet"
              size="sm"
              title="주택 여부 (§89·§104)"
              description="단독·다가구 등 주거용이면 ON — 1세대1주택 비과세·장특공제·중과 판정이 달라집니다."
              checked={bgt.isHousing ?? false}
              onCheckedChange={(v) =>
                set({
                  isHousing: v || undefined,
                  // housing→non-housing 전환 시 housing 전용 필드 초기화
                  ...(v === false
                    ? {
                        isOneHousehold: undefined,
                        householdHousingCount: undefined,
                        householdRightCount: undefined,
                        isRegulatedArea: undefined,
                        wasRegulatedAtAcquisition: undefined,
                        residencePeriodMonths: undefined,
                        temporaryTwoHouse: undefined,
                        // E-1 후속 — §154① 단서·§154⑤ 단서 재기산 (housing 전용)
                        ...CLEARED_ONE_HOUSE_FOLLOWUPS,
                      }
                    : {}),
                })
              }
              data-testid="bg-transfer-is-housing"
            />

            {/* 주택 O → housing 세트 */}
            {isHousingType && (
              <HousingFieldSet
                bgt={bgt}
                set={set}
                referenceDate={dateToStr(bgt.acquisitionDate)}
                stdPriceLabel={stdPriceLabel}
                stdPriceHint={stdPriceHint}
                transferStdPrice={transferStdPrice}
                onTransferStdPriceChange={onTransferStdPriceChange}
                transferStdPriceLabel={transferStdPriceLabel}
                isLand={false}
                item={item}
                transferDate={transferDate}
                doneeIsSpouse={context?.doneeIsSpouse}
              />
            )}

            {/* 주택 X → 취득일·기준시가 */}
            {!isHousingType && (
              <NonHousingFieldSet
                bgt={bgt}
                set={set}
                stdPriceLabel={stdPriceLabel}
                stdPriceHint={stdPriceHint}
                transferStdPrice={transferStdPrice}
                onTransferStdPriceChange={onTransferStdPriceChange}
                transferStdPriceLabel={transferStdPriceLabel}
                item={item}
                transferDate={transferDate}
                jibun={jibun}
              />
            )}
          </div>
        )}

        {/* ── apartment (항상 housing) ── */}
        {isApartment && bgt && (
          <HousingFieldSet
            bgt={bgt}
            set={set}
            referenceDate={dateToStr(bgt.acquisitionDate)}
            stdPriceLabel={stdPriceLabel}
            stdPriceHint={stdPriceHint}
            transferStdPrice={transferStdPrice}
            onTransferStdPriceChange={onTransferStdPriceChange}
            transferStdPriceLabel={transferStdPriceLabel}
            isLand={false}
            item={item}
            transferDate={transferDate}
            doneeIsSpouse={context?.doneeIsSpouse}
          />
        )}
      </ToggleCard>

      {/* 데이터 폐기 확인 Dialog */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>양도소득세 계산 OFF</DialogTitle>
            <DialogDescription>
              입력된 양도소득세 취득 정보가 삭제됩니다. 계속하시겠습니까?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDiscardOpen(false)}
              className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted transition-colors"
            >
              취소
            </button>
            <button
              type="button"
              onClick={confirmDiscard}
              className="rounded-md bg-rose-600 text-white px-4 py-2 text-sm font-medium hover:bg-rose-700 transition-colors"
            >
              삭제하고 OFF
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}


// ─── 서브 컴포넌트: 비주택 건물 (취득일·기준시가) ──────────────────────────────

interface NonHousingFieldSetProps {
  bgt: BurdenedGiftTransferTaxInput;
  set: (patch: Partial<BurdenedGiftTransferTaxInput>) => void;
  stdPriceLabel: string;
  stdPriceHint: string;
  /** 양도시(증여시) 기준시가 — item.standardPrice (평가 '보충적 평가'와 동일 필드) */
  transferStdPrice: number | undefined;
  onTransferStdPriceChange: (v: number | undefined) => void;
  transferStdPriceLabel: string;
  item: EstateItem;
  /** 증여일(= 양도일) — 감정가액 × 증축 5년 이내 차단 판정 */
  transferDate?: string;
  /** 자산 소재지 jibun — §164⑥ 공시지가 조회 */
  jibun?: string;
}

function NonHousingFieldSet({ bgt, set, stdPriceLabel, stdPriceHint, transferStdPrice, onTransferStdPriceChange, transferStdPriceLabel, item, transferDate, jibun }: NonHousingFieldSetProps) {
  // 평가방식은 증여세 평가에서 파생한다(1h-G1-2 · 결정 #23) — ④·⑧과 같은 leaf.
  const valuation = giftBurdenedValuationBasis(item);
  const isMarketMode = valuation.mode === "sangjeungbeop_market";
  const collateralForced = isMarketMode && valuation.collateralForcesStandardAcquisition;
  // 시가 모드 + 실지취득가액(K-4): 비-토지 자산은 취득시 기준시가가 결과에 무영향 → 입력 불필요. 담보평가 승은 기준시가를 쓰므로 필수.
  // 의제취득일 전 상속 · 시가 평가(3자 max)는 이 값이 ③의 분자라 늘 쓴다(PR-7b-3)
  const acqStdInert = isMarketMode && !collateralForced && !giftBgPreDeemedUsesThreeWay(item) && bgt.acquisitionMethod === "actual";
  const transferStdRequired = !isMarketMode || collateralForced || bgt.acquisitionMethod === "converted" || giftBgPreDeemedUsesThreeWay(item);
  // §164⑥ 8칸이 다 차면 그 값이 의제취득일 기준시가라 이 칸은 쓰지 않는다 — 기준시가 평가(Q-27 · PR-7b-3b)와 시가 평가 ③의 분자
  // (사용자 결정 A안 · 계획서 commercial-pre-deemed-converted-numerator.plan.md) 모두. ⑧과 같은 판정.
  const acqStdBy164_6 = giftBgCommercial164Std(item) !== null;
  return (
    <div className="space-y-2">
      <FieldCard label="취득일 (증여자 당초 취득일)" required>
        <DateInput
          value={
dateToStr(bgt.acquisitionDate)
          }
          onChange={(v) => {
            const d = strToDate(v);
            set({ acquisitionDate: d as unknown as Date });
          }}
          data-testid="bg-transfer-acq-date"
        />
      </FieldCard>
      {/* 상속받은 비주택 건물(E-1 한계 G1 — §104②1호) — 주택과 같은 위젯의 비주택 모드 */}
      <InheritedSameHouseholdField
        isHousing={false}
        asset={giftBurdenedInheritanceSlice(bgt)}
        onChange={(patch) => set(patch)}
      />
      <BurdenedGiftReceivedByGiftField bgt={bgt} set={set} giftDate={transferDate} isHousing={false} />
      <FieldCard
        label={stdPriceLabel}
        hint={
          acqStdInert
            ? "실지취득가액(K-4) 모드에서는 입력하지 않아도 됩니다 — 결과(양도차익)에 영향 없음."
            : acqStdBy164_6
              ? "아래 §164⑥ 8개 항목이 모두 차 있어 그 값을 의제취득일 기준시가로 씁니다(시가 평가면 ③ 환산취득가액의 분자) — 이 칸은 입력하지 않아도 됩니다 (소득세법 시행령 §164⑥·§176조의2④)."
              : stdPriceHint
        }
        required={!acqStdInert && !acqStdBy164_6}
      >
        <CurrencyInput
          label={stdPriceLabel}
          value={bgt.standardPriceAtAcquisition > 0 ? String(bgt.standardPriceAtAcquisition) : ""}
          onChange={(v) => set({ standardPriceAtAcquisition: parseAmount(v) || 0 })}
          hideLabel
          hideUnit
          data-testid="bg-transfer-acq-stdprice"
        />
      </FieldCard>

      {/* 의제취득일 전 상속 비주택 건물 — §164⑥ 8칸(시가 평가 ② · 기준시가 평가 의제취득일 기준시가 · Q-38) */}
      <BurdenedGiftCommercial164Fields item={item} bgt={bgt} set={set} jibun={jibun} transferDate={transferDate} />

      {/* 평가방식·취득가액 산정 (K-4/K-5) — 평가방식은 증여세 평가에서 파생(읽기 전용) */}
      <ValuationModeSection bgt={bgt} set={set} item={item} isLandType={false} transferDate={transferDate} />

      {/* 양도시 기준시가 — 평가 입력의 '보충적 평가(기준시가)'와 같은 한 칸. 기준시가 안분·담보평가 승·환산(K-5)에서 필수 */}
      <FieldCard
        label={transferStdPriceLabel}
        hint={
          transferStdRequired
            ? "증여일(양도일) 현재 기준시가. §159 안분·환산에 사용 — 평가 입력의 '보충적 평가(기준시가)'와 동일 값입니다."
            : "실지취득가액(K-4)에서는 입력하지 않아도 됩니다 — 평가 입력의 '보충적 평가(기준시가)'와 동일 값입니다."
        }
        required={transferStdRequired}
      >
        <CurrencyInput
          label={transferStdPriceLabel}
          value={transferStdPrice && transferStdPrice > 0 ? String(transferStdPrice) : ""}
          onChange={(v) => onTransferStdPriceChange(parseAmount(v) || undefined)}
          hideLabel
          hideUnit
          data-testid="bg-transfer-transfer-stdprice"
        />
      </FieldCard>
    </div>
  );
}

