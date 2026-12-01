/**
 * §164④·⑥·⑤~⑦ opt-in 필수 필드 — **payload 빌더와 validate의 단일 소스**.
 *
 * 「소득세법 시행령」 §163⑨1호·2호의 ②(§164④~⑦ 취득당시 기준시가)는 **all-or-nothing opt-in**이다:
 * 필수 필드가 모두 채워지면 ①과 비교하고, 전부 비면 ① 단독으로 계산한다.
 *
 * ⚠️ **일부만 채우면 종전에는 조용히 무시됐다** — 빌더가 `{}`를 반환하는데(spread-safe) 그것을
 *    막는 검사가 상가 상속 한 곳에만 있었다. 사용자에게는 "입력했는데 반영되지 않는" 상태다.
 *    이 모듈이 「채움 상태」를 한 곳에서 정의해 **빌더는 완성 여부로, validate는 부분 입력 여부로**
 *    같은 판정을 공유한다 ⇒ 필드가 늘어도 한 곳만 고치면 양쪽이 따라온다.
 *
 * ⚠️ **client-safe여야 한다** — UI 안내가 `total`을 읽으므로 `use client` 컴포넌트에서 import된다.
 *    엔진(`lib/tax-engine/`)을 끌어오지 않는다.
 *
 * 계획서: docs/02-design/features/sec164-partial-input-silent-noop.plan.md §5.1
 */

import { parseAmount } from "@/lib/calc/number-parse";
import { isSec163_9Cause, deriveSec163_9BaseDate, isSec163_9HouseAsset, isSec163_9LandAsset, sec164LandAreaField } from "./transfer-163-9-base-date";
import { houseDisclosureBoundaryOf } from "./house-first-disclosure";
import { commercialFirstDisclosureBoundaryOf } from "./commercial-first-disclosure";
import { apartSec164FormOpen, isApartSec163_9Asset } from "./apart-nts-price";
import { isBeforeBuildingStdPriceNotice } from "./commercial-164-6-proviso";
import { DEEMED_ACQUISITION_DATE } from "./transfer-163-9-base-date";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

/** 개별공시지가 최초고시 — 이 날 前 상속·증여 토지가 §163⑨1호(§164④) 대상. */
const LAND_FIRST_DISCLOSURE = "1990-08-30";

/** 한 경로의 opt-in 충족 상태. `total`은 조합에 따라 가변이다(주택 택일 그룹). */
export interface Sec164FieldStatus {
  /** 조문 표기 — 안내·에러 메시지에 그대로 쓴다 */
  clause: string;
  filled: number;
  total: number;
  /** 비어 있는 항목의 사용자 표기 이름 */
  missing: string[];
  /** `missing`과 같은 순서의 입력칸 식별자(`data-field`) — 검증 오류 → 입력칸 이동 */
  missingFields: Array<keyof AssetForm>;
  /** §164 **전용** 필드가 하나라도 채워졌는가 — 「이 경로를 쓰겠다」는 의사 표시 */
  triggered: boolean;
}

interface FieldSpec {
  /** 값이 있으면 true */
  has: (a: AssetForm) => boolean;
  label: string;
  /** 이 항목을 입력하는 칸의 식별자(`data-field`) — 검증 오류 → 입력칸 이동 */
  field: keyof AssetForm;
  /**
   * §164 전용이 **아닌** 공유 필드 — 채워져 있어도 **opt-in 신호로 보지 않는다**.
   *
   * ⚠️ 이게 없으면 `취득 당시 면적` 하나만 입력해도 「부분 입력」으로 오판해 차단한다
   * (2026-08-06 probe 실측 — 1990년 이전 상속·증여 토지 전반이 막혔다).
   * 판별 기준은 **입력 위젯이 §164 섹션 밖에도 있는가**다:
   *   · `acquisitionArea` → `CompanionAcquisitionCauseSection`·`CompanionAcqPurchaseBlock` 등 다수
   *   · `cbExclusiveArea`·`cbSharedArea`·`cbLandArea` → `AssetAreaCommercial`(일반 면적 섹션)
   *   · `inhHouseVal*` → `HouseValuationSection`(§164⑤~⑦ 전용)·`BuildingSec164Card`(D2-4 §164⑦ 건물 몫 전용) **뿐** ⇒ 공유 아님
   */
  shared?: boolean;
}

