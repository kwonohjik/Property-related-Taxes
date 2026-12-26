/**
 * 조특법 §71의2① 인구감소지역주택 — 양도세 1주택 판정에서 **소유주택이 아닌 것으로 보는** 주택을 명부에서 도출한다 (결정 #42 · S14a-4).
 *
 * ## 무엇이 문제였나
 *
 * 자동화 계획서는 §71의2를 「종부세 축」이라며 뺐다. 그러나 ①은 소득세법 §89①3호·4호를 적용하는 **양도세 규정**이다.
 * 노원 1주택 세대가 평창 인구감소지역주택(2024.3.1. 취득, 기준시가 2억)을 산 뒤 노원 주택(8억)을 양도하면, 일시적 2주택(§155①)이
 * 받쳐 주지 않는 구간에서는 고지 없이 과세로 나왔다. 명부 ④ 카드(세컨드홈 `isPopulationDeclineArea`)는 **중과 주택 수 전용**이라 켜도
 * 비과세 판정을 바꾸지 못했다.
 *
 * ## 설계 (결정 #42 A + 하위 결정 가)
 *
 * - **선언·토글이 없다** — 「…소유주택이 아닌 것으로 보아 … 적용한다」는 강행 의제라 명부에서 도출한다(적용 여부를 사용자에게 고르게 하지 않는다).
 * - 신고서(조특령 §68의2②③)는 **요건으로 묻지 않고 제출 안내만** 한다 — 법률 ①에 신청 조건이 없고, 신청 의무(③)는 종부세 ②에만 있다.
 *   취득 확인은 세무서장이 행정정보로 하므로 §98의9와 달리 확인 게이트도 없다.
 * - 명부에 없는 **과거 사실**만 3상태로 묻는다: ① 취득 당시 1채(1개)만 보유했는가 ② 증여로 받았는가 ③ (종전 주택이 더 늦게 기록된 경우만)
 *   종전 주택을 권리로 받았는가. 「목록 미입력 = 없음」 결정과 충돌하지 않는다 — 지금의 목록이 아니라 지나간 사실이다.
 * - **모르면 불성립 + 확인 필요** — 결론을 가를 때만 알린다(`unconfirmed: true` → 판정 보류 고지 · 계산기 경고).
 * - 같은 행을 §99의4·§98의9·보유 감면주택·§155②③이 이미 뺐으면 한 번만 뺀다(houseId 기준).
 * - 중과 13·15호는 같은 문형인 §98의9와 같이 「확인된 조특 제외」에 넣는다(`SPECIAL_ACT_15HO_VERIFIED_ARTICLES`).
 *
 * ## 요건 (조특법 §71의2① · 조특령 §68의2① 현행 MST 288915 실독)
 *
 * | 요건 | 처리 |
 * |---|---|
 * | 취득기간 2024.1.4.~2029.12.31.(법률 제22152호가 2026.12.31.에서 연장) | 밖이면 후보가 아니다(침묵). 1·2호 지역의 2027.1.1. 이후 취득분은 현행 시행령의 소재지·가액 요건으로 보고, 시행령 개정 여부를 확인하라고 안내한다 |
 * | ①3호 — 수도권 밖이면서 1·2호가 아닌 지역(법률 제22152호 신설, 부칙 제16조 — 2027.1.1. 이후 취득분) | 대상 주택의 소재지·가액을 정하는 시행령이 공포되지 않았다 ⇒ 법률에 적힌 요건(선후·1채)만 보고 **불성립 + 확인 필요**. 고시된 인구감소(관심)지역을 시행령이 소재지로 빼는 곳(광역시 자치구)은 1·2호 지역이라 3호가 아니다 |
 * | 취득 당시 인구감소지역 소재(수도권 접경 제외 수도권·광역시 군 제외 광역시 불가) | `population-decline-areas.ts` 판정 재사용 — 중과 12호 다·라목과 같은 술어(`populationDeclineLocationOf` — 코드가 있으면 고시 목록, 끈 답은 따른다 · SR1225-105 결정 16) |
 * | 관심지역(2호): 수도권 밖 · 광역시 제외 | 법률 부칙 제21223호 제14조 — 2025.11.28. 이후 취득분만. 시행령 2호 신설(제36127호 2026.2.27.)은 부칙 제1조 본문(공포한 날 시행)이고 §68의2에 대한 적용례·경과조치가 **없다**(부칙 제2~35조 전수 확인) ⇒ **양도일 현재 시행 중인 시행령**을 따른다. **양도일 ≥ 2026.2.27.이면 2025.11.28.~2026.2.26. 취득분도 적용**, 양도일 ≤ 2026.2.26.이면 그날 시행령(MST 282999)에 관심지역 호가 없어 **미적용 + 확인 필요** |
 * | 가액(취득일 현재 기준시가): 수도권 밖 인구감소 9억 / 수도권 접경 4억 / 관심 4억 | 2025.8.14. 전 취득분은 4억 단일(시행령 제35877호 부칙 제3조) — 가액은 `acquisitionOfficialPrice` 재사용, 미입력이면 불성립 + 확인 필요 |
 * | 취득 전 보유 주택(권리는 공급 주택)과 동일 시·군·구 제외 | `normalizeSigunguCode`로 비교(전남·광주·전북 코드 개편 별칭). 비교할 수 없으면 불성립 + 확인 필요 |
 * | 취득 전 1채(1개)만 보유 | 명부에 이미 둘 이상이면 불성립(침묵) · 아니면 3상태 질문 — 그래서 후보는 사실상 1채로 좁혀진다 |
 * | 인구감소지역주택을 취득한 **후** 종전 주택 양도 | 양도일 ≤ 취득일이면 불성립(침묵). 같은 날 취득은 양도 후 취득으로 본다(확정 결정) |
 * | 종전 주택이 인구감소지역주택보다 먼저 | 늦게 기록됐으면 권리 유래인지 묻고, 권리를 가진 날로 선후를 본다. 모르면 불성립 + 확인 필요 |
 * | 상속·증여로 받은 인구감소지역주택 | 국세청 해석 2건(서면-2025-법규재산-1621 · 2010)은 **별도세대**로부터 취득한 경우에 적용한다고 회신했다 — 피상속인·증여자의 세대(`popDeclDonorHousehold` — 상속 행은 ④가 「상속 정보」의 피상속인 세대 한 칸에서 옮긴다·#42-2)가 별도세대면 적용, 같은 세대면 미적용 + 확인 필요, 모름·미답은 불성립 + 확인 필요 |
 * | 다른 특례와 겹쳐야만 비과세 | 2026.6.11. 해석(분양권 특례 중첩)의 본문 미확인 — 이 의제 하나로 종전 주택 한 채만 남을 때만 적용, 겹치면 미적용 + 확인 필요 |
 *
 * 범위 밖(결정 #42 조건): 부담부증여 양도 경로(조특 주택 수 제외가 원래 전부 빠진 별개 공백) · 종부세 §71의2② · 명부 세컨드홈 카드(④)의 「등록」 토글.
 */
