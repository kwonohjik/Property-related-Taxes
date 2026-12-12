"use client";

/**
 * SplitAcquisitionCostCard — 분할로 취득한 주식의 1주당 취득가액 계산 (소득세법 시행령 §163①5호 · 집행기준 97-163-9) 입력 (⑤)
 *
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-4
 * 노출·전송·검증 술어: `lib/calc/stock-split-acquisition-form.ts` (④·⑤·⑧ 공유 — 3중 패턴). 여기서 다시 정의하지 않는다.
 *
 * 입력 순서 = 집행기준 산식 순서: 토글 → 분할 전 취득비용 → 분할 전 보유 주식수 → 분할로 감소한 주식수
 *   → 과세된 의제배당액(가산) → 수령한 교부금(차감) → 분할로 교부받은 주식수 → 읽기 전용 산출.
 * 산출값은 엔진 leaf(`buildSplitAcquisitionDetail`)를 렌더 중에 불러 보인다 — store에 쓰지 않는다(useEffect 미러링 금지).
 *
 * **단건 카드와 lot 카드가 같은 컴포넌트다**(복제 금지) — `lot` prop이 있으면 취득 lot 축:
 *   칸·산식은 같고, 값은 그 lot의 7필드이며, lot 주식수는 교부받은 주식수 이하여야 한다(일부 양도 후 잔량 lot 허용 — ⑧).
 *
 * 범위(계획서 Q-2·Q-6): 분할(§163①5호)만 계산한다. 합병(§163①4호)·물적분할은 이 계산 대상이 아니고,
 * 존속하는 분할법인 주식의 취득가액은 수치를 만들지 않는다 — 안내 문구만 둔다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { SplitAcquisitionFormulaLines } from "@/components/calc/stock-transfer/SplitAcquisitionFormulaLines";
import {
  allowsSplitAcqLot,
  allowsSplitAcquisition,
  isSplitAcqLotOn,
  isSplitAcqOn,
  splitAcqFieldsIssue,
  splitAcqInputFromFields,
} from "@/lib/calc/stock-split-acquisition-form";
import { parseIntOrUndef } from "@/lib/calc/stock-transfer-tax-api-parse";
import {
  buildSplitAcquisitionDetail,
  splitLotSharesExceedDelivered,
  splitLotSharesExceedMessage,
} from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";
import type { SplitAcquisitionInput } from "@/lib/tax-engine/stock-transfer/types/stock-split-acquisition.types";
import type { StockSplitAcqFields } from "@/lib/stores/calc-wizard-stock-split-acq";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";

/** 「1주당 취득가액」 칸 hint — 합병·분할 공용 인용(소령 §163①4·5호). 분할 취득 계산이 켜지면 아래 계산 칸이 정본이다 */
export const MERGER_SPLIT_PER_SHARE_HINT = "합병·분할로 취득한 주식의 1주당 취득원가 (원) — 소령 §163①4·5호";
export const SPLIT_ACQ_ON_PER_SHARE_HINT =
  "분할 취득 계산이 켜져 있습니다 — 분할로 취득한 주식의 1주당 취득가액을 아래 계산 칸의 입력값으로 산출합니다 (소령 §163①5호)";

const OUT_OF_SCOPE_NOTICE =
  "합병(소령 §163①4호)·물적분할은 이 계산 대상이 아닙니다. 존속하는 분할법인 주식의 취득가액은 이 계산 대상이 아닙니다 — 별도 취득가액으로 입력하세요.";

type Props =
  | {
      /** 단건 취득 — 폼 전역 7필드 */
      form: StockTransferFormData;
      onChange: (patch: Partial<StockTransferFormData>) => void;
      lot?: undefined;
    }
  | {
      /** 취득 lot 축 — `form`은 시장·취득방식 맥락이고, 값은 `lot`의 7필드다 */
      form: StockTransferFormData;
      lot: AcquisitionLotForm;
      /** 0-based lot 행 — 표시 번호·testid·field 경로에 쓰인다 */
      lotIndex: number;
      onLotChange: (patch: Partial<AcquisitionLotForm>) => void;
      onChange?: undefined;
    };

