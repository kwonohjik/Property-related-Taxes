/**
 * 다주택 중과 한시 유예(영 §167의3①12의2 등) 안내 — 단건·겸용 결과 공용(SR1225-25). 엔진 echo만 읽는다.
 */
import { SURCHARGE_TRANSITION, transitionItemCitation } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";

function fmtDeadline(d: Date | string | undefined): string {
  if (!d) return "";
  const s = typeof d === "string" ? d : d.toISOString();
  return s.slice(0, 10);
}

interface Props {
  suspension: Pick<MultiHouseSurchargeResult, "surchargeSuspensionBasis" | "surchargeSuspensionDeadline" | "surchargeSuspensionClause">;
  transferDate: string | undefined;
}

export function SurchargeSuspendedNotice({ suspension, transferDate }: Props) {
  const { surchargeSuspensionDeadline: deadline, surchargeSuspensionClause: clause } = suspension;
  // 엔진은 나·다목 입력(`gracePeriod`)이 있을 때만 목을 싣는다 — 없으면 양도일 창(가목) 판정이다(판정 메뉴 `surcharge-judgment-payload.ts`와 같은 규칙).
  const basis = suspension.surchargeSuspensionBasis ?? (clause ? "a" : undefined);
  return (
    <div className="rounded-lg border border-blue-300 bg-blue-50 dark:bg-blue-950/30 px-4 py-3 text-sm">
      <p className="font-medium text-blue-800 dark:text-blue-400">
        ℹ️ 다주택 중과세 유예 기간 적용 — 일반세율로 계산됩니다.
      </p>
      {/* ⑦ echo — 중과 유예 근거 목(가/나/다) + 나·다목 양도기한 */}
      {basis && (
        <p className="mt-1 text-xs text-blue-700 dark:text-blue-400">
          {/* MHS2612-MS-39 — 가목은 목 신설(2026-02-27) 전 양도면 호만 적는다. 근거 호 = 엔진이 세대의 주택·권리 수로 고른 호(`surchargeSuspensionClause`) — 그 echo가 없는 구 결과만 두 호 병기(R-c01-05). */}
          {basis === "a" &&
            `근거: ${SURCHARGE_TRANSITION.DEADLINE}까지 양도 (${clause ? transitionItemCitation(clause, "가목", transferDate) : SURCHARGE_TRANSITION.BASIS_A})`}
          {basis === "na" &&
            `근거: 토지거래허가 경과조치 (나목) — 양도기한 ${fmtDeadline(deadline)} 이내 충족 (${clause ? `${clause} 나목` : SURCHARGE_TRANSITION.BASIS})`}
          {basis === "da" &&
            `근거: 매매계약 경과조치 (다목) — 양도기한 ${fmtDeadline(deadline)} 이내 충족 (${clause ? `${clause} 다목` : SURCHARGE_TRANSITION.BASIS})`}
        </p>
      )}
    </div>
  );
}
