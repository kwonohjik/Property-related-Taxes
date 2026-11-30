/**
 * 건물 기준시가 폼 — 연도(취득·양도·평가 기준일)를 바꿀 때 **용도번호를 이름으로 따라가는** 순수 leaf.
 *
 * 용도번호 체계는 연도군별로 재편된다(항목이 삽입되면 뒤 번호가 밀린다 — usage-index.ts 헤더).
 * 종전 가드는 「새 연도 표에 같은 번호가 있는가」만 봐서, 번호 체계가 바뀐 연도(2017→2018 등)에서
 * **다른 용도의 지수**가 조용히 적용됐다(2017 #29 「오피스텔」140 → 2018 #29 「사무소」115, −17.9%).
 * 리뷰 2026-11 F-19.
 *
 * 규칙(같은 번호를 이름으로 확인한다 — 이름 일치 규칙은 엔진 `resolvePrevUsageNo` 와
 * `findUsageNoByLabel` 한 곳을 공유한다):
 *   ① 새 연도 같은 번호의 이름이 이전과 같다 → 유지(안내 없음).
 *   ② 새 연도 표에 같은 이름이 다른 번호로 있다 → 그 번호로 이동. 지수가 달라질 때만 안내.
 *   ③ 같은 이름이 없는데 같은 번호의 지수가 같다 → 유지(안내 없음). 표기만 바뀐 같은 번호도 있지만
 *      **실제로 다른 용도인데 지수만 같은 쌍도 섞여 있다**(예 2009→2010 #11 「운수시설」→「도매시장」) —
 *      어느 쪽이든 이 변경 한 번의 금액은 불변이라 조용히 유지하는 현행 정책이다(엔진 `resolvePrevUsageNo` 의
 *      「동명 없으면 같은 번호」와 같은 방향). 정책 재검토는 사용자 결정 사항(리뷰 보정 보고 참조).
 *   ④ 그 밖 → 선택 해제 + 안내(사용자가 다시 고른다).
 *
 * 이전 연도가 미확정이거나(복원·최초 입력) 이전 번호의 이름을 알 수 없으면 종전과 같이 「번호 존재」만 본다.
 * 순수 함수 — onChange 핸들러에서만 쓴다(useEffect → store 미러링 금지).
 */
import {
  findUsageNoByLabel,
  listUsageOptions,
  resolveUsageIndex,
  resolveUsageLabel,
} from "@/lib/tax-engine/data/building-standard-price";
import type { BuildingStdPriceFormState, CompositePartForm } from "./building-std-price-form";

export type UsageCarry =
  | { usageNo: string; kind: "kept" }
  /** 새 연도 표가 없거나 번호가 없다(종전 가드와 같은 조용한 초기화) */
  | { usageNo: ""; kind: "reset" }
  | {
      usageNo: string;
      kind: "moved";
      label: string;
      fromNo: number;
      toNo: number;
      fromIndex: number;
      toIndex: number;
    }
  | { usageNo: ""; kind: "cleared"; label: string; fromNo: number };

