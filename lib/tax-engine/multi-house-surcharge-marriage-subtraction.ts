/**
 * 「소득세법 시행령」 §167의3⑨ · §167의4⑤ — 혼인 5년 내 양도의 배우자 보유 주택·분양권·입주권 차감 (MHS2612-MS-14 · MS-13 · MS-40 · MS-55).
 *
 * - `marriageSubtractionGate` — 엔진 Step 1.5와 계산기 ⑤(질문 노출)·⑧(응답 요구)이 **함께** 읽는 창 판정의 단일 소스.
 * - `applyMarriageSubtraction` — Step 1.5 본체(차감·3호 축 보충·`marriageSubtractionStatus` echo).
 * - `marriageSubtractionStatusSentences` — 닫힘 사유 문장(설명문·계산기 카드 공용).
 *
 * ## 두 축
 * 법 §104⑦은 3호(영 §167의3① 1세대 3주택 이상 — 주택만 센다)와 4호(주택과 조합원입주권·분양권의 수의 합 3 이상)를 「어느 하나」로 두고
 * 둘 다 +30%p다. 그래서 두 축을 따로 판정한다.
 * - ⑨ 축(`house`): 주택만 센다. 본문 「혼인한 날 현재 제1항에 따른 1세대3주택 이상」, 단서 「새로운 주택을 취득한 경우」.
 * - ⑤ 축(`combined`): 주택 + 산입 권리. 본문 「혼인한 날 현재 법 제104조제7항제4호에 따른 주택과 조합원입주권 또는 분양권의 수의 합이 3 이상」,
 *   단서 「새로운 주택, 조합원입주권 또는 분양권을 취득한 경우」.
 * 기본 경로는 양도일 현재 산입 권리가 하나라도 있으면 ⑤, 없으면 ⑨다. ⑤ 차감으로 3 미만이 되더라도 ⑨ 축이 닫혀 있고 주택만 센 수가 3 이상이면
 * 차감하지 않는다(3호로 3주택 이상).
 *
 * ## 혼인일 현재 세대 — 출처
 * 혼인이 먼저인 이중 합가(동거봉양 합가일이 혼인일보다 이르지 않다)에서만 합가 전 보유자를 따진다. 양도 주택은 늘 양도자 쪽이다
 * (④가 양도 행에 `mergeOrigin`을 싣지 않는다). 다른 주택은 `second_merge_side`면 빼고 빈 값이면 빼면서 「출처 모름」으로 남긴다.
 * 혼인일 이전에 취득한 산입 권리는 합가 전 보유자 칸이 없어 모두 출처 모름이다. 동거봉양이 먼저거나 단일 혼인 합가면 혼인일 이전 취득분은
 * 출처와 관계없이 모두 혼인일 현재 세대다.
 *
 * ## 2021.1.1. 전 취득 분양권 (MHS2612-MS-13)
 * §167의4⑤ 개정규정은 2021.1.1. 이후 취득한 분양권부터 적용한다(「소득세법 시행령」 부칙 2021.2.17. 제10조①). 2021.1.1. 전 분양권(`presale_before_start`)은
 * ⑤ 단서의 「분양권」이 아니라서 단서 날짜에서 뺀다. 지방 저가 권리(`low_value_local`)는 수 계산(§167의4②)에서만 빠지므로 단서에는 남긴다.
 */
import { isWithinDeadline } from "./civil-period";
import { MULTI_HOUSE } from "./legal-codes";
import { presaleRightCountReason } from "./multi-house-surcharge-count";
import type { PresaleRightCountReason } from "./multi-house-surcharge-count";
import { readMarriageNewAcquisition } from "./spouse-holding-at-transfer";
import { readSpouseHolding } from "./spouse-holding-at-transfer";
import { format } from "./utc-date";
import type {
  ExcludedHouse,
  MarriageSubtractionPath,
  MarriageSubtractionStatus,
  MergeOrigin,
  MultiHouseSurchargeInput,
} from "./types/multi-house-surcharge.types";

export type { MarriageSubtractionPath };