import { TRANSFER } from "../legal-codes";
import {
  capitalBorderFromOf,
  classifyPopulationDeclineArea,
  populationDeclineLocationExcluded,
  populationDeclineLocationOf,
  taxFilteredPopulationDeclineDesignation,
  toSigunguCode,
} from "../data/population-decline-areas";
import type { HouseInfo } from "../types/multi-house-surcharge.types";
import type { TransferTaxInput } from "../types/transfer.types";
import { resolveInheritedSellingHouseId } from "../transfer-inheritance-exclusion";
import type { SpecialHouseExclusionEntryResult } from "./unsold-hybrid-p5";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { normalizeSigunguCode } from "@/lib/geo/sigungu-code-alias";

export const POP_DECLINE_71_2_ARTICLE = "pop_decline_71_2" as const;
/** 판정 보류 고지 id — 판정 메뉴 「판정하지 않은 부분」과 계산기 경고가 같은 문장을 쓴다(`era-undetermined.ts`). */
export const POP_DECLINE_71_2_UNCONFIRMED_ID = "71-2-pop-decline-unconfirmed";
const LABEL = "인구감소지역주택(조특법 §71의2①)";
/** 2027.1.1. 이후 취득분 — 법률 제22152호가 명칭을 「인구감소지역등주택」으로 바꿨다 */
const LABEL_2027 = "인구감소지역 등 주택(조특법 §71의2①)";

