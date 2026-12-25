"use client";

/**
 * ⑤ 세부담 시뮬레이션(선택 단계 — 계획서 §4.7 · T9 · D8 · P8).
 *
 * 결과 화면 안에 입력을 두지 않는다 — 판정 결과를 지우지 않으려고 입력을 store 중과 슬롯(`simulationInput`)에 두고, 「세액 비교하기」가
 * 판정과 시뮬레이션을 한 요청으로 받는다(`callMultiHouseSurchargeJudgmentAPI(form, simulation)`).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CtaButton } from "@/components/calc/shared/WizardNav";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { CurrencyInput, formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { SurchargeSimulationCard } from "@/components/calc/results/surcharge/SurchargeSimulationCard";
import { parseAmount } from "@/lib/calc/number-parse";
import { judgmentSimulationOwnershipRatio } from "@/lib/calc/judgment-ownership-share";
import { formatOwnershipPercent } from "@/lib/calc/transfer-tax-api-asset-basics";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { simulationShortTermNote } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import { toOptionalDate } from "@/lib/api/date-coerce";
import {
  SIMULATION_DEMOLISHED_TEXT,
  SIMULATION_USAGE_CHANGED_TEXT,
  SIMULATION_NON_RESIDENT_TEXT,
  SIMULATION_NOT_PURCHASE_HOUSING_TEXT,
  SIMULATION_PRE_DEEMED_TEXT,
  SIMULATION_REDEV_MEMBER_NOTICE,
  SIMULATION_UNREGISTERED_NOTICE,
  surchargeSimulationUnsupportedReason,
  type SurchargeSimulationInputForm,
} from "@/lib/calc/surcharge-simulation-input";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";

import type { SurchargeSimulation } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-simulation";

/** MHS2612-MS-17 — 서버 unsupported 사유별 문구(화면 술어와 같은 상수) */
const SERVER_UNSUPPORTED_TEXT: Record<Extract<SurchargeSimulation, { status: "unsupported" }>["reason"], string> = {
  not_purchase_housing: SIMULATION_NOT_PURCHASE_HOUSING_TEXT,
  non_resident: SIMULATION_NON_RESIDENT_TEXT,
  demolished_before_balance: SIMULATION_DEMOLISHED_TEXT,
  usage_changed_before_balance: SIMULATION_USAGE_CHANGED_TEXT,
  pre_deemed_purchase: SIMULATION_PRE_DEEMED_TEXT,
};

type Props = {
  form: OneHouseJudgmentFormData;
  result: MultiHouseSurchargeJudgmentResponse | null;
  input: SurchargeSimulationInputForm;
  onInputChange: (patch: Partial<SurchargeSimulationInputForm>) => void;
  onSimulate: () => void;
  isLoading: boolean;
  error: string | null;
};

