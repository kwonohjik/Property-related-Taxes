/**
 * 다주택 중과세 — 지역기준/가액기준 자동 분류 (소령 §167의3 Stage 2, Layer 2 내부 모듈)
 *
 * multi-house-surcharge-count.ts 800줄 정책 분리(2026-12, P-11-d 후속 · 기능 변경 0).
 * 기존 import 경로(`multi-house-surcharge-count`)는 재수출로 유지한다.
 * 의존: 단방향(-count → 본 파일). 본 파일은 다른 중과 모듈을 import하지 않는다.
 */
import { INTEGRATED_GWANGJU_DISTRICT_CODES } from "@/lib/geo/sigungu-code-alias";

// ============================================================
// 지역기준/가액기준 자동 분류 (소령 §167-3 Stage 2)
// ============================================================

/**
 * 법정동코드 10자리가 **읍·면**(또는 그 아래 리)인가. 10자리 미만은 판정할 수 없다(null).
 *
 * 읍·면·동 3자리(6~8번째)가 250 이상이면 읍·면이다 — 행안부 「법정동코드 전체자료」(공공데이터포털 15063424,
 * 2026-10-22 내려받음) 읍·면·동 5,067건 전수 대조에서 예외 0건(동 3,656 < 250 · 읍 237·면 1,174 ≥ 250).
 * 면에서 승격한 읍은 면 코드(3xx)를 그대로 쓴다. 리가 있는 코드도 전부 읍·면 아래다.
 */
export function isEupMyeonByRegionCode(regionCode: string | undefined): boolean | null {
  if (!regionCode || regionCode.length < 10) return null;
  return Number(regionCode.slice(5, 8)) >= 250;
}

/**
 * 영 §167의3①1호 지역기준(REGION)·가액기준(VALUE)의 **이유** — 다주택 중과 판정 메뉴 표 ①·설명문(계획서 §4.4).
 * `classifyRegionCriteriaByCode`는 이 함수의 `criteria`다(분기 하나 — 이유와 결론이 갈라지지 않게).
 */
export type RegionCriteriaReason =
  | "no_code" // 코드 없음 — 가액기준으로 본다(호출부가 수동 지역 구분·「주소 미입력」을 따로 다룬다)
  | "eup_myeon" // 「지방자치법」 §3③④·세종시법 §6③의 읍·면
  | "seoul"
  | "capital_city" // 경기 시(동)
  | "capital_county" // 경기 군(연천·가평·양평)
  | "metro_district" // 광역시·통합특별시 자치구(인천 포함)
  | "metro_county" // 광역시에 소속된 군
  | "sejong" // 세종 동
  | "integrated_si_gun" // 전남광주통합특별시의 시·군
  | "province"; // 그 밖의 도

export interface RegionCriteriaDetail {
  criteria: "REGION" | "VALUE";
  reason: RegionCriteriaReason;
}

/**
 * 시군구코드(5자리) 또는 법정동코드(10자리)로 지역기준/가액기준을 자동 분류한다 — 소득세법 시행령 §167의3①1호.
 *
 * 법문: 「수도권 및 광역시ㆍ특별자치시(광역시에 소속된 군, 「지방자치법」 제3조제3항ㆍ제4항에 따른 읍ㆍ면 및
 * 「세종특별자치시 설치 등에 관한 특별법」 제6조제3항에 따른 읍ㆍ면에 해당하는 지역을 제외한다) 외의 지역에
 * 소재하는 주택으로서 … 기준시가의 합계액이 … 양도 당시 3억원을 초과하지 않는 주택」
 *
 * - REGION: 수도권(서울·인천·경기)·광역시·특별자치시(세종) — 광역시 소속 군과 읍·면을 뺀 지역 → 가액 불문 주택 수 산입
 * - VALUE:  그 밖의 지역 + 위 괄호의 제외 지역(광역시 소속 군 · 경기 군과 시의 읍·면 · 세종 읍·면)
 *           → 기준시가 합계 3억원 초과만 주택 수 산입
 * - 읍·면은 법정동코드 10자리로만 가린다(`isEupMyeonByRegionCode`) — 5자리면 경기 군·광역시 군만 시군구 단위로 가린다
 * - 「수도권」 = 「수도권정비계획법」 §2 1호(서울 + 같은 법 시행령 §2 인천·경기 전역). 근거는 영 §9조의2
 *   「(이하 "수도권"이라 한다)」(범위 한정 없음 · §167의3보다 앞) — 2021.2.16. 전 양도는 §167의3①1호 자체 정의
 *   「(이하 이 조에서 "수도권"이라 한다)」(대통령령 제31442호로 삭제). 12호 다목 괄호 정의는 그 목에만 적용
 */
export function classifyRegionCriteriaByCode(regionCode: string): "REGION" | "VALUE" {
  return classifyRegionCriteriaDetail(regionCode).criteria;
}