const amountField = (key: keyof AssetForm, label: string, shared?: boolean): FieldSpec => ({
  has: (a) => parseAmount(String(a[key] ?? "")) > 0,
  label,
  field: key,
  shared,
});

const decimalField = (key: keyof AssetForm, label: string, shared?: boolean): FieldSpec => ({
  has: (a) => (parseFloat(String(a[key] ?? "").replace(/,/g, "")) || 0) > 0,
  label,
  field: key,
  shared,
});

function tally(a: AssetForm, specs: FieldSpec[]) {
  const missingSpecs = specs.filter((s) => !s.has(a));
  const missing = missingSpecs.map((s) => s.label);
  return {
    filled: specs.length - missing.length,
    total: specs.length,
    missing,
    missingFields: missingSpecs.map((s) => s.field),
    triggered: specs.some((s) => !s.shared && s.has(a)),
  };
}

/*
 * ⛔ 종전의 택일 판정 헬퍼(`oneOf`)는 **소비처가 사라져 제거했다** (2026-09-05 · Q11).
 *    유일한 사용처가 주택 축의 「등급 3종+1990가 ↔ 취득당시 단가」였는데, 1990.8.30. 前
 *    개별공시지가는 고시된 적이 없어 그 택일 자체가 성립하지 않았다(아래 §164⑤~⑦ 주석).
 */

function merge(clause: string, ...parts: ReturnType<typeof tally>[]): Sec164FieldStatus {
  return {
    clause,
    filled: parts.reduce((n, p) => n + p.filled, 0),
    total: parts.reduce((n, p) => n + p.total, 0),
    missing: parts.flatMap((p) => p.missing),
    missingFields: parts.flatMap((p) => p.missingFields),
    triggered: parts.some((p) => p.triggered),
  };
}

/**
 * 주택 §164⑤~⑦ (§163⑨2호) — `buildInheritedHouseValuationPayload`와 같은 조건.
 *
 * 필수 4 + (1990.8.30. **前**이면 「등급 3종 + 1990 ㎡당가」 **필수**(§164④ 등급환산이 유일한
 * 길이다 — 그 전에는 개별공시지가가 고시된 적이 없다), **後**면 취득당시 단가 필수).
 */
export function sec164HouseStatus(asset: AssetForm): Sec164FieldStatus | null {
  if (!isSec163_9HouseAsset(asset) || !isSec163_9Cause(asset.acquisitionCause)) return null;
  // 겸용주택은 이 8칸(`HouseValuationSection`)을 그리지 않는다 — 주택분 §164⑦은 개별주택가격 미공시(PHD) 패널이 받는다.
  //   빼지 않으면 그 패널과 함께 쓰는 토지등급 칸 4개를 「8칸 중 4칸」으로 읽어 숨은 칸으로 막았다(1985.1.1.~1990.8.29. 상속 겸용 막다른 길).
  if (asset.isMixedUseHouse === true) return null;
  const baseDate = deriveSec163_9BaseDate(asset);
  if (isApartSec163_9Asset(asset)) {
    // 공동주택 — 「상속·증여 당시 국세청 고시 가액 없었음」일 때만 단서 2호 구간이다(`apart-nts-price.ts` — 엔진·⑫와 같은 판정).
    if (!apartSec164FormOpen(asset)) return null;
  } else if (!baseDate || baseDate >= houseDisclosureBoundaryOf(asset)) {
    // 구간 끝 = 2005-04-30, 단독·다가구로 명시한 주택은 그 주택의 최초공시일(`houseDisclosureBoundaryOf` — 엔진·D2-4·D1-H와 같다).
    return null;
  }

  const base = tally(asset, [
    decimalField("inhHouseValLandArea", "토지 면적"),
    amountField("inhHouseValLandPricePerSqmAtTransfer", "양도시 개별공시지가"),
    amountField("inhHouseValLandPricePerSqmAtFirst", "최초공시 개별공시지가"),
    amountField("inhHouseValHousePriceAtFirst", "최초공시 주택가격"),
  ]);

  const atBaseDate = amountField("inhHouseValLandPricePerSqmAtInheritance", "취득당시 개별공시지가");
  const gradeGroup: FieldSpec[] = [
    { has: (a) => gradeFilled(a.pre1990Grade_current), label: "1990.8.30. 현재 토지등급", field: "pre1990Grade_current" },
    { has: (a) => gradeFilled(a.pre1990Grade_prev), label: "1990.8.30. 직전 토지등급", field: "pre1990Grade_prev" },
    { has: (a) => gradeFilled(a.pre1990Grade_atAcq), label: "취득시 토지등급", field: "pre1990Grade_atAcq" },
    amountField("pre1990PricePerSqm_1990", "1990.1.1. 기준 개별공시지가(1990.8.30. 고시)"),
  ];

  /**
   * 1990.8.30. **前**은 등급환산이 유일한 길이다 (2026-09-05 · 코드리뷰 Q11에서 정정).
   *
   * 🔴 종전에는 「등급 3종 + 1990 ㎡당가」와 「취득당시 단가」의 **택일**이었다. 그런데
   *   1990.8.30. 이전에는 개별공시지가가 **고시된 적이 없다** — 그 시점 단가를 직접 적는
   *   것은 존재하지 않는 고시가를 적는 것이다. 영 §164④가 그 자리를 등급환산으로 채운다.
   *
   * 🔑 **토지 축은 이미 이 모양이다**(`sec164LandStatus` — 등급 4필드 필수, 택일 없음).
   *   주택 축만 예외였고, 그 예외가 UI에서 사라진 칸의 stale 값을 「충족」으로 읽어
   *   엔진에서 등급환산을 덮어쓰게 했다(`inheritance-house-valuation.ts:173` — 직접
   *   입력값이 있으면 경고만 남기고 우선한다).
   *
   * ⚠️ 그래서 ④도 이 구간에서 단가를 **보내지 않는다**(`transfer-tax-api-inheritance.ts`).
   *   ⑧만 고치면 「검증은 통과인데 엔진은 옛 값을 쓰는」 어긋남이 남는다.
   */
  const second =
    baseDate < LAND_FIRST_DISCLOSURE ? tally(asset, gradeGroup) : tally(asset, [atBaseDate]);

  return merge("§164⑤~⑦", base, second);
}

