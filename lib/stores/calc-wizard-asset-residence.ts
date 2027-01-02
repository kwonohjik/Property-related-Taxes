/**
 * 자산-수준 거주 정보 — 1세대1주택 표2 장기보유공제 계산용.
 *
 * 비연속 거주(중간 임대·일시 거주이탈) 사례를 정확히 반영하기 위해 입주일·퇴거일 페어를
 * 다중 입력. 엔진은 단일 정수(residencePeriodMonths)만 사용하므로 API 변환 단계에서
 * 합산값을 주입한다.
 */

import { completedMonthsInclusive } from "@/lib/tax-engine/civil-period";

export interface ResidencePeriod {
  /** 입주일 YYYY-MM-DD */
  moveInDate: string;
  /** 퇴거일 YYYY-MM-DD (현재 거주 중이면 빈 문자열 = 양도일까지) */
  moveOutDate: string;
}

/**
 * 신규 자산 기본값 — **구간 입력 + 빈 구간 1개**(2026-10-08 사용자 결정). 화면에 입주일·퇴거일 칸이
 * 바로 보인다. 거주하지 않았으면 그 구간을 삭제해야 ⑧을 통과한다(빈 구간은 「입주일을 입력하세요」).
 *
 * ⚠️ 구 기록의 부재 키는 `migrateResidenceFields`가 **direct로** 남긴다 — 구 기록은 개월 수만
 *    들고 있으므로 여기 기본값으로 재해석하면 그 값이 버려진다
 *    (memory `feedback_flipping_enum_default_rewrites_absent_records`).
 *
 * 함수인 이유: 배열·구간 객체를 자산마다 새로 만들어야 자산끼리 참조를 공유하지 않는다.
 */
export function residenceDefaults(): {
  residenceInputMode: "interval" | "direct";
  residencePeriods: ResidencePeriod[];
  residencePeriodMonthsAsset: string;
  noResidenceDeclared: boolean;
} {
  return {
    residenceInputMode: "interval",
    residencePeriods: [{ moveInDate: "", moveOutDate: "" }],
    residencePeriodMonthsAsset: "0",
    noResidenceDeclared: false,
  };
}

/** sessionStorage 마이그레이션: legacy AssetForm에 거주 필드가 없으면 기본값 주입 */
export function migrateResidenceFields(a: Record<string, unknown>): void {
  if (a.residenceInputMode !== "interval" && a.residenceInputMode !== "direct") {
    a.residenceInputMode = "direct";
  }
  if (!Array.isArray(a.residencePeriods)) {
    a.residencePeriods = [];
  } else {
    a.residencePeriods = (a.residencePeriods as unknown[]).map((p) => {
      const obj = (p ?? {}) as Record<string, unknown>;
      return {
        moveInDate: typeof obj.moveInDate === "string" ? obj.moveInDate : "",
        moveOutDate: typeof obj.moveOutDate === "string" ? obj.moveOutDate : "",
      };
    });
  }
  if (typeof a.residencePeriodMonthsAsset !== "string") {
    a.residencePeriodMonthsAsset = "0";
  }
  if (typeof a.noResidenceDeclared !== "boolean") a.noResidenceDeclared = false;
}

/**
 * 두 날짜 사이 개월수 (양도일 클램프). 윤년·월 경계 안전.
 * end가 빈값이면 0 반환 (호출자가 양도일 fallback 처리).
 *
 * ⚠️ 시작일(초일)을 산입하지 않는다 — **임대기간**(§155⑳, `calc-wizard-asset-rental-period.ts`)
 *    전용으로 남아 있다(계획서 one-house-exemption-fix §6.1 Q-2). 거주기간은 `residenceIntervalMonths`.
 */
export function diffMonthsClamped(start: string, end: string): number {
  if (!start || !end) return 0;
  const s = new Date(start);
  const e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
  let m = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth());
  if (e.getUTCDate() < s.getUTCDate()) m -= 1;
  return Math.max(0, m);
}

/**
 * 재개발 「거주개월 분리 입력」 카드의 개월 — 입주일·퇴거일이 있으면 정본 셈(`residenceIntervalMonths` — 초일 산입)으로 **다시 도출**한다
 * (2026-11 리뷰 D-45). 옛 카드는 첫날을 빼고 세어(2022-03-10~2024-03-09 = 23) 정확히 2년 거주를 23개월로 저장했다 — 저장된 그 문자열을
 * 믿지 않는다. 날짜가 없거나 순서가 뒤집혔으면 저장된 개월(직접 입력·옛 기록)을 쓴다. 카드 미리보기·④가 같은 함수를 쓴다.
 */