export interface MarriageGateHouse {
  id: string;
  acquisitionDate: Date;
  mergeOrigin?: MergeOrigin;
}
export interface MarriageGateRight {
  id: string;
  acquisitionDate: Date;
  countReason: PresaleRightCountReason;
}
export interface MarriageProvisoRow {
  id: string;
  kind: "house" | "right";
  acquisitionDate: Date;
  /** 엔진 명부 행 / ④가 명부에서 뺀 「같은 날 먼저 양도」 행(MHS2612-MS-15) */
  source: "roster" | "same_day_prior_transfer";
  /** 혼인 먼저 이중 합가의 `second_merge_side` 행이고 취득일이 동거봉양 합가일보다 이르다 — 합가 전 가족이 취득한 주택 */
  preMergeOfSecondSide?: boolean;
}
export interface MarriageAxisGate {
  /** 혼인일(당일 포함) 현재 수 */
  marriageDateCount: number;
  /** 출처 모름 — 주택(빈 mergeOrigin)·권리(혼인 전 산입 권리) id */
  originUnknownIds: string[];
  /** 혼인일 < 취득일 ≤ 양도일 */
  provisoRows: MarriageProvisoRow[];
  /** within5y ∧ marriageDateCount ≥ 3 ∧ provisoRows 0건 */
  open: boolean;
}
export interface MarriageGateResult {
  /** 5년 경계(±1일) */
  within5y: boolean;
  /** 산입 권리가 하나라도 있으면 house_and_right */
  path: MarriageSubtractionPath;
  house: MarriageAxisGate;
  combined?: MarriageAxisGate;
  /** 혼인이 먼저인 이중 합가 — 사유 문장의 확인 필요 표지용 */
  marriageFirstDoubleMerge: boolean;
}

export function marriageSubtractionGate(o: {
  marriageDate: Date;
  parentalCareMergeDate?: Date;
  transferDate: Date;
  /** 양도 주택은 mergeOrigin과 관계없이 양도자 쪽으로 센다 */
  sellingHouseId: string;
  /** 양도 주택 포함 · ④가 싣는 행(양도일 현재 보유) 전부 */
  houses: readonly MarriageGateHouse[];
  /** 엔진만 넘긴다: 주택 수 제외분. 클라이언트는 비운다(수 조건이 엔진보다 넓다 — 묻는 쪽으로 틀린다) */
  countExcludedHouseIds?: ReadonlySet<string>;
  /** ⑭와 같은 매퍼를 거친 양도일 현재 보유분 */
  rights: readonly MarriageGateRight[];
  /**
   * MHS2612-MS-15 — ④가 명부에서 뺀 「같은 날 먼저 양도」 행의 취득일. 혼인일 < 취득일 < 양도일인 것만 주택 단서 행으로 본다
   * (양도일 당일 취득 행은 단서에서 뺀다 — 저장소 규약 「같은 날 취득한 주택은 양도한 후 취득한 것으로 본다」).
   */
  sameDayPriorAcquisitionDates?: readonly Date[];
  /** 반사실 전용 — 출처 모름을 혼인일 현재 세대로 넣는다 */
  includeUnknownOrigin?: boolean;
  /**
   * MHS2612-MS-12 — STEP 0.5가 더한 §155⑳ 카드 임대 호 행 id(취득일 = 양도일 자리값). 「혼인 뒤 새 취득」 단서 행(`provisoRows`)에 넣지 않고
   * 혼인일 현재 보유로 센다 — 카드 호는 「혼인한 날부터 양도일까지 새로 취득한 주택」 응답이 덮고(Step 1.5 0-8), 「예」·「모름」·미응답이면
   * 응답 사유로 창이 닫힌다. 혼인이 먼저인 이중 합가는 카드 호에 합가 전 출처 칸이 없어 「출처 모름」으로 보낸다(닫힘 + 확인 필요).
   */
  cardRentalHouseIds?: ReadonlySet<string>;
}): MarriageGateResult {
  const m = o.marriageDate.getTime();
  const t = o.transferDate.getTime();
  const within5y = t >= m && isWithinDeadline(o.marriageDate, MULTI_HOUSE.MARRIAGE_SUBTRACT_YEARS_3HOUSE, o.transferDate);
  const care = o.parentalCareMergeDate;
  // 같은 날이면 혼인이 먼저다(`spouseSideOriginOf`와 같은 규약).
  const marriageFirstDoubleMerge = !!care && care.getTime() >= m;
  const excluded = o.countExcludedHouseIds ?? new Set<string>();

  let houseCount = 0;
  const houseUnknown: string[] = [];
  const houseProviso: MarriageProvisoRow[] = [];
  for (const h of o.houses) {
    if (o.cardRentalHouseIds?.has(h.id)) {
      if (excluded.has(h.id)) continue;
      if (marriageFirstDoubleMerge) {
        houseUnknown.push(h.id);
        if (!o.includeUnknownOrigin) continue;
      }
      houseCount += 1;
      continue;
    }
    const a = h.acquisitionDate.getTime();
    if (a > m) {
      if (a <= t) {
        houseProviso.push({
          id: h.id,
          kind: "house",
          acquisitionDate: h.acquisitionDate,
          source: "roster",
          ...(marriageFirstDoubleMerge && h.mergeOrigin === "second_merge_side" && care && a < care.getTime()
            ? { preMergeOfSecondSide: true }
            : {}),
        });
      }
      continue;
    }
    if (excluded.has(h.id)) continue;
    if (marriageFirstDoubleMerge && h.id !== o.sellingHouseId) {
      if (h.mergeOrigin === "second_merge_side") continue;
      if (!h.mergeOrigin) {
        houseUnknown.push(h.id);
        if (!o.includeUnknownOrigin) continue;
      }
    }
    houseCount += 1;
  }

  (o.sameDayPriorAcquisitionDates ?? []).forEach((d, i) => {
    if (d.getTime() > m && d.getTime() < t) {
      houseProviso.push({ id: `same-day-prior-${i}`, kind: "house", acquisitionDate: d, source: "same_day_prior_transfer" });
    }
  });

  let rightCount = 0;
  const rightUnknown: string[] = [];
  const rightProviso: MarriageProvisoRow[] = [];
  for (const r of o.rights) {
    const a = r.acquisitionDate.getTime();
    if (a > m) {
      if (a <= t && r.countReason !== "presale_before_start") {
        rightProviso.push({ id: r.id, kind: "right", acquisitionDate: r.acquisitionDate, source: "roster" });
      }
      continue;
    }
    if (r.countReason !== "counted") continue;
    if (marriageFirstDoubleMerge) {
      rightUnknown.push(r.id);
      if (!o.includeUnknownOrigin) continue;
    }
    rightCount += 1;
  }

  const axis = (count: number, unknown: string[], proviso: MarriageProvisoRow[]): MarriageAxisGate => ({
    marriageDateCount: count,
    originUnknownIds: unknown,
    provisoRows: proviso,
    open: within5y && count >= 3 && proviso.length === 0,
  });
  const house = axis(houseCount, houseUnknown, houseProviso);
  const path: MarriageSubtractionPath = o.rights.some((r) => r.countReason === "counted") ? "house_and_right" : "house_only";
  return {
    within5y,
    path,
    house,
    ...(path === "house_and_right"
      ? {
          combined: axis(houseCount + rightCount, [...houseUnknown, ...rightUnknown], [...houseProviso, ...rightProviso]),
        }
      : {}),
    marriageFirstDoubleMerge,
  };
}

