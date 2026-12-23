/**
 * 다주택 중과 가산율 완화(「소득세법」 §104⑧ · 2027~2028년 양도 · 부칙 §14② 2026.5.10.~12.31. 양도) — 완화 대상인지 **모르는** 주택의 병기 세액.
 *
 * 시행령이 없어 대상 여부를 사용자가 답한다. 모르면 원칙 세율로 계산하고(계획서 Q-1), 모르는 주택을 모두 «완화 대상»으로 바꿔
 * **같은 계산을 한 번 더** 돌린 세액을 함께 보인다. 세율 차이만 더하는 근사는 쓰지 않는다 — 비교과세 · 기본공제 배분 · 감면이 함께 움직인다.
 */
import { TRANSFER } from "./legal-codes";
import { TRANSFER_AMENDMENT_2027 as LAW } from "./legal-codes/transfer-amendment-2027";
import { isRetroSurchargeReliefPeriod, resolveSurchargeReliefAnswer, resolveSurchargeReliefRate, type SurchargeReliefAnswer } from "./data/multi-house-surcharge-rate-history";
import type { Amendment2027Notice } from "./data/amendment-2027-notice";
import type { TransferTaxInput } from "./types/transfer.types";

export interface SurchargeReliefReference {
  /** 소득세 결정세액 */
  determinedTax: number;
  localIncomeTax: number;
  /** 총 납부세액(지방소득세 · 가산세 포함) */
  totalTax: number;
}

/** 같은 ⑦ 호의 완화 · 비완화 주택을 따로 계산했다는 고지(계획서 Q-9) */
export const SURCHARGE_RELIEF_RATE_SPLIT_NOTICE =
  `${LAW.SURCHARGE_RELIEF} — 같은 과세기간에 양도한 중과 주택 중 일부만 가산율 완화 대상입니다. 이 계산은 과세표준을 합산하지 않고 ` +
  `가산율별로 따로 계산해 더했습니다. ${TRANSFER.COMPARATIVE_TAXATION} 2호는 제7항만 인용하고 제8항은 인용하지 않으며, 해석례가 아직 없습니다 — 확인 필요.`;

/**
 * 한 신고 안에서 2026년 양도 중과 주택의 신고 시기 답이 갈린다는 고지(부칙 §14②). 확정신고는 그 해 양도분 전부를 한 번에 신고하므로 답이 같아야
 * 하지만, 2027년 초의 예정신고처럼 자산마다 다른 경우도 있어 막지 않고 알린다.
 */
export function filedAnswersDifferNotice(
  records: readonly { item: ReliefFacts & { propertyLabel?: string }; result: { surchargeEcho?: { reliefHouse?: SurchargeReliefAnswer } } }[],
): string | undefined {
  const asked = records.filter(
    (r) => r.result.surchargeEcho?.reliefHouse !== undefined && isRetroSurchargeReliefPeriod(r.item.transferDate) && !houseSurchargeOf(r.item) && r.item.surchargeReliefHouse !== "no",
  );
  const answerOf = (i: ReliefFacts) => i.filedFrom2027 ?? "unknown";
  if (new Set(asked.map((r) => answerOf(r.item))).size < 2) return undefined;
  const word = { yes: "예", no: "아니오", unknown: "모름" } as const;
  const list = asked.map((r, i) => `${r.item.propertyLabel ?? `자산 ${i + 1}`} 「${word[answerOf(r.item)]}」`).join(", ");
  return (
    `「2027.1.1. 이후에 예정신고 또는 확정신고를 합니까」의 답이 자산마다 다릅니다(${list}). 2027년에 확정신고를 하면 2026년에 예정신고한 자산도 함께 신고하므로 ` +
    `모두 「예」입니다(${LAW.SURCHARGE_RELIEF_RETRO}). 이 계산은 자산마다 답한 대로 가산율을 적용했습니다 — 확인 필요.`
  );
}

/** 판정 메뉴의 세율 영향 카드 · 설명문 결론이 함께 쓰는 문장. 「아님」이면 원칙 가산율뿐이라 없다. */
export function surchargeReliefSentence(
  answer: SurchargeReliefAnswer,
  transferDate: Date,
  type: "multi_house_2" | "multi_house_3plus",
): string | null {
  const rate = resolveSurchargeReliefRate(transferDate, type);
  if (rate === null || answer === "no") return null;
  const pct = `${Math.round(rate * 100)}%p`;
  if (isRetroSurchargeReliefPeriod(transferDate))
    return answer === "yes"
      ? `대통령령으로 정하는 주택이고 2027.1.1. 이후 예정신고 또는 확정신고를 한다고 답해 완화 가산율 ${pct}로 판정했습니다(${LAW.SURCHARGE_RELIEF_RETRO}). 대상 주택을 정하는 시행령은 아직 공포되지 않았습니다 — 확인 필요.`
      : `대통령령으로 정하는 주택을 2027.1.1. 이후 예정신고 또는 확정신고하면 가산율이 ${pct}입니다(${LAW.SURCHARGE_RELIEF_RETRO}). 두 요건을 모두 확인하지 못해 원칙 가산율로 판정했습니다 — 시행령 미공포, 확인 필요.`;
  return answer === "yes"
    ? `대통령령으로 정하는 주택(${LAW.SURCHARGE_RELIEF})이라고 답해 완화 가산율 ${pct}로 판정했습니다. 대상 주택을 정하는 시행령은 아직 공포되지 않았습니다 — 확인 필요.`
    : `대통령령으로 정하는 주택이면 가산율이 ${pct}입니다(${LAW.SURCHARGE_RELIEF}). 완화 대상인지 알 수 없어 원칙 가산율로 판정했습니다 — 시행령 미공포, 확인 필요.`;
}

