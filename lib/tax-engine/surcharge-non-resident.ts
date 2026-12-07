/**
 * 다주택 중과 판정 메뉴 — 양도일 현재 비거주자 처리 (Q-3 · MHS2612-MS-25 · MHS2612-MS-42).
 *
 * 비거주자도 다주택 중과·중과 배제는 거주자와 같은 방법으로 판정한다(사전-2021-법령해석재산-0842). 다만 두 곳이 갈린다.
 * - **양도 주택의 조특법 감면임대(영 §167의3①3호)는 닫는다** — 인용 조문(§97①·§97의2①·§98①)이 모두 「거주자가」를 요건으로 한다
 *   (조심2013서4322 · 상속증여세과-378). 닫는 범위는 headline의 양도 주택 한 행이다(명부 3호 행은 소유자를 알 수 없어 확인 필요만).
 * - 5호(감면주택)·다른 주택의 3호·5호·§154① 연결 호(15호·13호 등)는 결론을 바꾸지 않고, 그 배제가 없으면 중과가 되는 경우에만
 *   「확인 필요」를 단다(정면 해석 없음 — 「모름」 = 불성립 + 확인 필요).
 *
 * 이 파일은 narrative.ts가 import하는 leaf라 narrative를 import하지 않는다(`isSurchargedStage` 식을 여기 둔다 — 순환 방지).
 * 계산기(단건·다건·겸용)는 이 사실을 받지 않으므로(`transferorNonResidentAtTransfer`가 undefined) 모든 함수가 항등이다.
 */
