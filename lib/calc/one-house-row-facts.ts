/**
 * 명부 행 → 세대 단위 비과세 사실 도출 (D-6 · 계획서 §5.10)
 *
 * ## 원칙: 사실은 한 번, 규칙은 조문별로
 *
 * §155 특례의 「주택별 사실」은 **명부 행**이 정본이다. 엔진 입력은 세대 단위 그대로 두고
 * (계획서 §5.10 결정 1 — 엔진을 바꾸면 세액 불변 증명이 흐려진다) **어댑터가 행에서 도출**한다.
 *
 * ## 🔑 레거시는 지우지 않고 **폴백**으로 둔다 (OH-21·OH-30)
 *
 * 기존 record의 세대 단위 값(`culturalHeritageHouseSpecial` 등)은 **어느 행인지 알 수 없다**.
 * 자동 배정하면 틀린 주택에 사실을 붙이게 된다. ⇒ 「행에 표시가 있으면 행, 없으면 레거시」다.
 * 둘 다 있으면 **행이 이긴다**(행이 더 구체적인 선언이다).
 *
 * 그래서 **저장 당시와 같은 세액**이 나온다 — 행 표시가 없는 옛 record는 레거시 값을 그대로 쓴다.
 *
 * ## ⚠️ 이 모듈은 비과세 축 전용이다
 *
 * 같은 사실이 중과 축(영 §167의3·§167의10)에도 쓰이지만 **요건이 다르다**. 한 값으로 합치면
 * 조용히 틀린다([[feedback_one_field_serving_two_legal_axes]]). 중과 쪽 행 속성은
 * `HouseEntry`에 이미 따로 있고(`isCulturalHeritage`계열·`isUnavoidableReason`계열),
 * 이 모듈은 그것들을 **읽지 않는다**.
 */
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset";
import { judgeRuralHouseLocation } from "@/lib/geo/rural-house-location";
import { decedentHouseholdOf } from "./decedent-household";
import { isOwnedAtTransfer } from "./household-house-count";
import { unavoidableOutsideCapitalStatusPayload } from "./two-house-exclusion-status";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { ruralHometownRequirementApplies } from "@/lib/tax-engine/one-house/rural-return-to-farm-facts";

/**
 * 도출에 필요한 행 속성만 — 테스트가 전체 `HouseEntry`를 만들지 않아도 되게 좁힌다.
 *
 * 🔑 `acquisitionDate`·`addressJibun`·`regionCode`는 `HouseEntry`에서 필수이거나 optional이지만
 *    여기서는 **전부 optional**로 둔다. 도출은 「있으면 쓴다」이지 「없으면 못 센다」가 아니다
 *    (취득일 없는 행은 애초에 ④가 걸러 낸다 — `transfer-tax-api-houses.ts:75`).
 */
export type OneHouseFactRow = Partial<
  Pick<
    HouseEntry,
    | "id"
    | "oneHouseCulturalHeritage"
    | "oneHouseRuralHouse"
    | "ruralHouseKind"
    | "ruralOutsideCapitalEupMyeon"
    | "ruralUrbanZone"
    | "ruralDecedentResidenceYears"
    | "decedentSameHouseholdAtInheritance"
    | "decedentHouseholdUnknown"
    | "decedentHouseholdSeparate"
    | "parentalCareMergeInheritedHouse"
    | "ruralOwnerResidenceYears"
    | "ruralLandAreaSqm"
    | "ruralWholeHouseholdMoved"
    | "ruralHighPriceAtAcquisition"
    | "ruralReturnedToFarmExitHouse"
    | "ruralFarmlandBasis"
    | "ruralFarmlandHolder"
    | "ruralPriorReturnFarmExemption"
    | "ruralGeneralHouseBeforeReturn"
    | "ruralHometownLocated"
    | "oneHouseUnavoidableOutsideCapital"
    | "unavoidableOutsideCapitalReason"
    | "unavoidableOutsideCapitalResolvedDate"
    | "unavoidableOutsideCapitalUnresolved"
    | "acquisitionDate"
    | "addressJibun"
    | "regionCode"
  >