/** 조특법 §71의2① 「2024년 1월 4일부터 2029년 12월 31일까지의 기간 중」 취득 */
export const POP_DECLINE_WINDOW_START = new Date("2024-01-04");
export const POP_DECLINE_WINDOW_END = new Date("2029-12-31");
/** 법률 제22152호 부칙 제16조 — 제71조의2의 개정규정(①3호 포함)은 2027.1.1. 이후 취득분부터 */
export const POP_DECLINE_AMENDED_ACQ_FROM = new Date("2027-01-01");
/** 시행령 제35877호 부칙 제3조 — 이 날 이후 취득분부터 수도권 밖 인구감소지역 9억 / 수도권 4억(그 전 취득분은 4억 단일) */
export const POP_DECLINE_CAP_SPLIT_FROM = new Date("2025-08-14");
/** 법률 제21223호 부칙 제14조 — 인구감소관심지역은 2025.11.28. 이후 취득분부터 */
export const POP_DECLINE_INTEREST_ACQ_FROM = new Date("2025-11-28");
/**
 * 인구감소관심지역 첫 지정 고시(행정안전부 고시 제2025-78호) 시행일 — 2026.1.1. 시행, 적용례 없음.
 * 조특령 §68의2①2호 가목은 「취득 당시 … 인구감소관심지역에 소재할 것」이고 그 지역은 행정안전부장관이 지정·고시한다
 * (지방자치분권 및 지역균형발전에 관한 특별법 시행령 §3②). 법률 부칙 제14조(2025.11.28. 이후 취득분)와 이 날 사이 취득분은
 * 지정 전 취득이라 문언이 충돌하고 해석이 없다 — 미적용 + 확인 필요(결정 Q-20 (a) · D-51).
 */
export const POP_DECLINE_INTEREST_GOSI_FROM = new Date(Date.UTC(2026, 0, 1));
/**
 * 시행령 제36127호(2026.2.27.)가 관심지역 호(§68의2①2호)를 신설 — 그 전 시행본(MST 282999)에는 호가 없다.
 * 부칙 제1조 본문(공포한 날 시행)이고 §68의2에 대한 적용례·경과조치가 없어(제2~35조 전수 확인), 이 날 이후 **양도**분부터 2호가 적용된다
 * (취득일이 아니라 양도일 기준 — 취득 당시 요건은 사실 판정이고 어느 시행령을 쓸지는 양도 당시 법령이 정한다).
 */
export const POP_DECLINE_INTEREST_DECREE_FROM = new Date("2026-02-27");
const CAP_4 = 400_000_000;
const CAP_9 = 900_000_000;

/** 평가에 쓰는 행 — 엔진 명부(`HouseInfo`)의 부분집합. */
export type PopDeclineHouse = Pick<
  HouseInfo,
  | "id"
  | "acquisitionDate"
  | "regionCode"
  | "acquisitionOfficialPrice"
  | "isInherited"
  | "isPopulationDeclineArea"
  | "populationAreaType"
  | "popDeclSoleAtAcquisition"
  | "popDeclAcquiredByGift"
  | "popDeclDonorHousehold"
  | "popDeclPriorRight"
  | "popDeclPriorRightDate"
>;

export interface PopDeclineInput {
  /** 양도 주택 행을 포함한 명부(양도일 현재 보유 행) */
  houses: readonly PopDeclineHouse[];
  sellingHouseId: string;
  transferDate: Date;
  /** 분양권·조합원입주권 목록 — 인구감소지역주택 취득 전에 보유한 권리도 「1개」 보유로 센다 */
  presaleRights: readonly { acquisitionDate: Date; regionCode?: string }[];
  /** 이미 다른 주택 수 제외(조특법 선언·§99의4·§98의9·§155②③)로 빠진 행 id — 같은 행을 두 번 빼지 않는다 */
  alreadyExcludedIds: ReadonlySet<string>;
  /** 이 평가 전에 다른 제외로 빠진 주택 수 — 겹침 판정 */
  otherExcludedCount: number;
  /** 세대 보유 주택 수(제외 전). 양도 대상이 주택이면 양도 주택 포함 */
  householdHousingCount: number;
  /** 양도 대상이 §89①3호의 「주택」인가 — 입주권 양도(§89①4호)는 다른 주택이 0채가 남아야 한다 */
  sellingIsHousing: boolean;
}

export interface PopDeclineResult {
  entries: SpecialHouseExclusionEntryResult[];
  excludedCount: number;
}

