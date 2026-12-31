/**
 * ④ 거주 구간 → 본문 `residenceIntervals` — 판정 메뉴 · 계산기 단건 · 다건 공용 leaf (2026-11 리뷰 I-07 · 2026-12-29 계산기 연결).
 *
 * 전입·전출이 모두 있는 구간만, 주거용 사용 개시일(용도변경) 전은 잘라 낸다(`clampResidenceToHousingPeriod`와 같은 규칙).
 * 직접 입력 모드·구간 없음은 싣지 않는다. 엔진은 구간 합이 거주 개월과 같을 때만 쓴다(`residenceIntervalsUsable`) — 세액이 아니라
 * 기한 말일 현재 거주와 「떨어진 구간을 이어 세면 결론이 달라진다」 확인 필요 고지에만 쓴다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function residenceIntervalsPayload(
  primary: Pick<AssetForm, "residenceInputMode" | "residencePeriods"> | undefined,
  residentialUseStartDate: string | undefined,
): { residenceIntervals?: { start: string; end: string }[] } {
  if (!primary || primary.residenceInputMode !== "interval") return {};
  const from = residentialUseStartDate;
  const intervals = primary.residencePeriods
    .filter((p) => p.moveInDate && p.moveOutDate)
    .map((p) => ({ start: from && p.moveInDate < from ? from : p.moveInDate, end: p.moveOutDate }))
    .filter((iv) => iv.start <= iv.end);
  return intervals.length > 0 ? { residenceIntervals: intervals } : {};
}