>;

/** ④가 만드는 §155⑦ nested payload — 엔진 `TransferTaxInput["ruralHouse"]`와 같은 모양. */
export interface RuralHousePayload {
  /** 선언한 명부 행 id — 엔진이 「이미 주택 수에서 빠진 행」을 특례 상대방으로 다시 쓰지 않게 대조한다(NH-12). 레거시 폴백에는 없다. */
  houseId?: string;
  kind: "inherited" | "farm_exit" | "return_to_farm";
  isOutsideCapitalEupMyeon: boolean;
  decedentResidenceYears?: number;
  decedentSameHouseholdAtInheritance?: boolean;
  parentalCareMergeInheritedHouse?: boolean;
  ownerResidenceYears?: number;
  acquisitionDate?: string;
  isHighPriceAtAcquisition?: boolean;
  landAreaSqm?: number;
  wholeHouseholdMoved?: boolean;
  returnedToFarmExitHouse?: boolean;
  farmlandBasis?: "ga" | "na" | "da" | "none" | "unknown";
  farmlandHolder?: "self" | "spouse";
  priorReturnFarmExemption?: "none" | "has" | "unknown";
  generalHouseAcquiredBeforeReturn?: "yes" | "no" | "unknown";
  hometownLocated?: "yes" | "no" | "unknown";
}

/** ④가 만드는 §155⑧ nested payload — 엔진 `TransferTaxInput["unavoidableOutsideCapitalHouse"]`. */
export interface UnavoidableOutsideCapitalPayload {
  /** 선언한 명부 행 id — 엔진 대조용(NH-12). 레거시 폴백에는 없다. */
  houseId?: string;
  /** 선언 행의 법정동코드 — 엔진 「수도권 밖」 판정 */
  regionCode?: string;
  reason: "study" | "work" | "illness" | "other";
  /** 해소일 — `unresolvedAtTransfer`와 택일(둘 다 없으면 ⑧·⑫ 차단, 엔진은 불성립) */
  resolvedDate?: string;
  unresolvedAtTransfer?: true;
}

/** 세대 단위 레거시 값(폼 스칼라) — 행에 표시가 없을 때만 쓴다. */
export interface OneHouseLegacyFacts {
  /** §155⑥1호 — 종전 세대 단위 토글(`form.culturalHeritageHouseSpecial`). */
  culturalHeritageHouseSpecial?: boolean;
  /** §155⑦ — 종전 세대 단위 블록 전체. 행 표시가 없을 때 그대로 쓴다. */
  ruralHouse?: RuralHousePayload;
  /** §155⑧ — 종전 세대 단위 블록. 행 표시가 없을 때 그대로 쓴다. */
  unavoidableOutsideCapitalHouse?: UnavoidableOutsideCapitalPayload;
}

export interface DerivedOneHouseRowFacts {
  /** ④⑬ 엔진 입력 `culturalHeritageHouse` — true일 때만 전송한다(false는 미전송 규약 유지). */
  culturalHeritageHouse: boolean;
  /** ④⑬ 엔진 입력 `culturalHeritageHouseId` — 국가유산주택으로 표시한 **행**이 있을 때만(레거시 폴백에는 없다 · NH-12). */
  culturalHeritageHouseId?: string;
  /** ④⑬ 엔진 입력 `ruralHouse` — 미해당이면 `undefined`(키 자체 미전송). */
  ruralHouse?: RuralHousePayload;
  /**
   * ④⑬ 엔진 입력 `unavoidableOutsideCapitalHouse` (§155⑧ = 영 §167의10①4호).
   *
   * 🔑 이 값 하나가 **두 축**을 움직인다 — 비과세(`qualifiesUnavoidableOutsideCapital`)와
   *    중과 배제(`transfer-tax-judgment-steps.ts:55`가 그 술어 결과를 중과 엔진에 주입).
   *    그래서 §155⑧은 비과세를 주장할 수 없는 세대에도 입력 경로가 필요했다(P6-b 실측).
   */
  unavoidableOutsideCapitalHouse?: UnavoidableOutsideCapitalPayload;
  /**
   * 레거시 값만으로 성립했는가 — 화면이 「어느 주택인지 지정하세요」를 띄울 신호(OH-30).
   * 행 표시가 하나라도 있으면 false다.
   */
  fromLegacyOnly: boolean;
}

