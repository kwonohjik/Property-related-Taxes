"use client";

/**
 * NetAssetCalculationTable — 자산총액·부채총액 입력 (별지 2~3쪽)
 *
 * 법령: 상증령 §55① + 상증규 §17의2 1~4호
 *
 * 산식:
 *   자산총액 (가) = ① + ② + ③ + ④ + ⑤ − ⑥ − ⑦ → ⑧ 소계
 *   부채총액 (나) = ⑨ + ⑩ + ⑪ + ⑫ + ⑬ + ⑭ + ⑮ − ⑯ − ⑰ − ⑱ → ⑲ 소계  (2025.07.10 양식)
 *   영업권 포함 전 순자산가액 (다) = ⑧ − ⑲ (음수 가능 — 0원 하한은 영업권 합산 뒤)
 *
 * Plan: docs/00-pm/inheritance-unlisted-stock-valuation-besshi-4-buppyo-3.plan.md
 */

import { Fragment } from "react";
import { useMemo, useState } from "react";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";

/**
 * 음수(△유보·평가차손·유상감자·이연법인세자산)가 정상값인 순자산 필드 — 상증령 §55①·상증칙 §17의2.
 * Zod가 z.number()(signed)로 선언한 4필드와 1:1(unlisted-stock-valuation-v2.schema.ts).
 * 나머지 자산·부채 행은 .nonnegative()이므로 부호 입력 불가.
 */
const SIGNED_NET_ASSET_KEYS = new Set<string>([
  "assetValuationDelta", // ② 평가차액(§60·§66 평가가액 − 장부)
  "corpTaxReservedAmount", // ③ 법인세법상 유보금액(△유보)
  "paidInCapitalIncrease", // ④ 유상증자 등(유상감자는 음수)
  "deferredTaxAdjustment", // ⑱ 이연법인세대 등
]);
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { calcNetAssetTotal } from "@/lib/tax-engine/property-valuation/net-asset-calc";
import { NET_ASSET_ADJUSTMENT_CELLS } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { netAssetAdjustmentRowsOf } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { withResolvedNetAssetRows } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import type { NetAssetAdjustmentCell } from "@/lib/tax-engine/property-valuation/net-asset-adjustment-rows";
import { AdjustmentRowsPanel } from "./NetAssetAdjustmentRowsInput";
import { AdjustmentRowsStartButton } from "./NetAssetAdjustmentRowsInput";
import { ReserveRowsInput } from "./ReserveRowsInput";
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

interface AssetRow {
  key: keyof Pick<UnlistedNetAssetCalculation,
    | "bsTotalAssets"
    | "assetValuationDelta"
    | "corpTaxReservedAmount"
    | "paidInCapitalIncrease"
    | "otherEarnedRights"
    | "prepaidExpenses"
    | "preGiftRetainedEarnings">;
  label: string;
  cellNum: string;
  sign: "+" | "−";
  description?: string;
  /** 넣을 금액·넣지 않을 금액 안내 — 행 아래 전체 폭 */
  note?: string;
}

interface LiabilityRow {
  key: keyof Pick<UnlistedNetAssetCalculation,
    | "bsTotalLiabilities"
    | "corporateTaxPayable"
    | "farmingSurtax"
    | "localIncomeTax"
    | "dividendPayable"
    | "retirementProvision"
    | "otherProvision"
    | "reserveExcluded"
    | "allowanceExcluded"
    | "deferredTaxAdjustment">;
  label: string;
  cellNum: string;
  sign: "+" | "−";
  description?: string;
  /** 넣을 금액·넣지 않을 금액 안내 — 행 아래 전체 폭 */
  note?: string;
}

