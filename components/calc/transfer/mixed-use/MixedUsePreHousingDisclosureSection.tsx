"use client";

/**
 * 겸용주택 + 개별주택가격 미공시 (§164⑦) 3-시점 환산 패널
 *
 * 일반 자산용 PreHousingDisclosureSection과 동일한 PHD 알고리즘을 사용하지만:
 *  - 토지 면적은 겸용주택의 "주택부수토지" 면적으로 자동 계산되어 readonly 표시
 *  - 양도시 개별주택가격은 mixedTransferHousingPrice를 자동 mirror
 *
 * 법령 근거: 소득세법 시행령 §164 ⑦ (개별주택가격·공동주택가격 미공시 주택 환산.
 *   건물분 기준시가는 §164⑤ 준용)
 */

import { useEffect, useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ThreePointStandardPriceInput } from "../ThreePointStandardPriceInput";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { isMixedUseCaseA } from "@/lib/calc/mixed-use-case";
import { derivePhdResidentialLandArea } from "@/lib/calc/transfer-pre1990-phd-bridge";
import { residualArea } from "@/lib/tax-engine/area-utils";
import { Pre1990LandValuationInput } from "@/components/calc/inputs/Pre1990LandValuationInput";
import { derivePre1990PhdLandPricePerSqmAtAcqString } from "@/lib/calc/transfer-pre1990-phd-bridge";
import { isMixedUsePerPartAcq } from "@/lib/calc/mixed-use-part-acq-split";
import { MIXED_PHD_DIRECT_PRICE_LABEL } from "@/lib/calc/mixed-use-phd-same-sum";
import { mixedPhdDirectPriceOpen } from "@/lib/calc/mixed-use-phd-same-sum";
import { mixedPhdProvisoMessage } from "@/lib/calc/mixed-use-phd-same-sum";
import { parseAmount } from "@/lib/calc/number-parse";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

interface Props {
  asset: AssetForm;
  /** 양도일 (양도시 공시지가 기준연도용) */
  transferDate: string;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 지분 분할 취득(축 B) — 부담부증여 담보 승 판정용(⑧·④와 같은 값) */
  fractionalSplit?: boolean;
}

function LegalBadge() {
  return (
    <LawArticleModal
      legalBasis="소득세법 시행령 §164 ⑦"
      label="소득세법 시행령 §164⑦"
      className="inline-flex items-center rounded border border-blue-200 bg-blue-50/60 px-1.5 py-0.5 text-micro font-medium text-blue-700 hover:bg-blue-100 hover:border-blue-300 transition-colors cursor-pointer dark:text-blue-300 dark:border-blue-900/50 dark:bg-blue-950/30"
    />
  );
}