/**
 * 같은 특례(⑥⑦⑧)로 표시된 행이 여럿일 때 **이미 주택 수에서 빠진 행**(조특법 §99의4 등 · §155②③ 상속주택)보다 빠지지 않은 행을 먼저 싣는다 —
 * 한 주택은 한 번만 반영하므로 빠진 행은 특례 상대방이 될 수 없고, 앞 행이 빠졌다고 뒤의 적법한 행이 엔진에 닿지 않으면 행 순서가
 * 결론을 가른다(NH-12 · N12-10). 호출부가 `exemptionCountExcludedHouseIds(form)`를 넘긴다(모듈 순환 때문에 여기서 구하지 않는다).
 *
 * 🔑 빠지지 않은 행이 **없으면 첫 행을 그대로 싣는다** — 가부는 엔진이 행 id 로 대조해 정한다(`declaredRowAlreadyExcluded`). 어느 행이
 *    빠지는지는 입장에 따라 달라질 수 있어(판정 메뉴 양론 재판정 — 상속주택 지위를 뒤집은 입장에서는 그 행이 빠지지 않는다) ④가 행을 미리
 *    버리면 그 입장의 판정이 틀린다. 생략하면 거르지 않는다(종전 동작).
 */
type SkipIds = ReadonlySet<string> | undefined;
function firstNotSkipped<T extends OneHouseFactRow>(rows: readonly T[], skipIds: SkipIds): T | undefined {
  return rows.find((h) => !(h.id !== undefined && skipIds?.has(h.id) === true)) ?? rows[0];
}

/** 행 중 §155⑥1호 국가유산주택으로 표시된 **첫 행**(주택 수에서 빠지지 않은 행 우선). */
export function findCulturalHeritageRow(
  houses: readonly OneHouseFactRow[] | undefined,
  skipIds?: SkipIds,
): OneHouseFactRow | undefined {
  return firstNotSkipped((houses ?? []).filter((h) => h.oneHouseCulturalHeritage === true), skipIds);
}

/** 행 중 §155⑥1호 국가유산주택으로 표시된 것이 있는가. */
export function hasCulturalHeritageRow(
  houses: readonly OneHouseFactRow[] | undefined,
): boolean {
  return (houses ?? []).some((h) => h.oneHouseCulturalHeritage === true);
}

/**
 * 행 중 §155⑦ 농어촌주택으로 표시된 **첫 행** — 주택 수에서 빠지지 않은 행 우선. 법문이 「각각 1개씩」이라 하나만 쓴다.
 * 앞 행이 이미 빠졌으면(예: ⑦ + 조특법 §99의4) 건너뛰고 뒤의 적법한 ⑦ 행을 싣는다(NH-12 · N12-10).
 */
export function findRuralHouseRow(
  houses: readonly OneHouseFactRow[] | undefined,
  skipIds?: SkipIds,
): OneHouseFactRow | undefined {
  return firstNotSkipped((houses ?? []).filter((h) => h.oneHouseRuralHouse === true && !!h.ruralHouseKind), skipIds);
}

