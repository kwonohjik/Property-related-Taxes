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
import { isPublicRentalLandRetroPeriod, PUBLIC_RENTAL_LAND } from "./public-rental-land-reduction";
import type { PublicRentalLandResult } from "./public-rental-land-reduction";
import { LOCAL_PENALTY_NATIONAL_INPUT_NOTICE } from "./transfer-tax-local-income-penalty";
import type { LocalIncomePenaltyDetail } from "./transfer-tax-local-income-penalty";
import type { TransferTaxInput } from "./types/transfer.types";

export interface SurchargeReliefReference {
  /** 소득세 결정세액 */
  determinedTax: number;
  localIncomeTax: number;
  /** 총 납부세액(지방소득세 · 가산세 포함) */
  totalTax: number;
}

/** 병기 문장이 완화 가정 결과에서 읽는 사실 — 토지 감면을 어느 규정으로, 지방소득세 가산세를 어떤 가정으로 계산했는가 */
interface ReferenceFacts {
  publicRentalLandDetail?: PublicRentalLandResult;
  /** 다건은 자산 합계(숫자)라 `properties`에서 읽는다 */
  localIncomePenalty?: LocalIncomePenaltyDetail | number;
}
type ReferenceResult = SurchargeReliefReference &
  ReferenceFacts & { filingUnitLocalIncomePenalty?: LocalIncomePenaltyDetail; properties?: readonly ReferenceFacts[] };

/** 같은 ⑦ 호의 완화 · 비완화 주택을 따로 계산했다는 고지(계획서 Q-9) */
export const SURCHARGE_RELIEF_RATE_SPLIT_NOTICE =
  `${LAW.SURCHARGE_RELIEF} — 같은 과세기간에 양도한 중과 주택 중 일부만 가산율 완화 대상입니다. 이 계산은 과세표준을 합산하지 않고 ` +
  `가산율별로 따로 계산해 더했습니다. ${TRANSFER.COMPARATIVE_TAXATION} 2호는 제7항만 인용하고 제8항은 인용하지 않으며, 해석례가 아직 없습니다 — 확인 필요.`;

/**
 * SR1225-30 — 같은 ⑦ 호의 중과 주택이 가산율 개정 시행일(2021.6.1.) 전후로 갈려 따로 계산했다는 고지(사용자 결정 Q-16).
 * 저장소가 인용한 국세청 기준-2018-법령해석재산-0098은 이 경우를 다루지 않는다(본문 미확인) — 확인 필요로 남긴다.
 */
export const SURCHARGE_ERA_RATE_SPLIT_NOTICE =
  `${TRANSFER.SURCHARGE} — 같은 과세기간에 양도한 중과 주택의 가산율이 양도일에 따라 다릅니다(2021.5.31. 이전 10·20%p, 2021.6.1. 이후 20·30%p). ` +
  "이 계산은 과세표준을 합산하지 않고 가산율별로 따로 계산해 더했습니다. " +
  `${TRANSFER.COMPARATIVE_TAXATION} 2호 단서는 동일한 호의 세율이 적용되면 합산하도록 정하지만, 가산율이 과세기간 도중에 바뀐 경우를 다룬 해석례를 확인하지 못했습니다 — 확인 필요.`;

const RATE_SPLIT_SENTENCE = "이 계산은 과세표준을 합산하지 않고 가산율별로 따로 계산해 더했습니다.";
/**
 * SR1225-85 — 합산에서 §104⑤1호(전체 누진)가 채택되면 가산율별 계산 고지의 문장을 바꾼다. 고지를 없애지는 않는다 —
 * 합산 방식이 달라지면 채택 호가 바뀔 수 있다. `SURCHARGE_RELIEF_RATE_SPLIT_NOTICE` · `SURCHARGE_ERA_RATE_SPLIT_NOTICE` 둘 다 같은 문장을 쓴다.
 */
export function rateSplitNoticeAfterComparison(
  notice: string,
  comparedTaxApplied: "groups" | "general" | "none",
  decidedAfterReduction: boolean,
): string {
  if (comparedTaxApplied !== "general") return notice;
  const groups = `가산율별로 따로 계산해 더한 세액(${TRANSFER.COMPARATIVE_TAXATION} 2호)`;
  const general = "과세표준을 모두 합산한 누진세액(같은 항 1호)";
  return notice.replace(
    RATE_SPLIT_SENTENCE,
    decidedAfterReduction
      ? `${groups}과 비교했고, 감면세액을 차감한 세액은 ${general}이 더 커서 그 금액을 적용했습니다(같은 항 본문 괄호).`
      : `${groups}과 비교했으나 ${general}이 더 커서 그 금액을 적용했습니다.`,
  );
}

