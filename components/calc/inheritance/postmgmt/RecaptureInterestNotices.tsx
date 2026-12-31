import { ToneCard } from "@/components/calc/shared/ToneCard";
import { NO_RECAPTURE_INTEREST_NOTE } from "@/lib/tax-engine/data/recapture-interest-era";

/** 영농 추징 결과 — 이자상당액을 가산하지 않은 이유와 「확인 필요」 */
export function RecaptureInterestNotices({
  noInterest,
  confirmations,
}: {
  noInterest?: boolean;
  confirmations?: string[];
}) {
  if (!noInterest && !confirmations) return null;
  return (
    <div data-testid="farming-postmgmt-interest-notices">
      <ToneCard tone="amber">
        <ul className="space-y-1 text-xs">
          {noInterest && <li>{NO_RECAPTURE_INTEREST_NOTE}</li>}
          {confirmations?.map((text) => <li key={text}>{text}</li>)}
        </ul>
      </ToneCard>
    </div>
  );
}