/**
 * 소재 요건(수도권 밖 읍·면 — 도시지역 읍 제외)을 **행 주소에서 판정**한다.
 *
 * 🔑 **읽는 시점에 판정한다.** 종전 세대 단위 구현은 `useEffect`로 파생 boolean을 store에
 * 써 넣었는데(미러링 금지 위반 — `feedback_useeffect_store_mirror_forbidden`), 여기서는
 * 행이 **조회 결과**(`ruralUrbanZone`)와 **사용자 지정값**(`ruralOutsideCapitalEupMyeon`)만
 * 들고 있고 판정은 순수 함수가 한다.
 *
 * 우선순위: 사용자 지정(있으면) → 주소 자동 판정.
 */
export function resolveRuralLocationQualified(row: OneHouseFactRow): boolean {
  if (row.ruralOutsideCapitalEupMyeon !== undefined) return row.ruralOutsideCapitalEupMyeon;
  return (
    judgeRuralHouseLocation({
      regionCode: row.regionCode || undefined,
      jibun: row.addressJibun ?? "",
      urbanVerdict: row.ruralUrbanZone,
    }).verdict === "qualified"
  );
}

/**
 * 행 중 §155⑧ 주택으로 표시된 **첫 행**. 법문이 「각각 1개씩」이라 하나만 쓴다.
 *
 * ⛔ `isUnavoidableReason`(영 §167의10①3호)은 **보지 않는다** — 다른 호다. 합치면 3호의
 *    기준시가 3억·1년 거주 요건이 4호에 조용히 붙는다.
 */
export function findUnavoidableOutsideCapitalRow(
  houses: readonly OneHouseFactRow[] | undefined,
  skipIds?: SkipIds,
): OneHouseFactRow | undefined {
  return firstNotSkipped((houses ?? []).filter((h) => h.oneHouseUnavoidableOutsideCapital === true), skipIds);
}

const num = (s: string | undefined) => parseFloat(s ?? "") || 0;

/** ⑩3호 대지면적 — 빈 칸·숫자 아님이면 `undefined`(0㎡로 읽지 않는다). */
function landAreaSqmOf(row: Pick<HouseEntry, "ruralLandAreaSqm">): number | undefined {
  const v = parseFloat(row.ruralLandAreaSqm ?? "");
  return Number.isFinite(v) ? v : undefined;
}

/**
 * ⑤⑧④ 공용 — 종전 §155⑩1호 「연고지에 소재할 것」을 묻는가: 3호 귀농 + 이 행의 취득일이 2016-02-17 전(엔진 `ruralHometownRequirementApplies`와 같은 leaf).
 * 그 뒤 취득분은 칸을 보이지 않고, 남은 답도 싣지 않는다(엔진도 값과 무관하게 보지 않는다).
 */
export function ruralHometownAsked(
  row: Pick<HouseEntry, "oneHouseRuralHouse" | "ruralHouseKind"> & Partial<Pick<HouseEntry, "acquisitionDate">>,
): boolean {
  return (
    row.oneHouseRuralHouse === true &&
    row.ruralHouseKind === "return_to_farm" &&
    ruralHometownRequirementApplies(toOptionalDate(row.acquisitionDate))
  );
}

/**
 * ⑧ §155⑦3호 귀농주택 — ⑩3호 대지면적 · ⑩4호 영농·영어 목적 · ⑪ 귀농 후 최초 1개 · 귀농 전 취득 일반주택에 **답이 없다**.
 * 「모름」은 유효한 답이다(불성립으로 판정하고 확인 필요를 알린다) — 막는 것은 답을 아예 안 한 경우다.
 * 판정 메뉴·계산기 ⑧이 같은 leaf를 쓴다(⑤ `HouseEntryRuralHouseBlock` 라디오·입력이 유일한 입력 경로 — 3중 패턴).
 */