/** 하나의 용도번호(문자열)를 `fromYear` 표에서 `toYear` 표로 이름으로 옮긴다. 연도는 용도지수표 조회 연도. */
export function carryUsageNo(
  fromYear: number | undefined,
  toYear: number | undefined,
  usageNo: string,
): UsageCarry {
  if (usageNo === "") return { usageNo: "", kind: "kept" };
  const toOptions = toYear !== undefined && !Number.isNaN(toYear) ? listUsageOptions(toYear) : [];
  if (toOptions.length === 0 || toYear === undefined) return { usageNo: "", kind: "reset" };

  const no = Number(usageNo);
  const toSame = toOptions.find((o) => o.no === no);
  const fromLabel =
    fromYear !== undefined && !Number.isNaN(fromYear) && Number.isInteger(no)
      ? resolveUsageLabel(fromYear, no)
      : undefined;
  // 이전 번호의 이름을 알 수 없다 — 종전과 같이 번호 존재만 본다.
  if (fromYear === undefined || fromLabel === undefined) {
    return toSame ? { usageNo, kind: "kept" } : { usageNo: "", kind: "reset" };
  }

  if (toSame?.label === fromLabel) return { usageNo, kind: "kept" };

  const fromIndex = resolveUsageIndex(fromYear, no) ?? 0;
  const toNo = findUsageNoByLabel(toYear, fromLabel);
  if (toNo !== undefined) {
    const toIndex = toOptions.find((o) => o.no === toNo)?.index ?? 0;
    return { usageNo: String(toNo), kind: "moved", label: fromLabel, fromNo: no, toNo, fromIndex, toIndex };
  }
  // 같은 이름이 없다 — 번호만 같고 표기가 바뀐 경우(지수 동일)는 금액이 변하지 않으므로 유지.
  if (toSame && toSame.index === fromIndex) return { usageNo, kind: "kept" };
  return { usageNo: "", kind: "cleared", label: fromLabel, fromNo: no };
}

/** 사용자에게 알릴 일이 있을 때만 한 줄 안내를 돌려준다(유지·조용한 초기화·지수 동일 이동은 undefined). */
export function usageCarryNotice(
  fieldLabel: string,
  fromYear: number,
  toYear: number,
  c: UsageCarry,
): string | undefined {
  if (c.kind === "cleared") {
    return `${fieldLabel}: ${fromYear}년 용도지수표 #${c.fromNo} 「${c.label}」과 같은 이름의 용도가 ${toYear}년 표에 없어 선택을 해제했습니다. 용도를 다시 선택하세요.`;
  }
  if (c.kind === "moved" && c.fromIndex !== c.toIndex) {
    return `${fieldLabel}: 용도번호 체계가 달라 「${c.label}」을 ${fromYear}년 #${c.fromNo}에서 ${toYear}년 #${c.toNo}로 옮겼습니다(지수 ${c.fromIndex} → ${c.toIndex}).`;
  }
  return undefined;
}

export type UsageCarryAxis = "acquisition" | "transfer" | "valuation";

/** 축별 폼 필드 — 단일 용도 칸과 복합 부분의 용도 칸 */
const AXIS_FIELDS = {
  acquisition: { single: "acqUsageNo", part: "acqUsageNo" },
  transfer: { single: "transUsageNo", part: "usageNo" },
  valuation: { single: "valUsageNo", part: "usageNo" },
} as const satisfies Record<
  UsageCarryAxis,
  { single: keyof BuildingStdPriceFormState; part: keyof CompositePartForm }
>;

/**
 * 용도지수표 조회 연도 — 연도 문자열 → 숫자(미확정 undefined). 취득 축은 ≤2000 을 2001 표로 접는다
 * (`acqIndexYear` 와 같은 규칙 — 취득 ≤2000 은 2001 지수표).
 */
export function usageIndexYearOf(axis: UsageCarryAxis, year: string): number | undefined {
  const y = parseInt(year, 10);
  if (Number.isNaN(y)) return undefined;
  return axis === "acquisition" && y <= 2000 ? 2001 : y;
}

/**
 * 화면 안내 한 건. `value` = 안내 시점에 그 칸에 들어 있던 값(해제면 ""), `partCount` = 복합 부분 안내일 때의 부분 개수.
 * 안내는 **그 칸이 아직 같은 값일 때만** 보인다(`visibleUsageNotices`) — 사용자가 다시 고르거나 다른 경로가 값을 바꾸면 사라진다.
 */
export interface UsageNoticeEntry {
  axis: UsageCarryAxis;
  /** 단일 칸 = 폼 키, 복합 부분 = `부분필드#인덱스` */
  key: string;
  text: string;
  value: string;
  partCount?: number;
}

