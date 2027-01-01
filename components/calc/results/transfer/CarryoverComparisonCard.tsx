"use client";

/**
 * 이월과세 비교과세 결과 카드 — 소득세법 §97조의2
 *
 * A(이월과세 적용) · B(미적용) 두 시나리오를 나란히 표시.
 * 결정세액이 큰 시나리오에 "✓ 채택" 배지 (emerald).
 */

import { ToneCard } from "@/components/calc/shared/ToneCard";
import { cn } from "@/lib/utils";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { CarryoverDonorBuiltPenaltyCard } from "./CarryoverDonorBuiltPenaltyCard";
import { CarryoverPurchasedPartBlocks, CarryoverPurchasedPartNotes } from "./CarryoverPurchasedPartRows";
import {
  CARRYOVER_EXCLUSION_REASON_LABELS,
  carryoverComparisonPerformed,
  carryoverScenariosComputed,
  type CarryoverExclusionReason,
} from "@/lib/tax-engine/transfer-carryover-exclusion-labels";
import type {
  CarryoverTaxationDetail,
  CarryoverScenarioADetail,
  CarryoverScenarioBDetail,
} from "@/lib/tax-engine/types/transfer-carryover.types";

// ── 포맷 헬퍼 ────────────────────────────────────────────────────

function fmt(n: number): string {
  return formatKRW(n);
}

// ── 서브 컴포넌트: 단일 시나리오 컬럼 ───────────────────────────

export interface ScenarioColProps {
  label: string;
  adopted: boolean;
  children: React.ReactNode;
  determinedTax: number;
  /**
   * 신고단위(다건) 비교로 채택이 결정됐는가.
   * 이때 배지에서 「더 큰 세액」 문구를 뺀다 — 자산별 두 금액만 보면 **작은 쪽이 채택될 수 있고**,
   * 그것이 오류가 아니기 때문이다(§92③2호 결정세액은 신고 전체 기준).
   */
  filingUnit: boolean;
  /**
   * §97조의2 ② 3호 세액 비교가 수행됐는가 — 아닐 때(②2호 등 배제로 비교 없이 B 채택) 「더 큰 세액」은 거짓이다.
   * 비교 없이 채택했으므로 채택 배지는 「✓ 채택」뿐이다.
   */
  compared: boolean;
}

