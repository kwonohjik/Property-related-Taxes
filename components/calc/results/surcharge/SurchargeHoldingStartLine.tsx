/**
 * SurchargeHoldingStartLine — 계산기 결과의 「다주택 중과 한시 유예 보유기간 기산일」 근거 줄 (MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 양도 주택의 12의2·구 12호 「법 §95④ 보유기간」 기산일이 행 취득일과 다를 때(원조합원 기존주택 취득일 · 상속개시일 · 이월과세 증여자 취득일 · 지분 취득일)
 * 엔진이 `multiHouseSurchargeEvaluation.holdingStart`를 싣는다(세액 불변 echo). 이 PR부터 그 값이 계산기 결론을 바꾸므로(원조합원 블록 · 상속 숨은 개시일)
 * 결과 화면이 근거 줄을 함께 낸다. 화면은 판정하지 않는다 — echo를 글로 옮길 뿐이다.
 *
 * 재개발 kind(`redev_*`)의 문구·위기 취득 판정일 줄은 P-03-c 몫이라 그리지 않는다. 창 밖 양도는 엔진이 echo를 싣지 않으므로 그리지 않는다.
 */
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { HOLDING_START_INHERITANCE_BASIS, HOLDING_START_NOTICES } from "@/lib/tax-engine/multi-house-surcharge-holding-start";

/** 12의2·구 12호 기산일 줄의 사유 이름. 응답 echo의 kind를 글로 옮길 뿐 판정하지 않는다(표 ⑤ 줄과 같은 단일 소스). */
export const HOLDING_START_KIND_LABEL = {
  carryover_donor: "증여자 취득일",
  redev_successor_completion: "준공일",
  redev_land_completion: "준공일",
  original_member_house: "기존주택 취득일",
  share: "지분 취득일",
  inheritance: "상속개시일",
} as const;

/** 응답 날짜는 JSON을 거쳐 문자열이다 — 비교하지 않고 모양만 맞춘다. */
export const ymdOf = (d: Date | string): string => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

const GENERAL_KINDS: readonly string[] = ["original_member_house", "inheritance", "carryover_donor", "share"];

/** 줄을 그리는가 — 호출부 `hasAny`가 같은 술어를 쓴다. */
export function holdingStartLineApplies(evaluation: Pick<MultiHouseSurchargeResult, "holdingStart"> | undefined): boolean {
  return !!evaluation?.holdingStart && GENERAL_KINDS.includes(evaluation.holdingStart.kind);
}

/**
 * `cardShown` — 같은 결과의 중과 카드(`MultiHouseSurchargeDetailCard`)가 이미 그려졌는가. 카드가 `warnings`를 전부 그리므로
 * 확인 필요 문장은 카드가 없을 때만 여기서 그린다(MHS2612-MS-16·MS-24 — 같은 문장 두 번 방지).
 */
export function SurchargeHoldingStartLine({ evaluation, cardShown = false }: { evaluation: MultiHouseSurchargeResult | undefined; cardShown?: boolean }) {
  if (!evaluation || !evaluation.holdingStart || !holdingStartLineApplies(evaluation)) return null;
  const { kind, startDate, provision } = evaluation.holdingStart;
  const lead = provision === "12" ? "2020.6.30.까지 10년 보유 중과 배제의 보유기간 기산일" : "다주택 중과 한시 유예 보유기간 기산일";
  const notices = cardShown ? [] : (evaluation.warnings ?? []).filter((w) => HOLDING_START_NOTICES.includes(w));
  return (
    <div className="space-y-1" data-testid="surcharge-holding-start-line">
      <p className="text-xs text-muted-foreground" data-testid="surcharge-holding-start-text">
        {lead} {ymdOf(startDate)}({HOLDING_START_KIND_LABEL[kind]})
        {kind === "inheritance" && <> — {HOLDING_START_INHERITANCE_BASIS}</>}
      </p>
      {notices.length > 0 && (
        <ul className="space-y-0.5 text-xs text-rose-700 dark:text-rose-400">
          {notices.map((w) => (
            <li key={w} data-testid="surcharge-holding-start-notice">
              {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
