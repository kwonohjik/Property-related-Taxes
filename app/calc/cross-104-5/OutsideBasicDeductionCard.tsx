/**
 * §104⑤ 합산 화면 — 「두 계산 밖에서 이미 쓴 기본공제」를 확인·입력받는다.
 * 저장값으로 정할 수 있으면 그 값을 채워 두고, 두 칸이 서로 맞지 않으면 비워 두고 입력을 요구한다.
 * 기사용 칸이 모두 비어 있으면 그리지 않는다.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BASIC_DEDUCTION_LIMIT, type OutsideBasicDeduction } from "@/lib/calc/cross-104-5-history";

const won = (n: number) => n.toLocaleString("ko-KR");

export function OutsideBasicDeductionCard({
  outside,
  value,
  onChange,
  disabled,
}: {
  outside: OutsideBasicDeduction;
  /** 입력칸 값(원) — 빈 문자열이면 아직 정하지 않은 상태 */
  value: string;
  onChange: (next: string) => void;
  /** 계산 중 — 바꾸면 화면의 값과 결과가 어긋난다 */
  disabled: boolean;
}) {
  const { saved, consistent } = outside;
  if (saved.realEstate === 0 && saved.otherAsset === 0) return null;
  const missing = value === "";
  const over = !missing && Number(value) > BASIC_DEDUCTION_LIMIT;
  return (
    <div data-testid="cross-outside-deduction">
      <ToneCard tone={missing || over ? "amber" : "slate"} title="두 계산 밖에서 이미 쓴 기본공제">
        <p className="text-sm">
          저장된 기사용 기본공제는 부동산 <strong>{won(saved.realEstate)}원</strong> · 기타자산{" "}
          <strong>{won(saved.otherAsset)}원</strong>입니다. 통산·배분 계산은 아래 금액을 뺀 나머지만 공제합니다.
        </p>
        <CurrencyInput
          label="두 계산 밖에서 이미 쓴 기본공제"
          value={value}
          onChange={onChange}
          disabled={disabled}
          data-testid="cross-outside-deduction-input"
          hint={`지금 합치는 두 계산의 공제는 빼고, 같은 해의 다른 양도에서 쓴 금액만 적습니다. 최대 ${won(BASIC_DEDUCTION_LIMIT)}원이며 장기거주주택 초과분은 제외합니다. 없으면 0.`}
        />
        {!consistent && missing && (
          <p className="text-caption text-amber-700 dark:text-amber-400">
            두 칸의 값이 서로 맞지 않아 저장값만으로는 정할 수 없습니다. 금액을 입력해야 통산·배분 계산을 할 수 있습니다.
          </p>
        )}
        {over && (
          <p className="text-caption text-rose-700 dark:text-rose-400">
            {won(BASIC_DEDUCTION_LIMIT)}원을 넘을 수 없습니다.
          </p>
        )}
      </ToneCard>
    </div>
  );
}
