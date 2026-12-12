/**
 * SurchargeHoldingStartLine — 계산기 결과의 「다주택 중과 한시 유예 보유기간 기산일」 근거 줄 (MHS2612-MS-16 · MHS2612-MS-24).
 *
 * 양도 주택의 12의2·구 12호 「법 §95④ 보유기간」 기산일이 행 취득일과 다를 때(원조합원 기존주택 취득일 · 상속개시일 · 이월과세 증여자 취득일 · 지분 취득일)
 * 엔진이 `multiHouseSurchargeEvaluation.holdingStart`를 싣는다(세액 불변 echo). 이 PR부터 그 값이 계산기 결론을 바꾸므로(원조합원 블록 · 상속 숨은 개시일)
 * 결과 화면이 근거 줄을 함께 낸다. 화면은 판정하지 않는다 — echo를 글로 옮길 뿐이다.
 *
 * 재개발 kind(`redev_*` — MHS2612-MS-20 · Q-2 · O-37 · O-39)도 이 줄이 그린다: 재개발 결과에는 표시용 `multiHouseSurchargeDetail`(계산기 중과 카드)이 없어
 * 카드가 아니라 이 컴포넌트가 원본 echo(`multiHouseSurchargeEvaluation.holdingStart` · `crisisAcquisition`)를 읽는다. 호출부는 카드 조건문 **밖**에 둔다.
 * 창 밖 양도는 엔진이 `holdingStart` echo를 싣지 않으므로 그리지 않는다.
 */
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import { HOLDING_START_INHERITANCE_BASIS, HOLDING_START_NOTICES } from "@/lib/tax-engine/multi-house-surcharge-holding-start";
import { LTHD_EXCLUSION_LABEL } from "@/lib/tax-engine/legal-codes/transfer-house";
import { crisisOriginNotice } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import { CrisisOriginBarLine } from "./CrisisOriginBarLine";

/** 12의2·구 12호 기산일 줄의 사유 이름. 응답 echo의 kind를 글로 옮길 뿐 판정하지 않는다(표 ⑤ 줄과 같은 단일 소스). */
export const HOLDING_START_KIND_LABEL = {
  carryover_donor: "증여자 취득일",
  redev_successor_completion: "준공일",
  redev_land_completion: "준공일",
  redev_land_household_building: "세대원 건물 취득일",
  original_member_house: "기존주택 취득일",
  share: "지분 취득일",
  inheritance: "상속개시일",
} as const;

/** 응답 날짜는 JSON을 거쳐 문자열이다 — 비교하지 않고 모양만 맞춘다. */
export const ymdOf = (d: Date | string): string => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));

const LAND_KINDS: readonly string[] = ["redev_land_completion", "redev_land_household_building"];

/** 재개발 위기 취득 판정일 줄을 그리는 echo인가 — 일반 경로의 `original_member_house`는 계산기 중과 카드가 그리므로 여기서 그리지 않는다(같은 사실 두 곳 금지). */
function redevCrisis(evaluation: Pick<MultiHouseSurchargeResult, "crisisAcquisition"> | undefined): MultiHouseSurchargeResult["crisisAcquisition"] | undefined {
  const c = evaluation?.crisisAcquisition;
  return c && (c.kind === "redev_successor_completion" || c.kind === "redev_land_completion") ? c : undefined;
}

/**
 * 위기 취득 판정일 줄을 그리는가 — 배제됐으면(applied) 늘, 「적용하지 않았습니다」(not-applied)는 중과 대상이었는데 행 취득일이 창 안인 결과에서만(MHS2612-MS-20 · 보완).
 * 1주택·비조정·한시 유예처럼 배제할 중과가 없는 결과는 이 특례가 판정 대상이 아니라 말하지 않는다. 엔진이 낸 `surchargeType`·`isSurchargeSuspended`를 읽을 뿐이다.
 */
type CrisisLineInput = Partial<Pick<MultiHouseSurchargeResult, "crisisAcquisition" | "surchargeType" | "isSurchargeSuspended" | "crisisOriginBar" | "surchargeApplicable">>;
function crisisLineShown(evaluation: CrisisLineInput | undefined): boolean {
  const c = redevCrisis(evaluation);
  if (!c || !evaluation) return false;
  return c.excluded || (c.rowAcquisitionInWindow && evaluation.surchargeType !== "none" && !evaluation.isSurchargeSuspended);
}

/** 취득 경위 배제 줄·안내문을 그리는가 — 세율 가산이 실제로 걸릴 때만(한시 유예 중이면 세액에 닿지 않는다 — 엔진 안내문과 같은 게이트 `surchargeApplicable`). */
function crisisOriginShown(evaluation: CrisisLineInput | undefined): boolean {
  return !!evaluation?.crisisOriginBar && evaluation.surchargeApplicable === true;
}