const ASSET_ROWS: AssetRow[] = [
  { key: "bsTotalAssets", label: "재무상태표상 자산가액", cellNum: "①", sign: "+" },
  { key: "assetValuationDelta", label: "평가차액", cellNum: "②", sign: "+", description: "§60·§66 평가가액 − 장부" },
  { key: "corpTaxReservedAmount", label: "법인세법상 유보금액", cellNum: "③", sign: "+" },
  { key: "paidInCapitalIncrease", label: "유상증자 등", cellNum: "④", sign: "+", note: "직전 사업연도말 재무상태표로 평가할 때만 넣습니다. 유상감자는 음수로 넣습니다. 평가기준일 재무상태표에 이미 반영됐으면 넣지 않습니다." },
  { key: "otherEarnedRights", label: "지급받을 권리 확정 가액", cellNum: "⑤", sign: "+", description: "§17의2 1호 — 자산 가산" },
  { key: "prepaidExpenses", label: "선급비용 + 무형자산", cellNum: "⑥", sign: "−", description: "§17의2 2호 — 자산 차감", note: "선급비용은 평가기준일 현재 비용으로 확정된 금액만 넣습니다. 무형자산은 개발비입니다. 개발비를 넣었다면 ③의 개발비 유보는 ㉢ 뺌으로 처리합니다." },
  { key: "preGiftRetainedEarnings", label: "증자일 전 잉여금 유보액", cellNum: "⑦", sign: "−", note: "증자일 전의 잉여금을 신입주주에게 분배하지 않는 조건으로 증자한 경우에만 넣습니다." },
];

const LIABILITY_ROWS: LiabilityRow[] = [
  { key: "bsTotalLiabilities", label: "재무상태표상 부채액", cellNum: "⑨", sign: "+" },
  { key: "corporateTaxPayable", label: "법인세", cellNum: "⑩", sign: "+", description: "§17의2 3호 가" },
  { key: "farmingSurtax", label: "농어촌특별세", cellNum: "⑪", sign: "+", description: "§17의2 3호 가" },
  { key: "localIncomeTax", label: "지방소득세", cellNum: "⑫", sign: "+", description: "§17의2 3호 가" },
  { key: "dividendPayable", label: "확정 배당금·상여금", cellNum: "⑬", sign: "+", description: "§17의2 3호 나" },
  { key: "retirementProvision", label: "퇴직급여 추계액", cellNum: "⑭", sign: "+", description: "§17의2 3호 다 — 전원 퇴직 가정" },
  { key: "otherProvision", label: "기타 (충당금 중 평가기준일 현재 비용으로 확정된 것)", cellNum: "⑮", sign: "+", description: "§17의2 3호 나·4호 단서 가", note: "사망에 따라 지급이 확정된 퇴직수당금·공로금 등 지급의무가 확정됐지만 재무상태표 부채(⑨)에 없는 금액을 넣습니다. 비용으로 확정된 충당금이 ⑨에 이미 있고 ⑰에서 빼지 않았다면 넣지 않습니다." },
  { key: "reserveExcluded", label: "제준비금", cellNum: "⑯", sign: "−", description: "§17의2 4호 본문 — 부채 차감" },
  { key: "allowanceExcluded", label: "제충당금", cellNum: "⑰", sign: "−", description: "§17의2 4호 본문 — 부채 차감", note: "비용으로 확정된 충당금은 제외합니다. 퇴직급여충당금은 퇴직보험예치금·국민연금전환금을 빼기 전 금액을 넣습니다. ② 평가차액에서 채권을 대손충당금 차감 전 금액으로 평가했다면 그 대손충당금은 넣지 않습니다." },
  { key: "deferredTaxAdjustment", label: "이연법인세대 등", cellNum: "⑱", sign: "−", note: "재무상태표에 있는 이연법인세부채는 양수로, 이연법인세자산은 음수로 넣습니다." },
];

function AdjustmentLockedHint() {
  return <span className="block text-micro text-violet-700 dark:text-violet-300">아래 행 합에서 자동 계산</span>;
}

export interface NetAssetCalculationTableProps {
  netAssetValueRaw: UnlistedNetAssetCalculation;
  onChange: (next: UnlistedNetAssetCalculation) => void;
  /** 섹션 번호 (부모 UnlistedStockV2Card 단일 출처 — 다-섹션 카드 패턴) */
  sectionNum?: number;
  /**
   * ②평가차액에 엔진이 자동으로 더하는 보유주식(상호출자·10% 초과) 발행법인명 — ② 칸 중복 입력 안내용.
   * 아래 미리보기(⑧·다)는 입력값만 합산해 그 주입액이 빠져 있다(계산 전이라 주입액이 없다).
   */
  crossHoldingInjectionNames?: string[];
  /** 평가기준일(입력 → 상속개시일·증여일) — 부채 현가 방식 행(상증령 §58②) 도출 */
  evaluationDate?: Date | string;
}

