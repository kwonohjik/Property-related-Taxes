"use client";

/** 영농 사후관리 — 「영농상속재산 처분」의 처분 비율 입력 (상속개시일 현재 평가액 두 칸) */
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { farmingDisposalValuesError } from "@/lib/tax-engine/deductions/farming-disposal-ratio";

export function FarmingDisposalValueFields({
  originalDeduction,
  disposed,
  total,
  onDisposedChange,
  onTotalChange,
}: {
  /** 공제받은 영농상속공제액 — 전체 가액이 이보다 작으면 오류 */
  originalDeduction: string;
  disposed: string;
  total: string;
  onDisposedChange: (next: string) => void;
  onTotalChange: (next: string) => void;
}) {
  // 한 칸이라도 채우면 남은 칸을 알려 준다 — 버튼이 이유 없이 잠겨 보이지 않게
  const error =
    disposed !== "" || total !== ""
      ? farmingDisposalValuesError(
          parseAmount(disposed),
          parseAmount(total),
          originalDeduction === "" ? undefined : parseAmount(originalDeduction),
        )
      : undefined;

  return (
    <div className="md:col-span-2 space-y-2" data-testid="postmgmt-disposal-values">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <CurrencyInput
          label="처분한 영농상속재산 가액"
          value={disposed}
          onChange={onDisposedChange}
          hint="상속개시일 현재 평가액 — 처분가액(양도가액)이 아닙니다"
        />
        <CurrencyInput
          label="영농상속받은 재산 전체 가액"
          value={total}
          onChange={onTotalChange}
          hint="상속개시일 현재 평가액 — 한도를 넘은 부분도 포함합니다"
        />
      </div>
      {error && (
        <div data-testid="postmgmt-disposal-error">
          <ToneCard tone="rose">
            <p className="text-xs">{error}</p>
          </ToneCard>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        산입액 = 공제액 × <Frac top="처분한 재산가액" bottom="영농상속받은 재산가액" />. 법률·시행령에는 비율 문구가 없고 별지 제9호서식 부표 6과
        기본통칙 18의3-16…1②가 근거입니다. 나눠 처분해 이미 추징받은 뒤의 계산과 법인 주식 일부 처분은 직접 다룬 해석례를 찾지
        못했습니다(확인 필요).
      </p>
    </div>
  );
}