export function ScenarioCol({ label, adopted, children, determinedTax, filingUnit, compared }: ScenarioColProps) {
  return (
    <div
      className={cn(
        "flex-1 rounded-lg border p-3 space-y-2",
        adopted
          ? "border-emerald-300 bg-emerald-50/60 ring-1 ring-emerald-200 dark:bg-emerald-950/40"
          : "border-border bg-background",
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground">{label}</p>
        {adopted && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-caption font-bold text-emerald-700">
            {filingUnit || !compared ? "✓ 채택" : "✓ 채택 (더 큰 세액)"}
          </span>
        )}
      </div>
      {children}
      <div
        className={cn(
          "rounded-md border p-2 text-center",
          adopted ? "border-emerald-300 bg-emerald-100/60 dark:bg-emerald-900/40" : "border-border bg-muted/30",
        )}
      >
        <p className="text-caption text-muted-foreground mb-0.5">결정세액</p>
        <p className="text-base font-bold tabular-nums">{fmt(determinedTax)}</p>
      </div>
    </div>
  );
}

// ── 행 헬퍼 ─────────────────────────────────────────────────────

export function InfoRow({ label, value, sub = false }: { label: string; value: string; sub?: boolean }) {
  return (
    <div className={cn("flex justify-between text-xs", sub && "pl-2 text-muted-foreground")}>
      <span>{label}</span>
      {/* 금액 칸 정렬 규약 — `font-mono tabular-nums`가 한 쌍이다(components/calc/CLAUDE.md).
          `tabular-nums` 단독은 자릿수만 고정할 뿐 글립 폭이 본문 폰트라 콤마가 세로로 안 선다. */}
      {/* 금액 대신 안내 문장이 오면 본문 글꼴 — 고정폭은 한글 띄어쓰기를 벌린다. */}
      <span className={cn("font-medium whitespace-nowrap", !/^[가-힣]/.test(value) && "font-mono tabular-nums")}>{value}</span>
    </div>
  );
}

// ── Scenario A 상세 ──────────────────────────────────────────────

function ScenarioAContent({ a, adopted, filingUnit, compared }: {
  a: CarryoverScenarioADetail;
  adopted: boolean;
  filingUnit: boolean;
  compared: boolean;
}) {
  /**
   * ⚠️ 안분 내역은 **시나리오 A 자신**이 들고 있다(`giftTaxApportionment`).
   *    `result.transferBurdenedGiftBreakdown`은 **채택된 시나리오의 것**이라 B가 채택되면
   *    사라지는데, 이 컬럼은 채택과 무관하게 항상 그려지기 때문이다(E2E CB-4가 이 갭을 잡았다).
   */
  const ap = a.giftTaxApportionment;
  /**
   * 당초 증여 때 인수한 채무 부분(매입분)을 나눈 경우 — 이 카드의 `acquisitionPrice`·`transferGain`·`determinedTax`는 **증여분 카드 값**(조각 후)이다.
   * 조각 두 블록으로 그리고 결정세액은 신고 전체 값(`determinedTaxA`)을 쓴다(엔진 설계서 §2.6 — 증여분 카드의 단독 값은 합계와 달라 오해를 부른다).
   */
  const split = a.purchasedPartSplit;
  const giftTag = split ? " (증여분)" : "";
  return (
    <ScenarioCol
      label="[A] 이월과세 적용"
      adopted={adopted}
      determinedTax={split?.determinedTaxA ?? a.determinedTax}
      filingUnit={filingUnit}
      compared={compared}
    >
      <div className="space-y-1">
        {split ? (
          <CarryoverPurchasedPartBlocks split={split} />
        ) : (
          <>
            {/* 소유자 분리 — 양도차익이 본인 파트 값이므로 취득가액도 본인 파트 값(엔진 echo · 계획서 V-4) */}
            <InfoRow label={`취득가액 [${a.acquisitionIsRedevelopmentFiling ? "신고서 취득가액 · 인가 전·후 분 합 · 소령 §166①1호" : a.acquisitionIsBurdenedGiftShare ? "당초 증여자 취득가 × 채무비율 · 소령 §159①1호" : "당초 증여자 취득가"}${a.ownerSplitPart ? " · 본인 소유 파트" : ""}]`} value={fmt(a.ownerSplitPart?.acquisitionPrice ?? a.acquisitionPrice)} />
            <InfoRow label="보유기간 [당초 증여자 기산]" value={`${a.holdingPeriodYears}년`} />
            <InfoRow label="양도차익" value={fmt(a.transferGain)} />
          </>
        )}
        {a.giftTaxAddedToExpense > 0 && (
          <InfoRow
            label={`증여세 상당액 가산 [§163의2]${a.giftTaxLimitApplied ? " (한도 적용)" : ""}${giftTag}`}
            value={`+${fmt(a.giftTaxAddedToExpense)}`}
            sub
          />
        )}
        {a.donorCapexAddedToExpense > 0 && (
          <InfoRow
            label={`당초 증여자 자본적지출 [§97조의2 ① 2호]${giftTag}`}
            value={a.donorCapexUnapplied ? "개산공제를 적용해 반영하지 않음" : `+${fmt(a.donorCapexAddedToExpense)}`}
            sub
          />
        )}
        {a.donorCapexGuardApplied && (
          <p className="text-micro text-amber-700 pl-2 dark:text-amber-400">
            * 2024.1.1. 전 양도 — 증여자 자본적지출 불산입 (§97조의2 ① 2호 시행일)
          </p>
        )}
        {/**
          * 🔑 **부담부증여에서는 산입액이 입력액과 다르다** — 채무비율로 안분되기 때문이다
          * (「소득세법 시행령」 §163의2② 2호 「양도한 해당 자산가액」). 산식을 값 옆에 두지
          * 않으면 사용자는 「8천만을 넣었는데 왜 3,125만인가」를 알 수 없다.
          */}
        {ap && ap.apportioned !== ap.raw && (
          <p className="text-micro text-muted-foreground pl-2 leading-relaxed">
            * 증여세 상당액 {fmt(ap.raw)} ×{" "}
            <Frac
              top={`인수 채무액 ${fmt(ap.debtAmount)}`}
              bottom={`증여가액 ${fmt(ap.giftValuation)}`}
            />{" "}
            = <b>{fmt(ap.apportioned)}</b> (양도로 보는 부분만 산입 —
            시행령 §163의2② 2호)
          </p>
        )}
        {a.giftTaxLimitApplied && (
          <p className="text-micro text-amber-700 pl-2 leading-relaxed dark:text-amber-400">
            * 증여세 한도 발동 — {ap ? "안분액이 " : ""}「양도로 보는 부분」의 양도차익{" "}
            {fmt(a.giftTaxLimitCap)}을 넘어 한도까지만 산입 (시행령 §163의2② 후단)
          </p>
        )}
        {split && <CarryoverPurchasedPartNotes split={split} />}
      </div>
    </ScenarioCol>
  );
}

// ── Scenario B 상세 ──────────────────────────────────────────────

function ScenarioBContent({ b, determinedTax, adopted, isComparisonExclusion, filingUnit, compared }: {
  b: CarryoverScenarioBDetail;
  /** 열 결정세액 — 채무 부분을 나눈 결과면 신고 전체 B(`purchasedPartSplit.determinedTaxB`), 아니면 이 카드의 B */
  determinedTax: number;
  adopted: boolean;
  isComparisonExclusion: boolean;
  filingUnit: boolean;
  compared: boolean;
}) {
  return (
    <ScenarioCol
      label={`[B] 미적용 (비교과세)${isComparisonExclusion ? " ← 비교과세 세액 역전" : ""}`}
      adopted={adopted}
      determinedTax={determinedTax}
      filingUnit={filingUnit}
      compared={compared}
    >
      <div className="space-y-1">
        <InfoRow label={`취득가액 [${b.acquisitionIsRedevelopmentFiling ? "신고서 취득가액 · 인가 전·후 분 합 · 소령 §166①1호" : b.acquisitionIsBurdenedGiftShare ? "수증자 취득가 × 채무비율 · 소령 §159①1호" : "증여 당시 평가액"}${b.ownerSplitPart ? " · 본인 소유 파트" : ""}]`} value={fmt(b.ownerSplitPart?.acquisitionPrice ?? b.acquisitionPrice)} />
        <InfoRow label="보유기간 [수증자 기산]" value={`${b.holdingPeriodYears}년`} />
        <InfoRow label="양도차익" value={fmt(b.transferGain)} />
      </div>
    </ScenarioCol>
  );
}

// ── 적용배제 배너 ────────────────────────────────────────────────

/**
 * 배제 사유별 **출처** — 사용자가 선언한 것인가, 엔진이 판정한 것인가 (2026-09-05 · 코드리뷰 Q19).
 *
 * 🔴 종전에는 배너가 사유와 무관하게 **전부 「사용자 선언」**이라 적었다. 기간 초과·관계 요건은
 *   엔진이 날짜·관계로 **자동 판정**하는데도 사용자가 그렇게 선언한 것처럼 보였다.
 *
 * 귀속은 `transfer-tax-carryover-eligibility.ts`의 게이트 순서를 그대로 읽어 확정했다:
 *
 * | 사유 | 출처 | 근거 |
 * |---|---|---|
 * | `family_business` | **사용자 선언** | `exclusionDeclared.isFamilyBusinessInheritedAsset` (:73) |
 * | `relation_invalid` | 엔진 자동 | `isCarryoverRelationExcluded(관계·사망·증여일)` (:76) |
 * | `period_exceeded` | 엔진 자동 | `transferDate > 증여일 + 적용기간` (:79) |
 * | `expropriation` | **echo로 구분** | `expropriationExclusionSource` — 날짜로 자동 판정 / 고시일이 없어 저장 당시 선택값. echo가 없는 옛 결과는 사용자 선언 |
 * | `one_house_exemption` | **echo로 구분** | `oneHouseExclusionSource` — 저장 당시 선언(레거시) / 엔진 자동(D-8) |
 * | `tax_comparison` | 엔진 자동 | §97의2②3호 비교 (`:539`) — 배너 대상이 아니다 |
 *
 * ⚠️ **리뷰의 사실 오류를 정정한다** — 리뷰는 `family_business`를 「엔진 자동」이라 했으나
 *    실제로는 **사용자 플래그**다(위 :73). 표를 코드로 확인하지 않고 고쳤다면 반대로 틀렸을 것이다.
 *
 * ✅ `one_house_exemption`의 출처는 D45(2026-09-18)부터 엔진 echo `oneHouseExclusionSource`로 가른다 —
 *    선언 토글은 없어졌고, 선언은 옛 이력의 레거시 플래그로만 남는다. echo가 없으면(옛 결과) 둘 다 적는다.
 */
const EXCLUSION_REASON_SOURCE = {
  expropriation: "사용자 선언",
  one_house_exemption: "사용자 선언 또는 자동 판정",
  period_exceeded: "자동 판정",
  relation_invalid: "자동 판정",
  family_business: "사용자 선언",
  tax_comparison: "자동 판정",
} as const satisfies Record<CarryoverExclusionReason, string>;

// ── 메인 컴포넌트 ────────────────────────────────────────────────

interface Props {
  detail: CarryoverTaxationDetail;
}

/** 자동 판정과 저장 당시 선택이 갈리는 사유(②1호·②2호)의 출처 — echo가 있으면 그것으로, 없으면(옛 결과) 표의 값이다. */
function exclusionSourceLabel(detail: CarryoverTaxationDetail): string {
  if (detail.exclusionReason === "one_house_exemption") {
    if (detail.oneHouseExclusionSource === "legacy_declaration") return "저장 당시 사용자 선언";
    if (detail.oneHouseExclusionSource === "auto") return "자동 판정";
  }
  if (detail.exclusionReason === "expropriation") {
    if (detail.expropriationExclusionSource === "legacy_declaration") return "저장 당시 사용자 선택";
    if (detail.expropriationExclusionSource === "auto") return "자동 판정";
  }
  return (detail.exclusionReason && EXCLUSION_REASON_SOURCE[detail.exclusionReason]) ?? "판정 결과";
}

export function CarryoverComparisonCard({ detail }: Props) {
  const adoptedA = detail.adoptedScenario === "A";
  /**
   * 다건 신고에서는 §97의2②3호의 비교가 **신고 전체 결정세액**(§92③2호)으로 이뤄진다.
   * 그때 아래 A·B 두 금액은 **그 자산만 떼어낸 값**이라 채택 결과를 설명하지 못한다 —
   * A/B 전환이 세율군을 바꿔 다른 자산과의 누진 합산이 함께 움직이기 때문이다.
   * ⇒ 신고단위 비교값이 있으면 그것을 **판정 근거로** 함께 보여준다.
   */
  const filing = detail.filingUnitComparison;

  /** 채택 시나리오의 결정세액 — A·B를 카드에서 다시 비교하지 않고 엔진이 채택한 쪽을 그대로 읽는다. */
  const adoptedTax = adoptedA ? detail.scenarioA.determinedTax : detail.scenarioB.determinedTax;
  const scenariosComputed = carryoverScenariosComputed(detail);
  const compared = carryoverComparisonPerformed(detail);

  const periodLabel =
    detail.applicablePeriodYears === 10
      ? "10년 이내 (2022.12.31. 개정 — 증여일 ≥ 2023.1.1.)"
      : "5년 이내 (종전 규정)";

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4" data-print-section="carryover">
      {/* 헤더 */}
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">이월과세 비교과세 결과</p>
        <span className="text-caption text-muted-foreground">소득세법 §97조의2</span>
      </div>

      {/* 적용기간 */}
      <div className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        적용기간 판정: {periodLabel}
        {detail.isEligible ? (
          <span className="ml-2 text-emerald-700 font-medium dark:text-emerald-300">→ 이월과세 요건 충족</span>
        ) : detail.exclusionReason === "period_exceeded" ? (
          <span className="ml-2 text-rose-700 font-medium dark:text-rose-400">→ 기간 초과 — 이월과세 미적용</span>
        ) : null}
      </div>

      {/* 적용배제 배너 (배제 사유 있을 때) */}
      {!detail.isEligible && detail.exclusionReason && detail.exclusionReason !== "tax_comparison" && (
        <div className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs dark:bg-amber-950/40">
          <p className="font-semibold text-amber-800 mb-0.5 dark:text-amber-200">
            이월과세 적용배제 — {exclusionSourceLabel(detail)}
          </p>
          <p className="text-amber-700 dark:text-amber-300">{CARRYOVER_EXCLUSION_REASON_LABELS[detail.exclusionReason] ?? detail.exclusionReason}</p>
          {detail.oneHouseExclusionSource === "legacy_declaration" && (
            <p className="text-amber-700 mt-0.5 dark:text-amber-300">
              저장 당시 선언 기준으로 계산했습니다 — 입력 화면에서 「자동 판정으로 전환」하면 입력한 사실로 다시 판정합니다.
            </p>
          )}
          {detail.expropriationExclusionSource === "legacy_declaration" && (
            <p className="text-amber-700 mt-0.5 dark:text-amber-300">사업인정고시일이 없어 저장 당시 선택으로 판정했습니다 — 고시일을 입력하세요 · 확인 필요</p>
          )}
          <p className="text-amber-700 mt-1 dark:text-amber-400">→ 일반 양도소득세 계산 적용</p>
        </div>
      )}

      {/* D45 — 배우자 예외로 ②2호가 풀린 경우 (D-8이 걸릴 조합이었다) */}
      {detail.spouseOneHouseExceptionApplied && (
        <ToneCard tone="sky" title="§97조의2 ② 2호 불적용 — 배우자 예외">
          <p className="text-xs">
            증여일 현재 1세대1주택이던 주택을 배우자로부터 증여받은 경우(국세청 서면-2022-부동산-0068 등)
            — 이월과세를 적용해 비교했습니다.
          </p>
        </ToneCard>
      )}

      {/* A·B 두 시나리오 나란히 — 빈 시나리오로 끝난 배제(기간 초과·관계·수용·가업·레거시 ②2호)는 숨긴다(원 설계: 비교과세 미표시) */}
      {scenariosComputed && (
        <div className="flex gap-3">
          <ScenarioAContent a={detail.scenarioA} adopted={adoptedA} filingUnit={filing !== undefined} compared={compared} />
          <ScenarioBContent
            b={detail.scenarioB}
            determinedTax={detail.scenarioA.purchasedPartSplit?.determinedTaxB ?? detail.scenarioB.determinedTax}
            adopted={!adoptedA}
            isComparisonExclusion={detail.comparisonExclusion}
            filingUnit={filing !== undefined}
            compared={compared}
          />
        </div>
      )}

      {/* 증여자 신축·증축 §114조의2 가산세 — donorBuilt 입력이 있을 때만(적용 근거 또는 붙지 않은 이유) */}
      <CarryoverDonorBuiltPenaltyCard echo={detail.donorBuiltPenalty} />

      {/* 하단 요약 */}
      <div className="rounded-md border-t pt-3 space-y-1 text-xs text-muted-foreground">
        <div className="flex justify-between font-semibold text-foreground text-sm">
          <span>채택 시나리오: {detail.adoptedScenario} ({detail.adoptedScenario === "A" ? "이월과세 적용" : "이월과세 미적용"})</span>
          {filing === undefined && scenariosComputed && (
            <span data-testid="carryover-filing-tax">
              {compared
                ? `신고세액 = 시나리오 A·B 중 큰 금액 = ${fmt(adoptedTax)}`
                : `신고세액 = 시나리오 B(이월과세 미적용) 결정세액 = ${fmt(adoptedTax)}`}
            </span>
          )}
        </div>
        {filing !== undefined && (
          <div className="rounded-md border border-sky-200 bg-sky-50/60 px-3 py-2 space-y-0.5 dark:bg-sky-950/40">
            <p className="font-semibold text-sky-800 dark:text-sky-200">
              판정 근거 — 신고 전체 결정세액 비교 (§92③2호 · 다건 신고)
            </p>
            <div className="flex justify-between text-sky-900 tabular-nums dark:text-sky-200">
              <span>이월과세 적용 시</span>
              <span className="font-mono tabular-nums whitespace-nowrap">{fmt(filing.determinedTaxWithCarryover)}</span>
            </div>
            <div className="flex justify-between text-sky-900 tabular-nums dark:text-sky-200">
              <span>적용하지 않을 시</span>
              <span className="font-mono tabular-nums whitespace-nowrap">{fmt(filing.determinedTaxWithout)}</span>
            </div>
            <p className="text-sky-700 dark:text-sky-300">
              {detail.scenarioA.purchasedPartSplit
                ? "위 A·B 결정세액은 신고 전체의 결정세액입니다. §97조의2 ② 3호는 신고 전체의 결정세액을 비교합니다."
                : "위 A·B 금액은 이 자산만 떼어낸 값입니다. §97조의2 ② 3호는 신고 전체의 결정세액을 비교하므로, 두 판정이 갈릴 수 있습니다."}
            </p>
          </div>
        )}
        {detail.comparisonExclusion && (
          <p className="text-rose-700 dark:text-rose-400">
            ※ §97조의2 ② 3호 비교과세 — 시나리오 B 채택 (세액 역전
            {filing !== undefined ? " · 신고 전체 결정세액 기준" : ""})
          </p>
        )}
      </div>
    </div>
  );
}