export function redevSplitResidenceMonths(start: string | undefined, end: string | undefined, stored: string | undefined): number | undefined {
  if (start && end && start <= end) {
    const s = new Date(start);
    const e = new Date(end);
    if (!isNaN(s.getTime()) && !isNaN(e.getTime())) return residenceIntervalMonths(start, end);
  }
  const raw = (stored ?? "").replace(/,/g, "").trim();
  if (!raw) return undefined;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? undefined : n;
}

/**
 * §154⑥ 거주 구간 개월 — 「전입일부터 전출일까지」 **초일 산입**(서면4팀-82 · 집행기준 89-154-20).
 * 응당일 전날 전출이 완성 개월이다(2020-03-10~2022-03-09 = 24). 빈값·무효는 0.
 */
export function residenceIntervalMonths(moveInDate: string, moveOutDate: string): number {
  if (!moveInDate || !moveOutDate) return 0;
  const s = new Date(moveInDate);
  const e = new Date(moveOutDate);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
  return completedMonthsInclusive(s, e);
}

/** 주택 외 용도(점포 등)로 쓴 기간 — `startDate`(바꾼 날)부터 `endDate`(다시 주택이 된 날) 전날까지. */
export interface NonHousingSpan {
  startDate: string;
  endDate: string;
}

/**
 * 거주 구간에서 주택 외 용도 기간을 뺀 개월 — 집행기준 89-154-24 「거주기간 및 보유기간 … 주택으로 사용한 기간을 통산」.
 * 그 기간과 겹치면 앞뒤 두 구간으로 나눠 각각 §154⑥ 초일 산입으로 센다.
 */
export function residenceMonthsOutside(moveInDate: string, moveOutDate: string, excluded?: NonHousingSpan): number {
  if (!moveInDate || !moveOutDate) return 0;
  if (!excluded || moveOutDate < excluded.startDate || moveInDate >= excluded.endDate) return residenceIntervalMonths(moveInDate, moveOutDate);
  const dayBefore = new Date(new Date(excluded.startDate).getTime() - 86_400_000).toISOString().slice(0, 10);
  const before = moveInDate <= dayBefore ? residenceIntervalMonths(moveInDate, dayBefore) : 0;
  const after = excluded.endDate <= moveOutDate ? residenceIntervalMonths(excluded.endDate, moveOutDate) : 0;
  return before + after;
}

/**
 * 거주 구간 합산 개월수 — interval 모드 진입 함수.
 *
 * 정책: 자동 fallback 금지 (feedback_no_silent_apportion_fallback.md).
 * 입주일·퇴거일 모두 명시 입력 필요. 한쪽이라도 비면 0으로 처리되어
 * validation에서 차단됨. transferDate 자동 간주 로직은 제거됨.
 *
 * @param periods 거주 구간 배열
 * @param _transferDate 인터페이스 호환을 위해 유지 (사용 안 함)
 */
export function sumResidenceMonths(
  periods: ResidencePeriod[],
  _transferDate: string,
): number {
  void _transferDate;
  return periods.reduce((sum, p) => {
    return sum + residenceIntervalMonths(p.moveInDate, p.moveOutDate);
  }, 0);
}

/** 거주 구간 중 `start` 이후만 합산한다 — 축 B에서 늦게 취득한 지분의 거주(`lib/calc/axis-b-share-residence.ts`). */
export function sumResidenceMonthsFrom(periods: ResidencePeriod[], start: string): number {
  return periods.reduce((sum, p) => sum + residenceIntervalMonths(p.moveInDate < start ? start : p.moveInDate, p.moveOutDate), 0);
}

/**
 * 거주기간 개월수 도출 — API 변환(transfer-tax-api)·UI 거주요건 안내 메시지(Step4) 공용(단일 진실).
 * interval 모드면 구간 합산(구간이 0개면 0개월), direct 모드면 자산 직접입력 또는 form-global fallback.
 *
 * 🔑 interval 모드에서는 **구간이 0개여도 숨은 개월 칸(`residencePeriodMonthsAsset`)을 읽지 않는다** —
 *    interval 모드는 그 칸을 화면에서 숨기므로(`ResidencePeriodSection`) 사용자가 볼 수 없는 옛 값(direct에서 입력 후
 *    토글 ON → 구간 전부 삭제)이 엔진·⑧ 상한 검사로 새면 화면 합계(0개월)와 엔진 거주기간이 갈린다(S12-2).
 *    숨은 값을 지우는 effect 미러링은 쓰지 않는다 — 읽는 쪽 leaf 하나로 막는다(3중 패턴).
 */
export function deriveResidencePeriodMonths(
  primary: {
    residenceInputMode: "interval" | "direct";
    residencePeriods: ResidencePeriod[];
    residencePeriodMonthsAsset: string;
  },
  transferDate: string,
  formFallbackMonths: string,
): number {
  return primary.residenceInputMode === "interval"
    ? sumResidenceMonths(primary.residencePeriods, transferDate)
    : parseInt(primary.residencePeriodMonthsAsset || formFallbackMonths) || 0;
}