export function MixedUsePreHousingDisclosureSection({
  asset,
  transferDate,
  onChange,
  fractionalSplit = false,
}: Props) {
  const residential = parseDecimal(asset.residentialFloorArea);
  const commercial = parseDecimal(asset.nonResidentialFloorArea);
  const totalLand = parseDecimal(asset.mixedUseTotalLandArea);
  const totalFloor = residential + commercial;
  // 주택·상가 부수토지 — **①카드 단일 소스**(2026-07-15). bridge와 같은 헬퍼/정본을 쓴다.
  // 자체 안분 재구현은 ①카드 override를 놓쳐 dual-truth가 된다(D1/D2와 동일 계열).
  const effectiveLandArea = derivePhdResidentialLandArea(asset);
  const commercialLandAreaValue = residualArea(totalLand, effectiveLandArea);

  // 보유 중 일부 용도변경 케이스: 시점별 면적이 자동 분리 적용됨 (엔진에서 처리)
  const hasUsageChange =
    asset.hasPartialUsageChange === true &&
    !!asset.partialChangeDirection &&
    !!asset.partialChangeDate;

  /**
   * PHD §164⑦ Case A 식별 — **정본 헬퍼를 쓴다** (2026-09-05 · 코드리뷰 Q04).
   *
   * 🔴 종전에는 이 자리에 판정을 복제해 두고 **`partialChangeDirection`을 보지 않았다**.
   *   그래서 「상가 → 주택」을 고른 사용자에게도 4부분 분리 입력이 뜨고, 안내문은
   *   「취득시 전체가 주택이었다」로 **사실과 정반대**를 설명했다. 정본 헬퍼
   *   `isMixedUseCaseA`·Legacy 판정·⑧ validate 셋은 이미 `house_to_commercial`을 요구한다 —
   *   이 파일만 보지 않았다.
   *
   * ⚠️ 방향 제한의 근거는 **조문이 아니라 엔진의 Case A 모델**이다(취득시 전체 주택 →
   *   양도시 일부 상가). 영 §166⑥은 위임 끝(부가가치세법 시행령 §64①)까지 따라가도 방향을
   *   가리지 않고, 애초에 토지↔건물 **2분할** 규정이다 — 「주택분/상가분 × 토지/건물」 4분할은
   *   §89①3호·§154③이 만드는 별개 축이다(A축 Q04 조문 확인 결과).
   */
  const isCaseA = useMemo(() => isMixedUseCaseA(asset), [asset]);

  // 개별주택가격·토지 공시지가는 useEffect로 store 업데이트하지 않음 (무한 루프 방지).
  // 표시는 ThreePointStandardPriceInput에 mixed 값을 직접 전달, API는 fallback으로 처리.

  // ─── 1990.8.30. 이전 취득 토지 환산 자동 활성화 ───
  const acqDate = asset.landAcquisitionDate || asset.acquisitionDate;
  const isPre1990 = !!acqDate && acqDate < "1990-08-30";

  // [의도적 예외] "useEffect → store 미러링 금지" 정책의 명시적 예외로 유지한다.
  // pre1990Enabled를 true로 한 번만 세팅하는 "수렴하는 boolean 래치"다 — 가드(!pre1990Enabled)가
  // 재발동을 차단해 무한 루프 위험이 없다(값 미러링이 아닌 단방향 latch). effect ②(phdLandPricePerSqmAtAcq
  // 값 미러링)는 제거했으나 이 래치는 유지: 깔끔한 제거는 hasPre1990 의미를 API 7곳·validate 3곳
  // (실가 §622 취득가액 필수 등) + companion 쌍둥이까지 재파생해야 하고, 실가/일반 환산 pre-1990 토지
  // 검증을 뒤집을 silent 회귀 위험이 커 tax-correctness 우선으로 보류한다.
  // (companion 동일 패턴: CompanionAcqPurchaseBlock.tsx)
  useEffect(() => {
    if (isPre1990 && !asset.pre1990Enabled) {
      onChange({ pre1990Enabled: true });
    }
  }, [isPre1990, asset.pre1990Enabled, onChange]);

  // 토지등급가액 환산 ㎡당 가액 — 단일 진실 헬퍼로 파생 (store 미저장 → display fallback로 전달).
  // 과거 useEffect → store(onChange) 미러링으로 이 값을 phdLandPricePerSqmAtAcq에 주입했으나,
  // "파생 계산 결과를 store에 저장"하는 정책 위반(무한 루프 위험)이라 제거됨. 동일 헬퍼를
  // API 변환(transfer-tax-api.ts)·validate(transfer-tax-validate-asset.ts)도 fallback으로 공유.
  const pre1990AutoPricePerSqmStr = derivePre1990PhdLandPricePerSqmAtAcqString(asset, transferDate);
  /** §164⑦ 산식 괄호 단서(§164⑧ 준용) 안내 — ⑧ 차단과 같은 함수 */
  const provisoMessage = mixedPhdProvisoMessage(asset, transferDate, fractionalSplit);
  /** 2005.4.30. 전 상속·증여 — 환산을 끌 수 없어 준용 가액을 이 카드에서 직접 받는다(⑧·엔진과 같은 조건) */
  const directPriceOpen = mixedPhdDirectPriceOpen(asset, transferDate, fractionalSplit);
  // 최초공시 가격과 같거나 큰 값 — 맞는 경우(전기 합계가 취득당시 합계와 같거나 큼)도 있어 막지 않고 확인만 안내한다
  const directPrice = parseAmount(asset.mixedPhdProvisoHousingPrice);
  const directSameAsFirst = directPriceOpen && directPrice > 0 && directPrice === parseAmount(asset.phdFirstDisclosureHousingPrice);
  const directAboveFirst = directPriceOpen && parseAmount(asset.phdFirstDisclosureHousingPrice) > 0 && directPrice > parseAmount(asset.phdFirstDisclosureHousingPrice);

  return (
    <div className="space-y-4 rounded-md border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">개별주택가격 미공시 취득 (3-시점 환산)</p>
        </div>
        <LegalBadge />
      </div>

      {/* ①② 주택부수토지 면적 · 최초 고시일 (한 행) */}
      <div className="grid gap-4 sm:grid-cols-2">
        {/* 조회 전용 — 면적 입력·수정은 ① 면적·부수토지·지역 정보 카드 단일 소스(2026-07-15).
            종전 이 칸의 입력(phdResidentialLandArea)은 ⑫ Zod가 strip해 **엔진 부수토지에
            도달한 적이 없었다** → ①카드와 이중 입력. 옛 입력값은 migrate가 ①로 이관한다. */}
        <FieldCard
          label={hasUsageChange ? "주택부수토지 면적 (양도시 기준)" : "주택부수토지 면적"}
          unit="㎡"
          stacked
          hint="① 면적 정보에서 조회 — 수정은 ① 카드에서 합니다."
        >
          <p
            className="rounded-md border border-input bg-muted/40 px-3 py-2 text-sm font-medium tabular-nums"
            data-testid="phd-residential-land-area"
          >
            {effectiveLandArea > 0 ? effectiveLandArea.toFixed(2) : "—"}
          </p>
        </FieldCard>

        <FieldCard label="최초 고시일" field="phdFirstDisclosureDate" required stacked>
          <DateInput
            value={asset.phdFirstDisclosureDate}
            onChange={(v) => onChange({ phdFirstDisclosureDate: v })}
          />
        </FieldCard>
      </div>

      {/* ③④ 최초 고시 개별주택가격 · 양도시 개별주택가격 (한 행, StandardPriceInput 자동조회) */}
      <div className="grid gap-4 sm:grid-cols-2">
        <StandardPriceInput
          propertyKind="house_individual"
          totalPrice={asset.phdFirstDisclosureHousingPrice}
          data-field="phdFirstDisclosureHousingPrice"
          onTotalPriceChange={(v) => onChange({ phdFirstDisclosureHousingPrice: v })}
          jibun={asset.addressJibun || undefined}
          referenceDate={asset.phdFirstDisclosureDate}
          label="최초 고시 개별주택가격"
          required
        />
        {/* 양도시 개별주택가격 — 단일 입력(상단 양도 sub-block은 PHD ON 시 숨김) */}
        <StandardPriceInput
          propertyKind="house_individual"
          totalPrice={asset.mixedTransferHousingPrice}
          data-field="mixedTransferHousingPrice"
          onTotalPriceChange={(v) => onChange({ mixedTransferHousingPrice: v })}
          jibun={asset.addressJibun || undefined}
          referenceDate={transferDate}
          label="양도시 개별주택가격"
          required
        />
      </div>

      {/* 최초공시일 < 용도변경일 진입 안내 — Case A 4부분 분리 모드 */}
      {isCaseA && (
        <div className="rounded-lg bg-rose-100/60 border border-rose-200 px-3 py-2 text-xs text-rose-900 space-y-1 dark:text-rose-200 dark:bg-rose-900/40">
          <p className="font-semibold">
            ⚠ 최초공시일({asset.phdFirstDisclosureDate || "—"})이 용도변경일보다 이전 — 4부분 안분 모드
          </p>
          <p>
            최초공시 시점에는 건물 전체가 아직 주택이었으나, 양도시 일부가 상가로 변경되었습니다.
            아래 ① 취득시·② 최초공시일 입력에서 건물기준시가를 <strong>주택건물 부분</strong>과 <strong>상가건물 부분</strong>으로 나누어 입력하세요(양도시 면적 기준).
          </p>
        </div>
      )}

      {/* ⑤ 1990.8.30. 이전 취득 토지 환산 (조건부) */}
      {isPre1990 && (
        <Pre1990LandValuationInput
          form={{
            pre1990Enabled: asset.pre1990Enabled,
            pre1990PricePerSqm_1990: asset.pre1990PricePerSqm_1990,
            pre1990PricePerSqm_atTransfer: asset.pre1990PricePerSqm_atTransfer,
            pre1990Grade_current: asset.pre1990Grade_current,
            pre1990Grade_prev: asset.pre1990Grade_prev,
            pre1990Grade_atAcq: asset.pre1990Grade_atAcq,
            pre1990GradeMode: asset.pre1990GradeMode,
          }}
          onChange={(patch) => onChange(patch)}
          acquisitionArea={effectiveLandArea > 0 ? String(effectiveLandArea) : undefined}
          jibun={asset.addressJibun || undefined}
          acquisitionDate={acqDate || undefined}
          transferDate={transferDate}
          /* onCalculatedPrice 콜백은 미사용 — 파생값은 store에 쓰지 않고
             아래 ⑥ 3-시점 입력의 display fallback(landPricePerSqmAtAcq)으로만 전달한다
             (useEffect→store 미러링 금지 정책) */
        />
      )}

      {/* ⑥ 3-시점 기준시가 입력 */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">
          3시점 기준시가 입력 — 토지 단위 공시지가(원/㎡) + 건물 기준시가(원)
        </p>
        {/* B1 — 별개 취득 파트 모델: 『취득시』 두 값은 **서로 다른 날짜** 기준이다(U-3). 날짜가 라벨에 없으면 사용자가 한 날짜로 맞춰 넣는다. */}
        {isMixedUsePerPartAcq(asset) && (
          <p className="text-caption text-muted-foreground" data-testid="mixed-phd-part-acq-caption">
            취득시 토지 단위 공시지가는 <strong>토지 취득일({asset.landAcquisitionDate})</strong> 기준, 취득시 건물 기준시가는{" "}
            <strong>건물 취득일({asset.acquisitionDate})</strong> 기준 값을 입력하세요 — 별개 취득이라 두 날짜가 다릅니다.
          </p>
        )}

        <ThreePointStandardPriceInput
          fieldLandAtAcq="phdLandPricePerSqmAtAcq"
          fieldLandAtFirst="phdLandPricePerSqmAtFirst"
          fieldBuildingAtAcq="phdBuildingStdPriceAtAcq"
          fieldBuildingAtFirst="phdBuildingStdPriceAtFirst"
          fieldBuildingAtTransfer="phdBuildingStdPriceAtTransfer"
          fieldCommercialBuildingAtAcq="mixedAcqCommercialBuildingPrice"
          fieldCommercialBuildingAtFirst="phdCommercialBuildingStdPriceAtFirst"
          targetLabel="주택"
          enableBatchCalc
          jibun={asset.addressJibun || undefined}
          stdPriceSnapshotPrefix={`bsp-${asset.assetId}-phd`}
          stdPriceAddress={{
            road: asset.addressRoad,
            jibun: asset.addressJibun,
            building: asset.buildingName,
            detail: asset.addressDetail,
            lng: asset.longitude,
            lat: asset.latitude,
            pnu: asset.addressPnu,
            dong: asset.addressDong || undefined,
            ho: asset.addressHo || undefined,
          }}
          landArea={effectiveLandArea > 0 ? effectiveLandArea.toFixed(4) : undefined}
          // 3시점 일괄 계산 모달 첫 부분(주택) 연면적 자동채움 — 상위 화면의 **계산된 주택 연면적**
          // (residentialFloorArea = 전용+안분 공통, MixedUseAreaInputs 파생값·"주택 연면적" 표시값). 전용면적 아님.
          housingFloorArea={asset.residentialFloorArea || undefined}
          // 겸용 배치 모달 상가 행 자동채움 — 상가 연면적(nonResidentialFloorArea, 동일 파생 소스)
          commercialFloorArea={asset.nonResidentialFloorArea || undefined}
          // Case A: ③ 양도시 컬럼은 MixedUseStandardPriceInputs 양도시 섹션으로 통합
          hideTransferColumn={isCaseA}
          // Case A 4부분 분리 모드 — ①·② 시점에서 토지·건물을 주택분/상가분 2 컬럼으로 분리
          splitHousingCommercialForAcqAndFirst={isCaseA}
          // Case A는 자산-우선(주택/상가 × 3시점) 전치 렌더. splitMode(데이터·배치)와 직교.
          // 양도까지 위젯이 흡수하므로 legacy 양도 4부분 섹션은 미렌더(MixedUseLegacyStdPrice).
          layout={isCaseA ? "asset-major" : undefined}
          housingLandArea={
            isCaseA && residential > 0 && totalFloor > 0
              ? effectiveLandArea.toFixed(2)
              : undefined
          }
          // ⚠️ `totalLand - effectiveLandArea` 직접 뺄셈 금지 — residualArea 정본(잔액 흡수).
          commercialLandArea={
            isCaseA && commercial > 0 && totalFloor > 0
              ? commercialLandAreaValue.toFixed(2)
              : undefined
          }
          // ① 취득시 상가건물 — 메인 취득시 섹션의 mixedAcqCommercialBuildingPrice 양방향 read/write
          // (별도 폼 필드 신설 X — 이전 phdCommercialBuildingStdPriceAtAcq deprecate, 동일 필드 공유)
          commercialBuildingStdPriceAtAcq={asset.mixedAcqCommercialBuildingPrice}
          onCommercialBuildingStdPriceAtAcqChange={(v) =>
            onChange({ mixedAcqCommercialBuildingPrice: v })
          }
          commercialBuildingStdPriceAtFirst={asset.phdCommercialBuildingStdPriceAtFirst}
          onCommercialBuildingStdPriceAtFirstChange={(v) =>
            onChange({ phdCommercialBuildingStdPriceAtFirst: v })
          }
          // ③ 양도시 상가건물 — 메인 양도시 섹션의 mixedTransferCommercialBuildingPrice를 양방향 read/write
          // (별도 폼 필드 신설 X — 같은 필드를 두 곳에서 편집 가능, 자동 동기화)
          commercialBuildingStdPriceAtTransfer={asset.mixedTransferCommercialBuildingPrice}
          onCommercialBuildingStdPriceAtTransferChange={(v) =>
            onChange({ mixedTransferCommercialBuildingPrice: v })
          }
          // 건물 기준시가·batch·신축연도는 건물 취득일 기준(건물 std valuationYear ≥ 신축연도).
          // 단, 취득 부수토지 개별공시지가는 토지 취득일 기준(§166⑥, 부수토지 기준시가 = 공시지가 × 면적의
          // land value — 건물 위치지수용 아님) → acqLandReferenceDate로 분리(2026-07-11, B안).
          acquisitionDate={asset.acquisitionDate}
          acqLandReferenceDate={acqDate || undefined}
          landPriceYearAtAcq={asset.phdLandPriceYearAtAcq}
          landPriceYearAtAcqIsManual={asset.phdLandPriceYearAtAcqIsManual}
          onLandPriceYearAtAcqChange={(year, isManual) =>
            onChange({ phdLandPriceYearAtAcq: year, phdLandPriceYearAtAcqIsManual: isManual })
          }
          landPricePerSqmAtAcq={asset.phdLandPricePerSqmAtAcq || asset.mixedAcqLandPricePerSqm || pre1990AutoPricePerSqmStr}
          onLandPricePerSqmAtAcqChange={(v) => onChange({ phdLandPricePerSqmAtAcq: v })}
          // 취득 ≤2000 위치지수 트랙(2001.1.1 기준) — 토지값 트랙과 분리 저장(§164⑤).
          // 배치 모달이 입력받은 2001값의 저장처이자 상가건물 모달 prefill 소스.
          landPricePerSqmAtAcq2001={asset.phdLandPricePerSqmAtAcq2001}
          onLandPricePerSqmAtAcq2001Change={(v) => onChange({ phdLandPricePerSqmAtAcq2001: v })}
          buildingStdPriceAtAcq={asset.phdBuildingStdPriceAtAcq}
          onBuildingStdPriceAtAcqChange={(v) => onChange({ phdBuildingStdPriceAtAcq: v })}
          // 최초공시일
          firstDisclosureDate={asset.phdFirstDisclosureDate}
          landPriceYearAtFirst={asset.phdLandPriceYearAtFirst}
          landPriceYearAtFirstIsManual={asset.phdLandPriceYearAtFirstIsManual}
          onLandPriceYearAtFirstChange={(year, isManual) =>
            onChange({ phdLandPriceYearAtFirst: year, phdLandPriceYearAtFirstIsManual: isManual })
          }
          landPricePerSqmAtFirst={asset.phdLandPricePerSqmAtFirst}
          onLandPricePerSqmAtFirstChange={(v) => onChange({ phdLandPricePerSqmAtFirst: v })}
          buildingStdPriceAtFirst={asset.phdBuildingStdPriceAtFirst}
          onBuildingStdPriceAtFirstChange={(v) => onChange({ phdBuildingStdPriceAtFirst: v })}
          // 양도시
          transferDate={transferDate}
          landPriceYearAtTransfer={asset.phdLandPriceYearAtTransfer}
          landPriceYearAtTransferIsManual={asset.phdLandPriceYearAtTransferIsManual}
          onLandPriceYearAtTransferChange={(year, isManual) =>
            onChange({
              phdLandPriceYearAtTransfer: year,
              phdLandPriceYearAtTransferIsManual: isManual,
            })
          }
          landPricePerSqmAtTransfer={asset.phdLandPricePerSqmAtTransfer || asset.mixedTransferLandPricePerSqm}
          onLandPricePerSqmAtTransferChange={(v) => onChange({ phdLandPricePerSqmAtTransfer: v })}
          buildingStdPriceAtTransfer={asset.phdBuildingStdPriceAtTransfer}
          onBuildingStdPriceAtTransferChange={(v) =>
            onChange({ phdBuildingStdPriceAtTransfer: v })
          }
          // 주택부수토지 공시지가는 독립 입력 — 연도 선택·Vworld 조회 버튼 노출.
          // 값은 phdLandPricePerSqm* (미입력 시 섹션 2 mixed 값으로 prefill·fallback).
        />
      </div>

      {provisoMessage && (
        <ToneCard tone="amber">
          <p className="text-xs" data-testid="mixed-phd-same-sum-notice">{provisoMessage}</p>
          {directPriceOpen && (
            <div className="mt-2 space-y-1">
              {/* 공시가격 조회를 붙이지 않는다 — 조회되는 값은 최초공시 가격이라 준용 가액이 아니다 */}
              <CurrencyInput
                label={MIXED_PHD_DIRECT_PRICE_LABEL}
                value={asset.mixedPhdProvisoHousingPrice}
                data-field="mixedPhdProvisoHousingPrice"
                onChange={(v) => onChange({ mixedPhdProvisoHousingPrice: v })}
                hint="공시된 개별주택가격이 아니라 아래 산식으로 구한 가액입니다. 건물 전체(지분 100%) 기준으로 입력하세요"
              />
              <p className="text-xs">
                최초공시 개별주택가격 ×{" "}
                <Frac
                  top="취득당시 합계"
                  bottom={
                    <>
                      취득당시 합계 + (취득당시 합계 − 전기 합계) × <Frac top="보유월수" bottom="기준시가 조정월수" />
                    </>
                  }
                />
              </p>
              <p className="text-xs">
                보유월수는 취득일부터
                최초공시일까지, 조정월수는 전기 기준시가 결정일부터 취득당시 기준시가 결정일 전날까지이고 1월 미만은 1월로 셉니다. 월수 비율은 1을 넘지
                않습니다(소득세법 시행규칙 §80①1호 가목·②·⑤).
              </p>
              {directSameAsFirst && (
                <p className="text-xs font-semibold" data-testid="mixed-phd-direct-same-as-first">
                  최초공시 개별주택가격과 같은 금액입니다. 전기 합계와 취득당시 합계가 같을 때만 맞는 값입니다. 준용해 산정한 가액인지 확인하세요.
                </p>
              )}
              {directAboveFirst && (
                <p className="text-xs font-semibold" data-testid="mixed-phd-direct-above-first">
                  최초공시 개별주택가격보다 큰 금액입니다. 전기 합계가 취득당시 합계보다 클 때만 나오는 값입니다. 준용해 산정한 가액인지 확인하세요.
                </p>
              )}
            </div>
          )}
        </ToneCard>
      )}
    </div>
  );
}