export interface UsageYearCarryResult {
  /** 단일 용도 칸의 새 값(키는 `singleKey`) */
  singleKey: "acqUsageNo" | "transUsageNo" | "valUsageNo";
  singleUsageNo: string;
  /** 복합 부분 — 바뀐 것이 없으면 입력과 같은 배열 참조 */
  compositeParts: CompositePartForm[];
  /** 화면 한 줄 안내(없으면 빈 배열) */
  notices: UsageNoticeEntry[];
}

/**
 * 연도 변경 시 단일 용도 칸 + 복합 부분(양도: 양도시 `usageNo`·취득시 `acqUsageNo` / 상증: `usageNo`)을
 * 같은 규칙으로 옮긴다. `fromYear`·`toYear` = 용도지수표 조회 연도(`usageIndexYearOf`).
 * `fieldLabel` 은 안내문용 이름(예 「취득당시 용도」).
 */
export function carryUsagesOnYearChange(
  f: Pick<BuildingStdPriceFormState, "acqUsageNo" | "transUsageNo" | "valUsageNo" | "compositeParts">,
  axis: UsageCarryAxis,
  fromYear: number | undefined,
  toYear: number | undefined,
  fieldLabel: string,
): UsageYearCarryResult {
  const fields = AXIS_FIELDS[axis];
  const notices: UsageNoticeEntry[] = [];
  const note = (label: string, c: UsageCarry, key: string, partCount?: number) => {
    if (fromYear === undefined || toYear === undefined) return;
    const text = usageCarryNotice(label, fromYear, toYear, c);
    if (text) notices.push({ axis, key, text, value: c.usageNo, ...(partCount !== undefined ? { partCount } : {}) });
  };

  const single = carryUsageNo(fromYear, toYear, f[fields.single]);
  note(fieldLabel, single, fields.single);

  let changed = false;
  const parts = f.compositeParts.map((p, i) => {
    const c = carryUsageNo(fromYear, toYear, p[fields.part]);
    if (c.usageNo === p[fields.part]) return p;
    changed = true;
    note(`복합 부분 ${i + 1} ${fieldLabel}`, c, `${fields.part}#${i}`, f.compositeParts.length);
    return { ...p, [fields.part]: c.usageNo };
  });

  return {
    singleKey: fields.single,
    singleUsageNo: single.usageNo,
    compositeParts: changed ? parts : f.compositeParts,
    notices,
  };
}

/**
 * 안내 목록 갱신 — 이번에 연도가 바뀐 축(`axis`)의 안내만 새 것으로 바꾸고 다른 축의 안내는 보존한다
 * (취득연도를 바꾼 뒤 양도연도를 바꿔도 첫 안내가 사라지지 않는다).
 */
export function mergeUsageNotices(
  prev: UsageNoticeEntry[],
  axis: UsageCarryAxis,
  next: UsageNoticeEntry[],
): UsageNoticeEntry[] {
  return [...prev.filter((e) => e.axis !== axis), ...next];
}

/**
 * 지금 화면에 보일 안내 — 안내 시점의 값이 그대로인 칸만. 사용자가 용도를 다시 고르거나(값 변경), 복합 부분을
 * 추가·삭제하거나, 다른 경로(건축물대장 채움 등)가 값을 바꾸면 그 안내는 사라진다. 렌더 시 순수 파생(미러링 아님).
 */
export function visibleUsageNotices(
  entries: UsageNoticeEntry[],
  f: Pick<BuildingStdPriceFormState, "acqUsageNo" | "transUsageNo" | "valUsageNo" | "compositeParts">,
): string[] {
  const out: string[] = [];
  for (const e of entries) {
    const fields = AXIS_FIELDS[e.axis];
    let current: string | undefined;
    if (e.partCount !== undefined) {
      if (f.compositeParts.length !== e.partCount) continue;
      const [field, idx] = e.key.split("#");
      current = f.compositeParts[Number(idx)]?.[field as keyof CompositePartForm] as string | undefined;
    } else {
      current = f[fields.single];
    }
    if (current === e.value && !out.includes(e.text)) out.push(e.text);
  }
  return out;
}