/** ①3호 지역인가 — 수도권 밖이면서 고시된 인구감소(관심)지역이 아닌 곳의 2027.1.1. 이후 취득분. ⑤ 위젯 노출(`pop-decline-71-2-scope.ts`)도 이 술어를 쓴다. */
export function popDeclineOtherRegion(regionCode: string | undefined, acquisitionDate: Date): boolean {
  return (
    acquisitionDate.getTime() >= POP_DECLINE_AMENDED_ACQ_FROM.getTime() &&
    toSigunguCode(regionCode) !== null &&
    isCapitalAreaByRegionCode(regionCode) === false &&
    classifyPopulationDeclineArea(regionCode!, acquisitionDate).kind === null &&
    taxFilteredPopulationDeclineDesignation(regionCode, acquisitionDate) === null
  );
}

/** ①3호 불성립 사유 — 답을 더 받아도 판정할 수 없어, 고지의 맺음말을 따로 둔다(`popDeclineUnconfirmedNotice`) */
export const POP_DECLINE_OTHER_REGION_PENDING =
  `이 주택은 수도권 밖이지만 인구감소지역·인구감소관심지역이 아닌 곳에 있습니다 — 2027.1.1. 이후 취득분부터 이런 지역도 대상에 들어갔으나(${TRANSFER.POP_DECLINE_HOUSE_71_2}3호), 대상 주택의 소재지·가액을 정하는 시행령이 아직 공포되지 않아 적용 여부를 판정할 수 없습니다.`;

/** SR1225-105 (결정 16) — 법정동 코드가 목록 밖인데 ④ 「인구감소지역 소재 주택」을 켠 행의 사유 */
export const POP_DECLINE_TOGGLE_OUT_OF_LIST =
  "주소(법정동코드)로는 취득 당시 인구감소지역·인구감소관심지역 목록에 없어 보유 주택 목록 ④에서 켠 「인구감소지역 소재 주택」 답을 쓰지 않았습니다 — 소재지는 고시 목록으로 판정합니다.";

const day = (d: Date) => Math.floor(d.getTime() / 86_400_000);
const fmt = (d: Date) => `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}.`;

/**
 * 판정 보류 고지 문장 — 주택 양도(`era-undetermined.ts`)·입주권 양도(`right-sale-special-act-exclusion.ts`) 판정 메뉴와
 * 계산기 경고가 같은 문장을 쓴다.
 */
export function popDeclineUnconfirmedNotice(reasons: readonly string[]): string {
  const pendingDecree = reasons.some((r) => r.includes(POP_DECLINE_OTHER_REGION_PENDING));
  return (
    `${TRANSFER.POP_DECLINE_HOUSE_71_2}(${pendingDecree ? "인구감소지역 등 주택" : "인구감소지역주택"}을 소유주택이 아닌 것으로 봄) 후보가 있으나 적용하지 않았습니다 — ${reasons.join(" ")} ` +
    (pendingDecree ? "확인 필요 — 시행령이 공포되면 요건을 확인하세요." : "확인 필요 — 사실을 확인해 답을 고르면 다시 판정합니다.")
  );
}

/** 신고서 제출 안내 — 요건이 아니라 안내다(법률 ①에 신청 조건이 없다). */
export const POP_DECLINE_FILING_NOTICE =
  `양도소득과세표준신고와 함께 과세특례신고서를 제출해야 하며(${TRANSFER.POP_DECLINE_HOUSE_DECREE_68_2}②), ` +
  "인구감소지역주택 취득 전에 조합원입주권·분양권을 보유했다면 그 보유를 증명하는 서류를 함께 냅니다(③).";
/** 1·2호 지역의 2027.1.1. 이후 취득분 — 법률은 연장됐지만 소재지·가액 요건은 현행 시행령으로 봤다 */
export const POP_DECLINE_CURRENT_DECREE_NOTICE =
  ` 2027.1.1. 이후 취득한 주택의 소재지·가액 요건은 현행 ${TRANSFER.POP_DECLINE_HOUSE_DECREE_68_2}①로 판정했습니다 — 법률 개정에 따라 시행령이 바뀌었는지 확인하세요.`;

function entry(
  h: PopDeclineHouse,
  eligible: boolean,
  extra: { reason?: string; unconfirmed?: boolean; pendingDecree?: boolean } = {},
): SpecialHouseExclusionEntryResult {
  const amended = h.acquisitionDate.getTime() >= POP_DECLINE_AMENDED_ACQ_FROM.getTime();
  return {
    article: POP_DECLINE_71_2_ARTICLE,
    houseId: h.id,
    articleLabel: amended ? LABEL_2027 : LABEL,
    eligible,
    legalBasis: TRANSFER.POP_DECLINE_HOUSE_71_2,
    ...(eligible ? { notice: POP_DECLINE_FILING_NOTICE + (amended ? POP_DECLINE_CURRENT_DECREE_NOTICE : "") } : {}),
    ...(extra.reason ? { reason: extra.reason } : {}),
    ...(extra.unconfirmed ? { unconfirmed: true } : {}),
    ...(extra.pendingDecree ? { pendingDecree: true } : {}),
  };
}