/** 상가 §164⑥ (§163⑨2호) — `buildCommercialInheritanceValuationPayload`와 같은 8필드. */
export function sec164CommercialStatus(asset: AssetForm): Sec164FieldStatus | null {
  if (asset.assetKind !== "commercial_building" || !isSec163_9Cause(asset.acquisitionCause)) {
    return null;
  }
  const baseDate = deriveSec163_9BaseDate(asset);
  // 구간의 끝 = 이 자산의 최초고시일(입력 · 하한 2005-01-01 이상) 또는 2005-01-01 — 이 날 前 상속·증여 상가가 §163⑨2호(§164⑥) 대상.
  //   엔진 `shouldInjectCommercialMax`와 같은 leaf(`commercialFirstDisclosureBoundary`). ④ 전송·⑤ 섹션 노출·⑧·BG 모드가 이 한 곳을 같이 읽는다.
  if (!baseDate || baseDate >= commercialFirstDisclosureBoundaryOf(asset)) return null;

  return merge(
    "§164⑥",
    tally(asset, [
      // 면적 3종은 일반 면적 섹션(`AssetAreaCommercial`)에서도 입력한다 ⇒ opt-in 신호 아님
      decimalField("cbExclusiveArea", "전용면적", true),
      decimalField("cbSharedArea", "공유면적", true),
      decimalField("cbLandArea", "대지면적", true),
      amountField("cbUnitPriceAtFirstOrAcq", "최초고시 ㎡당 호별고시가"),
      amountField("cbLandPricePerSqmAtAcq", "취득시 개별공시지가"),
      amountField("cbLandPricePerSqmAtFirst", "최초고시 개별공시지가"),
      amountField("cbBuildingStdPriceAtAcq", "취득시 건물 기준시가"),
      amountField("cbBuildingStdPriceAtFirst", "최초고시 건물 기준시가"),
    ]),
  );
}