/** 의제취득일 — 「소득세법」 법률 제4803호 부칙 제8조(1984.12.31. 이전 취득 토지·건물은 1985.1.1. 취득으로 본다). */
export const PRE_DEEMED_RESIDENCE_DATE = "1985-01-01";

/**
 * 의제취득일 전에 취득한 주택이면 거주 산입 시작일(1985-01-01), 아니면 undefined.
 *
 * 두 모양을 알아본다:
 *   ① 계산기 — 취득일 칸은 화면이 1985-01-01로 바꾸고 실제 취득일은 `preDeemedOriginalAcquisitionDate`에 남는다
 *      (`CompanionAcqDateSection` 클램프).
 *   ② 판정 메뉴·클램프 전 저장값·상속·증여 — 취득일 칸이 실제 날짜(< 1985-01-01) 그대로인 매매(원인 미지정 포함)·상속·증여·신축 주택.
 *      판정 메뉴 취득일 칸에는 클램프가 없다(계획서 `pre-deemed-judgment-menu.plan.md` 안 A). 상속개시일·증여일은 계산기에서도
 *      사실값으로 남는다(영 §162①5호 — 3자 max 등 다른 축이 원값을 읽는다). 칸 값은 바꾸지 않고 거주 개월만 여기서 자른다
 *      (계획서 `pre-deemed-inherit-gift-residence.plan.md` Q-1 A — 부칙 제8조는 취득 원인을 가리지 않는다).
 *      이월과세 증여·§154⑧3호 통산 개월은 범위 밖(같은 계획서 C-4·C-5).
 * 납세자는 실제 입주일(1985.1.1. 전)을 그대로 입력하고, 개월은 여기서 자른다:
 * 취득일이 1985.1.1.로 의제되므로(부칙 제8조) 보유기간도 그날부터이고(법 §95④·영 §154⑤),
 * 거주기간은 「그 보유기간 중」만 센다(영 §154① 괄호·§159의4).
 * ⚠️ 거주기간 기산을 직접 다룬 해석례는 찾지 못했다(계획서 `pre-deemed-residence-start.plan.md` V-2) — 조문 문언 연결이다.
 */
export function preDeemedResidenceStart(a: {
  acquisitionDate?: string;
  preDeemedOriginalAcquisitionDate?: string;
  acquisitionCause?: string;
}): string | undefined {
  const d = a.acquisitionDate;
  if (!d) return undefined;
  if (d === PRE_DEEMED_RESIDENCE_DATE)
    return !!a.preDeemedOriginalAcquisitionDate && a.preDeemedOriginalAcquisitionDate < PRE_DEEMED_RESIDENCE_DATE ? PRE_DEEMED_RESIDENCE_DATE : undefined;
  const c = a.acquisitionCause;
  return d < PRE_DEEMED_RESIDENCE_DATE && (!c || c === "purchase" || c === "inheritance" || c === "gift" || c === "newConstruction") ? PRE_DEEMED_RESIDENCE_DATE : undefined;
}

/**
 * 개월 직접 입력 상한의 기산일 — 기준일(취득일·합가일 등)과 의제취득일(`preDeemedResidenceStart`) 중 늦은 날.
 * 개월 수에는 날짜가 없어 1985.1.1. 전 거주를 자를 수 없으므로 상한만 그날부터로 늦춘다
 * (계획서 `pre-deemed-inherit-gift-residence.plan.md` Q-3 A). ⑧ 계산기·⑧ 판정 메뉴·⑫가 같은 leaf를 쓴다.
 * 칸이 1985-01-01인 계산기 매매 모양은 기준일이 이미 그날이라 `deemed`가 거짓이다 — 그 문구는 호출부의 보존 날짜 판정이 맡는다.
 * @returns deemed — 의제취득일이 기준일이 됐으면 true(호출부가 의제취득일 문구를 쓴다)
 */
export function preDeemedResidenceCapStart(
  start: string,
  a: Parameters<typeof preDeemedResidenceStart>[0],
): { start: string; deemed: boolean } {
  const deemed = preDeemedResidenceStart(a);
  return deemed && start && deemed > start ? { start: deemed, deemed: true } : { start, deemed: false };
}