/**
 * 상속·증여로 받은 행인가 — 「피상속인·증여자가 별도세대인가」를 읽는 범위(`popDeclDonorHousehold`). 질문은 증여 행에만 따로 있고
 * 상속 행은 「상속 정보」의 피상속인 세대 칸(§155②와 같은 답)을 ④가 옮긴다.
 * ⑤ 위젯의 노출 게이트와 API 변환(`transfer-tax-api-houses.ts`)이 같은 술어를 쓴다.
 */
export function popDeclineAcquiredFromOther(h: Pick<PopDeclineHouse, "isInherited" | "popDeclAcquiredByGift">): boolean {
  return h.isInherited === true || h.popDeclAcquiredByGift === "yes";
}

/** 후보 한 행 — `null`이면 후보가 아니다(침묵). */
function evaluate(h: PopDeclineHouse, p: PopDeclineInput): SpecialHouseExclusionEntryResult | null {
  const acq = h.acquisitionDate;
  if (acq.getTime() < POP_DECLINE_WINDOW_START.getTime() || acq.getTime() > POP_DECLINE_WINDOW_END.getTime()) return null;

  const code = h.regionCode;
  // 수도권 접경지역 편입 전 취득(가평 2025.3.11. 전) — 「취득 당시」 수도권(접경지역 제외) 소재라 §68의2①1호 가목 1) 단서로 대상이 아니다.
  //   ④ 토글로 덮어도 같다(소재지 사실이다). 편입 뒤 양도이면 단서의 기준 시점(취득 당시·양도 당시)을 정한 해석이 없어 불성립 + 확인 필요.
  const borderFrom = capitalBorderFromOf(code);
  const borderPending = !!borderFrom && day(acq) < day(borderFrom);
  if (borderFrom && borderPending && day(p.transferDate) < day(borderFrom)) return null;
  // 지정은 고시마다 바뀐다 — 「취득 당시」 지정으로 판정한다(고시 제2026-61호 · D-43). 편입 대기 행은 편입일 지정으로 후보를 정한다.
  // SR1225-105 (결정 16) — 소재와 유형은 중과 12호 다·라목과 같은 술어(`populationDeclineLocationOf`)로 읽는다. 법정동 코드가 있으면 고시(취득일 현재 목록)가
  //   정하고, 목록에 없으면 대상이 아니다 — ④ 켠 토글 · 유형 라디오는 코드가 없을 때만 입력대로 읽는다.
  const location = populationDeclineLocationOf(h, borderFrom && borderPending ? borderFrom : acq);
  // ④에서 끈 답(false)은 자동판정을 덮는다(결정 #42 · Q-19 (b) 현행 유지). 다만 주소로는 인구감소지역(관심지역)이면 그 답이
  //   특례를 막은 것이라 불성립 + 확인 필요로 남긴다 — 고지는 그 사실이 결론을 가를 때만 나간다(`popDeclineDecides`).
  const toggledOff = h.isPopulationDeclineArea === false && location.listedKind !== null;
  const isPop = toggledOff || location.inArea;
  // ①3호 — 시행령 미공포라 결론은 언제나 불성립 + 확인 필요다. 법률에 적힌 선후·1채 요건에서 이미 탈락하면 침묵한다.
  const otherRegion = !isPop && popDeclineOtherRegion(code, acq);
  if (!isPop && !otherRegion) {
    // SR1225-105 (결정 16) — 코드가 목록 밖인데 ④를 켠 행: 켠 답을 쓰지 않은 사유를 결과(명세 「제외 불가」 · 판정 메뉴 「주택 수에서 빼지 않음」)에 남긴다.
    //   고시 판정이라 확인 필요가 아니다(`unconfirmed` 없음). 고른 유형으로도 세법이 소재지로 빼는 곳(수도권 비접경·광역시 자치구 — D-50 (b))은 종전처럼 침묵한다.
    const toggledOn = !!code && h.isPopulationDeclineArea === true;
    if (toggledOn && !(h.populationAreaType && populationDeclineLocationExcluded(code, h.populationAreaType, acq))) {
      return entry(h, false, { reason: POP_DECLINE_TOGGLE_OUT_OF_LIST });
    }
    return null;
  }
  const kind = location.kind; // SR1225-105 — 고시 판정(주소 자동 판정)이 유형 라디오보다 먼저다(결정 Q-45 (가)). 끈 답이면 고시 유형이다
  // 세법이 소재지로 빼는 곳(수도권 비접경·광역시 자치구) — ④ 토글로 덮어도 대상이 아니다(D-50 (b)).
  if (code && kind && populationDeclineLocationExcluded(code, kind, borderFrom && borderPending ? borderFrom : acq)) return null;
  const unconfirmed: string[] = [];
  if (toggledOff) {
    unconfirmed.push(
      "보유 주택 목록 ④에서 「인구감소지역 소재 주택」을 껐지만 주소(법정동코드)로는 취득 당시 인구감소지역(관심지역)입니다 — 끈 답을 따라 적용하지 않았습니다. 사실과 다르면 ④를 다시 켜세요.",
    );
  }
  if (borderFrom && borderPending) {
    unconfirmed.push(
      `취득일(${fmt(acq)})에는 이 시·군이 수도권 접경지역(${TRANSFER.CAPITAL_BORDER_AREA_DECREE_2_2})이 아니어서 수도권(접경지역 제외) 소재 주택이었습니다 — ` +
        `접경지역 편입일(${fmt(borderFrom)}) 뒤 양도분에 ${TRANSFER.POP_DECLINE_HOUSE_DECREE_68_2}①1호 가목 단서를 어느 시점으로 보는지 밝힌 해석을 확인하지 못했습니다.`,
    );
  }

  if (!code) {
    unconfirmed.push("주소(법정동코드)를 입력하지 않아 수도권·광역시·동일 시·군·구 여부를 판단할 수 없습니다.");
  }
  if (otherRegion) {
    unconfirmed.push(POP_DECLINE_OTHER_REGION_PENDING);
  } else if (!kind) {
    unconfirmed.push("인구감소지역인지 인구감소관심지역인지 판정할 수 없습니다.");
  }
  if (kind === "interest") {
    // 법률 부칙 제21223호 제14조 — 2025.11.28. 이후 취득분. 그 전은 침묵(적용 대상이 아니다).
    if (acq.getTime() < POP_DECLINE_INTEREST_ACQ_FROM.getTime()) return null;
    if (day(acq) < day(POP_DECLINE_INTEREST_GOSI_FROM)) {
      unconfirmed.push(
        `인구감소관심지역은 ${fmt(POP_DECLINE_INTEREST_GOSI_FROM)} 시행된 첫 지정 고시(행정안전부 고시 제2025-78호)로 정해졌는데 이 주택은 그 전(${fmt(acq)})에 취득했습니다 — ` +
          `「취득 당시 … 인구감소관심지역에 소재할 것」(${TRANSFER.POP_DECLINE_HOUSE_DECREE_68_2}①2호)과 법률 부칙(${fmt(POP_DECLINE_INTEREST_ACQ_FROM)} 이후 취득분)이 갈리는 구간이고 해석을 확인하지 못해 적용하지 않았습니다.`,
      );
    }
    // 시행령 2호는 2026.2.27. 시행이고 적용례가 없다 — 양도일 현재 시행령을 따른다. 그 전 양도는 시행령에 호가 없어 미적용 + 확인 필요.
    if (day(p.transferDate) < day(POP_DECLINE_INTEREST_DECREE_FROM)) {
      unconfirmed.push(
        `인구감소관심지역 주택을 ${fmt(POP_DECLINE_INTEREST_ACQ_FROM)} 이후 취득했더라도 양도일이 ${fmt(POP_DECLINE_INTEREST_DECREE_FROM)} 전이면 그날 시행령(${TRANSFER.POP_DECLINE_HOUSE_DECREE_68_2}①)에 관심지역 호가 없어 적용 근거를 확인하지 못했습니다.`,
      );
    }
  }

  // 양도일은 취득일 뒤여야 한다(같은 날 취득은 양도 후 취득으로 본다 — 확정 결정).
  if (day(p.transferDate) <= day(acq)) return null;

  const selling = p.houses.find((o) => o.id === p.sellingHouseId);
  // 종전 주택이 인구감소지역주택보다 먼저 있어야 한다 — 늦게 기록됐으면 권리로 받은 집인지 묻는다.
  if (!selling || day(selling.acquisitionDate) >= day(acq)) {
    const state = h.popDeclPriorRight;
    if (state === "no") return null;
    if (state === "yes" && h.popDeclPriorRightDate) {
      if (day(h.popDeclPriorRightDate) >= day(acq)) return null;
    } else if (state === "yes") {
      unconfirmed.push("종전 주택을 분양권·조합원입주권으로 받았다면 그 권리를 가진 날을 입력해야 선후를 알 수 있습니다.");
    } else {
      unconfirmed.push("종전 주택이 이 주택보다 늦게 취득된 것으로 기록돼 있습니다 — 종전 주택을 분양권·조합원입주권으로 받았는지 모르거나 답하지 않았습니다.");
    }
  }

  // 취득 전 보유 1채(1개) — 양도 주택 외에 먼저 가진 주택·권리가 명부에 있으면 이미 둘 이상이다.
  const priorOthers = p.houses.filter((o) => o.id !== h.id && o.id !== p.sellingHouseId && day(o.acquisitionDate) <= day(acq));
  const priorRights = p.presaleRights.filter((r) => day(r.acquisitionDate) <= day(acq));
  if (priorOthers.length + priorRights.length > 0) return null;
  const sole = h.popDeclSoleAtAcquisition;
  if (sole === "no") return null;
  if (sole !== "yes") unconfirmed.push((otherRegion ? "이 주택을" : "인구감소지역주택을") + " 취득할 당시 1채(또는 1개)만 보유했는지 모르거나 답하지 않았습니다.");

  // ①3호는 여기까지 — 동일 시·군·구·가액·상속·증여·겹침은 시행령과 그 해석이 정하는 요건이라 아직 물을 것이 없다.
  if (otherRegion) return entry(h, false, { reason: unconfirmed.join(" "), unconfirmed: true, pendingDecree: true });

  // 동일 시·군·구 — 코드 개편 별칭을 반영해 비교한다. 비교할 수 없으면 불성립 + 확인 필요.
  if (code) {
    const sellingCode = selling?.regionCode;
    if (!sellingCode) {
      unconfirmed.push("종전 주택의 주소(법정동코드)를 입력하지 않아 동일 시·군·구 여부를 비교할 수 없습니다.");
    } else if (normalizeSigunguCode(sellingCode) === normalizeSigunguCode(code) && toSigunguCode(sellingCode) !== null) {
      return null; // 취득 전 보유 주택과 같은 시·군·구
    }
  }

  // 가액 한도 — 취득일 현재 기준시가(명부의 「취득 당시 공시가격」 재사용). 2025.8.14. 전 취득분은 4억 단일이다.
  const price = h.acquisitionOfficialPrice;
  if (price === undefined || !(price > 0)) {
    unconfirmed.push("취득 당시 공시가격(기준시가)을 입력하지 않아 가액 한도를 판단할 수 없습니다.");
  } else if (kind) {
    const capital = code ? isCapitalAreaByRegionCode(code) : null;
    const cap =
      kind === "interest" || acq.getTime() < POP_DECLINE_CAP_SPLIT_FROM.getTime() || capital === true
        ? CAP_4
        : capital === false
          ? CAP_9
          : undefined; // 수도권 여부를 모른다(주소 미입력) — 4억과 9억 사이면 판단할 수 없다
    if (cap !== undefined) {
      if (price > cap) return null;
    } else if (price > CAP_4) {
      unconfirmed.push("수도권 여부를 알 수 없어(주소 미입력) 가액 한도(수도권 4억·수도권 밖 9억)를 판단할 수 없습니다.");
    }
  }

  // 상속·증여로 받은 인구감소지역주택 — 국세청 해석은 **별도세대**로부터 취득한 경우만 적용한다고 회신했다
  // (서면-2025-법규재산-1621 상속 · 서면-2025-법규재산-2010 증여). 같은 세대로부터 받은 경우는 해석이 없어 미적용 + 확인 필요,
  // 피상속인·증여자의 세대를 모르거나 답하지 않았으면 불성립 + 확인 필요다(원칙 1·4).
  // 상속으로 받은 행에는 「증여로 받았습니까」가 무의미하다(⑤ 위젯도 묻지 않는다) — 미답이어도 사유를 넣지 않는다.
  if (h.isInherited !== true && h.popDeclAcquiredByGift !== "yes" && h.popDeclAcquiredByGift !== "no") {
    unconfirmed.push("인구감소지역주택을 증여로 취득했는지 모르거나 답하지 않았습니다.");
  }
  if (popDeclineAcquiredFromOther(h)) {
    const kindLabel = h.isInherited === true ? "상속" : "증여";
    if (h.popDeclDonorHousehold === "same") {
      unconfirmed.push(
        `${kindLabel}으로 받은 인구감소지역주택에 이 특례를 적용한다고 밝힌 국세청 해석은 피상속인·증여자가 별도세대인 경우뿐이라(서면-2025-법규재산-1621·2010) 같은 세대로부터 받은 경우에는 적용하지 않았습니다.`,
      );
    } else if (h.popDeclDonorHousehold !== "separate") {
      unconfirmed.push(
        `${kindLabel}으로 받은 인구감소지역주택은 해석이 있는 피상속인·증여자 별도세대 경우만 이 특례를 적용합니다 — 취득 당시 별도세대였는지 모르거나 답하지 않아 적용하지 않았습니다.`,
      );
    }
  }

  // 다른 특례와 겹쳐야만 비과세가 되는 경우 — 해석 본문 미확인
  const remaining = p.householdHousingCount - 1;
  const targetRemaining = p.sellingIsHousing ? 1 : 0;
  if (p.otherExcludedCount > 0 || remaining !== targetRemaining) {
    unconfirmed.push(
      "다른 주택 수 제외·일시적 2주택 등 다른 특례와 겹쳐야만 1세대1주택이 되는 경우에 이 특례를 함께 적용할 수 있는지 밝힌 국세청 해석(2026.6.11.)의 본문을 확인하지 못했습니다.",
    );
  }

  if (unconfirmed.length === 0) return entry(h, true);
  return entry(h, false, { reason: unconfirmed.join(" "), unconfirmed: true });
}