import { MULTI_HOUSE } from "./legal-codes";
import { TRANSFER } from "./legal-codes/transfer";
import { isTaxIncentiveRentalHousingExempt } from "./multi-house-surcharge-count";
import type { HouseInfo, MultiHouseSurchargeInput, MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";

/**
 * MHS2612-MS-25 — 지금 결론이 「중과 대상」인가. `decisionStageOf(r) === "surcharged"`와 같은 식이다(anchor가 같음을 단언).
 * `surchargeApplicable`이 아니다 — 위기 취득 특례는 세율 가산이 없어도(`surchargeApplicable` false) 장특 배제가 남아 결론이 갈린다.
 */
export const isSurchargedStage = (r: Pick<MultiHouseSurchargeResult, "surchargeType" | "isSurchargeSuspended">): boolean =>
  r.surchargeType !== "none" && !r.isSurchargeSuspended;

/**
 * MHS2612-MS-25 — 양도일 현재 비거주자면 **양도 주택 행의** 조특법 감면임대(3호) 표지를 끈다.
 * §98 감면 적격으로 엔진이 단 표지(`taxSpecialExemptionAutoId === "unsold_98"`)도 같은 3호 경로(영 §167의3①3호 — §98)라 함께 끈다.
 * 사용자가 5호를 직접 선언해 autoId가 없으면 끄지 않는다(N2가 확인 필요로 맡는다). 다른 행은 그대로다. 바뀔 것이 없으면 같은 배열을 돌려준다.
 *
 * ⚠️ §98 자동 표지는 엔진 직접 호출에서만 닿는다 — 판정 메뉴 ④가 싣는 감면은 §99의4·§98의9 행 감면뿐이고, 계산기 route는 비거주자 키를 거절한다.
 */
export function closeNonResidentSellingRental3ho(houses: HouseInfo[], sellingId: string, nonResident: boolean): HouseInfo[] {
  if (!nonResident) return houses;
  const row = houses.find((h) => h.id === sellingId);
  if (!row || !(row.isTaxIncentiveRental || row.taxSpecialExemptionAutoId === "unsold_98")) return houses;
  return houses.map((h) => {
    if (h.id !== sellingId) return h;
    const closed: HouseInfo = h.isTaxIncentiveRental ? { ...h, isTaxIncentiveRental: false } : h;
    return closed.taxSpecialExemptionAutoId === "unsold_98"
      ? { ...closed, isTaxSpecialExemption: false, taxSpecialExemptionAutoId: undefined }
      : closed;
  });
}

/**
 * 닫기 전 양도 주택이 실제로 3호 배제를 세웠는가(사용자 선언이 있고 요건을 갖춤)와 같은 행의 2호 선언 여부 — 고지 ②가 쓴다.
 * `houses`는 닫기 전 명부다.
 */
export function nonResidentClosedSelling3ho(
  houses: readonly HouseInfo[],
  sellingId: string | undefined,
  transferDate: Date,
  nonResident: boolean,
): { closed: boolean; longTermRentalDeclared: boolean } {
  const row = nonResident ? houses.find((h) => h.id === sellingId) : undefined;
  if (!row?.isTaxIncentiveRental || !isTaxIncentiveRentalHousingExempt(row, transferDate)) return { closed: false, longTermRentalDeclared: false };
  return { closed: true, longTermRentalDeclared: row.isLongTermRental === true };
}

/** 비거주자 고지 ① — 비거주자면 결과에 늘 싣는다(판정을 한 경우) */
export const NON_RESIDENT_SURCHARGE_NOTICE =
  "양도일 현재 비거주자입니다 — 다주택 중과와 중과 배제는 거주자와 같은 방법으로 판정했습니다(사전-2021-법령해석재산-0842). " +
  `다만 조특법 감면임대(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS})는 감면 대상이 거주자라 양도 주택에는 적용하지 않습니다` +
  `(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_RESIDENT_REQUIREMENT} · 조심2013서4322 · 상속증여세과-378). ` +
  "결론을 가르는 항목은 「확인 필요」에 적었습니다. " +
  `비과세 요약은 비거주자 기준(${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION} 단서)입니다.`;

/** 비거주자 고지 ② — 양도 주택의 3호 선언을 닫았을 때만 ① 뒤에 싣는다. 2호를 따로 선언했으면 2호 안내는 뺀다 */
export function nonResidentSelling3hoNotice(o: { longTermRentalDeclared: boolean }): string {
  return (
    `양도 주택의 조특법 감면임대 선언(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS})은 그래서 중과 배제에 쓰지 않았습니다.` +
    (o.longTermRentalDeclared
      ? ""
      : ` 등록 장기임대주택(${MULTI_HOUSE.LONG_TERM_RENTAL_EXCLUSION_BASIS}) 요건을 갖췄다면 그 호로 중과에서 배제될 수 있으니 확인하세요(상속증여세과-378).`)
  );
}

/** 입주권을 양도하는 세대의 보유 주택별 표(⑤) 고지 — 표는 비거주자 사실 없이 간이 판정된다 */
export const NON_RESIDENT_ROWS_ONLY_NOTICE =
  "양도일 현재 비거주자입니다 — 보유 주택별 표는 거주자와 같은 방법으로 판정했습니다(사전-2021-법령해석재산-0842). " +
  "조특법 감면임대·감면주택에 기대는 행은 「확인 필요」로 표시했습니다.";

/** 표 ⑤ 행 민감도 S8 문구 — 결론은 두고 확인 필요만 단다 */
export const S8_MESSAGE =
  `양도일 현재 비거주자입니다 — 조특법 감면임대(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS})·감면주택(${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}) ` +
  "해당 여부는 거주자 요건에 달려 있어 이 행의 결론이 달라질 수 있습니다 — 이 주택으로 바꿔 판정해 확인하세요";

/** 반사실에서 잃는 배제 사유 — 근거 문구는 고정 상수가 아니라 실제로 적용된 사유의 `detail`(호별 근거 포함)에서 가져온다 */
function lostReasons(r: MultiHouseSurchargeResult, cf: MultiHouseSurchargeResult): string {
  const lost = r.exclusionReasons.filter((x) => !cf.exclusionReasons.some((c) => c.type === x.type && c.detail === x.detail));
  return lost.length > 0 ? lost.map((x) => x.detail).join(" · ") : "중과 배제";
}

export interface NonResidentNoticeCtx {
  /** 닫은 뒤(= 판정에 쓴) 명부 */
  houses: HouseInfo[];
  sellingId: string;
  /** 비거주자에게 §89①3호 배제가 적용되는가(`nonResidentExcludesOneHouse`) — N4 게이트 */
  excludes89_1_3: boolean;
  /** 같은 입력으로 재판정(`over`로 입력 일부를 덮어쓴다) */
  judge: (houses: HouseInfo[], over?: Partial<MultiHouseSurchargeInput>) => MultiHouseSurchargeResult;
}

const without5ho = (h: HouseInfo): HouseInfo => ({ ...h, isTaxSpecialExemption: false, taxSpecialExemptionAutoId: undefined, isUnsoldHousing: false });
export const without3ho5ho = (h: HouseInfo): HouseInfo => ({ ...without5ho(h), isTaxIncentiveRental: false });
const has5ho = (h: HouseInfo) => h.isTaxSpecialExemption === true || h.isUnsoldHousing === true;
export const has3ho5ho = (h: HouseInfo) => h.isTaxIncentiveRental === true || has5ho(h);

/**
 * 비거주자 확인 필요 — 결론을 바꾸지 않고, 그 배제가 없으면 중과가 되는 경우에만 warnings(→ 설명문 「확인이 필요합니다」)에 싣는다.
 * 지금 결론이 이미 중과 대상이면 아무것도 싣지 않는다.
 *
 * - N2(MS-25): 양도 주택의 5호(감면주택) — 감면 조문에 따라 거주자만 받는 것(§99①)과 비거주자도 받는 것(§99의2①)이 섞여 있다.
 *   엔진 자동 표지(§99의4⑤ 등)는 N2′ 문안이다.
 * - N3(MS-25): 다른 주택의 3호·5호 → 10호 「유일한 일반주택」 등.
 * - N4(MS-42): §154① 연결 호(15호·13호 등) — 비거주자에게는 1세대1주택 비과세를 적용하지 않는데 이 배제는 그 요건 충족을 요구한다.
 */
export function withNonResidentSurchargeNotices(result: MultiHouseSurchargeResult, ctx: NonResidentNoticeCtx): MultiHouseSurchargeResult {
  if (isSurchargedStage(result)) return result;
  const { houses, sellingId } = ctx;
  const notices: string[] = [];

  // MHS2612-MS-25 N2 — 양도 주택 5호
  const selling = houses.find((h) => h.id === sellingId);
  if (selling && has5ho(selling)) {
    const cf = ctx.judge(houses.map((h) => (h.id === sellingId ? without5ho(h) : h)));
    if (isSurchargedStage(cf)) {
      const lost = lostReasons(result, cf);
      notices.push(
        selling.taxSpecialExemptionAutoId
          ? `확인 필요: 양도일 현재 비거주자입니다. 양도 주택의 「${lost}」 배제로 중과가 빠졌습니다. 그 감면·특례가 비거주자에게 적용되는지 확인해야 합니다 — 해당하지 않으면 중과 대상입니다.`
          : `확인 필요: 양도일 현재 비거주자입니다. 양도 주택의 조특법 감면주택(${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS}) 배제(「${lost}」)로 중과가 빠졌습니다. ` +
              `감면 조문에 따라 거주자만 받는 것과 비거주자도 받는 것이 섞여 있어(${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_RESIDENT_SPLIT} — 앞은 거주자, 뒤는 거주자 또는 비거주자) ` +
              "이 주택의 감면 조문을 확인해야 합니다 — 해당하지 않으면 중과 대상입니다.",
      );
    }
  }

  // MHS2612-MS-25 N3 — 다른 주택의 3호·5호
  if (houses.some((h) => h.id !== sellingId && has3ho5ho(h))) {
    const cf = ctx.judge(houses.map((h) => (h.id !== sellingId && has3ho5ho(h) ? without3ho5ho(h) : h)));
    if (isSurchargedStage(cf)) {
      notices.push(
        `확인 필요: 양도일 현재 비거주자입니다. 다른 주택이 조특법 감면임대(${MULTI_HOUSE.TAX_INCENTIVE_RENTAL_3_BASIS})·감면주택(${MULTI_HOUSE.TAX_INCENTIVE_HOUSE_5_BASIS})에 해당해 ` +
          `「${lostReasons(result, cf)}」 배제가 섰습니다. 그 감면은 주택 소유자의 거주자 여부와 감면 조문에 달려 있습니다 — 해당하지 않으면 중과 대상입니다.`,
      );
    }
  }

  // MHS2612-MS-42 N4 — §154① 연결 호
  if (ctx.excludes89_1_3) {
    const cf = ctx.judge(houses, { sellingHouseMeetsOneHouseRequirements: false });
    if (isSurchargedStage(cf)) {
      notices.push(
        `확인 필요: 양도일 현재 비거주자입니다. 이 중과 배제(「${lostReasons(result, cf)}」)는 1세대1주택으로 보아 그 비과세 요건을 모두 충족하는 주택을 요건으로 합니다. ` +
          `그런데 비거주자에게는 1세대1주택 비과세를 적용하지 않습니다(${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION} 단서 · ${TRANSFER.NON_RESIDENT_EXEMPTION_EXCLUSION_DECREE}). ` +
          "두 규정이 만나는 경우의 해석을 찾지 못해 배제로 판정했습니다 — 배제가 서지 않으면 중과 대상입니다.",
      );
    }
  }

  return notices.length > 0 ? { ...result, warnings: [...result.warnings, ...notices] } : result;
}