/** 줄을 그리는가 — 호출부 `hasAny`가 같은 술어를 쓴다. 기산일 줄은 모든 kind, 위기 취득 줄은 재개발 kind이면서 그릴 문장이 있을 때만(빈 래퍼 방지). */
export function holdingStartLineApplies(
  evaluation: (Pick<MultiHouseSurchargeResult, "holdingStart"> & CrisisLineInput) | undefined,
): boolean {
  // 취득 경위 배제 줄(집행기준 104-0-9·10) — 중과 카드가 없는 결과(재개발)에서 이 컴포넌트가 그린다. 카드가 있으면 카드가 그리므로 `Line`이 빈 래퍼를 만들지 않게 아래에서 다시 거른다.
  return !!evaluation?.holdingStart || crisisLineShown(evaluation) || crisisOriginShown(evaluation);
}

/**
 * `cardShown` — 같은 결과의 중과 카드(`MultiHouseSurchargeDetailCard`)가 이미 그려졌는가. 카드가 `warnings`를 전부 그리므로
 * 확인 필요 문장은 카드가 없을 때만 여기서 그린다(MHS2612-MS-16·MS-24 — 같은 문장 두 번 방지).
 */
export function SurchargeHoldingStartLine({
  evaluation,
  cardShown = false,
  lthdExclusionReason,
}: {
  evaluation: MultiHouseSurchargeResult | undefined;
  cardShown?: boolean;
  /** 결과의 장특 배제 사유 — 토지 출자 kind의 둘째 문장이 중과 배제와 「따로 센다」를 구별하는 데 쓴다. */
  lthdExclusionReason?: string;
}) {
  if (!evaluation || !holdingStartLineApplies(evaluation)) return null;
  // 같은 사실을 카드와 두 곳에 그리지 않는다 — 카드가 있으면 카드가 취득 경위 줄·안내문(`warnings`)을 그린다.
  const origin = cardShown || !crisisOriginShown(evaluation) ? undefined : evaluation.crisisOriginBar;
  if (!evaluation.holdingStart && !crisisLineShown(evaluation) && !origin) return null;
  const hs = evaluation.holdingStart;
  const crisis = redevCrisis(evaluation);
  // 확인 필요 문장 — 카드가 `warnings`를 전부 그릴 때(일반 경로)는 카드가 그린다. 재개발 W1·W2·W3은 결과 `warnings`로 가므로(`CalculationWarningsCard`) 여기서 그리지 않는다.
  const notices = cardShown ? [] : (evaluation.warnings ?? []).filter((w) => HOLDING_START_NOTICES.includes(w));
  return (
    <div className="space-y-1" data-testid="surcharge-holding-start-line">
      {hs && (
        <p className="text-xs text-muted-foreground" data-testid="surcharge-holding-start-text">
          {hs.provision === "12" ? "2020.6.30.까지 10년 보유 중과 배제의 보유기간 기산일" : "다주택 중과 한시 유예 보유기간 기산일"} {ymdOf(hs.startDate)}(
          {HOLDING_START_KIND_LABEL[hs.kind]})
          {hs.kind === "inheritance" && <> — {HOLDING_START_INHERITANCE_BASIS}</>}
          {LAND_KINDS.includes(hs.kind) && (
            <>
              {" "}
              —{" "}
              {lthdExclusionReason === "multi_house_surcharge"
                ? LTHD_EXCLUSION_LABEL.multi_house_surcharge
                : "장기보유특별공제의 보유기간은 이와 따로 기존건물분·청산금 납부분으로 나눠 셉니다."}
            </>
          )}
        </p>
      )}
      {crisis && crisisLineShown(evaluation) && (
        <p
          className="text-xs text-muted-foreground"
          data-testid={crisis.excluded ? "surcharge-crisis-redev-applied" : "surcharge-crisis-redev-not-applied"}
        >
          {crisis.excluded
            ? `위기 취득 특례(2009.3.16.~2012.12.31. 취득) 판정일 ${crisis.date}(재개발 신축주택 준공일) — 다주택 중과세율 대신 기본세율을 적용했습니다.`
            : `위기 취득 특례(2009.3.16.~2012.12.31. 취득)는 신축주택 취득시기인 준공일 ${crisis.date}로 판정해 적용하지 않았습니다.`}
        </p>
      )}
      {origin && (
        <>
          <CrisisOriginBarLine bar={origin} />
          {/* 근거 충돌·확인 필요 — 엔진 상수 함수의 문장(재개발 결과 `warnings`는 이 문장을 싣지 않는다) */}
          <p className="text-xs text-rose-700 dark:text-rose-400" data-testid="surcharge-crisis-origin-notice">
            {crisisOriginNotice(origin)}
          </p>
        </>
      )}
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