/**
 * 행(주택·권리)의 지역기준·가액기준 — 명시 값 → 법정동코드 분류 → 수동 지역 구분(`capital` 외는 가액기준) 순.
 * 1호 주택 수 판정(`-count`)과 12호 다·라목의 「다른 시·군·구」 확정(SR1225-137 · `-12ho`)이 같은 값을 쓴다.
 */
export function regionCriteriaOf(row: { regionCriteria?: "REGION" | "VALUE"; regionCode?: string; region?: string }): "REGION" | "VALUE" {
  return row.regionCriteria ?? (row.regionCode ? classifyRegionCriteriaByCode(row.regionCode) : row.region === "capital" ? "REGION" : "VALUE");
}

export function classifyRegionCriteriaDetail(regionCode: string): RegionCriteriaDetail {
  if (!regionCode || regionCode.length < 2) return { criteria: "VALUE", reason: "no_code" };

  // §167의3①1호 괄호 — 「지방자치법」 제3조제3항·제4항의 읍·면(군·도농복합시)과 세종시법 제6조제3항의 읍·면은
  //   지역기준에서 빠진다. 아래 시도·군 분기는 5자리만 보므로 경기 시의 읍·면·세종 읍·면을 놓쳤다(2026-10-22 정정 —
  //   docs/00-pm/multi-house-surcharge-eupmyeon-region.plan.md). 광역시 자치구에는 읍·면이 없다(같은 전체자료 실측).
  if (isEupMyeonByRegionCode(regionCode)) return { criteria: "VALUE", reason: "eup_myeon" };

  const sidoCode = regionCode.substring(0, 2);
  const sggCode = regionCode.substring(0, 5);

  if (sidoCode === "11") return { criteria: "REGION", reason: "seoul" }; // 서울

  // 인천: 강화군(28710)·옹진군(28720) VALUE, 나머지 REGION
  if (sidoCode === "28") {
    if (sggCode === "28710" || sggCode === "28720") return { criteria: "VALUE", reason: "metro_county" };
    return { criteria: "REGION", reason: "metro_district" };
  }

  // 경기: 연천군(41800)·가평군(41820)·양평군(41830) VALUE, 나머지 REGION
  //
  // 2026-08-01 정정(계획서 D-6 — **세액 변경**): 연천군 코드가 `41810`으로 적혀 있었다.
  //   `41810`은 **연천군이 아니라 폐지된 「경기도 포천군」**이다(행안부 법정동코드 전체자료
  //   실측 — Y-5. 포천은 1인시 승격으로 현재 `41650` 포천시). 연천군은 `41800`이다.
  //   같은 저장소의 `data/population-decline-areas.ts:32`는 `41800`으로
  //   **맞게** 적혀 있었으니, 한 저장소 안에서 두 파일이 다른 코드를 쓰고 있었던 셈이다.
  //   그 결과 경기 3군 중 연천군만 아래 기본값이 아니라 이 분기의 `return "REGION"`으로
  //   떨어져 **3억 이하 주택도 가액 불문 주택 수에 산입**됐다(납세자 불리).
  //   기존 회귀 테스트도 `classifyRegionCriteriaByCode("41810")`으로 **오류를 고정**하고
  //   있어 안전망에 걸리지 않았다 — 코드 리터럴 전수 대조 anchor를 함께 도입한 이유다
  //   (`__tests__/tax-engine/transfer/sigungu-code-literal-audit.anchor.test.ts`).
  if (sidoCode === "41") {
    if (sggCode === "41800" || sggCode === "41820" || sggCode === "41830") return { criteria: "VALUE", reason: "capital_county" };
    return { criteria: "REGION", reason: "capital_city" };
  }

  // 부산: 기장군(26710) VALUE
  if (sidoCode === "26") {
    if (sggCode === "26710") return { criteria: "VALUE", reason: "metro_county" };
    return { criteria: "REGION", reason: "metro_district" };
  }

  // 대구: 달성군(27710)·군위군(27720) VALUE
  //
  // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 군위군(27720) 누락.
  //   군위군은 2023.7.1. 경상북도 → **대구광역시**로 편입되며 코드가 47720 → 27720으로 바뀌었다.
  //   그전에는 sido 47(경북)이라 아래 기본값 VALUE로 떨어졌는데, 편입 후 대구 분기에 걸리면서
  //   **REGION으로 뒤집혔다** — 행정구역 개편이 세법상 취급을 바꿔버린 셈이다.
  //   §167의3①은 지역기준에서 **'광역시에 소속된 군'을 제외**한다(이 함수 상단 주석도
  //   "광역시(**군 제외**)"로 이미 그렇게 적고 있다). 형제 광역시 군이 전부 VALUE인 것과도 일치한다:
  //   부산 기장 26710 · 대구 달성 27710 · 울산 울주 31710 · 인천 강화 28710 · 옹진 28720.
  //   REGION이면 가액 불문 주택 수에 산입돼 1주택↔2주택이 뒤바뀌고 중과(+20%p) on/off가
  //   갈린다(납세자 불리 방향).
  //   편입 전(47720)·후(27720) 코드 모두 VALUE로 수렴하므로 시점 게이팅은 불필요하다.
  if (sidoCode === "27") {
    if (sggCode === "27710" || sggCode === "27720") return { criteria: "VALUE", reason: "metro_county" };
    return { criteria: "REGION", reason: "metro_district" };
  }

  if (sidoCode === "29") return { criteria: "REGION", reason: "metro_district" }; // 구 광주광역시 (통합 전 코드 — 저장된 이력·수동 입력)
  if (sidoCode === "30") return { criteria: "REGION", reason: "metro_district" }; // 대전

  // 전남광주통합특별시(12): **자치구만** REGION, 시·군은 VALUE.
  //
  //   「전남광주통합특별시 설치를 위한 특별법」(시행 2026-07-01) §7①이 전라남도와
  //   광주광역시를 **폐지**하고 통합특별시를 설치하면서 두 지역의 코드가 `12`로 합쳐졌다.
  //   그 결과 종전에 REGION이던 광주 자치구와 VALUE이던 전남 시·군이 한 시도코드에 섞였다.
  //
  //   §167의3①1호는 「수도권 및 광역시·특별자치시(**광역시에 소속된 군** … 제외) 외의 지역」을
  //   가액기준으로 정한다 — **구는 지역기준, 군은 가액기준**이라는 구조다.
  //   2026-08-01 세무 판단: 통합 전 실질 취급을 그대로 옮겨 **자치구 5개만** REGION으로 본다.
  //
  //   ⚠️ 이 분기가 없으면 `12xxx`가 아래 기본값 VALUE로 **조용히** 떨어져 광주 자치구
  //   3억 이하 주택이 주택 수에서 빠졌다(계획서 D-4 — 실측 세액 차 388,410,000).
  //   같은 파일의 군위군(47720→27720) 주석이 지적한 「행정구역 개편이 세법상 취급을
  //   바꿔버리는」 함정이 재발한 것이다.
  if (sidoCode === "12") {
    return INTEGRATED_GWANGJU_DISTRICT_CODES.has(sggCode)
      ? { criteria: "REGION", reason: "metro_district" }
      : { criteria: "VALUE", reason: "integrated_si_gun" };
  }

  // 울산: 울주군(31710) VALUE
  if (sidoCode === "31") {
    if (sggCode === "31710") return { criteria: "VALUE", reason: "metro_county" };
    return { criteria: "REGION", reason: "metro_district" };
  }

  if (sidoCode === "36") return { criteria: "REGION", reason: "sejong" }; // 세종

  // 기타 도 지역: VALUE
  return { criteria: "VALUE", reason: "province" };
}

