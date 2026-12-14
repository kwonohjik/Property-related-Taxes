"use client";

/**
 * SellingHouseTwoHouseExclusionSection — 양도(selling) 주택 2주택 전용 중과배제 특례
 *
 * 소령 §167의10①3호(부득이한 사유 취득)·7호(소송 진행 중·소송 결과 취득). ① 본문이 「각 호의 어느 하나에
 * 해당하지 **않는** 주택」을 중과 대상으로 하므로 이 두 호는 **양도하는 주택 자신**에도 적용된다.
 * 종전에는 두 호가 「다른 보유 주택」 행에만 있어 양도 주택에는 입력 경로가 없었다(F-16).
 * 엔진은 effectiveHouseCount===2 에서 sellingHouse.* 플래그로 평가.
 *
 * 그 밖의 양도 주택 자체 특례(저당권·사원용·조특·문화재·어린이집)는 2주택 이상 공용인
 * `SellingHouseExclusionSection`(amber)이 담당한다 — 같은 `form.sellingHouseExclusion` 객체를 나눠 쓴다.
 *
 * 정책: ToggleCard/DateInput/DecimalInput/CurrencyInput 전용 · OFF 시 onChange 직접 patch
 *      (useEffect 미러링 금지).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

// MHS2612-MS-41 — §167의11 짝호는 새 법령 상수에서 가져온다(「소득세법 시행령 」 접두만 뗀다)
const UNAVOIDABLE_PAIR = MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_UNAVOIDABLE.replace("소득세법 시행령 ", "");
const LITIGATION_PAIR = MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_LITIGATION.replace("소득세법 시행령 ", "");

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;

interface Props {
  value: SellingExclusion | undefined;
  onChange: (v: SellingExclusion | undefined) => void;
}

export function SellingHouseTwoHouseExclusionSection({ value, onChange }: Props) {
  const v = value ?? {};
  function patch(partial: Partial<SellingExclusion>) {
    onChange({ ...v, ...partial });
  }

  // MHS2612-MS-41 — 문구는 §167의11 짝호를 함께 적는다(세대별 분기 없이 병기)
  return (
    <ToneCard tone="rose" bodyClassName="space-y-2.5" title="양도 주택 중과배제 특례 (2주택 시)">
      <p className="text-caption text-muted-foreground">
        양도하는 주택 자체가 아래 사유에 해당하면 2주택이어도 중과 배제됩니다 (소령 §167의10①3호·7호 · 주택과 조합원입주권·분양권 각 1개 세대는 {UNAVOIDABLE_PAIR}·{LITIGATION_PAIR.split("①")[1]}).
        유효 주택 수(§167의10① 괄호의 불산입 주택 제외)가 2채일 때만 적용됩니다.
      </p>

      {/* 3호 — 부득이한 사유 취득 */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={v.isUnavoidableReason ?? false}
        onCheckedChange={(b) =>
          patch({
            isUnavoidableReason: b,
            unavoidableResidenceYears: b ? v.unavoidableResidenceYears : undefined,
            unavoidableReasonResolvedDate: b ? v.unavoidableReasonResolvedDate : undefined,
            unavoidableReasonUnresolved: b ? v.unavoidableReasonUnresolved : undefined,
            acquisitionOfficialPrice: b ? v.acquisitionOfficialPrice : undefined,
          })
        }
        title="부득이한 사유 취득 주택"
        description={`취학·근무상 형편·질병 요양 등으로 다른 시·군으로 주거를 이전하며 취득 (소령 §167의10①3호 · 주택과 조합원입주권·분양권 각 1개 세대는 ${UNAVOIDABLE_PAIR})`}
      >
        <div className="space-y-2 pt-1">
          <div className="space-y-1">
            <CurrencyInput
              data-field="sellingHouseExclusion.acquisitionOfficialPrice"
              label="취득 당시 기준시가"
              value={v.acquisitionOfficialPrice ?? ""}
              onChange={(s) => patch({ acquisitionOfficialPrice: s || undefined })}
            />
            <p className="text-caption text-muted-foreground">
              3억원을 초과하지 않아야 배제 적용 — 양도 당시가 아니라 취득 당시 값입니다
            </p>
          </div>
          <div className="space-y-1" data-field="sellingHouseExclusion.unavoidableResidenceYears">
            <label className="block text-caption text-muted-foreground font-medium">거주기간 (년)</label>
            <DecimalInput
              value={v.unavoidableResidenceYears ?? ""}
              onChange={(s) => patch({ unavoidableResidenceYears: s || undefined })}
              placeholder="거주기간 입력"
            />
            <p className="text-caption text-muted-foreground">1년 이상이어야 배제 적용</p>
          </div>
          {/* 3호 괄호 「해당 사유가 해소된 날부터 3년」 — 해소일 또는 「미해소」 택일(빈 값 = 모름은 ⑧이 막는다) */}
          <ToggleCard
            variant="chip"
            tone="rose"
            data-testid="selling-unavoidable-unresolved"
            checked={v.unavoidableReasonUnresolved === true}
            onCheckedChange={(b) =>
              patch(
                b
                  ? { unavoidableReasonUnresolved: true, unavoidableReasonResolvedDate: undefined }
                  : { unavoidableReasonUnresolved: undefined },
              )
            }
            title="양도일 현재 사유가 해소되지 않음"
          />
          {v.unavoidableReasonUnresolved !== true && (
            <div className="space-y-1" data-field="sellingHouseExclusion.unavoidableReasonResolvedDate">
              <label className="block text-caption text-muted-foreground font-medium">
                사유 해소일{" "}
                <span className="text-muted-foreground font-normal">(해소된 날부터 3년 이내 양도)</span>
              </label>
              <DateInput
                value={v.unavoidableReasonResolvedDate ?? ""}
                onChange={(s) => patch({ unavoidableReasonResolvedDate: s || undefined })}
              />
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            해소일 또는 「양도일 현재 사유가 해소되지 않음」 중 하나가 필요합니다
          </p>
        </div>
      </ToggleCard>

      {/* 7호 — 소송 취득·진행 중 */}
      <ToggleCard
        variant="card"
        tone="rose"
        checked={v.isLitigationHousing ?? false}
        onCheckedChange={(b) =>
          patch({
            isLitigationHousing: b,
            litigationAcquisitionDate: b ? v.litigationAcquisitionDate : undefined,
            litigationPending: b ? v.litigationPending : undefined,
          })
        }
        title="소송 취득·진행 중 주택"
        description={`소유권에 관한 소송이 진행 중이거나 그 소송 결과로 취득 (소령 §167의10①7호 · 주택과 조합원입주권·분양권 각 1개 세대는 ${LITIGATION_PAIR}) — 이혼 재산분할청구권 행사로 취득한 주택은 해당하지 않습니다 (집행기준 104-167의10-2)`}
      >
        <div className="space-y-2 pt-1">
          {/* 7호 「소송이 진행 중이거나 … 확정판결일부터 3년」 — 확정판결일 또는 「진행 중」 택일(빈 값 = 모름은 ⑧이 막는다) */}
          <ToggleCard
            variant="chip"
            tone="rose"
            data-testid="selling-litigation-pending"
            checked={v.litigationPending === true}
            onCheckedChange={(b) =>
              patch(b ? { litigationPending: true, litigationAcquisitionDate: undefined } : { litigationPending: undefined })
            }
            title="양도일 현재 소송 진행 중"
          />
          {v.litigationPending !== true && (
            <div className="space-y-1" data-field="sellingHouseExclusion.litigationAcquisitionDate">
              <label className="block text-caption text-muted-foreground font-medium">
                소송 확정판결일{" "}
                <span className="text-muted-foreground font-normal">(판결 확정 시 — 그날부터 3년 이내 배제)</span>
              </label>
              <DateInput
                value={v.litigationAcquisitionDate ?? ""}
                onChange={(s) => patch({ litigationAcquisitionDate: s || undefined })}
              />
            </div>
          )}
          <p className="text-caption text-muted-foreground">
            확정판결일 또는 「양도일 현재 소송 진행 중」 중 하나가 필요합니다
          </p>
        </div>
      </ToggleCard>
    </ToneCard>
  );
}
