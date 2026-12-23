/**
 * 다필지 × 1990.8.30. 전 상속·증여 토지 — 「소득세법 시행령」 §163⑨ 단서 1호(필지별).
 *
 * 단서 1호: 1990.8.30. 개별공시지가 고시 **전에** 상속·증여받은 토지는 「상속개시일·증여일 현재 평가액」과
 * 「영 §164④ 가액」 중 많은 금액을 취득당시 실지거래가액으로 본다. 의제취득일(1985.1.1.) 전이면 단건과 같이
 * ③ 환산취득가액까지 3자 max다(사용자 결정 Q-3 a). 비교는 **필지마다**(Q-1 a — 해석례 확인 필요).
 *
 * 산식은 단건 정본 `calculateInheritanceAcquisitionPrice`를 그대로 부른다 — 여기서 max를 다시 구현하지 않는다.
 *  - ① = 필지 「취득가액」 칸(평가액 · Q-2 a로 부대비용은 따로 받는다)
 *  - ② = 필지 §164④ 가액(100% — 단건 helpers와 같이 지분율을 곱해 비교한다)
 *  - ③ = 필지 안분 양도가액 × §164④ 가액 ÷ 양도시 기준시가(분자·분모 모두 100% — 비율이라 지분과 무관)
 *  - 부대비용은 max 뒤 가산(③ 채택이면 더하지 않음 — 정본 `withIncidentalCost`)
 *
 * §164④ 가액·부대비용이 모두 없으면 `null` — 필지 칸 값을 그대로 쓰는 종전 동작(Q-4 a · 단건도 §164④ 빈칸이면 평가액만).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md
 */
import { calculateInheritanceAcquisitionPrice } from "./inheritance-acquisition-price";
import { applyRatio } from "./tax-utils";
import { multiplyByArea } from "./area-utils";
import { SEC_163_9_LAND_FIRST_DISCLOSURE } from "./transfer-split-part-cause";

const LAND_FIRST_DISCLOSURE_MS = Date.parse(`${SEC_163_9_LAND_FIRST_DISCLOSURE}T00:00:00.000Z`);

/** 필지 비교 결과 echo — 결과 카드 산식용 */
export interface ParcelSec163_9Detail {
  /** ① 평가액(필지 칸) */
  reported: number;
  /** ② 영 §164④ 가액(지분 반영) */
  sec164: number;
  /** ③ 환산취득가액 — 의제취득일 전 필지만 */
  converted?: number;
  selected: "reported" | "sec164" | "converted";
  /** 부대비용 — 입력이 있을 때만 · ③ 채택이면 added=false */
  incidental?: { amount: number; added: boolean };
  /** 부대비용까지 반영한 필지 취득가액 */
  acquisitionPrice: number;
  formula: string;
  legalBasis: string;
}

export interface ParcelSec163_9Resolution {
  detail: ParcelSec163_9Detail;
  /** ③ 채택 — 추계라 개산공제(§163⑥)·§97② 단서 비교를 환산 필지와 같이 한다 */
  converted?: { standardAtAcq: number; standardAtTransfer: number };
}

export interface ParcelSec163_9Args {
  cause: "inheritance" | "gift" | undefined;
  acquisitionMethod: "actual" | "estimated";
  /** 상속개시일·증여일(필지 취득일 — 환지 익일 의제 전 원래 날짜) */
  acquisitionDate: Date;
  reportedValue: number | undefined;
  sec164Value: number | undefined;
  incidentalCost: number | undefined;
  standardPricePerSqmAtTransfer: number | undefined;
  transferArea: number;
  allocatedTransferPrice: number;
  ownershipRatio: number | undefined;
}

/** 단서 1호 구간 — 상속·증여 ∧ 실가 필지 ∧ 필지 취득일 < 1990-08-30(엄격 — 고시일 당일은 「고시되기 전」이 아니다). */
export function parcelInSec163_9Proviso1(a: Pick<ParcelSec163_9Args, "cause" | "acquisitionMethod" | "acquisitionDate">): boolean {
  return !!a.cause && a.acquisitionMethod === "actual" && a.acquisitionDate.getTime() < LAND_FIRST_DISCLOSURE_MS;
}

export function resolveParcelSec163_9(a: ParcelSec163_9Args): ParcelSec163_9Resolution | null {
  if (!parcelInSec163_9Proviso1(a)) return null;
  const sec164Full = a.sec164Value !== undefined && a.sec164Value > 0 ? a.sec164Value : 0;
  const incidental = a.incidentalCost !== undefined && a.incidentalCost > 0 ? a.incidentalCost : 0;
  if (sec164Full === 0 && incidental === 0) return null;

  const sec164 = sec164Full > 0 ? applyRatio(sec164Full, a.ownershipRatio ?? 1) : 0;
  const stdAtTransfer =
    a.standardPricePerSqmAtTransfer !== undefined && a.standardPricePerSqmAtTransfer > 0
      ? multiplyByArea(a.standardPricePerSqmAtTransfer, a.transferArea)
      : 0;
  const reported = Math.max(0, Math.floor(a.reportedValue ?? 0));
  const isGift = a.cause === "gift";

  const r = calculateInheritanceAcquisitionPrice({
    inheritanceDate: a.acquisitionDate,
    assetKind: "land",
    landAreaM2: a.transferArea,
    reportedValue: reported,
    reportedMethod: "supplementary",
    isGift,
    ...(sec164 > 0 && { landValuationStdPrice: sec164 }),
    // ③ 분자·분모는 100% 값(비율) — 단건 helpers와 같다.
    ...(sec164Full > 0 && { standardPriceAtDeemedDate: sec164Full }),
    ...(stdAtTransfer > 0 && { standardPriceAtTransfer: stdAtTransfer }),
    transferPrice: a.allocatedTransferPrice,
    ...(incidental > 0 && { incidentalCost: incidental }),
  });

  const pre = r.preDeemedBreakdown;
  const selected: ParcelSec163_9Detail["selected"] = pre
    ? pre.selectedMethod
    : sec164 > 0 && sec164 >= reported
      ? "sec164"
      : "reported";
  const detail: ParcelSec163_9Detail = {
    reported,
    sec164,
    ...(pre && { converted: pre.convertedAmount }),
    selected,
    ...(r.incidentalCost && { incidental: r.incidentalCost }),
    acquisitionPrice: r.acquisitionPrice,
    formula: r.formula,
    legalBasis: r.legalBasis,
  };
  if (selected === "converted" && sec164Full > 0 && stdAtTransfer > 0) {
    return { detail, converted: { standardAtAcq: sec164Full, standardAtTransfer: stdAtTransfer } };
  }
  return { detail };
}