/**
 * SR1225-48 — 양도 뒤 **읍·면이 동으로 바뀐** 곳. 현행 동 코드로 들어오면 읍이던 때의 양도도 지역기준(REGION)이 된다.
 * 분류는 바꾸지 않고(결정 Q-27 (2안) — 전환지 전수 목록 없음 · 「소재」의 기준 시점을 밝힌 해석 없음) 고지에만 쓴다.
 *
 * 수록은 조례로 전환일을 확인한 곳만: 경기 광주시 오포읍 → 7개 동
 * (「광주시 읍ㆍ면ㆍ동ㆍ리의 명칭 및 관할 구역에 관한 조례」 제1380호 · 공포 2022.5.6. · 시행 2022.9.1. ·
 *  행정안전부 법정동코드 전체자료: 오포읍과 그 7개 리 폐지, 아래 7개 동 존재). 평택 고덕동(4122012800)은 전환일을 확인하지 못했다(확인 필요).
 */
const OPO = { former: "오포읍", until: "2022-09-01" };
const FORMER_EUP_MYEON: Record<string, { name: string; former: string; until: string }> = {
  "4161011400": { name: "경기도 광주시 고산동", ...OPO },
  "4161011500": { name: "경기도 광주시 신현동", ...OPO },
  "4161011600": { name: "경기도 광주시 능평동", ...OPO },
  "4161011700": { name: "경기도 광주시 문형동", ...OPO },
  "4161011800": { name: "경기도 광주시 추자동", ...OPO },
  "4161011900": { name: "경기도 광주시 매산동", ...OPO },
  "4161012000": { name: "경기도 광주시 양벌동", ...OPO },
};

/** 양도일(ISO) 당시에는 읍·면이던 동이면 그 이름·전환일, 아니면 `null` */
export function formerEupMyeonOf(regionCode: string | undefined, transferDate: string): { name: string; former: string; until: string } | null {
  const hit = regionCode ? FORMER_EUP_MYEON[regionCode] : undefined;
  return hit && transferDate < hit.until ? hit : null;
}