export function NetAssetCalculationTable({
  netAssetValueRaw,
  onChange,
  sectionNum = 5,
  crossHoldingInjectionNames = [],
  evaluationDate,
}: NetAssetCalculationTableProps) {
  function update<K extends keyof UnlistedNetAssetCalculation>(
    key: K,
    value: UnlistedNetAssetCalculation[K],
  ) {
    onChange({ ...netAssetValueRaw, [key]: value });
  }

  /**
   * PR-M: 보험법인 토글 — 3 필드 중 하나라도 값이 있으면 ON, 사용자 수동 override 가능.
   *
   * 🔴 IG-059: 종전엔 `useState(insuranceHasValue)`로 **마운트 시점에만** 초기화했다.
   * 이력 조회 모달이 `netAssetValueRaw`를 통째로 교체해도(후보 변환이 보험 3필드를 싣는다)
   * 이 컴포넌트는 key 없이 같은 자리에 유지되어 **재마운트되지 않으므로** 토글은 OFF로 남았다.
   * 그러면 책임준비금 등이 ⑲ 부채총액 미리보기와 엔진 양쪽에 계속 가산되는데 화면의 토글은
   * OFF이고 금액 칸은 보이지도 않는다 — 그리고 사용자가 확인하려 ON→OFF 하면 3필드가
   * undefined로 지워져 값이 소실된다.
   *
   * ⇒ 표시 상태는 **데이터에서 파생**하고, state에는 「사용자가 값 없이 연 것」만 남긴다
   *    (같은 저장소가 이미 이 안티패턴을 High로 판정해 `mergerBlock`을 useMemo derive로 바꿨다).
   */
  const insuranceHasValue =
    (netAssetValueRaw.insuranceReservePolicy ?? 0) > 0 ||
    (netAssetValueRaw.insuranceExtraordinaryReserve ?? 0) > 0 ||
    (netAssetValueRaw.insuranceSurrenderReserve ?? 0) > 0;
  const [insuranceUserOpened, setInsuranceUserOpened] = useState(false);
  const insuranceCompanyOpen = insuranceHasValue || insuranceUserOpened;

  function toggleInsuranceCompany(next: boolean) {
    setInsuranceUserOpened(next);
    if (!next) {
      // OFF 시 3 필드 모두 클리어 (silent omission 차단 — UI/엔진 일관성)
      onChange({
        ...netAssetValueRaw,
        insuranceReservePolicy: undefined,
        insuranceExtraordinaryReserve: undefined,
        insuranceSurrenderReserve: undefined,
      });
    }
  }

  // 행 단위 평가차액 입력 시 ②(assetValuationDelta)를 보정값으로 치환 (엔진 단일 진실 일치)
  const isDeltaRowMode = (netAssetValueRaw.evaluationDeltaRows?.length ?? 0) > 0;
  // PR-0c — ③ 유보금액 행 단위 입력 시 ③을 「포함」 행 합으로 치환 (엔진 net-asset-calc와 같은 함수)
  const isReserveRowMode = (netAssetValueRaw.corpTaxReservedRows?.length ?? 0) > 0;
  const effectiveRaw = useMemo(
    () => withResolvedNetAssetRows(netAssetValueRaw, undefined, evaluationDate),
    [netAssetValueRaw, evaluationDate],
  );

  // 자동 합산 미리보기 — 엔진과 같은 함수. 다 = 사실값(음수 가능), §55① 전단 0원 하한은 영업권 합산 뒤에 건다(§55③ · Q-1)
  const { totalAssets, totalLiabilities, netAssetBeforeGoodwill } = useMemo(
    () => calcNetAssetTotal(effectiveRaw),
    [effectiveRaw],
  );
  const isAdjustmentCell = (key: string): key is NetAssetAdjustmentCell =>
    (NET_ASSET_ADJUSTMENT_CELLS as readonly string[]).includes(key);
  const isAdjustmentRowMode = (key: string) =>
    isAdjustmentCell(key) && netAssetAdjustmentRowsOf(netAssetValueRaw, key).length > 0;
  const hasReceivableCalcRow = (netAssetValueRaw.evaluationDeltaRows ?? []).some((r) => r.calc?.kind === "receivable" || r.calc?.kind === "receivable_pv");
  /** 서로 얽힌 칸의 안내 — 자동 입력은 하지 않는다 */
  const allowanceNotices = [
    ...(effectiveRaw.retirementProvision > 0 && effectiveRaw.allowanceExcluded === 0
      ? ["⑭ 퇴직급여 추계액을 넣었습니다. 재무상태표에 퇴직급여충당금이 있으면 ⑰에 차감 전 금액을 넣습니다."]
      : []),
    ...(hasReceivableCalcRow && effectiveRaw.allowanceExcluded > 0
      ? ["② 평가차액에서 채권 원본으로 평가한 행이 있습니다. 그 채권의 대손충당금은 ⑰에 넣지 않습니다."]
      : []),
  ];

  return (
    <ToneCard
      tone="violet"
      sectionNum={sectionNum}
      bodyClassName="space-y-3"
      title={
        <>
          순자산가액 (별지 2~3쪽 + §55·§17의2){" "}
          <LawArticleModal legalBasis="상증령 §55" label="§55" />{" "}
          <LawArticleModal legalBasis="상증규 §17의2" label="규§17의2" />
        </>
      }
    >
      <p className="text-caption text-violet-700 dark:text-violet-300/80">
        자산총액 ⑧ − 부채총액 ⑲ = 다.영업권 포함 전 순자산가액 (영업권을 더한 뒤 0원 이하이면 0원 — §55① 전단)
      </p>

      {/* 자산총액 표 */}
      <div className="rounded border border-emerald-200 bg-emerald-50/60 p-2 space-y-1 dark:bg-emerald-950/40">
        <p className="text-caption font-semibold text-emerald-800 dark:text-emerald-200">가. 자산총액</p>
        {ASSET_ROWS.map((row) => {
          // ② 평가차액은 행 단위 입력(4번 표) 활성 시 read-only + 보정값 표시 (dual-truth 방지)
          const isDeltaRowLocked = row.key === "assetValuationDelta" && isDeltaRowMode;
          const isReserveRowLocked = row.key === "corpTaxReservedAmount" && isReserveRowMode;
          const isLocked = isDeltaRowLocked || isReserveRowLocked || isAdjustmentRowMode(row.key);
          const displayValue = isLocked ? effectiveRaw[row.key] : netAssetValueRaw[row.key];
          return (
            <Fragment key={row.key}>
            <div className="grid grid-cols-[16rem_1fr] items-center gap-2 py-0.5">
              <div className="text-caption">
                <span className={`font-mono ${row.sign === "+" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                  {row.cellNum} {row.sign}
                </span>{" "}
                {row.label}
                {row.description && (
                  <span className="block text-micro text-gray-600 dark:text-gray-400">({row.description})</span>
                )}
                {isDeltaRowLocked && (
                  <span className="block text-micro text-emerald-700 dark:text-emerald-300">
                    ④ 평가차액 표(자산 합 − 부채 합)에서 자동 계산
                  </span>
                )}
                {isReserveRowLocked && (
                  <span className="block text-micro text-violet-700 dark:text-violet-300">
                    아래 유보금액 행(「포함」 행 합)에서 자동 계산
                  </span>
                )}
                {isAdjustmentCell(row.key) && (
                  <AdjustmentRowsStartButton cell={row.key} netAssetValueRaw={netAssetValueRaw} onChange={onChange} />
                )}
                {isAdjustmentRowMode(row.key) && <AdjustmentLockedHint />}
              </div>
              <CurrencyInput
                label={row.label}
                hideLabel
                allowNegative={SIGNED_NET_ASSET_KEYS.has(row.key)}
                value={String(displayValue || "")}
                onChange={(v) => update(row.key, parseAmount(v))}
                placeholder="0"
                hideUnit
                disabled={isLocked}
                data-testid={`net-asset-${row.key}`}
              />
            </div>
            {row.note && (
              <p data-testid={`net-asset-note-${row.key}`} className="pb-1 text-micro text-gray-600 dark:text-gray-400">
                {row.note}
              </p>
            )}
            {isAdjustmentCell(row.key) && (
              <AdjustmentRowsPanel cell={row.key} netAssetValueRaw={netAssetValueRaw} onChange={onChange} />
            )}
            {row.key === "corpTaxReservedAmount" && (
              <ReserveRowsInput netAssetValueRaw={netAssetValueRaw} onChange={onChange} />
            )}
            {row.key === "assetValuationDelta" && crossHoldingInjectionNames.length > 0 && (
              <ToneCard tone="amber" className="py-2">
                <p data-testid="net-asset-delta-cross-holding-notice" className="text-caption">
                  {crossHoldingInjectionNames.map((n) => `「${n}」`).join("·")} 주식은 적용액(장부가액과 보충적
                  평가액 중 큰 금액)이 장부가액보다 크면 그 차액이 ② 평가차액에 자동으로 더해집니다. 같은 주식의
                  평가차액을 이 칸에 다시 넣으면 두 번 더해집니다. 아래 ⑧ 소계·다 미리보기에는 이 자동 주입액이
                  빠져 있습니다(「다른 비상장법인 주식 평가」 결과 카드의 자동 주입액 참조).
                </p>
              </ToneCard>
            )}
            </Fragment>
          );
        })}
        <div className="border-t border-emerald-300 pt-1 mt-1 flex justify-between text-caption font-bold text-emerald-900 dark:text-emerald-200">
          <span>⑧ 자산총액 소계</span>
          <span className="font-mono tabular-nums">{totalAssets.toLocaleString("ko-KR")}원</span>
        </div>
      </div>

      {/* 부채총액 표 */}
      <div className="rounded border border-rose-200 bg-rose-50/60 p-2 space-y-1 dark:bg-rose-950/40">
        <p className="text-caption font-semibold text-rose-800 dark:text-rose-200">나. 부채총액</p>
        {LIABILITY_ROWS.map((row) => (
          <div key={row.key}>
            <div className="grid grid-cols-[16rem_1fr] items-center gap-2 py-0.5">
              <div className="text-caption">
                <span className={`font-mono ${row.sign === "+" ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                  {row.cellNum} {row.sign}
                </span>{" "}
                {row.label}
                {row.description && (
                  <span className="block text-micro text-gray-600 dark:text-gray-400">({row.description})</span>
                )}
                {isAdjustmentCell(row.key) && (
                  <AdjustmentRowsStartButton cell={row.key} netAssetValueRaw={netAssetValueRaw} onChange={onChange} />
                )}
                {isAdjustmentRowMode(row.key) && <AdjustmentLockedHint />}
              </div>
              <CurrencyInput
                label={row.label}
                hideLabel
                allowNegative={SIGNED_NET_ASSET_KEYS.has(row.key)}
                value={String(effectiveRaw[row.key] || "")}
                onChange={(v) => update(row.key, parseAmount(v))}
                placeholder="0"
                hideUnit
                disabled={isAdjustmentRowMode(row.key)}
                data-testid={`net-asset-${row.key}`}
              />
            </div>
            {row.note && (
              <p data-testid={`net-asset-note-${row.key}`} className="pb-1 text-micro text-gray-600 dark:text-gray-400">
                {row.note}
              </p>
            )}
            {isAdjustmentCell(row.key) && (
              <AdjustmentRowsPanel cell={row.key} netAssetValueRaw={netAssetValueRaw} onChange={onChange} />
            )}
            {row.key === "allowanceExcluded" &&
              allowanceNotices.map((notice) => (
                <p key={notice} data-testid="net-asset-allowance-notice" className="pb-1 text-micro text-amber-700 dark:text-amber-300">
                  {notice}
                </p>
              ))}
          </div>
        ))}
        <div className="border-t border-rose-300 pt-1 mt-1 flex justify-between text-caption font-bold text-rose-900 dark:text-rose-200">
          <span>⑲ 부채총액 소계</span>
          <span className="font-mono tabular-nums">{totalLiabilities.toLocaleString("ko-KR")}원</span>
        </div>
      </div>

      {/* PR-M: 보험법인 준비금 (§17의2 4호 단서 나·다 — 부채에서 차감하지 않는 준비금) */}
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        title="보험사업·보험회사 여부"
        description="책임준비금·비상위험준비금·해약환급금준비금은 부채에서 빼지 않습니다 (§17의2 4호 단서 나·다). 재무상태표 부채(⑨)에 들어 있지 않은 금액만 넣습니다"
        checked={insuranceCompanyOpen}
        onCheckedChange={toggleInsuranceCompany}
        variant="card"
      >
        <div className="space-y-1.5">
          <p className="text-caption text-violet-700 dark:text-violet-300/80">
            ※ 재무상태표 부채(⑨)에 이미 들어 있는 준비금을 여기에 또 넣으면 두 번 더해집니다. ⑯ 제준비금에도 넣지 않습니다.
          </p>
          <p data-testid="insurance-reserve-equity-notice" className="text-caption text-amber-700 dark:text-amber-300">
            확인 필요: 이익처분으로 자본에 적립한 비상위험준비금·해약환급금준비금(법인세법 §31②·§32①)을 부채에 더하는지는
            법령·해석에서 확인하지 못했습니다.
          </p>
          <div className="grid grid-cols-[24rem_1fr] items-center gap-2 py-0.5">
            <div className="text-caption">
              <span className="font-mono text-violet-700 dark:text-violet-300">+ 책임준비금</span>
              <span className="block text-micro text-gray-600 dark:text-gray-400">(법인세법 §30① / 보험업법 §120 — §17의2 4호 단서 나·다)</span>
            </div>
            <CurrencyInput
              label="책임준비금"
              hideLabel
              value={String(netAssetValueRaw.insuranceReservePolicy ?? "")}
              onChange={(v) => update("insuranceReservePolicy", Number(v.replace(/,/g, "")) || 0)}
              placeholder="0"
              hideUnit
            />
          </div>
          <div className="grid grid-cols-[24rem_1fr] items-center gap-2 py-0.5">
            <div className="text-caption">
              <span className="font-mono text-violet-700 dark:text-violet-300">+ 비상위험준비금</span>
              <span className="block text-micro text-gray-600 dark:text-gray-400">(법인세법 §31① — §17의2 4호 단서 나·다)</span>
            </div>
            <CurrencyInput
              label="비상위험준비금"
              hideLabel
              value={String(netAssetValueRaw.insuranceExtraordinaryReserve ?? "")}
              onChange={(v) => update("insuranceExtraordinaryReserve", Number(v.replace(/,/g, "")) || 0)}
              placeholder="0"
              hideUnit
            />
          </div>
          <div className="grid grid-cols-[24rem_1fr] items-center gap-2 py-0.5">
            <div className="text-caption">
              <span className="font-mono text-violet-700 dark:text-violet-300">+ 해약환급금준비금</span>
              <span className="block text-micro text-gray-600 dark:text-gray-400">(법인세법 §32① — §17의2 4호 단서 다, 보험회사 한정)</span>
            </div>
            <CurrencyInput
              label="해약환급금준비금"
              hideLabel
              value={String(netAssetValueRaw.insuranceSurrenderReserve ?? "")}
              onChange={(v) => update("insuranceSurrenderReserve", Number(v.replace(/,/g, "")) || 0)}
              placeholder="0"
              hideUnit
            />
          </div>
        </div>
      </ToggleCard>

      {/* 영업권 포함 전 순자산가액 */}
      <div className="rounded border-2 border-violet-400 bg-violet-100/80 p-3 flex justify-between items-center dark:bg-violet-900/40">
        <div>
          <p className="text-caption font-bold text-violet-900 dark:text-violet-200">다. 영업권 포함 전 순자산가액</p>
          <p className="text-micro text-violet-700 dark:text-violet-300">= 자산총액 ⑧ − 부채총액 ⑲ {netAssetBeforeGoodwill < 0 && "(음수 — 영업권을 합산한 뒤 0 이하이면 0, §55①·③)"}</p>
        </div>
        <span className="font-mono tabular-nums text-sm font-bold text-violet-900 dark:text-violet-200">
          {netAssetBeforeGoodwill.toLocaleString("ko-KR")}원
        </span>
      </div>
    </ToneCard>
  );
}