export function ruralReturnToFarmFactsIssue(
  row: Pick<
    HouseEntry,
    | "oneHouseRuralHouse"
    | "ruralHouseKind"
    | "ruralLandAreaSqm"
    | "ruralFarmlandBasis"
    | "ruralFarmlandHolder"
    | "ruralPriorReturnFarmExemption"
    | "ruralGeneralHouseBeforeReturn"
    | "ruralHometownLocated"
  > &
    Partial<Pick<HouseEntry, "acquisitionDate">>,
): { field: string; message: string } | null {
  if (row.oneHouseRuralHouse !== true || row.ruralHouseKind !== "return_to_farm") return null;
  if (ruralHometownAsked(row) && !row.ruralHometownLocated) {
    return {
      field: "ruralHometownLocated",
      message: "2016.2.17. 전에 취득한 귀농주택은 연고지에 있는지 선택하세요(종전 §155⑩1호) — 모르면 「모름」을 고르세요.",
    };
  }
  if (landAreaSqmOf(row) === undefined) {
    return { field: "ruralLandAreaSqm", message: "귀농주택 대지면적(㎡)을 입력하세요 — 비우면 660㎡ 이내 요건(§155⑩3호)을 확인할 수 없습니다." };
  }
  if (!row.ruralFarmlandBasis) {
    return { field: "ruralFarmlandBasis", message: "귀농주택이 영농·영어의 목적으로 취득한 것인지(§155⑩4호 가·나·다목) 선택하세요 — 모르면 「모름」을 고르세요." };
  }
  if (["ga", "na", "da"].includes(row.ruralFarmlandBasis) && !row.ruralFarmlandHolder) {
    return { field: "ruralFarmlandHolder", message: "농지를 소유한 사람(또는 어업인)이 본인인지 배우자인지 선택하세요(§155⑩4호)." };
  }
  if (!row.ruralPriorReturnFarmExemption) {
    return { field: "ruralPriorReturnFarmExemption", message: "이 귀농주택 특례로 이미 일반주택을 비과세 양도한 적이 있는지 선택하세요(§155⑪ 귀농 후 최초로 양도하는 1개)." };
  }
  if (!row.ruralGeneralHouseBeforeReturn) {
    return { field: "ruralGeneralHouseBeforeReturn", message: "양도하는 일반주택을 귀농 전에 취득했는지 선택하세요." };
  }
  return null;
}

/**
 * ⑧ D7 — §155⑦1호 상속 농어촌주택으로 표시한 행인데 상속개시 당시 동일세대 여부를 답하지 않았다.
 * 판정 메뉴·계산기 ⑧이 같은 leaf를 쓴다(⑤ `HouseEntryRuralHouseBlock` 라디오가 유일한 입력 경로 — 3중 패턴).
 */
export function ruralInheritedSameHouseholdIssue(
  row: Pick<HouseEntry, "oneHouseRuralHouse" | "ruralHouseKind" | "decedentSameHouseholdAtInheritance" | "decedentHouseholdUnknown" | "decedentHouseholdSeparate">,
): string | null {
  if (row.oneHouseRuralHouse !== true || row.ruralHouseKind !== "inherited") return null;
  // 「모름」도 답이 아니다 — 1호는 동일세대 여부가 요건 사실이라 별도세대·동일세대 중 하나로 확정해야 한다(#42-2 한 칸의 3상태).
  if (decedentHouseholdOf(row) !== "unknown") return null;
  return "상속받은 농어촌주택(§155⑦1호)은 상속개시 당시 피상속인과 동일세대였는지 선택하세요(§155② 단서 — 동일세대 상속은 원칙적으로 특례 대상이 아닙니다).";
}

/**
 * ⑧ — §155⑦2호 이농·3호 귀농 농어촌주택으로 표시한 행인데 「이농했다가 다시 이 주택으로 돌아왔는가」를 답하지 않았다.
 * 판정 메뉴·계산기 ⑧이 같은 leaf를 쓴다(⑤ `HouseEntryRuralHouseBlock` 라디오가 유일한 입력 경로 — 3중 패턴).
 */