type ReliefFacts = Pick<TransferTaxInput, "transferDate" | "surchargeReliefHouse" | "filedFrom2027" | "oneHouseUnitRole" | "appurtenantHouseVerdict">;

const houseSurchargeOf = (i: ReliefFacts) =>
  i.oneHouseUnitRole === "appurtenant_land" ? i.appurtenantHouseVerdict?.houseSurcharge : undefined;

/** 이 자산의 완화 여부(주택 · 신고 요건을 합친 답) — 부수토지 카드는 짝 주택이 받은 판정의 답이다. */
export function surchargeReliefAnswerOf(i: ReliefFacts): SurchargeReliefAnswer {
  const house = houseSurchargeOf(i);
  return house ? (house.reliefHouse ?? "unknown") : resolveSurchargeReliefAnswer(i.transferDate, i.surchargeReliefHouse, i.filedFrom2027);
}

/** 답을 모르는 자산을 «완화 대상»으로 바꾼 입력 — 답한 자산은 그대로 둔다. */
export function assumeSurchargeRelief<T extends ReliefFacts>(i: T): T {
  if (surchargeReliefAnswerOf(i) !== "unknown") return i;
  const house = houseSurchargeOf(i);
  // 완화 기간 · 세율 가산이 아니면 판정에 `reliefHouse`가 없다 — 카드에 새로 만들지 않는다.
  if (house && house.reliefHouse === undefined) return i;
  return {
    ...i,
    surchargeReliefHouse: "yes" as const,
    filedFrom2027: "yes" as const,
    ...(house ? { appurtenantHouseVerdict: { ...i.appurtenantHouseVerdict!, houseSurcharge: { ...house, reliefHouse: "yes" as const } } } : {}),
  };
}

/** 자산이 여럿인 신고 — 완화 고지에 어느 자산의 답인지 붙인다(답이 섞이면 «적용했다»와 «모른다»가 함께 나온다). */
export function labeledReliefNotices(
  records: readonly { item: { propertyLabel?: string }; result: { lawChangeNotices?: Amendment2027Notice[] } }[],
): (Amendment2027Notice[] | undefined)[] {
  if (records.length < 2) return records.map((r) => r.result.lawChangeNotices);
  const labelsOf = (id: string) => [
    ...new Set(records.flatMap((r) => (r.item.propertyLabel && r.result.lawChangeNotices?.some((n) => n.id === id) ? [r.item.propertyLabel] : []))),
  ];
  return records.map((r) =>
    r.result.lawChangeNotices?.map((n) => {
      const labels = n.id === "surcharge_relief" || n.id === "surcharge_relief_applied" ? labelsOf(n.id) : [];
      return labels.length > 0 ? { ...n, text: `${labels.join(", ")}: ${n.text}` } : n;
    }),
  );
}

export const hasUnansweredSurchargeRelief = (r: { lawChangeNotices?: readonly Amendment2027Notice[] }): boolean =>
  r.lawChangeNotices?.some((n) => n.id === "surcharge_relief") === true;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const REFERENCE_LEAD = " 완화 대상으로 계산하면";

/**
 * 병기 세액을 결과와 고지 문장에 싣는다 — 문장은 화면 네 곳과 PDF가 함께 쓰므로 여기 한 곳에서만 만든다.
 * 다시 부르면 앞서 실은 금액을 바꾼다(가산세 기준을 다시 구하는 route). 완화해도 세액이 같으면(단기세율이 이긴 경우 등) 확인할 것이 없어 고지를 뺀다.
 */
export function withSurchargeReliefReference<
  T extends {
    lawChangeNotices?: Amendment2027Notice[];
    surchargeReliefReference?: SurchargeReliefReference;
    determinedTax?: number;
    localIncomeTax?: number;
    totalTax?: number;
    /** 겸용 결과 */
    total?: { determinedTax: number; localTax: number; totalPayable: number };
  },
>(r: T, reference: SurchargeReliefReference): T {
  const { determinedTax, localIncomeTax, totalTax } = reference;
  // 셋 다 같을 때만이다 — 소득세가 전액 감면돼 결정세액이 0으로 같아도 지방소득세 · 가산세는 달라질 수 있다.
  const unchanged =
    determinedTax === (r.determinedTax ?? r.total?.determinedTax) &&
    localIncomeTax === (r.localIncomeTax ?? r.total?.localTax) &&
    totalTax === (r.totalTax ?? r.total?.totalPayable);
  if (unchanged) {
    const { surchargeReliefReference: _none, lawChangeNotices, ...rest } = r;
    const kept = lawChangeNotices?.filter((n) => n.id !== "surcharge_relief");
    return { ...rest, ...(kept?.length ? { lawChangeNotices: kept } : {}) } as T;
  }
  return {
    ...r,
    surchargeReliefReference: { determinedTax, localIncomeTax, totalTax },
    lawChangeNotices: r.lawChangeNotices?.map((n) =>
      n.id === "surcharge_relief"
        ? { ...n, text: `${n.text.split(REFERENCE_LEAD)[0]}${REFERENCE_LEAD} 결정세액 ${won(determinedTax)}, 지방소득세 ${won(localIncomeTax)}, 총 납부세액 ${won(totalTax)}입니다.` }
        : n,
    ),
  };
}