/** 토지 §164④ (§163⑨1호) — `buildPre1990LandPayload`와 같은 5필드. 토지를 출자한 원조합원 포함(`isSec163_9LandAsset`). */
export function sec164LandStatus(asset: AssetForm): Sec164FieldStatus | null {
  if (!isSec163_9LandAsset(asset) || !isSec163_9Cause(asset.acquisitionCause)) return null;
  const baseDate = deriveSec163_9BaseDate(asset);
  if (!baseDate || baseDate >= LAND_FIRST_DISCLOSURE) return null;

  return merge(
    "§164④",
    tally(asset, [
      // 면적은 **일반 필드**다(토지 = 취득원인 블록 등 · 원조합원 = ① 기본정보 「토지 면적」) ⇒ opt-in 신호 아님
      sec164LandAreaField(asset) === "redevLandArea"
        ? decimalField("redevLandArea", "토지 면적", true)
        : decimalField("acquisitionArea", "취득 당시 면적", true),
      { has: (a) => gradeFilled(a.pre1990Grade_current), label: "1990.8.30. 현재 토지등급", field: "pre1990Grade_current" },
      { has: (a) => gradeFilled(a.pre1990Grade_prev), label: "1990.8.30. 직전 토지등급", field: "pre1990Grade_prev" },
      { has: (a) => gradeFilled(a.pre1990Grade_atAcq), label: "취득시 토지등급", field: "pre1990Grade_atAcq" },
      amountField("pre1990PricePerSqm_1990", "1990.1.1. 기준 개별공시지가(1990.8.30. 고시)"),
    ]),
  );
}

/**
 * 건물(토지 제외) §164⑤ (§163⑨2호) — 칸 하나(`inhBuildingSec164Value`). 노출(⑤)·④ 전송·⑧이 이 술어를 쓴다.
 *
 * 구간 = 의제취득일(1985.1.1.) 이후 · 기준일 연도 ≤ 2000 — 일반건물 건물 파트와 같은 `isBeforeBuildingStdPriceNotice`
 * (사용자 결정 Q-30 a). 의제취득일 전은 범위 밖이다(3자 max 경로 · 계획서 V-3).
 * 칸이 하나라 부분 입력은 없다 — 비우면 평가액만 쓴다(Q-32 a).
 * 계획서: docs/00-pm/building-163-9-proviso-164-5.plan.md
 */
export function sec164BuildingStatus(asset: AssetForm): Sec164FieldStatus | null {
  if (asset.assetKind !== "building" || !isSec163_9Cause(asset.acquisitionCause)) return null;
  const baseDate = deriveSec163_9BaseDate(asset);
  if (!baseDate || baseDate < DEEMED_ACQUISITION_DATE || !isBeforeBuildingStdPriceNotice(baseDate)) return null;
  return merge("§164⑤", tally(asset, [amountField("inhBuildingSec164Value", "§164⑤ 취득당시 건물 기준시가")]));
}

/**
 * 주택·건물 분리 계산의 **혼합 원인 토지 파트** §164④ (§163⑨ 단서 1호, D1-4) — `deriveHousingLandSec164Total`(브리지)과 같은 5필드.
 *
 * 토지·주택 자산 단위의 `sec164LandStatus`와 달리 **opt-in이 아니라 필수**다: 단서 구간(1990.8.30. 전 상속·증여 토지)에서
 * ②(영 §164④ 가액) 없이는 ①(평가액)만으로 계산하지 않는다(계획서 §11 D14-2). 호출부는 `isFullyFilled`로 완결을 본다.
 * 순서가 ⑧ 칸 이동 순서다: 면적 → 현재등급 → 직전등급 → 취득시등급 → 1990 공시지가.
 * 게이트(단서 구간 여부)는 호출부 몫이다 — 여기서는 칸의 채움 상태만 본다.
 */
export function sec164LandPartStatus(asset: AssetForm): Sec164FieldStatus {
  return merge(
    "§164④",
    tally(asset, [
      decimalField("acquisitionArea", "토지 면적", true),
      { has: (a) => gradeFilled(a.pre1990Grade_current), label: "1990.8.30. 현재 토지등급", field: "pre1990Grade_current" },
      { has: (a) => gradeFilled(a.pre1990Grade_prev), label: "1990.8.30. 직전 토지등급", field: "pre1990Grade_prev" },
      { has: (a) => gradeFilled(a.pre1990Grade_atAcq), label: "취득시 토지등급", field: "pre1990Grade_atAcq" },
      amountField("pre1990PricePerSqm_1990", "1990.1.1. 기준 개별공시지가(1990.8.30. 고시)"),
    ]),
  );
}

