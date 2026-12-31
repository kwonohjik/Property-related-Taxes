"use client";

/**
 * RedevelopmentValuationSection — 재개발 환산취득가 입력 (§166③ + §164⑦ PHD 패턴)
 *
 * 분리 사유: RedevelopmentBlock 800줄 정책 (사례 46 추가 대비, 2026-05-14).
 * 부모 파일에서 직접 인라인 렌더되던 ⑥ rose 카드(env 환산 기준시가) 영역.
 *
 * 정책 준수:
 *  - useEffect → store 미러링 금지 → useMemo 순수 계산
 *  - placeholder 숫자 예시 금지 → hint prop 한국어 설명
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { prefillAcqLandPrice } from "@/lib/calc/phd-acq-land-price-track";
import { isRedevPhdTriggered } from "@/lib/calc/redev-phd-trigger";
import { resolveRedevPhdProviso } from "@/lib/calc/redev-phd-same-sum";
import { redevPreApprovalAcqMode } from "@/lib/calc/redev-pre-approval-acq-mode";
import { redevPreApprovalAcquisitionDate } from "@/lib/calc/redev-carryover-acq-mode";
import { isRedevCarryoverDonorBasis } from "@/lib/calc/redev-carryover-acq-mode";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { useMemo } from "react";
import { useAssetUnregistered } from "./use-asset-unregistered";
import { estimatedDeductionRate } from "@/lib/tax-engine/legal-codes/transfer-nbl";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { Frac, FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { computeSalePriceTotal } from "@/lib/tax-engine/redevelopment-settlement";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";
import { effectiveRedevLandPricePerSqmAtAcq } from "@/lib/calc/transfer-pre1990-redev-bridge";
import { RedevLandSec164Input } from "./RedevLandSec164Input";
import { RedevSec164_8ProvisoCard } from "./RedevSec164_8ProvisoCard";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 지분 분할 축(폼 `assetSplitMode === "fractional"`) — 지분 자산의 산정방식 판정(`redevPreApprovalAcqMode`)·필요경비 칸이 담보 승을 확정하는 데 쓴다(⑧·④와 같은 축). */
  isFractionalSplit?: boolean;
}