/**
 * 「소득세법」 제95조 제5항 제2호 — **주택으로 보유한 기간 중** 거주한 기간만 산입.
 *
 * 비주택으로 취득해 주택으로 용도변경한 경우, 주거용 사용 개시일 이전의 거주는 §95⑤2호의
 * 거주기간이 아니다. 입주일·퇴거일 구간으로 입력됐다면 각 구간의 시작을 주거용 사용 개시일로
 * 당겨 다시 합산한다.
 *
 * ## ⭐ 이 값은 §154① 비과세 거주요건에도 쓰인다 — 그쪽 근거는 별개다 (2026-08-09)
 *
 * 반환값은 엔진 input `residencePeriodMonths` 하나로 들어가 **두 곳**이 소비한다:
 * §95⑤2호 표2 거주분 공제율(위)과, **「소득세법 시행령」 §154① 비과세 거주요건**이다.
 * 후자의 근거는 §95⑥이 아니라 §154① 자신에 있다:
 *
 *   - **§154① 괄호** — 취득 당시 조정대상지역 주택은 "보유기간이 2년 … 이상이고
 *     **그 보유기간 중 거주기간이 2년 이상**인 것"
 *   - **§154⑤ 단서** — "**제1항에 따른 보유기간**"을 용도변경 시 **주거용 사용한 날**부터로 재정의
 *
 *   ⇒ ①이 요구하는 것은 **「그 보유기간 중」의 거주**이고, ⑤이 그 보유기간을 주거용 사용일부터로
 *     정했으므로 그 이전 거주는 정의상 산입 대상이 아니다. **문언 그대로다.**
 *
 * ❌ 종전 기록(계획서 R-G)은 이를 「명문 없는 불리 적용」으로 봤고 근거를 **§154⑥**
 *    ("거주기간은 전입일부터 전출일까지")에 뒀다. ⑥은 **개별 거주 구간의 시종**을 정할 뿐
 *    **어느 구간을 산입하는가**를 정하지 않는다 — ①의 「그 보유기간 중」을 놓친 독법이었다.
 *    이 논거로 클램프를 제거하지 말 것.
 *
 * ⚠️ 사정거리는 **취득 당시 조정대상지역**뿐이다 — 비조정이면 거주요건 자체가 없어 세액이
 *    바뀌지 않는다(`meetsOneHouseResidenceRequirement`의 `!wasRegulated` 단락).
 * ⚠️ 예규·심판례 **0건**(§154⑤ 단서가 2024-02-29 신설). 조문 해석이지 유권해석이 아니다.
 * 세액 anchor: `non-housing-to-housing-conversion.engine.test.ts` **R-G-1~R-G-3**.
 *
 * ⚠️ **`direct` 모드는 클램프할 수 없다** — 개월 수 스칼라에는 시점 정보가 없다.
 *    자동 안분 fallback은 금지이므로(비율로 깎지 않는다) 원값을 그대로 두고,
 *    "주거용 사용 개시일 이후만 입력하라"는 안내를 Step4가 띄운다(계획 C-10b).
 *
 * `deriveResidencePeriodMonths`와 **같은 소스에 둔다** — 두 함수가 같은 입력 형태를 읽어야
 * 클램프 전후 값이 어긋나지 않는다.
 *
 * @returns months 산입 개월 수 · trimmed 잘려나간 개월 수(0이면 절사 없음 — 결과 화면 안내용)
 */
export function clampResidenceToHousingPeriod(
  primary: {
    residenceInputMode: "interval" | "direct";
    residencePeriods: ResidencePeriod[];
    residencePeriodMonthsAsset: string;
    acquisitionDate?: string;
    preDeemedOriginalAcquisitionDate?: string;
    acquisitionCause?: string;
  },
  transferDate: string,
  formFallbackMonths: string,
  residentialUseStartDate: string | undefined,
  /** 보유 중 주택 외 용도 사용 기간(판정 메뉴 전용) — 그 기간의 거주는 세지 않는다. */
  nonHousingSpan?: NonHousingSpan,
): { months: number; trimmed: number } {
  const raw = deriveResidencePeriodMonths(primary, transferDate, formFallbackMonths);
  // 의제취득일 전 취득 주택 — 1985.1.1. 전 거주도 같은 방식으로 자른다(`preDeemedResidenceStart`). 둘 다면 늦은 날.
  const preDeemed = preDeemedResidenceStart(primary);
  const clampStart = [residentialUseStartDate, preDeemed].filter((d): d is string => !!d).sort().pop();

  // 자를 기준일이 없거나 direct 모드면 클램프 대상이 아니다.
  if (
    (!clampStart && !nonHousingSpan) ||
    primary.residenceInputMode !== "interval" ||
    primary.residencePeriods.length === 0
  ) {
    return { months: raw, trimmed: 0 };
  }

  const clamped = primary.residencePeriods.reduce((sum, p) => {
    if (!p.moveInDate || !p.moveOutDate) return sum;
    // 구간 전체가 기준일 이전이면 0이 된다(역전 구간은 0).
    const start = clampStart && p.moveInDate < clampStart ? clampStart : p.moveInDate;
    return sum + residenceMonthsOutside(start, p.moveOutDate, nonHousingSpan);
  }, 0);

  return { months: clamped, trimmed: Math.max(0, raw - clamped) };
}