export function SplitAcquisitionCostCard(props: Props) {
  const { form } = props;
  const lotProps = props.lot !== undefined ? props : null;
  const singleOnChange = props.lot === undefined ? props.onChange : null;
  const lot = lotProps?.lot;
  const lotIndex = lotProps?.lotIndex ?? 0;

  // 노출 술어는 ④·⑧과 같은 leaf — 통과하지 못하면 칸을 그리지 않고 폼에 남은 값은 inert다
  const visible = lot ? allowsSplitAcqLot(form, lot) : allowsSplitAcquisition(form);
  if (!visible) return null;

  const on = lot ? isSplitAcqLotOn(form, lot) : isSplitAcqOn(form);
  /** 7필드 — 단건은 폼, lot은 lot(구 저장값에 없으면 기본값) */
  const f: Partial<StockSplitAcqFields> = lot ?? form;
  const patch = (p: Partial<StockSplitAcqFields>) => {
    if (lotProps) lotProps.onLotChange(p);
    else singleOnChange?.(p);
  };
  const tid = lot ? `split-acq-lot-${lotIndex}` : "split-acq";
  const fieldPath = (name: keyof StockSplitAcqFields) => (lot ? `acquisitionLots[${lotIndex}].${name}` : name);

  const v = (x: string | undefined) => x ?? "";
  const issue = on ? splitAcqFieldsIssue(f) : null;
  // 렌더 중 파생 — 산출 가능한 입력일 때만 엔진 leaf 값을 보인다(store 미러링 아님)
  const detail = on && !issue ? buildSplitAcquisitionDetail(splitAcqInputFromFields(f) as SplitAcquisitionInput) : null;
  const requiredFilled = [f.splitAcqPreSplitTotalCost, f.splitAcqPreSplitShares, f.splitAcqReducedShares, f.splitAcqDeliveredShares].every(
    (x) => v(x) !== "",
  );
  // 4종이 모두 채워졌는데 산출이 막힐 때만 사유를 보인다 — 빈 폼에서 오류 문구를 미리 띄우지 않는다(⑧이 같은 판정으로 막는다)
  const showIssue = issue !== null && requiredFilled;
  const deliveredNum = parseIntOrUndef(v(f.splitAcqDeliveredShares));
  const lotShares = lot ? parseIntOrUndef(lot.shareCount) : undefined;
  // 판정은 엔진·⑫·⑧과 같은 leaf — 교부받은 주식수보다 많이 보유한 lot만 막는다(잔량 lot은 정상)
  const lotExceeds = lot !== undefined && splitLotSharesExceedDelivered(lotShares, deliveredNum);

  const shareInput = (name: "splitAcqPreSplitShares" | "splitAcqReducedShares" | "splitAcqDeliveredShares", label: string, testSuffix: string) => (
    <CurrencyInput
      label={label}
      hideLabel
      hideUnit
      placeholder="주식수 입력"
      value={v(f[name])}
      onChange={(x) => patch({ [name]: x })}
      data-testid={`${tid}-${testSuffix}`}
    />
  );

  return (
    <ToggleCard
      tone="amber"
      checked={on}
      onCheckedChange={(x) => patch({ splitAcqOn: x })}
      title={lot ? `분할로 취득한 주식의 취득가액을 계산 — 매수 #${lotIndex + 1}` : "분할로 취득한 주식의 취득가액을 계산"}
      description={
        on
          ? "분할 전 주식 취득비용에서 1주당 취득가액을 산출합니다 (소득세법 시행령 §163①5호 · 집행기준 97-163-9)"
          : "분할로 받은 주식의 1주당 취득가액을 직접 입력하는 대신 분할 전 취득비용으로 계산합니다 — 합병(소령 §163①4호)·물적분할은 이 계산 대상이 아닙니다"
      }
      data-testid={`${tid}-toggle`}
    >
      {on && (
        <div className="space-y-3 mt-2" data-testid={`${tid}-body`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <LawArticleModal legalBasis="소득세법 시행령 §163 ① 5호" label="시행령 §163①5호" />
            <LawArticleModal legalBasis="소득세법 §17 ② 6호" label="§17②6호" />
          </div>

          <ToneCard tone="sky" bodyClassName="space-y-1">
            <p className="text-xs text-sky-800 dark:text-sky-200" data-testid={`${tid}-scope-notice`}>
              {OUT_OF_SCOPE_NOTICE}
            </p>
          </ToneCard>

          <FieldCard
            label="분할 전 주식 취득비용 (원)"
            required
            field={fieldPath("splitAcqPreSplitTotalCost")}
            hint="분할 당시 보유하던 분할법인 주식을 취득하는 데 소요된 총금액 — 분할 전 보유 주식 전체 기준"
          >
            <CurrencyInput
              label="분할 전 주식 취득비용"
              hideLabel
              hideUnit
              value={v(f.splitAcqPreSplitTotalCost)}
              onChange={(x) => patch({ splitAcqPreSplitTotalCost: x })}
              data-testid={`${tid}-pre-split-cost`}
            />
          </FieldCard>

          <FieldCard
            label="분할 전 보유 주식수 (주)"
            required
            field={fieldPath("splitAcqPreSplitShares")}
            hint="분할 당시 보유하던 분할법인 주식의 전체 주식수"
          >
            {shareInput("splitAcqPreSplitShares", "분할 전 보유 주식수", "pre-split-shares")}
          </FieldCard>

          <FieldCard
            label="분할로 감소한 주식수 (주)"
            required
            field={fieldPath("splitAcqReducedShares")}
            hint="분할법인이 존속하면 소각 등으로 감소된 주식수(소득세법 §17②6호), 분할법인이 소멸하면 분할 전 보유 주식수와 같습니다"
          >
            {shareInput("splitAcqReducedShares", "분할로 감소한 주식수", "reduced-shares")}
          </FieldCard>

          <FieldCard
            label="분할 시 과세된 의제배당액 (원, 선택)"
            field={fieldPath("splitAcqDeemedDividendAmount")}
            hint="법인세법 §16①6호의 금액 — 분할 전 취득비용에 더합니다. 없으면 비워두세요(0으로 계산합니다)"
          >
            <CurrencyInput
              label="분할 시 과세된 의제배당액"
              hideLabel
              hideUnit
              value={v(f.splitAcqDeemedDividendAmount)}
              onChange={(x) => patch({ splitAcqDeemedDividendAmount: x })}
              data-testid={`${tid}-deemed-dividend`}
            />
          </FieldCard>

          <FieldCard
            label="수령한 교부금 (원, 선택)"
            field={fieldPath("splitAcqCashReceived")}
            hint="분할대가 중 금전이나 그 밖의 재산가액의 합계액 — 분할 전 취득비용에서 뺍니다. 없으면 비워두세요(0으로 계산합니다)"
          >
            <CurrencyInput
              label="수령한 교부금"
              hideLabel
              hideUnit
              value={v(f.splitAcqCashReceived)}
              onChange={(x) => patch({ splitAcqCashReceived: x })}
              data-testid={`${tid}-cash-received`}
            />
          </FieldCard>

          <FieldCard
            label="분할로 교부받은 주식수 (주)"
            required
            field={fieldPath("splitAcqDeliveredShares")}
            warning={lotExceeds && lotShares !== undefined && deliveredNum !== undefined ? splitLotSharesExceedMessage(lotShares, deliveredNum) : undefined}
            hint={
              lot
                ? "분할로 취득한 주식 전체의 주식수 — 이 매수 건의 주식수 이상이어야 합니다(일부를 이미 양도하고 남은 주식이면 더 적게 남을 수 있습니다). 1주당 취득가액은 교부받은 주식수 전체 기준입니다"
                : "분할로 취득한 주식 전체의 주식수 — 양도하는 주식수(1단계)와 달라도 됩니다. 취득가액은 1주당 취득가액 × 양도 주식수입니다"
            }
          >
            {shareInput("splitAcqDeliveredShares", "분할로 교부받은 주식수", "delivered-shares")}
          </FieldCard>

          {/* 읽기 전용 산출 — 엔진 leaf 값 */}
          <ToneCard tone="amber" title="1주당 취득가액 (자동 산출)" bodyClassName="space-y-2">
            <div data-testid={`${tid}-preview`}>
              {detail ? (
                <SplitAcquisitionFormulaLines input={detail.input} result={detail} testIdPrefix={`${tid}-preview`} />
              ) : (
                <p className="text-xs text-amber-800 dark:text-amber-200" data-testid={`${tid}-preview-pending`}>
                  분할 전 취득비용·분할 전 보유 주식수·분할로 감소한 주식수·분할로 교부받은 주식수를 입력하면 1주당 취득가액이 계산됩니다.
                </p>
              )}
              {showIssue && (
                <p role="alert" className="text-xs text-destructive" data-testid={`${tid}-issue`}>
                  {issue.message}
                </p>
              )}
            </div>
            <p className="text-micro text-amber-700 dark:text-amber-400">※ 최종 취득가액은 계산 결과 화면에서 확인하세요.</p>
          </ToneCard>
        </div>
      )}
    </ToggleCard>
  );
}