/**
 * 주택 분리 계산의 **혼합 원인 건물 파트** §164⑦ 건물 몫 (§163⑨ 단서 2호, D2-4) — `deriveBuildingSec164Total`(브리지)과 같은 5필드.
 *
 * `sec164LandPartStatus`와 같이 **필수**다(비교를 건너뛴 ① 단독 계산은 하지 않는다). 자산 단위 `sec164HouseStatus`와 달리
 * 건물 기준시가 2칸도 필수다 — 둘 다 ②의 분자·분모라 비면 ②가 생기지 않는다. 순서가 ⑧ 칸 이동 순서(= 카드 위→아래)다:
 * 면적 → 최초공시 개별주택가격 → 최초공시 개별공시지가 → 최초공시 건물 기준시가 → 취득 당시 건물 기준시가.
 * `inhHouseVal*`는 자산 단위 §164⑤~⑦ 위젯과 같은 키다(같은 물리량 — D2 모드에서는 그 위젯이 마운트되지 않는다).
 * 게이트(단서 구간·단독·다가구 여부)는 호출부 몫이다.
 */
export function sec164BuildingPartStatus(asset: AssetForm): Sec164FieldStatus {
  return merge(
    "§164⑦",
    tally(asset, [
      decimalField("acquisitionArea", "토지 면적", true),
      amountField("inhHouseValHousePriceAtFirst", "최초 공시된 개별주택가격"),
      amountField("inhHouseValLandPricePerSqmAtFirst", "최초공시 개별공시지가"),
      amountField("inhHouseValBuildingStdPriceAtFirst", "최초공시 시점 건물 기준시가"),
      amountField("inhHouseValBuildingStdPriceAtInheritance", "취득 당시 건물 기준시가"),
    ]),
  );
}

/**
 * 주택 분리 계산의 **혼합 원인 토지 파트(주택 부수토지)** §164⑦ 토지 몫 (§163⑨ 단서 2호, D1-H) — `deriveHouseLandSec164Total`(브리지)과 같은 5필드.
 *
 * D2-4 건물 몫과 같이 **필수**다. 건물 몫과 다른 칸은 하나다 — 취득 당시 **건물** 기준시가(약분돼 필요 없다) 대신 수증일 **토지** ㎡당 공시지가.
 * 순서가 ⑧ 칸 이동 순서(= 카드 위→아래)다: 면적 → 최초공시 개별주택가격 → 최초공시 개별공시지가 → 최초공시 건물 기준시가 → 취득 당시 개별공시지가.
 * 게이트(구간·받을 당시 주택 있음·단독·다가구 여부)는 호출부 몫이다.
 */
export function sec164HouseLandPartStatus(asset: AssetForm): Sec164FieldStatus {
  return merge(
    "§164⑦",
    tally(asset, [
      decimalField("acquisitionArea", "토지 면적", true),
      amountField("inhHouseValHousePriceAtFirst", "최초 공시된 개별주택가격"),
      amountField("inhHouseValLandPricePerSqmAtFirst", "최초공시 개별공시지가"),
      amountField("inhHouseValBuildingStdPriceAtFirst", "최초공시 시점 건물 기준시가"),
      amountField("inhHouseValLandPricePerSqmAtInheritance", "취득 당시 개별공시지가"),
    ]),
  );
}

/** 등급은 번호(정수)·등급가액 두 모드 공통으로 "양수면 채움" — `buildGrade`와 같은 판정. */
function gradeFilled(raw: string | undefined): boolean {
  const n = Number(String(raw ?? "").replace(/,/g, ""));
  return Number.isFinite(n) && n > 0;
}

/**
 * 부분 입력 여부 — 「**§164 전용 칸을** 하나라도 손댔는데 끝까지 가지 않았다」.
 *
 * ⚠️ `triggered`가 조건에 **반드시 있어야 한다**. 공유 필드(면적 등)만 채워진 상태는
 * §164를 쓰겠다는 의사가 아니므로 차단 대상이 아니다 — 없으면 1990년 이전 상속·증여 토지가
 * 면적 입력만으로 막힌다(계획서 §3.2.1).
 */
export function isPartiallyFilled(s: Sec164FieldStatus | null): s is Sec164FieldStatus {
  return !!s && s.triggered && s.filled > 0 && s.filled < s.total;
}

/** opt-in 충족 — 빌더가 payload를 만들 조건. */
export function isFullyFilled(s: Sec164FieldStatus | null): s is Sec164FieldStatus {
  return !!s && s.filled === s.total;
}