/** 신고 시기 답이 감면율을 정하는 토지(조특법 §97의10 부칙 §59②)의 답 — 종전 규정을 골랐거나 요건을 갖추지 못했으면 신고 시기가 세액을 바꾸지 않아 없다. */
function landFiledAnswerOf(i: ReliefFacts): SurchargeReliefAnswer | undefined {
  if (!isPublicRentalLandRetroPeriod(i.transferDate)) return undefined;
  const row = i.reductions?.find((r) => r.type === PUBLIC_RENTAL_LAND);
  return row?.type === PUBLIC_RENTAL_LAND && row.buyerQualified === "yes" && row.applyAmended !== false ? (row.filedFrom2027 ?? "unknown") : undefined;
}

/**
 * 한 신고 안에서 2026년 양도 자산(중과 주택 · §97의10 토지)의 신고 시기 답이 갈린다는 고지(소득세법 부칙 §14② · 조특법 부칙 §59②). 확정신고는
 * 그 해 양도분 전부를 한 번에 신고하므로 답이 같아야 하지만, 2027년 초의 예정신고처럼 자산마다 다른 경우도 있어 막지 않고 알린다.
 */
export function filedAnswersDifferNotice(
  records: readonly { item: ReliefFacts & { propertyLabel?: string }; result: { surchargeEcho?: { reliefHouse?: SurchargeReliefAnswer } } }[],
): string | undefined {
  const asked = records.flatMap(({ item, result }) => {
    const isAskedHouse =
      result.surchargeEcho?.reliefHouse !== undefined && isRetroSurchargeReliefPeriod(item.transferDate) && !houseSurchargeOf(item) && item.surchargeReliefHouse !== "no";
    const answer = isAskedHouse ? (item.filedFrom2027 ?? "unknown") : landFiledAnswerOf(item);
    return answer ? [{ label: item.propertyLabel, answer }] : [];
  });
  if (new Set(asked.map((a) => a.answer)).size < 2) return undefined;
  const word = { yes: "예", no: "아니오", unknown: "모름" } as const;
  const list = asked.map((a, i) => `${a.label ?? `자산 ${i + 1}`} 「${word[a.answer]}」`).join(", ");
  return (
    `「2027.1.1. 이후에 예정신고 또는 확정신고를 합니까」의 답이 자산마다 다릅니다(${list}). 2027년에 확정신고를 하면 2026년에 예정신고한 자산도 함께 신고하므로 ` +
    `모두 「예」입니다(${LAW.SURCHARGE_RELIEF_RETRO} · ${LAW.PUBLIC_RENTAL_LAND_RETRO}). 이 계산은 자산마다 답한 대로 가산율·감면율을 적용했습니다 — 확인 필요.`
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

type ReliefFacts = Pick<TransferTaxInput, "transferDate" | "surchargeReliefHouse" | "filedFrom2027" | "oneHouseUnitRole" | "appurtenantHouseVerdict"> &
  Partial<Pick<TransferTaxInput, "reductions">>;

const houseSurchargeOf = (i: ReliefFacts) =>
  i.oneHouseUnitRole === "appurtenant_land" ? i.appurtenantHouseVerdict?.houseSurcharge : undefined;

/** 이 자산의 완화 여부(주택 · 신고 요건을 합친 답) — 부수토지 카드는 짝 주택이 받은 판정의 답이다. */
export function surchargeReliefAnswerOf(i: ReliefFacts): SurchargeReliefAnswer {
  const house = houseSurchargeOf(i);
  return house ? (house.reliefHouse ?? "unknown") : resolveSurchargeReliefAnswer(i.transferDate, i.surchargeReliefHouse, i.filedFrom2027);
}

/** 조특법 §97의10 감면 행의 신고 시기도 «예»로 — 확정신고는 그 해 양도분을 함께 신고한다. 「아니오」라고 답한 행은 그대로 둔다. */
function withLandFiledFrom2027<T extends ReliefFacts>(i: T): T {
  if (!i.reductions?.some((r) => r.type === PUBLIC_RENTAL_LAND && (r.filedFrom2027 ?? "unknown") === "unknown")) return i;
  return { ...i, reductions: i.reductions.map((r) => (r.type === PUBLIC_RENTAL_LAND && r.filedFrom2027 !== "no" ? { ...r, filedFrom2027: "yes" as const } : r)) };
}

/** 답을 모르는 자산을 «완화 대상»으로 바꾼 입력 — 2026년 양도분은 신고 시기도 «예»로 놓는다. 답한 자산은 그대로 둔다. */
export function assumeSurchargeRelief<T extends ReliefFacts>(input: T): T {
  const i = withLandFiledFrom2027(input);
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

/**
 * 자산이 여럿인 신고 — 완화 고지에 어느 자산의 답인지 붙인다(답이 섞이면 «적용했다»와 «모른다»가 함께 나온다).
 * 같은 항목이라도 문구가 다르면(단기세율이 이긴 주택 · 완화 세율을 쓴 주택) 그 문구에 해당하는 자산만 적는다. 이름은 이름 순이다.
 */
export function labeledReliefNotices(
  records: readonly { item: { propertyLabel?: string }; result: { lawChangeNotices?: Amendment2027Notice[] } }[],
): (Amendment2027Notice[] | undefined)[] {
  if (records.length < 2) return records.map((r) => r.result.lawChangeNotices);
  const labelsOf = (notice: Amendment2027Notice) =>
    [
      ...new Set(
        records.flatMap((r) =>
          r.item.propertyLabel && r.result.lawChangeNotices?.some((n) => n.id === notice.id && n.text === notice.text) ? [r.item.propertyLabel] : [],
        ),
      ),
    ].sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  return records.map((r) =>
    r.result.lawChangeNotices?.map((n) => {
      const labels = n.id === "surcharge_relief" || n.id === "surcharge_relief_applied" ? labelsOf(n) : [];
      return labels.length > 0 ? { ...n, text: `${labels.join(", ")}: ${n.text}` } : n;
    }),
  );
}

export const hasUnansweredSurchargeRelief = (r: { lawChangeNotices?: readonly Amendment2027Notice[] }): boolean =>
  r.lawChangeNotices?.some((n) => n.id === "surcharge_relief") === true;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 병기 금액 문장의 시작 — 크로스 합산 화면이 이 자리를 찾아 구분 문구를 넣는다(SR1225-81). */
export const REFERENCE_LEAD = " 완화 대상으로 계산하면";

const landRuleNotChosen = (r: ReferenceResult): boolean =>
  r.publicRentalLandDetail?.amendedNotChosen === true || r.properties?.some((p) => p.publicRentalLandDetail?.amendedNotChosen) === true;
const LAND_PRIOR_RULE_TEXT =
  ` 이 금액의 공공매입임대주택 건설용 토지(${LAW.PUBLIC_RENTAL_LAND}) 감면은 종전 규정(10%)으로 계산했습니다. 개정규정(15%)을 선택하면 달라집니다(${LAW.PUBLIC_RENTAL_LAND_RETRO}).`;
/** 답을 모르는 주택의 본 세액은 원칙 세율이라 국세와 지방이 갈리지 않는다 — 완화로 바꾼 계산에서 생긴 이 가정은 병기 문장이 밝힌다. 가산세가 0원이면 금액에 닿지 않아 뺀다. */
const localPenaltyFromNationalInput = (r: ReferenceResult): boolean =>
  [r.localIncomePenalty, r.filingUnitLocalIncomePenalty, ...(r.properties ?? []).map((p) => p.localIncomePenalty)].some(
    (d) => typeof d === "object" && d.total > 0 && d.assumptions.includes(LOCAL_PENALTY_NATIONAL_INPUT_NOTICE),
  );
/** SR1225-121 — 병기 계산이 같은 신고의 §97의10 토지 감면 행 신고 시기도 「예」로 본 경우(`withLandFiledFrom2027`) 그 가정을 밝힌다. */
const LAND_FILED_ASSUMED_TEXT = ` 같은 신고의 ${LAW.PUBLIC_RENTAL_LAND} 토지도 2027.1.1. 이후 신고한 것으로 보았습니다.`;
const LOCAL_PENALTY_TEXT =
  " 이 금액의 지방소득세 가산세는 입력한 당초 신고세액·기납부세액·미납세액의 지방소득세분을 그 금액의 10%로 보고 계산했습니다 — 확인 필요.";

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
>(
  r: T,
  reference: ReferenceResult,
  /** 병기 계산의 가정 전 입력(자산 · 비교 카드) — 신고 시기를 답하지 않은 §97의10 토지가 있으면 그 가정을 문장에 적는다(SR1225-121) */
  assumedFrom: readonly ReliefFacts[] = [],
): T {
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
        ? { ...n, text: `${n.text.split(REFERENCE_LEAD)[0]}${REFERENCE_LEAD} 결정세액 ${won(determinedTax)}, 지방소득세 ${won(localIncomeTax)}, 총 납부세액 ${won(totalTax)}입니다.${assumedFrom.some((i) => landFiledAnswerOf(i) === "unknown") ? LAND_FILED_ASSUMED_TEXT : ""}${landRuleNotChosen(reference) ? LAND_PRIOR_RULE_TEXT : ""}${localPenaltyFromNationalInput(reference) ? LOCAL_PENALTY_TEXT : ""}` }
        : n,
    ),
  };
}
