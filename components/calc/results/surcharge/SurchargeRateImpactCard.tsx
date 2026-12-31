"use client";

/**
 * D3b 세율 영향 — 응답 `rateImpact`를 두 축으로 옮긴다(계획서 §4.6 · §5.5 · P7). 세율 가산 축과 장기보유특별공제 배제 축은
 * 따로 움직인다 — 위기 취득(2009.3.16.~2012.12.31. 취득)은 세율만 기본세율이고 장특 배제는 남는다.
 */
import type { SurchargeRateImpact } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";
import { SURCHARGE_TYPE_LABEL } from "./surcharge-labels";
import { crisisOriginLine } from "./CrisisOriginBarLine";
import { isLthdExclusionClause4Era } from "@/lib/tax-engine/legal-codes/transfer-house";
import { lthdExclusionLabel } from "@/lib/tax-engine/legal-codes/transfer-house";
import { TRANSFER_AMENDMENT_2027 } from "@/lib/tax-engine/legal-codes/transfer-amendment-2027";
import { SURCHARGE_TRANSITION } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";

function rateLine(r: SurchargeRateImpact): string {
  // MHS2612-MS-28 — 미등기는 엔진 T-1이 중과·한시 유예·단기 비교 전에 70% 단일세율로 끝낸다. 이 줄이 가장 먼저다.
  if (r.isUnregistered) return `미등기양도 — 양도소득 과세표준의 70%(${TRANSFER.UNREGISTERED_SURCHARGE}) · 다주택 가산세율과 비교하지 않습니다`;
  if (r.isRateSurchargeApplied && r.addonRate !== null) return `기본세율 + ${(r.addonRate * 100).toFixed(0)}%p`;
  if (r.rateSurchargeStatutoryExcluded) return "기본세율 — 2009.3.16.~2012.12.31. 취득 주택이라 세율을 더하지 않습니다";
  if (r.suspension) return "기본세율 — 한시 유예";
  return "기본세율";
}

/**
 * MHS2612-MS-39 D-10 · MHS2612-MS-28 — 목(가·나·다) 신설일(`SURCHARGE_TRANSITION.ITEMS_FROM`) 전 양도에는 목이 없으니 목 표기를 뺀다(`transitionItemCitation`과 같은 규칙).
 * 양도일을 모르면 종전대로 목을 붙인다.
 */
function suspensionLine(s: NonNullable<SurchargeRateImpact["suspension"]>, transferDate: string | undefined): string {
  const itemsEra = !transferDate || transferDate >= SURCHARGE_TRANSITION.ITEMS_FROM;
  if (s.basis === "a") return `${itemsEra ? "가목 — " : ""}2022.5.10.~2026.5.9. 양도 · 보유 2년 이상`;
  const mok = s.basis === "na" ? "나목" : "다목";
  const tail = s.deadline ? `${s.deadline}까지 양도` : "양도 기한 확인 필요";
  return itemsEra ? `${mok} — ${tail}` : tail;
}

export function SurchargeRateImpactCard({
  rateImpact,
  incentiveHouseDeclared = false,
  transferDate,
}: {
  rateImpact: SurchargeRateImpact;
  /** 중과 판정 기준일(양도일, YYYY-MM-DD — 응답 `transferDate`) — 한시 유예 근거 줄의 목 표기와 장기보유특별공제 배제 근거를 양도일 연혁에 맞춘다 */
  transferDate?: string;
  /** 양도 예정 주택이 5호(조특법 감면주택)·3호(감면 임대주택) 선언으로 중과에서 빠졌다 — 특례세율·감면은 이 판정 밖이다(리뷰 US-70) */
  incentiveHouseDeclared?: boolean;
}) {
  return (
    <dl data-testid="surcharge-rate-impact" className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      <dt className="text-muted-foreground">중과 유형</dt>
      <dd data-testid="surcharge-rate-type">{SURCHARGE_TYPE_LABEL[rateImpact.surchargeType]}</dd>
      <dt className="text-muted-foreground">세율</dt>
      <dd data-testid="surcharge-rate-line">{rateLine(rateImpact)}</dd>
      {rateImpact.reliefNote && (
        <>
          <dt className="text-muted-foreground">가산율 완화</dt>
          <dd data-testid="surcharge-rate-relief">{rateImpact.reliefNote}</dd>
        </>
      )}
      <dt className="text-muted-foreground">장기보유특별공제</dt>
      <dd data-testid="surcharge-rate-lthd">
        {rateImpact.isUnregistered
          ? lthdExclusionLabel("unregistered", transferDate)
          : rateImpact.lthdExcluded
            ? `적용하지 않습니다(${isLthdExclusionClause4Era(transferDate) ? TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE : "소득세법 §95②"} — 중과 대상 주택)` // SR1225-63
            : "일반 요건대로 적용합니다"}
      </dd>
      {/* 취득 경위 배제(집행기준 104-0-9·10) — 세율 가산이 실제로 걸릴 때만. 근거 충돌·확인 필요 안내문은 판정 응답 `warnings`에 있다 */}
      {rateImpact.crisisOriginBar && rateImpact.isRateSurchargeApplied && (
        <>
          <dt className="text-muted-foreground">위기 취득 특례</dt>
          <dd data-testid="surcharge-rate-crisis-origin">{crisisOriginLine(rateImpact.crisisOriginBar)}</dd>
        </>
      )}
      {rateImpact.shortTermNote && (
        <>
          <dt className="text-muted-foreground">단기 보유 비교</dt>
          <dd data-testid="surcharge-rate-short-term">{rateImpact.shortTermNote}</dd>
        </>
      )}
      {incentiveHouseDeclared && (
        <>
          <dt className="text-muted-foreground">조특법 특례</dt>
          <dd data-testid="surcharge-rate-incentive-note">
            이 판정은 다주택 중과 배제만 봅니다 — 조세특례제한법 특례세율(§98①1호 20%)·감면(§98의3 등 양도소득금액 차감)을 받는지는 양도소득세 계산기에서 감면을 입력해 확인하세요.
          </dd>
        </>
      )}
      {rateImpact.suspension && (
        <>
          <dt className="text-muted-foreground">한시 유예 근거</dt>
          <dd data-testid="surcharge-rate-suspension">{suspensionLine(rateImpact.suspension, transferDate)}</dd>
        </>
      )}
    </dl>
  );
}