export function resolvePopulationDecline71_2(p: PopDeclineInput): PopDeclineResult {
  const entries: SpecialHouseExclusionEntryResult[] = [];
  for (const h of p.houses) {
    if (h.id === p.sellingHouseId || p.alreadyExcludedIds.has(h.id)) continue;
    const e = evaluate(h, p);
    if (e) entries.push(e);
  }
  // 「인구감소지역주택 1채」 — 요건을 모두 갖춘 후보가 둘 이상이면(서로를 보유로 세지 않는 같은 날 취득 등) 어느 것도 뺄 수 없다.
  const eligible = entries.filter((e) => e.eligible);
  if (eligible.length > 1) {
    return {
      entries: entries.map((e) =>
        e.eligible
          ? { ...e, eligible: false, unconfirmed: true, notice: undefined, reason: "요건을 갖춘 인구감소지역주택이 둘 이상이라 어느 한 채를 소유주택으로 보지 않을지 정할 수 없습니다(법은 「1채」를 취득한 경우만 정한다)." }
          : e,
      ),
      excludedCount: 0,
    };
  }
  return { entries, excludedCount: eligible.length };
}

/**
 * 엔진 입력에서 평가한다 — 주택 양도(STEP 0.9 `resolveExemptionHouseCountExclusions`)와 입주권 양도(가·나목
 * `resolveRightSaleSpecialExclusion`)가 함께 쓴다. 두 경로는 「이미 다른 제외로 빠진 것」만 다르다 — 입주권 양도는
 * 해석례로 확인된 보유 감면주택 조문 선언만 「다른 주택」에서 빼고 §99의4·§98의9·§155②③은 빼지 않는다.
 */
export function resolvePopulationDecline71_2FromInput(
  input: Pick<
    TransferTaxInput,
    "isOneHousehold" | "houses" | "sellingHouseId" | "transferDate" | "presaleRights" | "householdHousingCount" | "propertyType"
  >,
  already: { ids: ReadonlySet<string>; count: number },
): PopDeclineResult {
  const sellingHouseId = resolveInheritedSellingHouseId(input);
  if (!input.isOneHousehold || !sellingHouseId || !input.houses || input.houses.length === 0) return { entries: [], excludedCount: 0 };
  return resolvePopulationDecline71_2({
    houses: input.houses,
    sellingHouseId,
    transferDate: input.transferDate,
    presaleRights: input.presaleRights ?? [],
    alreadyExcludedIds: already.ids,
    otherExcludedCount: already.count,
    householdHousingCount: input.householdHousingCount,
    sellingIsHousing: input.propertyType !== "right_to_move_in",
  });
}