/** 기본 경로의 축 */
export function marriageBaseAxis(g: MarriageGateResult): MarriageAxisGate {
  return g.path === "house_and_right" && g.combined ? g.combined : g.house;
}

type ClosedStatus = Extract<MarriageSubtractionStatus, { state: "closed" }>;

/** 축이 닫힌 사유 — 5년 경과가 먼저고, 그 밖에는 수 · 단서 행 순이다. */
function closedReasons(within5y: boolean, a: MarriageAxisGate): ClosedStatus["reasons"] {
  if (!within5y) return ["five_years_elapsed"];
  const reasons: ClosedStatus["reasons"] = [];
  if (a.marriageDateCount < 3) {
    reasons.push(a.marriageDateCount + a.originUnknownIds.length >= 3 ? "origin_unknown" : "marriage_date_count_under_3");
  }
  if (a.provisoRows.length > 0) reasons.push("new_acquisition_in_roster");
  return reasons;
}

function closedStatus(
  path: MarriageSubtractionPath,
  g: MarriageGateResult,
  a: MarriageAxisGate,
  extra: Partial<ClosedStatus> = {},
): ClosedStatus {
  const reasons = closedReasons(g.within5y, a);
  return {
    state: "closed",
    path,
    reasons,
    ...(g.within5y ? { marriageDateCount: a.marriageDateCount } : {}),
    ...(reasons.includes("new_acquisition_in_roster")
      ? {
          provisoRows: a.provisoRows.map((p) => ({
            id: p.id,
            kind: p.kind,
            acquisitionDate: format(p.acquisitionDate, "yyyy-MM-dd"),
            source: p.source,
            ...(p.preMergeOfSecondSide ? { preMergeOfSecondSide: true } : {}),
          })),
        }
      : {}),
    ...(a.originUnknownIds.length > 0 && g.within5y ? { originUnknownIds: a.originUnknownIds } : {}),
    ...(g.marriageFirstDoubleMerge ? { marriageFirstDoubleMerge: true } : {}),
    ...extra,
  };
}

export interface MarriageSubtractionOutcome {
  effectiveHouseCount: number;
  excludedHouses: ExcludedHouse[];
  excludedPresaleRights: Array<{ id: string; reason: "spouse_marriage_subtraction" }>;
  marriageSubtractionApplied: boolean;
  status?: MarriageSubtractionStatus;
}

