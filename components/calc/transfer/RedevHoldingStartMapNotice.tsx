"use client";

/**
 * 토지만 출자한 원조합원 완공APT — 같은 준공일을 읽는 축과 따로 세는 축의 대비표 (MHS2612-MS-20 · Q-2 · O-37 · O-39).
 *
 * 사용자 결정 Q-2: 12의2(·구 12호) 보유기간은 준공일(사용승인일)부터 세고, 장기보유특별공제는 기존 결정(영 §166⑤ 구분)대로 따로 센다.
 * 두 축의 기산점이 갈리는 것을 입력 카드에서 보인다. 표시 전용 — store에 쓰지 않는다(useEffect 미러링 없음).
 *
 * 「단기세율」 줄(P-03-g · O-38): 토지 출자 신축주택의 단기세율(§104②) 보유도 준공일부터다 — #12를 선언해도 같다(O-48).
 * 줄을 고르는 술어는 기존 leaf 둘(`landContributedOriginalApt` · `householdBuildingCarryoverApplied`)뿐이다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { householdBuildingCarryoverApplied } from "@/lib/calc/redev-field-scope";
import { landContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import { redevShortRateStartsAtCompletion } from "@/lib/calc/redev-field-scope";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-house";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

/** 입력된 날짜만 줄 끝에 「(2010-03-01)」처럼 덧붙인다. */
const stamp = (...dates: (string | undefined)[]): string => {
  const given = dates.filter((d): d is string => !!d);
  return given.length > 0 ? ` (${given.join(" · ")})` : "";
};

export function RedevHoldingStartMapNotice({ asset }: { asset: AssetForm }) {
  if (!landContributedOriginalApt(asset)) return null;
  const household = householdBuildingCarryoverApplied(asset);
  const completion = asset.redevCompletionDate || undefined;
  const building = asset.redevHouseholdBuildingAcquisitionDate || undefined;
  const bothLthdDates = asset.acquisitionDate && asset.redevApprovalDate;
  return (
    <div data-testid="redev-holding-start-map">
      <ToneCard tone="sky" title="이 신축주택의 날짜별 기산 기준" bodyClassName="space-y-1.5">
        <ul className="list-disc space-y-1 pl-4 text-caption leading-snug">
          <li data-testid="redev-holding-map-lthd">
            장기보유특별공제 보유 — 기존건물분은 토지 취득일부터, 청산금 납부분은 관리처분계획 인가일부터 따로 셉니다
            ({REDEVELOPMENT.LTHD_PERIOD} · 1세대1주택 표2는 준공 전 토지만 보유한 기간을 표2로 세지 않습니다)
            {bothLthdDates ? stamp(asset.acquisitionDate, asset.redevApprovalDate) : ""}
          </li>
          <li data-testid="redev-holding-map-exemption">
            비과세 §154① 보유(1세대1주택 판정 때) — {household ? "세대원 건물 취득일부터" : "준공일부터"}
            {stamp(household ? building : completion)}
          </li>
          <li data-testid="redev-holding-map-atAcq">「취득 당시」 조정대상지역 — 준공일{stamp(completion)}</li>
          <li data-testid="redev-holding-map-surcharge2y">
            다주택 중과 한시 유예 보유 2년(2020년 10년 보유 배제 포함) — {household ? "세대원 건물 취득일부터" : "준공일부터"}
            {stamp(household ? building : completion)}
            {household ? " · 세대 단위 적용은 정면 해석례가 없습니다." : ""}
          </li>
          <li data-testid="redev-holding-map-shortRate">
            {redevShortRateStartsAtCompletion(asset)
              ? <>단기세율(소득세법 §104②) 보유(1년 미만·2년 미만) — 준공일부터{stamp(completion)}</>
              : "단기세율(소득세법 §104②) 보유 — 상속·이월과세는 피상속인·증여자 취득일 단서(§104②1호·2호)가 먼저입니다(확인 필요)"}
          </li>
          <li data-testid="redev-holding-map-crisis">위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정일 — 준공일{stamp(completion)}</li>
        </ul>
      </ToneCard>
    </div>
  );
}