export function ruralReturnedToFarmExitIssue(
  row: Pick<HouseEntry, "oneHouseRuralHouse" | "ruralHouseKind" | "ruralReturnedToFarmExitHouse">,
): string | null {
  if (row.oneHouseRuralHouse !== true) return null;
  if (row.ruralHouseKind !== "farm_exit" && row.ruralHouseKind !== "return_to_farm") return null;
  if (row.ruralReturnedToFarmExitHouse !== undefined) return null;
  return "이농·귀농 농어촌주택은 이 주택에 5년 이상 살다가 이농한 뒤 다시 이 주택으로 돌아왔는지 선택하세요(그렇다면 이농주택·귀농주택 특례를 적용하지 않습니다).";
}

/**
 * 행 하나 → ④ `ruralHouse` payload.
 *
 * ⚠️ **유형별로 무의미한 필드는 싣지 않는다** — 종전 ④ 규약을 그대로 지킨다
 * (상속 유형에 귀농 대지면적을 실어 보내면 조용한 오판정이 된다).
 */
function toRuralPayload(row: OneHouseFactRow): RuralHousePayload | undefined {
  const kind = row.ruralHouseKind;
  if (!kind) return undefined;
  return {
    ...(row.id ? { houseId: row.id } : {}),
    kind,
    isOutsideCapitalEupMyeon: resolveRuralLocationQualified(row),
    ...(kind === "inherited"
      ? {
          decedentResidenceYears: num(row.ruralDecedentResidenceYears),
          // D7 — §155② 단서가 ⑦1호에도 걸린다. 행의 상속 사실을 그대로 싣는다(§155② 경로와 같은 칸 — 단일 진실).
          decedentSameHouseholdAtInheritance: row.decedentSameHouseholdAtInheritance === true,
          parentalCareMergeInheritedHouse: row.parentalCareMergeInheritedHouse === true,
        }
      : {}),
    ...(kind === "farm_exit"
      ? {
          ownerResidenceYears: num(row.ruralOwnerResidenceYears),
          returnedToFarmExitHouse: row.ruralReturnedToFarmExitHouse === true,
        }
      : {}),
    ...(kind === "return_to_farm"
      ? {
          // §155⑦ 단서의 「**그 주택**을 취득한 날」 = 이 행의 취득일. 별도 칸이 없는 이유다.
          ...(row.acquisitionDate ? { acquisitionDate: row.acquisitionDate } : {}),
          isHighPriceAtAcquisition: row.ruralHighPriceAtAcquisition === true,
          // 🔴 빈 칸은 키를 싣지 않는다 — `num("")`=0이 ⑩3호(660㎡ 이내)를 조용히 통과시켰다(결정 #44). ⑧이 빈 칸을 막는다.
          ...(landAreaSqmOf(row) !== undefined ? { landAreaSqm: landAreaSqmOf(row) } : {}),
          wholeHouseholdMoved: row.ruralWholeHouseholdMoved === true,
          returnedToFarmExitHouse: row.ruralReturnedToFarmExitHouse === true,
          // ⑩4호·⑪·귀농 전 취득 — 답이 없으면 키를 싣지 않는다(엔진이 「모름」과 같이 불성립으로 본다).
          ...(row.ruralFarmlandBasis ? { farmlandBasis: row.ruralFarmlandBasis } : {}),
          ...(row.ruralFarmlandHolder ? { farmlandHolder: row.ruralFarmlandHolder } : {}),
          ...(row.ruralPriorReturnFarmExemption ? { priorReturnFarmExemption: row.ruralPriorReturnFarmExemption } : {}),
          ...(row.ruralGeneralHouseBeforeReturn ? { generalHouseAcquiredBeforeReturn: row.ruralGeneralHouseBeforeReturn } : {}),
          // 종전 ⑩1호 연고지 — 2016-02-17 전 취득분만 싣는다(그 뒤 취득분에 남은 답은 보내지 않는다 · D-85).
          ...(row.ruralHometownLocated && ruralHometownRequirementApplies(toOptionalDate(row.acquisitionDate))
            ? { hometownLocated: row.ruralHometownLocated }
            : {}),
        }
      : {}),
  };
}