/**
 * Step 1.5 — 혼인 합가 §167의3⑨/§167의4⑤ 배우자 주택·분양권 차감 (3↑ 전용).
 * §167의10②·§167의11③은 §167의3②~⑧·⑩만 준용(⑨ 미포함)이라 차감은 양도일 현재 3주택(+권) 이상 전용이다.
 */
export function applyMarriageSubtraction(
  input: MultiHouseSurchargeInput,
  s: { effectiveHouseCount: number; excludedHouses: ExcludedHouse[]; presaleStart: Date },
): MarriageSubtractionOutcome {
  const excludedHouses = [...s.excludedHouses];
  const excludedPresaleRights: MarriageSubtractionOutcome["excludedPresaleRights"] = [];
  const none: MarriageSubtractionOutcome = {
    effectiveHouseCount: s.effectiveHouseCount,
    excludedHouses,
    excludedPresaleRights,
    marriageSubtractionApplied: false,
  };
  const marriage = input.marriageMerge;
  if (!marriage || s.effectiveHouseCount < 3) return none;

  const rights = input.presaleRights.map((r) => ({
    id: r.id,
    acquisitionDate: r.acquisitionDate,
    countReason: presaleRightCountReason(r, s.presaleStart),
  }));
  const excludedIds = new Set(excludedHouses.map((e) => e.houseId));
  const gate = marriageSubtractionGate({
    marriageDate: marriage.marriageDate,
    parentalCareMergeDate: input.parentalCareMerge?.mergeDate,
    transferDate: input.transferDate,
    sellingHouseId: input.sellingHouseId,
    houses: input.houses,
    countExcludedHouseIds: excludedIds,
    rights,
    sameDayPriorAcquisitionDates: marriage.sameDayPriorAcquisitionDates,
    includeUnknownOrigin: input.counterfactual?.includeUnknownOrigin,
    cardRentalHouseIds: input.cardRentalHouseIds ? new Set(input.cardRentalHouseIds) : undefined,
  });
  const base = marriageBaseAxis(gate);
  if (!base.open) return { ...none, status: closedStatus(gate.path, gate, base) };

  // MHS2612-MS-15 — 구조 사유가 없을 때만 「혼인 뒤 새로 취득한 것이 있나」 응답을 본다(0-8). 「예」는 단서, 「모름」·미제공은 차감하지 않는다.
  // 두 축 모두 같은 응답으로 닫힌다 — 3호 축 보충(아래)은 응답이 「아니오」일 때만 닿는다.
  const answer = readMarriageNewAcquisition(marriage.newAcquisitionSinceMarriage);
  if (answer !== "no") {
    return {
      ...none,
      status: closedStatus(gate.path, gate, base, {
        reasons: [answer === "yes" ? "declared_new_acquisition" : "new_acquisition_unanswered"],
        ...(answer === "unknown" ? { answer: "unknown" as const } : {}),
      }),
    };
  }

  // 창이 열렸다 — 「양도일 현재」 보유 응답이 「예」인 행만 차감한다(미응답·모름·아니오는 차감 안 함).
  const basis = gate.path === "house_and_right" ? MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS : MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS;
  const ymd = marriage.marriageDate.toISOString().slice(0, 10);
  const subtractedHouses = input.houses.filter(
    (h) => readSpouseHolding(h) === "yes" && h.id !== input.sellingHouseId && !excludedIds.has(h.id),
  );
  // 산입 권리만 — §167의4⑤ 경로에서만 차감한다.
  const subtractedRights =
    gate.path === "house_and_right"
      ? input.presaleRights.filter((r) => readSpouseHolding(r) === "yes" && presaleRightCountReason(r, s.presaleStart) === "counted")
      : [];
  const after = s.effectiveHouseCount - subtractedHouses.length - subtractedRights.length;

  // 3호 축 보충 — ⑤ 차감으로 3 미만이 되지만 ⑨ 축이 닫혀 있고 주택만 센 수가 3 이상이면 3호(법 §104⑦3호)로 3주택 이상이다.
  if (gate.path === "house_and_right" && after < 3 && !gate.house.open) {
    const houseOnlyCount = s.effectiveHouseCount - rights.filter((r) => r.countReason === "counted").length;
    if (houseOnlyCount >= 3) {
      return {
        ...none,
        status: closedStatus("house_only", gate, gate.house, {
          houseAxisGoverned: { houseCount: houseOnlyCount, combinedAfterSubtraction: after },
        }),
      };
    }
  }

  for (const sh of subtractedHouses) {
    excludedHouses.push({
      houseId: sh.id,
      reason: "spouse_marriage_subtraction",
      detail: `혼인일(${ymd}) 5년내 배우자 보유 주택 차감 (${basis})`,
    });
  }
  for (const sr of subtractedRights) excludedPresaleRights.push({ id: sr.id, reason: "spouse_marriage_subtraction" });
  return {
    effectiveHouseCount: after,
    excludedHouses,
    excludedPresaleRights,
    marriageSubtractionApplied: subtractedHouses.length + subtractedRights.length > 0,
    status: {
      state: "open",
      path: gate.path,
      subtractedHouseIds: subtractedHouses.map((h) => h.id),
      subtractedRightIds: subtractedRights.map((r) => r.id),
    },
  };
}

