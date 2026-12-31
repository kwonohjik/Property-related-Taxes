/** 재개발 결과 카드 공용 행·서식 — `RedevelopmentDetailCard`·`RedevRightReceiveBlocks`가 함께 쓴다. */
import type { RedevelopmentBranchDetail } from "@/lib/tax-engine/types/transfer-redevelopment.types";
import { redevRental973RateText } from "@/lib/tax-engine/redevelopment-rental973-display";

export const fmt = (n: number) => n.toLocaleString("ko-KR");
export const fmtPct = (r: number) => `${(r * 100).toFixed(1)}%`;
/** 분기 공제율 — 조특법 §97의3 특례 분기는 율이 둘이다(「임대분 70% · 그 밖 30%」). */
export const branchRateText = (b: RedevelopmentBranchDetail) => redevRental973RateText(b) ?? fmtPct(b.lthdRate);

/** 조특법 §97의3 특례 분기의 두 항 — 특례 미적용 분기는 그리지 않는다. */
export function Rental973Rows({ branch }: { branch: RedevelopmentBranchDetail }) {
  const r = branch.rental973Lthd;
  if (!r) return null;
  return (
    <>
      {/* 두 분기를 상계했으면 두 항의 합은 이 분기 양도차익이 아니라 상계한 기존건물분 양도차익이다(영 §166②1호) */}
      {branch.lthdBaseGain !== undefined && <Row label="기존건물분 양도차익(인가 전 분 + 인가 후 기존주택분)" value={branch.lthdBaseGain} />}
      <Row label={`임대기간 분 양도차익 ${fmt(r.rentalGain)} × ${Math.round(r.overrideRate * 100)}%`} value={r.rentalDeduction} />
      {r.nonRentalGain > 0 && (
        <Row label={`그 밖의 양도차익 ${fmt(r.nonRentalGain)} × ${Math.round(r.baseRate * 100)}%`} value={r.nonRentalDeduction} />
      )}
      {r.nonRentalGain > 0 && r.baseRateBasis && <p className="text-micro text-violet-700 dark:text-violet-400">{r.baseRateBasis}</p>}
    </>
  );
}

export function Row({ label, value, highlight }: { label: React.ReactNode; value: number | string; highlight?: boolean }) {
  return (
    <div className="flex items-center justify-between text-caption">
      <span className="text-violet-700 dark:text-violet-300">{label}</span>
      <span
        className={`font-mono tabular-nums whitespace-nowrap ${highlight ? "font-semibold text-violet-900 dark:text-violet-200" : "text-violet-800 dark:text-violet-200"}`}
      >
        {typeof value === "number" ? fmt(value) : value}
      </span>
    </div>
  );
}