export function RedevelopmentValuationSection({ asset, onChange, isFractionalSplit }: Props) {
  const deductionRate = estimatedDeductionRate(useAssetUnregistered(asset));
  const acqMode = redevPreApprovalAcqMode(asset, isFractionalSplit);
  // 「취득당시」 기준일 — 이월과세면 당초 증여자 취득일(§164⑦ 판정·조회 기준일 · 계획서 `redev-carryover-phd-donor-date.plan.md` Q-2 a).
  const acqRefDate = redevPreApprovalAcquisitionDate(asset);
  const donorNote = donorAcqDateNote(asset, acqRefDate);
  // 취득당시 토지 ㎡당 단가 — 1990.8.30. 전 취득은 비워 두면 영 §164④ 파생값(④·⑧과 같은 함수 · 계획서 §18).
  const landAcqEffective = effectiveRedevLandPricePerSqmAtAcq(asset);
  // §164⑦ 발동 여부 — 아래 미리보기는 환산 모드(acqMode === "estimated")에서만 이 값을 쓴다.
  const provisionTriggered = isRedevPhdTriggered(asset, isFractionalSplit);
  // §164⑦ 산식 괄호 단서(§164⑧ 준용) — ④·⑧과 같은 판정. 적용되면 분모를 대체하고, 전기 자료가 없으면 미리보기를 숨긴다.
  const proviso = resolveRedevPhdProviso(asset, isFractionalSplit);
  const sec164_8Denominator = proviso.kind === "applied" ? proviso.detail.denominator : null;
  // 환산취득가 미리보기 (useMemo) — PHD 패턴, 엔진 redevelopment-valuation.ts 와 동일 산식.
  const valuationPreview = useMemo(() => {
    // 환산 모드 — 부담부증여 K-5(완공 아파트)도 같다(`redevPreApprovalAcqMode`).
    if (acqMode !== "estimated") return null;
    const rights = parseAmount(asset.redevRightsValue);
    const D = parseAmount(asset.redevManagementDisposalHousingPrice);
    if (rights <= 0 || D <= 0) return null;

    const A = parseAmount(asset.redevFirstDisclosureHousingPrice);
    const area = parseDecimal(asset.redevLandArea);
    const landAcq = landAcqEffective;
    const bldAcq = parseAmount(asset.redevBuildingStdPriceAtAcq);
    const landFirst = parseAmount(asset.redevLandPricePerSqmAtFirst);
    const bldFirst = parseAmount(asset.redevBuildingStdPriceAtFirst);

    const canApplyMain =
      provisionTriggered && A > 0 && area > 0 && landAcq > 0 && landFirst > 0;

    let P_A: number;
    let sumAtAcq = 0;
    let sumAtFirst = 0;
    let step1Formula: string | null = null;

    if (canApplyMain) {
      sumAtAcq = multiplyByArea(landAcq, area) + bldAcq;
      sumAtFirst = multiplyByArea(landFirst, area) + bldFirst;
      if (sumAtFirst > 0) {
        const divisor = sec164_8Denominator ?? sumAtFirst;
        P_A = Number((BigInt(A) * BigInt(sumAtAcq)) / BigInt(divisor));
        step1Formula = `${A.toLocaleString("ko-KR")} × ${sumAtAcq.toLocaleString("ko-KR")} ÷ ${divisor.toLocaleString("ko-KR")}`;
      } else {
        P_A = 0;
      }
    } else {
      P_A = parseAmount(asset.redevAcquisitionHousingPrice);
    }

    if (P_A <= 0) return null;

    const converted = Number((BigInt(rights) * BigInt(P_A)) / BigInt(D));
    const missingFields = provisionTriggered && !canApplyMain;

    return {
      converted,
      provisionTriggered,
      canApplyMain,
      missingFields,
      A, area, landAcq, bldAcq, landFirst, bldFirst,
      sumAtAcq, sumAtFirst,
      P_A, D, rights,
      step1Formula,
      step2Formula: `${rights.toLocaleString("ko-KR")} × ${P_A.toLocaleString("ko-KR")} ÷ ${D.toLocaleString("ko-KR")}`,
    };
  }, [
    acqMode,
    provisionTriggered,
    sec164_8Denominator,
    asset.redevRightsValue,
    asset.redevManagementDisposalHousingPrice,
    asset.redevAcquisitionHousingPrice,
    asset.redevFirstDisclosureHousingPrice,
    asset.redevLandArea,
    landAcqEffective,
    asset.redevBuildingStdPriceAtAcq,
    asset.redevLandPricePerSqmAtFirst,
    asset.redevBuildingStdPriceAtFirst,
  ]);

  // ── 사례 37 — 토지 출자 §166③ 환산 미리보기 (land 분기) ──
  const isLand = asset.redevOriginalAssetType === "land";

  const landContribPreview = useMemo(() => {
    if (!isLand || acqMode !== "estimated") return null;
    const rights = parseAmount(asset.redevRightsValue);
    const landArea = parseDecimal(asset.redevLandArea) || 0;
    const pricePerSqmAcq = landAcqEffective;
    const pricePerSqmApproval = parseAmount(asset.redevLandPricePerSqmAtApproval) || 0;
    // 단가×면적 계산 우선, fallback은 legacy 총액
    const acq = (pricePerSqmAcq > 0 && landArea > 0)
      ? multiplyByArea(pricePerSqmAcq, landArea)
      : parseAmount(asset.redevLandStdPriceAtAcq);
    const approval = (pricePerSqmApproval > 0 && landArea > 0)
      ? multiplyByArea(pricePerSqmApproval, landArea)
      : parseAmount(asset.redevLandStdPriceAtApproval);
    const settlement = parseAmount(asset.redevSettlementAmount);
    if (rights <= 0 || acq <= 0 || approval <= 0) return null;

    // §166③ 환산취득가 = floor(권리가액 × landStdPriceAtAcq / landStdPriceAtApproval)
    const convertedAcq = Number((BigInt(rights) * BigInt(acq)) / BigInt(approval));
    // §163⑥ 개산공제 = floor(취득당시 토지 기준시가 × 율) — 미등기 0.3%
    const estDeduction = applyRate(acq, deductionRate);
    // 인가전 양도차익
    const preApprovalGain = rights - convertedAcq - estDeduction;
    /**
     * 인가후 양도차익 = 양도가액 − **분양가** (분양가는 청산금 방향에 따라 다르다).
     *
     * 🔴 종전에는 방향을 보지 않고 언제나 `− rights − settlement`(=납부 산식)를 썼다.
     *    엔진은 `computeSalePriceTotal`로 갈린다 —
     *      · 납부(pay)   : 권리가액 **+** 청산금
     *      · 수령(receive): 권리가액 **−** 청산금 (0 하한)
     *    (`redevelopment-settlement.ts:39~49` · `redevelopment-split.ts:406`)
     *    토지 출자 + 완공APT + 청산금 **수령** + 환산 조합은 2026-08-27에 차단이 해제돼
     *    실제로 도달 가능한 경로다. 그 조합에서 미리보기가 청산금의 **2배**만큼 어긋났다.
     *
     * 방향 판정·산식 모두 엔진의 단일 소스를 그대로 호출한다.
     */
    // 매수자 부담 양도소득세를 더하는 계산은 양도가액이 계산 뒤에 정해진다 — 매매대금으로 미리 보이지 않는다
    const actualTransferPrice = asset.buyerPaysTransferTax === true ? 0 : parseAmount(asset.actualSalePrice);
    const salePriceTotal = computeSalePriceTotal(
      rights,
      settlement,
      asset.redevSettlementDirection === "receive" ? "receive" : "pay",
    );
    const postApprovalGain = actualTransferPrice > 0
      ? actualTransferPrice - salePriceTotal
      : null;

    return {
      convertedAcq,
      estDeduction,
      deductionPct: `${deductionRate * 100}%`,
      preApprovalGain,
      postApprovalGain,
      settlementDirection: (asset.redevSettlementDirection === "receive" ? "receive" : "pay") as "pay" | "receive",
      rights,
      acq,
      approval,
      formula: `${rights.toLocaleString("ko-KR")} × ${acq.toLocaleString("ko-KR")} ÷ ${approval.toLocaleString("ko-KR")}`,
    };
  }, [
    isLand,
    acqMode,
    asset.redevRightsValue,
    asset.redevLandArea,
    landAcqEffective,
    asset.redevLandPricePerSqmAtApproval,
    asset.redevLandStdPriceAtAcq,
    asset.redevLandStdPriceAtApproval,
    asset.redevSettlementAmount,
    asset.redevSettlementDirection,
    asset.actualSalePrice,
    asset.buyerPaysTransferTax,
    deductionRate,
  ]);

  /**
   * §164⑦ 본문 발동 — 판정은 `lib/calc/redev-phd-trigger.ts` **단일 소스**.
   *
   * 종전에는 이 파일 안에서만 같은 식이 두 번 복제돼 있었고, 결과탭 계산서 게이트(L-1)가
   * 세 번째가 될 참이었다. 갈리면 「화면에는 블록이 없는데 계산서는 나오는」 어긋남이 된다.
   * (이 컴포넌트는 상위 `RedevelopmentBlock`이 환산 모드에서만 렌더하므로
   *  술어의 `useEstimatedAcquisition` 조건은 항상 충족된다 — 동작 동일.)
   */
  const isPreDisclosureTriggered = isRedevPhdTriggered(asset, isFractionalSplit);

  const landAreaNumber = parseDecimal(asset.redevLandArea) || undefined;
  // 세 칸(인가일·취득당시·최초공시)이 같은 종전 세대를 조회한다 — 소재지 동·호는 신축 세대라 쓰지 않는다.
  const priorUnitLookup = {
    dong: asset.redevPriorHouseDong.trim() || undefined,
    ho: asset.redevPriorHouseHo.trim() || undefined,
    requireUnit: true,
  };

  // 모드 선택은 상위 ⑤ 「종전 부동산 취득가액」 섹션의 라디오가 담당한다
  // (종전에는 이 컴포넌트가 「환산취득가 사용」 ToggleCard로 모드까지 겸했다 — 2026-08-13 통합).
  // 여기는 **환산을 고른 뒤의 입력 본문**만 렌더한다.
  return (
    <ToneCard tone="rose" bodyClassName="space-y-2">
      <div className="space-y-2">

        {/* ── 사례 37: 토지 출자 분기 ── */}
        {isLand ? (
          <LandContribValuationContent
            asset={asset}
            onChange={onChange}
            preview={landContribPreview}
            isFractionalSplit={isFractionalSplit}
          />
        ) : (
          <>
        {/* 🔴 배지는 «5a» — 부모와 겹치지 않는 하위 번호다 (2026-09-07 UI 리뷰 L6).
            이 컴포넌트는 `RedevelopmentBlock`의 `<ToneCard sectionNum={5}>` **본문 안에서**
            렌더되므로 「5」를 쓰면 한 카드에 5가 두 번 보인다. 같은 부모의 형제 분기
            `HousingContribEstimatedSection`이 이미 「5a」를 쓴다(세 분기는 상호배타적). */}
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-200 text-micro font-bold text-rose-800 select-none">5a</span>
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">환산 기준시가</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 시행령 §166 ③" label="시행령 §166③" />
          <LawArticleModal legalBasis="소득세법 시행령 §176의2 ② 2호" label="시행령 §176의2②2호" />
        </div>

        <FieldCard
          label="종전 공동주택 동·호"
          hint="재건축·재개발 전 아파트 등의 동·호 — 아래 공시가격 조회에만 씁니다. 단독·다가구주택이면 비워 두세요."
        >
          <div className="flex items-center gap-2 text-sm">
            <input
              type="text"
              aria-label="종전 공동주택 동"
              value={asset.redevPriorHouseDong}
              onChange={(e) => onChange({ redevPriorHouseDong: e.target.value })}
              className="w-24 rounded-md border border-border bg-background px-3 py-2"
            />
            <span>동</span>
            <input
              type="text"
              aria-label="종전 공동주택 호"
              value={asset.redevPriorHouseHo}
              onChange={(e) => onChange({ redevPriorHouseHo: e.target.value })}
              className="w-24 rounded-md border border-border bg-background px-3 py-2"
            />
            <span>호</span>
          </div>
        </FieldCard>

        <StandardPriceInput
          {...priorUnitLookup}
          propertyKind="house_individual"
          data-field="redevManagementDisposalHousingPrice"
          totalPrice={asset.redevManagementDisposalHousingPrice}
          onTotalPriceChange={(v) => onChange({ redevManagementDisposalHousingPrice: v })}
          jibun={asset.addressJibun || undefined}
          referenceDate={asset.redevApprovalDate}
          label="관리처분 인가일 주택공시가격"
          hint="§166③ 분모 — 인가일 현재 공시된 개별주택가격(단독·다가구) 또는 공동주택가격(아파트 등)"
        />

        <FieldCard
          label="최초공시일"
          field="redevFirstDisclosureDate"
          hint={`개별주택가격/공동주택가격 최초 공시일 (단독 2005-04-30, 공동 2006-04-28). 취득일이 이보다 이전이면 §164⑦ 본문 산식 발동.${donorNote}`}
        >
          <DateInput
            value={asset.redevFirstDisclosureDate}
            onChange={(v) => onChange({ redevFirstDisclosureDate: v })}
          />
        </FieldCard>

        {!isPreDisclosureTriggered && (
          <StandardPriceInput
            {...priorUnitLookup}
            propertyKind="house_individual"
            data-field="redevAcquisitionHousingPrice"
            totalPrice={asset.redevAcquisitionHousingPrice}
            onTotalPriceChange={(v) => onChange({ redevAcquisitionHousingPrice: v })}
            jibun={asset.addressJibun || undefined}
            referenceDate={acqRefDate}
            label="취득당시 주택공시가격"
            hint={`§166③ 분자 — 취득일 현재 공시된 개별주택가격(단독·다가구) 또는 공동주택가격(아파트 등)${donorNote}`}
          />
        )}

        {isPreDisclosureTriggered && (
          <div className="rounded-md border border-rose-200 bg-rose-50/60 p-3 space-y-3 dark:bg-rose-950/40">
            <p className="text-caption font-semibold text-rose-700 dark:text-rose-300">
              §164⑦ 본문 발동 — 환산 주택가격 = 최초공시 주택가격 ×{" "}
              <Frac top="취득시 합계 기준시가" bottom="최초공시 당시 합계 기준시가" />
            </p>

            <StandardPriceInput
              {...priorUnitLookup}
              propertyKind="house_individual"
              data-field="redevFirstDisclosureHousingPrice"
              totalPrice={asset.redevFirstDisclosureHousingPrice}
              onTotalPriceChange={(v) => onChange({ redevFirstDisclosureHousingPrice: v })}
              jibun={asset.addressJibun || undefined}
              referenceDate={asset.redevFirstDisclosureDate}
              label="최초공시 주택가격"
            />

            {/* 토지 면적은 ① 기본정보로 이전했다 (2026-08-04) —
                `asset-sections/AssetAreaRedevelopment.tsx`. 여기에 다시 추가하지 말 것. */}

            {/* ── 토지 기준시가 — 2시점을 한 섹션에 (2026-08-24 항목축 재편) ──
                종전에는 「취득시(Sum_A)」·「최초공시 당시(Sum_F)」 **시점축** 2박스가
                각각 토지·건물을 담았다. 같은 종류의 값을 나란히 보게 항목축으로 바꿨다.
                Sum_A·Sum_F 합계는 아래 미리보기 박스가 값과 함께 그대로 보여준다. */}
            <div className="rounded-md border border-rose-100 bg-white/70 dark:bg-white/5 p-2 space-y-2">
              <p className="text-caption font-semibold text-rose-700 dark:text-rose-300">토지 기준시가</p>
              <LandPriceLookupField
                label="취득시 개별공시지가 (원/㎡)"
                data-field="redevLandPricePerSqmAtAcq"
                hint={`Vworld API 조회 — 기준연도 = 취득연도. 취득시 합계 기준시가를 구성합니다${donorNote}`}
                pricePerSqm={asset.redevLandPricePerSqmAtAcq || (landAcqEffective > 0 ? String(landAcqEffective) : "")}
                onPricePerSqmChange={(v) => onChange({ redevLandPricePerSqmAtAcq: v })}
                area={landAreaNumber}
                referenceDate={acqRefDate}
                jibun={asset.addressJibun || undefined}
              />
              <RedevLandSec164Input asset={asset} onChange={onChange} isFractionalSplit={isFractionalSplit} />
              <LandPriceLookupField
                label="최초공시 당시 개별공시지가 (원/㎡)"
                data-field="redevLandPricePerSqmAtFirst"
                hint="Vworld API 조회 — 기준연도 = 최초공시연도 (단독 2005, 공동 2006). 최초공시 당시 합계 기준시가를 구성합니다"
                pricePerSqm={asset.redevLandPricePerSqmAtFirst}
                onPricePerSqmChange={(v) => onChange({ redevLandPricePerSqmAtFirst: v })}
                area={landAreaNumber}
                referenceDate={asset.redevFirstDisclosureDate}
                jibun={asset.addressJibun || undefined}
              />
            </div>

            {/* ── 건물 기준시가 — 2시점 + 계산기 런처 1개 ──
                종전에는 두 칸 모두 "수동 입력"이라 이 자산에는 계산기 진입점이 아예 없었다.
                감면 PHD(`ReductionPhdInput`)와 **같은 2시점 구조**이므로 같은 모달을
                `onApplyBoth`로 배선한다 — 한 번 계산해 두 필드를 동시에 채운다. */}
            <div className="rounded-md border border-rose-100 bg-white/70 dark:bg-white/5 p-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-caption font-semibold text-rose-700 dark:text-rose-300">건물 기준시가</p>
                <BuildingStdPriceModalButton
                  buttonLabel="건물 기준시가 계산"
                  transferSectionLabel="최초공시 시점"
                  /**
                   * 🔴 반드시 고정한다 — 없으면 모달에 세목 라디오가 뜨고, 사용자가
                   * 「상속·증여(1시점)」로 바꾸면 결과 카드가 `onApply`(여기선 **미배선**)를
                   * 부르는 「이 금액 적용」 버튼을 낸다. 두 필드 중 아무것도 안 채워지는
                   * **침묵 no-op**인데 스냅샷은 저장돼, 결과탭에 「취득시 (재개발 환산 §164⑦)」
                   * 라벨을 단 상증 계산서가 한 장 뜬다. 이 호출부는 양도 2시점 전용이다.
                   */
                  lockedTaxType="transfer"
                  initialAddress={stdPriceAddressOf(asset)}
                  snapshotKey={`bsp-${asset.assetId}-redev-phd`}
                  prefill={{
                    landAreaM2: asset.redevLandArea || undefined,
                    acquisitionDate: acqRefDate,
                    transferDate: asset.redevFirstDisclosureDate,
                    /**
                     * ⚠️ 취득연도 ≤2000이면 `undefined`가 온다 — 그 구간의 위치지수는
                     * **2001.1.1 현재** 공시지가를 써야 하는데 재개발 폼에 그 필드가 없기 때문이다
                     * (트랙 규칙·근거 조문은 `lib/calc/phd-acq-land-price-track.ts` 단일 소스).
                     * §164⑦ 발동 조건이 「취득일 < 최초공시일(2005/2006)」이라 ≤2000 취득이 흔하다.
                     * 그때는 모달 안 `LandPriceLookupField`로 사용자가 직접 조회한다(dead-end 아님).
                     */
                    acqLandPricePerSqm: prefillAcqLandPrice(
                      acqRefDate,
                      asset.redevLandPricePerSqmAtAcq,
                    ),
                    transferLandPricePerSqm: asset.redevLandPricePerSqmAtFirst || undefined,
                  }}
                  /* 두 필드를 **단일 배치 patch**로 — 두 번 나눠 부르면 뒤 patch가 앞 값을
                     stale spread로 덮는다(memory `feedback_multikey_patch_stale_spread_overwrite`). */
                  onApplyBoth={(acq, first) =>
                    onChange({
                      redevBuildingStdPriceAtAcq: String(acq),
                      redevBuildingStdPriceAtFirst: String(first),
                    })
                  }
                />
              </div>
              <FieldCard label="취득시 건물 기준시가" field="redevBuildingStdPriceAtAcq" hint="국세청 건물 기준시가 (총액, 원). 취득시 합계 기준시가를 구성합니다 — 계산기 결과 수정 가능">
                <CurrencyInput label=""
                  value={asset.redevBuildingStdPriceAtAcq}
                  onChange={(v) => onChange({ redevBuildingStdPriceAtAcq: v })}
                  hideUnit
                />
              </FieldCard>
              <FieldCard label="최초공시 당시 건물 기준시가" field="redevBuildingStdPriceAtFirst" hint="국세청 건물 기준시가 (총액, 원). 최초공시 당시 합계 기준시가를 구성합니다 — 계산기 결과 수정 가능">
                <CurrencyInput label=""
                  value={asset.redevBuildingStdPriceAtFirst}
                  onChange={(v) => onChange({ redevBuildingStdPriceAtFirst: v })}
                  hideUnit
                />
              </FieldCard>
            </div>
          </div>
        )}

        <RedevSec164_8ProvisoCard asset={asset} onChange={onChange} isFractionalSplit={isFractionalSplit} />

        {valuationPreview && proviso.kind !== "needs_input" && (
          <div className="mt-2 rounded-md bg-rose-100/60 border border-rose-200 p-2 text-xs space-y-1 dark:bg-rose-900/40">
            <p className="font-semibold text-rose-800 dark:text-rose-200">환산취득가 미리보기</p>
            {valuationPreview.canApplyMain && valuationPreview.step1Formula && (
              <>
                <p className="text-rose-700 dark:text-rose-300">
                  취득시 합계 기준시가 = 공시지가 × 면적 + 건물 기준시가 ={" "}
                  <span className="font-mono tabular-nums">{valuationPreview.sumAtAcq.toLocaleString("ko-KR")}</span>
                </p>
                <p className="text-rose-700 dark:text-rose-300">
                  최초공시 당시 합계 기준시가 = 공시지가 × 면적 + 건물 기준시가 ={" "}
                  <span className="font-mono tabular-nums">{valuationPreview.sumAtFirst.toLocaleString("ko-KR")}</span>
                </p>
                {sec164_8Denominator !== null && (
                  <p className="text-rose-700 dark:text-rose-300">
                    두 합계가 같아 §164⑧ 준용 분모로 대체 ={" "}
                    <span className="font-mono tabular-nums">{sec164_8Denominator.toLocaleString("ko-KR")}</span>
                  </p>
                )}
                <p className="text-rose-700 dark:text-rose-300">
                  1단계 (§164⑦ 본문) — 환산 주택가격 = 최초공시 주택가격 ×{" "}
              <Frac top="취득시 합계 기준시가" bottom={sec164_8Denominator !== null ? "§164⑧ 준용 분모" : "최초공시 당시 합계 기준시가"} />
                </p>
                <p className="text-rose-700 font-mono tabular-nums dark:text-rose-300">
                  = <FormulaText value={valuationPreview.step1Formula} /> = {valuationPreview.P_A.toLocaleString("ko-KR")}
                </p>
              </>
            )}
            <p className="text-rose-700 dark:text-rose-300">
              2단계 (§166③) — 환산취득가 = 권리가액 ×{" "}
              <Frac top={valuationPreview.canApplyMain ? "환산 주택가격" : "취득당시 주택가격"} bottom="관리처분 인가일 주택가격" />
            </p>
            <p className="text-rose-700 font-mono tabular-nums dark:text-rose-300">= <FormulaText value={valuationPreview.step2Formula} /></p>
            <p className="text-rose-700 font-mono tabular-nums dark:text-rose-300">= {valuationPreview.converted.toLocaleString("ko-KR")}</p>
            <p className="text-rose-700 dark:text-rose-300">
              §164⑦ 본문:{" "}
              <span className={valuationPreview.canApplyMain ? "font-semibold text-rose-900 dark:text-rose-200" : "text-rose-700 dark:text-rose-400"}>
                {valuationPreview.canApplyMain
                  ? "발동 — 2단계 산식 적용"
                  : valuationPreview.provisionTriggered
                    ? "트리거(취득일 < 최초공시일) 이나 필수입력 누락 → 본문 미적용"
                    : "미발동 — 취득당시 주택공시가격 사용"}
              </span>
            </p>
            {valuationPreview.missingFields && (
              <p className="text-rose-800 font-semibold dark:text-rose-200">
                ⚠ §164⑦ 본문 트리거 발동이지만 필수입력(최초공시 주택가격·토지면적·개별공시지가·건물 기준시가) 중 일부 누락 — 위 영역을 모두 채워주세요.
              </p>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </ToneCard>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 사례 37 — 토지 출자 §166③ 환산취득가 입력 서브 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

interface LandContribPreview {
  convertedAcq: number;
  estDeduction: number;
  deductionPct: string;
  preApprovalGain: number;
  postApprovalGain: number | null;
  rights: number;
  acq: number;
  approval: number;
  formula: string;
  /** 청산금 방향 — 인가후 분양가 산식이 갈린다(`computeSalePriceTotal`). */
  settlementDirection: "pay" | "receive";
}

interface LandContribProps {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  preview: LandContribPreview | null;
  isFractionalSplit?: boolean;
}

/**
 * 토지 출자 §166③ 환산취득가 입력 — 사례 37.
 *
 * 토지 기준시가 비율로 취득가액 환산:
 *   환산취득가 = floor(권리가액 × 취득당시 토지기준시가 / 관리처분 직전 토지기준시가)
 *
 * housing 분기의 PHD 패턴(라목값)과 달리, 토지만 있으므로 건물 기준시가 불필요.
 *
 * 입력 패턴: LandPriceLookupField (원/㎡) × 면적 = 총액 (feedback_land_price_lookup_field 준수).
 * housing 분기의 redevLandPricePerSqmAtAcq 필드를 §166③ 분자로 재사용.
 * §166③ 분모는 신규 redevLandPricePerSqmAtApproval 필드.
 * legacy 총액 필드(redevLandStdPriceAtAcq/redevLandStdPriceAtApproval)는 deprecated — sessionStorage 호환용 유지.
 *
 * 정책:
 *  - useEffect → store 미러링 금지 (props.preview는 useMemo 순수 계산으로 부모에서 전달)
 *  - §99①1호 시점 모호성 안내 카드 포함 (2007.1.1 vs 2006.1.1)
 *  - LandPriceLookupField 재사용 — Vworld API 조회 활성화 (jibun prop)
 */
function LandContribValuationContent({ asset, onChange, preview, isFractionalSplit }: LandContribProps) {
  const fmt = (n: number) => n.toLocaleString("ko-KR");
  const landAreaNumber = parseDecimal(asset.redevLandArea) || undefined;
  const acqRefDate = redevPreApprovalAcquisitionDate(asset);
  const landAcqEffective = effectiveRedevLandPricePerSqmAtAcq(asset);

  return (
    <div className="space-y-2">
      {/* 안내 헤더 */}
      <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2 space-y-1 dark:bg-amber-950/40">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">5a</span>
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">토지 출자 — §166③ 비율 환산</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 시행령 §166 ③" label="시행령 §166③" />
          <LawArticleModal legalBasis="소득세법 시행령 §163 ⑥" label="시행령 §163⑥" />
        </div>
        <p className="text-caption text-amber-700 dark:text-amber-300">
          환산취득가 = 권리가액 ×{" "}
          <Frac
            top={<strong>취득당시 토지기준시가</strong>}
            bottom={<strong>관리처분 직전 토지기준시가</strong>}
          />
        </p>
        <p className="text-caption text-amber-700 dark:text-amber-400">
          기준시가 = 개별공시지가 (원/㎡) × 면적 (㎡) — Vworld 자동 조회 가능
        </p>
      </div>

      {/* 토지 면적은 ① 기본정보로 이전했다 (2026-08-04) —
          `asset-sections/AssetAreaRedevelopment.tsx`가 `isLand` 분기에 맞춰
          §166③ hint를 표시한다. 여기에 다시 추가하지 말 것. */}

      {/* 취득당시 토지 ㎡당 단가 — §166③ 분자 */}
      <LandPriceLookupField
        label="취득당시 토지 ㎡당 단가"
        data-field="redevLandPricePerSqmAtAcq"
        hint={`§166③ 분자 — 취득일 기준 개별공시지가 (원/㎡). Vworld 조회 또는 국세청 기준시가 확인.${donorAcqDateNote(asset, acqRefDate)}`}
        pricePerSqm={asset.redevLandPricePerSqmAtAcq || (landAcqEffective > 0 ? String(landAcqEffective) : "")}
        onPricePerSqmChange={(v) => onChange({ redevLandPricePerSqmAtAcq: v })}
        area={landAreaNumber}
        referenceDate={acqRefDate}
        jibun={asset.addressJibun || undefined}
      />
      <RedevLandSec164Input asset={asset} onChange={onChange} isFractionalSplit={isFractionalSplit} />

      {/* 관리처분 직전 토지 ㎡당 단가 — §166③ 분모 */}
      <LandPriceLookupField
        label="관리처분 직전 토지 ㎡당 단가"
        data-field="redevLandPricePerSqmAtApproval"
        hint="§166③ 분모 — 관리처분 인가일 직전 개별공시지가 (원/㎡). §99①1호 공시기준일 적용."
        pricePerSqm={asset.redevLandPricePerSqmAtApproval}
        onPricePerSqmChange={(v) => onChange({ redevLandPricePerSqmAtApproval: v })}
        area={landAreaNumber}
        referenceDate={asset.redevApprovalDate}
        jibun={asset.addressJibun || undefined}
      />

      {/* §99①1호 시점 모호성 안내 */}
      <div className="rounded-md border border-violet-200 bg-violet-50/70 p-2 text-caption text-violet-700 space-y-0.5 dark:text-violet-300 dark:bg-violet-950/40">
        <p className="font-semibold">§99①1호 시점 모호성 안내</p>
        <p>관리처분 인가일 직전 공시기준일 해석이 실무상 분분합니다.</p>
        <p>• 2007년 개정 전 취득 시 공시기준일 2006.1.1 기준값을 사용하는 견해가 있습니다.</p>
        <p>• 2007년 개정 후에는 인가일 당해 공시지가(전년도 1.1 기준)가 일반적입니다.</p>
        <p>담당 세무사 확인 후 해당 시점 연도의 Vworld 공시지가를 조회·입력하세요.</p>
      </div>

      {/* 환산취득가 미리보기 */}
      {preview && (
        <div className="mt-2 rounded-md bg-amber-100/60 border border-amber-200 p-2 text-xs space-y-1 dark:bg-amber-900/40">
          <p className="font-semibold text-amber-800 dark:text-amber-200">환산취득가 미리보기 (§166③)</p>
          <p className="text-amber-700 dark:text-amber-300">
            취득당시 토지기준시가 = {landAreaNumber ? `${fmt(landAreaNumber)} ㎡ × ` : ""}{fmt(landAcqEffective)} 원/㎡ = {fmt(preview.acq)}
          </p>
          <p className="text-amber-700 dark:text-amber-300">
            관리처분 직전 토지기준시가 = {landAreaNumber ? `${fmt(landAreaNumber)} ㎡ × ` : ""}{fmt(parseAmount(asset.redevLandPricePerSqmAtApproval) || 0)} 원/㎡ = {fmt(preview.approval)}
          </p>
          <p className="text-amber-700 dark:text-amber-300">
            환산취득가 = {fmt(preview.rights)} × <Frac top={fmt(preview.acq)} bottom={fmt(preview.approval)} />
          </p>
          <p className="text-amber-700 font-mono tabular-nums dark:text-amber-300">= <FormulaText value={preview.formula} /> = {fmt(preview.convertedAcq)}</p>
          <p className="text-amber-700 dark:text-amber-300">
            개산공제 (§163⑥) = {fmt(preview.acq)} × {preview.deductionPct} = {fmt(preview.estDeduction)}
          </p>
          <p className="text-amber-700 dark:text-amber-300">
            인가전 양도차익 = 권리가액 {fmt(preview.rights)} − 환산취득가 {fmt(preview.convertedAcq)} − 개산공제 {fmt(preview.estDeduction)} ={" "}
            <strong>{fmt(preview.preApprovalGain)}</strong>
          </p>
          {preview.postApprovalGain !== null && (
            <p className="text-amber-700 dark:text-amber-300">
              인가후 양도차익 = 양도가액 − 분양가({preview.settlementDirection === "receive" ? "권리가액 − 수령 청산금" : "권리가액 + 납부 청산금"}) ={" "}
              <strong>{fmt(preview.postApprovalGain)}</strong>
            </p>
          )}
          {asset.buyerPaysTransferTax === true && (
            <p className="text-amber-700 dark:text-amber-300">인가후 양도차익 = 계산 후 표시 (매수자 부담세액을 더한 양도가액으로 계산합니다)</p>
          )}
          <div className="mt-1 rounded border border-rose-200 bg-rose-50/70 p-1 text-micro text-rose-700 dark:text-rose-300 dark:bg-rose-950/40">
            인가후 분 장기보유특별공제 = 0 — 소득세법 §95② 본문 괄호
          </div>
        </div>
      )}
    </div>
  );
}

/** 이월과세면 「취득당시」가 당초 증여자 취득일임을 칸 hint에 덧붙인다(「소득세법」 제97조의2①1호 — 계획서 `redev-carryover-phd-donor-date.plan.md` D-3). */
function donorAcqDateNote(asset: AssetForm, acqRefDate: string | undefined): string {
  return isRedevCarryoverDonorBasis(asset) && acqRefDate ? ` · 이월과세 — 취득일은 당초 증여자 취득일(${acqRefDate})입니다.` : "";
}
