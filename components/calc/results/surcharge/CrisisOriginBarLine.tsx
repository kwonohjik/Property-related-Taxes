/**
 * CrisisOriginBarLine — 위기 취득 특례(2009.3.16.~2012.12.31. 취득)의 취득 경위 배제 근거 줄 (집행기준 104-0-9·10).
 *
 * 엔진이 `crisisOriginBar` echo(`{kind, confirmed, date}`)를 싣는다 — 화면은 판정하지 않고 글로 옮길 뿐이다. 이 echo가 있으면 `rateSurchargeStatutoryExcluded`는 없고
 * 일반 중과로 흐른다. 근거 충돌(조세심판원 결정 3건)·확인 필요 안내문은 엔진이 `warnings`에 싣는다(`crisisOriginNotice`) — 이 줄은 **어느 경위 때문인지**만 말한다.
 * 한시 유예 중이면 세율 가산이 걸리지 않으므로 「중과세율을 적용했다」고 말하지 않는다(경위 사실만).
 * 계산기 중과 카드(`MultiHouseSurchargeDetailCard`)와 재개발 결과(카드 없음 — `SurchargeHoldingStartLine`)가 같은 컴포넌트를 쓴다. 판정 메뉴 영향 카드는 같은 문장(`crisisOriginLine`)을 쓴다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CRISIS_ACQ_EXCLUSION_WINDOW, CRISIS_ACQ_PRE_WINDOW_LAST_DAY, CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes/surcharge-transition";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";

type Bar = NonNullable<MultiHouseSurchargeResult["crisisOriginBar"]>;

// satisfies 키 가드 — 엔진 kind가 늘면 컴파일이 막는다(타입 주석으로 바꾸지 말 것)
const KIND_LABEL = {
  same_household_inheritance: "같은 세대원(피상속인)으로부터 상속받은 주택",
  same_household_gift: "같은 세대원(증여자)으로부터 증여받은 주택",
  original_member_shop: `${CRISIS_ACQ_PRE_WINDOW_LAST_DAY} 이전에 소유하던 상가를 출자한 원조합원의 완공 주택`,
} satisfies Record<Bar["kind"], string>;

const KIND_BASIS = {
  same_household_inheritance: CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD,
  same_household_gift: CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD,
  original_member_shop: CRISIS_ACQ_SOURCES.EXEC_SHOP,
} satisfies Record<Bar["kind"], string>;

/** 한 문장 — 판정 메뉴 영향 카드와 계산기 카드가 같은 문구를 쓴다(단일 소스). 모름(`confirmed === false`)이면 그렇게 읽었음을 덧붙인다. */
export function crisisOriginLine(bar: Bar): string {
  return (
    `위기 취득 특례(${CRISIS_ACQ_EXCLUSION_WINDOW.start}~${CRISIS_ACQ_EXCLUSION_WINDOW.end} 취득) 판정일 ${bar.date} — ` +
    `${KIND_LABEL[bar.kind]}이라 이 특례의 기본세율을 적용하지 않았습니다(${KIND_BASIS[bar.kind]}).` +
    (bar.confirmed ? "" : " 입력만으로는 사실을 확인하지 못해 해당하는 것으로 보았습니다.")
  );
}

export function CrisisOriginBarLine({ bar }: { bar: Bar | undefined }) {
  if (!bar) return null;
  return (
    <ToneCard tone="amber" className="px-4 py-2" bodyClassName="space-y-0">
      <p className="text-xs leading-snug" data-testid="surcharge-crisis-origin-bar" data-kind={bar.kind} data-confirmed={bar.confirmed ? "true" : "false"}>
        {crisisOriginLine(bar)}
      </p>
    </ToneCard>
  );
}