/** 닫힘 사유 문장 — 설명문 count 단계와 계산기 카드가 같은 문자열을 쓴다. 열림이면 없다. */
export function marriageSubtractionStatusSentences(status: MarriageSubtractionStatus): string[] {
  if (status.state === "open") return [];
  const houseOnly = status.path === "house_only";
  const basis = houseOnly ? MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS : MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS;
  const target = houseOnly ? "주택 수" : "주택·조합원입주권·분양권 수";
  const out: string[] = [];
  for (const reason of status.reasons) {
    if (reason === "five_years_elapsed") {
      out.push(`혼인한 날부터 5년이 지난 양도라 ${basis}를 적용하지 않았습니다.`);
    } else if (reason === "marriage_date_count_under_3") {
      const n = status.marriageDateCount ?? 0;
      let s = houseOnly
        ? `혼인한 날 현재 1세대 주택 수가 ${n}이라 ${basis}를 적용하지 않았습니다.`
        : `혼인한 날 현재 1세대 주택·조합원입주권·분양권 수의 합이 ${n}이라 ${basis}를 적용하지 않았습니다.`;
      if (status.marriageFirstDoubleMerge) {
        s += " 혼인한 날 현재 보유했다가 양도 전에 처분한 주택·권리는 목록에 없어 세지 못했습니다 — 있었다면 결과가 달라질 수 있습니다(확인 필요).";
      }
      out.push(s);
    } else if (reason === "origin_unknown") {
      out.push(`합가 전 보유자를 알 수 없는 주택·권리가 있어 혼인한 날 현재 수를 확정하지 못해 배우자 보유 ${target}를 빼지 않았습니다.`);
    } else if (reason === "declared_new_acquisition") {
      // 응답 기반 사유 — 반사실로 결론이 갈릴 때만 문장을 낸다(묻지 않은 사실을 이유로 들지 않는다).
      if (!status.answerDecides) continue;
      out.push(
        houseOnly
          ? `혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있다고 답해 배우자 보유 주택 수를 빼지 않았습니다 — ${basis} 단서는 「새로운 주택」만 적습니다. 새로 취득한 것이 분양권·입주권뿐이면 결과가 달라질 수 있습니다(확인 필요).`
          : `혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있다고 답해 ${basis} 단서에 따라 배우자 보유 ${target}를 빼지 않았습니다.`,
      );
    } else if (reason === "new_acquisition_unanswered") {
      if (!status.answerDecides) continue;
      out.push(`새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아 배우자 보유 ${target}를 빼지 않았습니다.`);
    } else {
      for (const p of status.provisoRows ?? []) {
        const kind = p.kind === "house" ? "주택" : "조합원입주권·분양권";
        const sameDay = p.source === "same_day_prior_transfer" ? " · 같은 날 먼저 양도" : "";
        let s = `혼인 뒤 ${kind}(취득일 ${p.acquisitionDate}${sameDay})을 새로 취득해 ${basis} 단서에 따라 배우자 보유 ${target}를 빼지 않았습니다.`;
        if (p.preMergeOfSecondSide) {
          s += " 동거봉양 합가 전 가족이 취득한 주택이 이 단서의 「새로운 주택」인지는 확인되지 않았습니다(확인 필요).";
        }
        out.push(s);
      }
    }
  }
  if (status.houseAxisGoverned) {
    const { houseCount, combinedAfterSubtraction } = status.houseAxisGoverned;
    out.push(
      `주택 수만 센 수가 ${houseCount}이라 1세대 3주택 이상으로 판정했습니다. 주택·조합원입주권·분양권 수의 합은 ${MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS}에 따라 배우자 보유분을 빼면 ${combinedAfterSubtraction}이지만, 주택 수만으로 3주택 이상이라 결론이 같아 빼지 않았습니다.`,
    );
  }
  return out;
}