export function StepSimulation({ form, result, input, onInputChange, onSimulate, isLoading, error }: Props) {
  const unsupported =
    surchargeSimulationUnsupportedReason(form) ??
    (result && !result.scope.supported ? "판정 범위 밖이라 중과 여부에 따른 세액을 비교하지 않습니다 — ④ 판정 결과에서 사유를 확인하세요." : null);

  if (unsupported) {
    return (
      <div data-testid="surcharge-simulation-unsupported">
        <ToneCard tone="amber" sectionNum="5" title="세부담 시뮬레이션">
          <p className="text-sm leading-relaxed">{unsupported}</p>
        </ToneCard>
      </div>
    );
  }

  const simulation = result?.simulation;
  const transferPrice = parseAmount(form.contractTotalPrice);
  // MHS2612-MS-26 — 공동명의면 ④ 본문(`toSurchargeSimulationPayload`)과 같은 함수로 지분율을 읽는다
  const primary = form.assets?.[0];
  const shareRatio = judgmentSimulationOwnershipRatio(primary);
  const sharePercent = shareRatio !== undefined && primary ? formatOwnershipPercent(primary.ownershipNumerator, primary.ownershipDenominator) : null;

  // MHS2612-MS-44 — 단기 보유 고지는 양도일 연혁에 맞춘다. 판정 사실을 고치면 결과가 비워져(`result === null`) route의 범위 밖 판정이 없으므로 li가 스스로 날짜 게이트를 가진다(null = 시행 전 양도 → li 없음).
  const shortTermNote = simulationShortTermNote(toOptionalDate(form.transferDate));

  return (
    <div className="space-y-6">
      <ToneCard tone="sky" sectionNum="5" title="세부담 시뮬레이션 입력">
        <p className="text-sm leading-relaxed">
          같은 사실로 양도세를 두 번 계산합니다 — <b>판정대로(A)</b>와 <b>중과가 없다면(B)</b>. 매매로 취득한 주택을 실지거래가액으로 계산하고,{" "}
          {sharePercent !== null
            ? `공동명의 — 양도가액·취득가액·필요경비에 본인 지분율 ${sharePercent}를 곱해 계산합니다(양도세 계산기와 같은 방식). 취득가액·필요경비는 주택 전체 금액으로 넣으세요.`
            : "단독 소유 주택을 전부 양도하는 것으로 봅니다."}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">양도가액</dt>
          <dd className="font-mono tabular-nums" data-testid="surcharge-sim-transfer-price">
            {transferPrice > 0 ? formatKRW(transferPrice) : "미입력"} (② 예상 양도가액)
          </dd>
          {shareRatio !== undefined && transferPrice > 0 && (
            <>
              <dt className="text-muted-foreground">본인 지분 양도가액</dt>
              <dd className="font-mono tabular-nums" data-testid="surcharge-sim-share-transfer-price">
                {formatKRW(applyRatio(transferPrice, shareRatio))} (지분 {sharePercent})
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">취득일</dt>
          <dd>{form.assets?.[0]?.acquisitionDate || "미입력"}</dd>
        </dl>
        <FieldCard label="취득가액" hint={shareRatio !== undefined ? "매매계약서의 실지거래가액 — 공동명의면 주택 전체 금액" : "매매계약서의 실지거래가액"}>
          <CurrencyInput
            data-testid="surcharge-sim-acquisition-price"
            label="취득가액"
            hideLabel
            hideUnit
            value={input.acquisitionPrice}
            onChange={(acquisitionPrice) => onInputChange({ acquisitionPrice })}
          />
        </FieldCard>
        <FieldCard label="필요경비 합계" hint="자본적지출액과 양도비를 더한 금액 — 없으면 비워 두세요">
          <CurrencyInput
            data-testid="surcharge-sim-expenses"
            label="필요경비 합계"
            hideLabel
            hideUnit
            value={input.expenses}
            onChange={(expenses) => onInputChange({ expenses })}
          />
        </FieldCard>
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>연간 기본공제는 이 양도에 처음 쓰는 것으로 보았습니다.</li>
          {shortTermNote !== null && <li data-testid="surcharge-simulation-short-term-notice">{shortTermNote}</li>}
          {form.isUnregistered && <li data-testid="surcharge-simulation-unregistered-notice">{SIMULATION_UNREGISTERED_NOTICE}</li>}
          {/* MHS2612-MS-27 — 원조합원 재개발 신축주택은 판정 폼이 가를 수 없어(표식 칸 없음) 고정 안내만 둔다 */}
          <li data-testid="surcharge-simulation-redev-notice">{SIMULATION_REDEV_MEMBER_NOTICE}</li>
          <li>지방소득세를 포함한 금액입니다.</li>
          {/* 리뷰 US-70 — 시뮬레이션은 취득가액·경비만 바꿔 계산한다. 감면 입력을 받지 않으므로 반영하지 않는다는 사실을 알린다 */}
          <li data-testid="surcharge-simulation-no-reduction-notice">
            조세특례제한법 감면·특례세율(예: §98①1호 세율 20%, §98의3 등의 양도소득금액 차감)은 반영하지 않았습니다 — 감면주택이면 양도소득세 계산기에서 감면을 입력해 계산하세요.
          </li>
        </ul>
        {error && (
          <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        <div className="flex justify-end">
          <CtaButton data-testid="surcharge-simulate-cta" onClick={onSimulate} disabled={isLoading}>
            {isLoading ? "계산 중…" : "세액 비교하기"}
          </CtaButton>
        </div>
      </ToneCard>

      {simulation?.status === "unsupported" && (
        <ToneCard tone="amber" title="세부담 시뮬레이션">
          <p className="text-sm leading-relaxed" data-testid="surcharge-simulation-server-unsupported">
            {SERVER_UNSUPPORTED_TEXT[simulation.reason]}
          </p>
        </ToneCard>
      )}
      {simulation?.status === "computed" && (
        <ToneCard tone="violet" title="세액 비교">
          <SurchargeSimulationCard simulation={simulation} />
        </ToneCard>
      )}
    </div>
  );
}