/**
 * 명부 행에서 세대 단위 §155 사실을 도출한다 — **행 우선, 레거시 폴백**.
 *
 * @param allHouses  ④ 다른 보유 주택 목록 — 🔑 호출부는 **`housesOwnedAtTransfer(houses, 양도일, 양도 자산 종류)`로 거른 행**을 넘긴다(같은 날 먼저 양도한 행 제외는
 *   양도 자산 종류에 달려 있어 이 함수가 알 수 없다 — §154⑨ 게이트, 결정 #40). 여기서는 양도일 현재 보유 여부만 한 번 더 본다(멱등).
 * @param legacy  세대 단위 레거시 값(폼 스칼라). 행 표시가 없을 때만 쓰인다.
 * @param transferDate  양도일 — **양도일 현재 보유 행의 사실만** 쓴다(`housesOwnedAtTransfer` — 명부·주택 수와 같은 leaf).
 *   §155⑥⑦⑧은 「…각각 1개씩 소유하고 있는 1세대」라, 양도일 당일·이후 취득 행의 사실은 판정에 실리지 않는다(재검증 S10-1).
 *   비우면 거르지 않는다(종전 그대로 — 호출부는 폼의 양도일을 넘긴다).
 */
export function deriveOneHouseFactsFromHouses(
  allHouses: readonly OneHouseFactRow[] | undefined,
  legacy: OneHouseLegacyFacts = {},
  transferDate?: string,
  /** 이미 주택 수에서 빠진 명부 행 id(`exemptionCountExcludedHouseIds`) — 같은 특례 행이 여럿이면 빠지지 않은 행을 먼저 싣는다(NH-12). 생략하면 거르지 않는다. */
  skipIds?: SkipIds,
): DerivedOneHouseRowFacts {
  const houses = (allHouses ?? []).filter((h) => isOwnedAtTransfer(h.acquisitionDate, transferDate));
  const heritageRow = findCulturalHeritageRow(houses, skipIds);
  const rowHeritage = heritageRow !== undefined;
  const legacyHeritage = legacy.culturalHeritageHouseSpecial === true;

  const ruralRow = findRuralHouseRow(houses, skipIds);
  const rowRural = ruralRow ? toRuralPayload(ruralRow) : undefined;

  const uocRow = findUnavoidableOutsideCapitalRow(houses, skipIds);
  const rowUoc: UnavoidableOutsideCapitalPayload | undefined = uocRow
    ? {
        ...(uocRow.id ? { houseId: uocRow.id } : {}),
        ...(uocRow.regionCode ? { regionCode: uocRow.regionCode } : {}),
        reason: uocRow.unavoidableOutsideCapitalReason ?? "work",
        // 해소일 ↔ 「양도일 현재 미해소」 택일(#31) — 빈 값은 「모름」이라 어느 쪽도 싣지 않고 ⑧·⑫가 막는다.
        ...unavoidableOutsideCapitalStatusPayload({
          resolvedDate: uocRow.unavoidableOutsideCapitalResolvedDate,
          unresolved: uocRow.unavoidableOutsideCapitalUnresolved,
        }),
      }
    : undefined;

  const anyRow = rowHeritage || rowRural !== undefined || rowUoc !== undefined;
  const anyLegacy =
    legacyHeritage ||
    legacy.ruralHouse !== undefined ||
    legacy.unavoidableOutsideCapitalHouse !== undefined;

  return {
    culturalHeritageHouse: rowHeritage || legacyHeritage,
    // 행이 선언한 국가유산주택일 때만 id를 싣는다 — 레거시 폴백은 어느 행인지 몰라 대조하지 않는다(Q-3 현행 유지).
    ...(heritageRow?.id ? { culturalHeritageHouseId: heritageRow.id } : {}),
    ruralHouse: rowRural ?? legacy.ruralHouse,
    unavoidableOutsideCapitalHouse: rowUoc ?? legacy.unavoidableOutsideCapitalHouse,
    fromLegacyOnly: !anyRow && anyLegacy,
  };
}
