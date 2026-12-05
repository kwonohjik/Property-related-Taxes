"use client";

/**
 * §41의3·§41의5 요건 판정표(S1) — 엔진 `listingGainJudgment` echo만 읽는다(화면이 다시 판정하지 않는다).
 * 판정 날짜 없이 계산한 이력(echo 없음)에는 아무것도 그리지 않는다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { MARKET_LABEL } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import type { JudgeFact } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";

const FACT_LABEL: Record<JudgeFact, string> = {
  met: "충족",
  unmet: "불충족",
  unknown: "확인 필요",
  not_judged: "판정 전",
};

const SETTLEMENT_KIND: Record<"death" | "gift" | "transfer", string> = {
  death: "사망일",
  gift: "증여일",
  transfer: "양도일",
};

export function ListingGainJudgmentSection({ result }: { result: DeemedGiftResult }) {
  const j = result.listingGainJudgment;
  if (!j) return null;
  const eventLabel = j.eventType === "merger" ? "합병등기일" : "상장일";
  const tone = j.eraBlocked ? "amber" : j.verdict === "not_established" ? "rose" : "emerald";

  const rows: Array<{ label: string; value: string; fact?: JudgeFact; testId: string }> = [
    {
      label: `5년 이내 ${j.eventType === "merger" ? "합병" : "상장"}`,
      value: `증여·취득일 ${j.acquisitionDate} → ${eventLabel} ${j.eventDate} (5년이 되는 날 ${j.period.deadline})`,
      fact: j.period.fact,
      testId: "lg-judge-period",
    },
    ...(j.market
      ? [
          {
            label: "상장한 시장",
            value: MARKET_LABEL[j.market.market],
            fact: j.market.fact,
            testId: "lg-judge-market",
          },
        ]
      : []),
    {
      label: "최대주주등의 특수관계인 · 취득 경로",
      value: "입력받지 않아 판정하지 않았습니다 — 요건 충족을 확인하세요",
      fact: "not_judged",
      testId: "lg-judge-relation",
    },
    {
      label: "정산기준일",
      value:
        j.settlement.basis === "holder_event" && j.settlement.kind
          ? `${j.settlement.date} (${eventLabel}부터 3개월 안의 보유자 ${SETTLEMENT_KIND[j.settlement.kind]})`
          : `${j.settlement.date} (${eventLabel}부터 3개월이 되는 날)`,
      testId: "lg-judge-settlement",
    },
    {
      label: "정산 신고기한",
      value: `${getGiftFilingDueDates(j.settlement.date)?.filing ?? "확인 필요"} (정산기준일이 속하는 달의 말일부터 3개월 — ${GIFT.LISTING_GAIN_SETTLEMENT_FILING})`,
      testId: "lg-judge-filing",
    },
  ];

  return (
    <div data-testid="lg-judgment">
      <ToneCard tone={tone} title={`요건 판정 (${j.eventType === "merger" ? "§41의5①" : "§41의3①"})`}>
        {j.eraBlocked ? (
          <p className="text-sm" data-testid="lg-judge-era">
            2016.2.5. 전에 증여받거나 취득한 주식은 구 상증령 §31의6(기준금액 30% 또는 3억원 이상) 구간이라 계산하지
            않았습니다 — 직접 검토가 필요합니다.
          </p>
        ) : (
          <>
            <table className="w-full text-sm">
              <tbody>
                {rows.map((r) => (
                  <tr key={r.testId} className="border-b last:border-b-0 align-top" data-testid={r.testId}>
                    <td className="py-1 pr-2 font-medium whitespace-nowrap">{r.label}</td>
                    <td className="py-1 pr-2">{r.value}</td>
                    <td className="py-1 text-right whitespace-nowrap font-semibold">{r.fact ? FACT_LABEL[r.fact] : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs" data-testid="lg-judge-verdict">
              {j.verdict === "not_established"
                ? `요건 불충족 — ${j.unmet.join(" / ")}. 상장이익 증여세를 과세하지 않고 환급도 하지 않습니다(§41의3④는 제1항에 따른 이익을 얻은 자가 대상).`
                : "기간·시장 요건은 충족합니다. 최대주주등의 특수관계인 여부와 취득 경로는 판정하지 않았습니다."}
            </p>
          </>
        )}
      </ToneCard>
    </div>
  );
}
