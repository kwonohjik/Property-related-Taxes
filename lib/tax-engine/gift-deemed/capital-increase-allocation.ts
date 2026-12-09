/**
 * (8b) 증자에 따른 이익의 증여 (§39) — cap-table 다수증자·다증여자 배분.
 *
 * equity-delta 방식: 주주별 지분 자산 증감(delta)이 곧 증여재산가액이고(부의 이전 zero-sum),
 * 증여자별 분할은 손해비례(증여자 손해 ÷ 총손해)로 배분한다.
 * 이는 교재 호별 산식(§29②1~5: 실권주÷실권주총수·지분비율·균등㉯)과 대수적으로 동치이며
 * (손해 ∝ 인수신주이므로 손해비례 = 인수신주비례), 유형 추론 없이 case-independent하게 6사례를 재현한다.
 *
 * 증자후 1주당 평가가액(㉯) = [(증자전평가×증자전총주식) + (인수가×실제 증가주식)] ÷ (증자전총 + 증가)
 *   - 실제 증가주식 = Σ 인수신주(subscribedShares). 검증내역·증여재산가액 모두 실제 ㉯ 사용.
 */
import { GIFT } from "../legal-codes";
import { computeWeightedPerShare, isSmallShareholder, meetsRatioThreshold } from "./capital-helpers";
import { capTableShareholderOfTaxedCorpExcluded } from "./taxpayer-gate";
import { jointLiabilityExemptForDeemedType } from "./taxpayer-gate";
import { deemedOfferingKeepsExclusion } from "./capital-increase";
import { capitalIncreaseLawDateEcho } from "./capital-increase";
import { capitalIncreaseAbsoluteThreshold } from "./capital-increase";
import { belowThresholdReason } from "./capital-increase";
import { dupExclusionAppliesToDeemedType } from "./dup-exclusion";
import { safeMultiply, safeMultiplyThenDivide } from "../tax-utils";
import type {
  CapShareholder,
  CapitalIncreaseAllocationInput,
  CapitalIncreaseAllocationResult,
  DonationSplit,
} from "./types";

// §29②2·4 금액기준 — 증여일 2004.1.1. 전 1억원·그 뒤 3억원(`capitalIncreaseAbsoluteThreshold` 단일 소스)
const perPairThresholdNotice = (threshold: number) =>
  `기준금액(${threshold === 300_000_000 ? "3억원" : "1억원"})은 증여자·수증자별로 판정했습니다 (${GIFT.CI_THRESHOLD_PER_PAIR})`;

/** 주주의 실권주수 = max(0, 당초배정 − 본인 당초배정분 인수) */
function forfeitedBy(s: CapShareholder): number {
  const ownSubscribed = s.subscribedShares - (s.reallocatedShares ?? 0);
  return Math.max(0, s.entitledShares - ownSubscribed);
}

/**
 * 「상증법」§39② 1인 의제 — `imputedIds`에 속한 증여자 행들을 입력 순서상 첫 행 자리에 합친다.
 * 값은 단순 합(총액 불변)이고, 합친 행의 `excludedReason`은 합계가 0일 때만 남긴다.
 */
function mergeSmallShareholderDonors(rows: DonationSplit[], smallIds: Set<string>): DonationSplit[] {
  const targets = rows.filter((r) => smallIds.has(r.donorId));
  if (targets.length < 2) return rows; // 「**2명 이상**인 경우」 — 이 조가 유일한 판정 지점이다
  const value = targets.reduce((a, r) => a + r.value, 0);
  const mergedRow: DonationSplit = {
    beneficiaryId: targets[0].beneficiaryId,
    donorId: targets[0].donorId,
    value,
    excludedReason: value > 0 ? undefined : targets.find((r) => r.excludedReason)?.excludedReason,
    imputedSmallShareholderIds: targets.map((r) => r.donorId),
  };
  let placed = false;
  const out: DonationSplit[] = [];
  for (const r of rows) {
    if (!smallIds.has(r.donorId)) {
      out.push(r);
      continue;
    }
    if (!placed) {
      out.push(mergedRow);
      placed = true;
    }
  }
  return out;
}

export function calcCapitalIncreaseAllocation(
  input: CapitalIncreaseAllocationInput,
): CapitalIncreaseAllocationResult {
  const { preIssuePrice: pre, newSharePrice: priceIn, shareholders, direction, issuerGainCorporateTaxed } = input;
  const preTotal = shareholders.reduce((a, s) => a + s.preShares, 0);
  const issuedActual = shareholders.reduce((a, s) => a + s.subscribedShares, 0);

  // ㉯ 실제 증자후 1주당 평가가액 (BigInt floor)
  const perShareAfter = computeWeightedPerShare(pre, preTotal, priceIn, issuedActual);

  // 주주별 지분 자산 증감 (검증내역) — delta = 증자후평가 − 증자전평가 − 납입대금
  const byShareholder = shareholders.map((s) => {
    const preValuation = safeMultiply(s.preShares, pre);
    const paidIn = safeMultiply(s.subscribedShares, priceIn);
    const postValuation = safeMultiply(s.preShares + s.subscribedShares, perShareAfter);
    return { id: s.id, name: s.name, preValuation, paidIn, postValuation, delta: postValuation - preValuation - paidIn };
  });

  const donors = byShareholder.filter((b) => b.delta < 0); // 손해 본 자(증여자)
  const totalLoss = donors.reduce((a, b) => a + -b.delta, 0);
  const totalGain = byShareholder.reduce((a, b) => (b.delta > 0 ? a + b.delta : a), 0);

  // 실권처리(②⑤) 발생 여부 = 총실권주 > 총재배정 → 30%·3억 게이트 적용
  const totalForfeit = shareholders.reduce((a, s) => a + forfeitedBy(s), 0);
  const totalRealloc = shareholders.reduce((a, s) => a + (s.reallocatedShares ?? 0), 0);
  const hasForfeitProcessing = totalForfeit > totalRealloc;
  // 차액(|㉯−㉰|) ≥ 증자후가 30% (per-share, 수증자 무관)
  // §29②2호 가목 — 저가 나목(실권처리)의 기준선 ㉯는 「증자전의 지분비율대로 **균등하게
  //   증자하는 경우의 증가주식수**」 기준이다. 실권주가 소멸해 실제 증가분이 줄면 실제 ㉯가
  //   높게 잡혀 차액이 부풀고, 게이트가 **한 방향으로만** 헐거워져 법정 미과세가 과세된다.
  //   Σ`entitledShares`가 곧 균등증자 가정 증가주식수라 새 입력 없이 구할 수 있다.
  // ⚠️ 고가는 그대로 둔다 — §29②4호의 비율 요건은 「제3호 **나목의 가액**의 100분의 30 이상」
  //   이고 그 나목 산식은 「증자에 의하여 증가한 주식수」(실제)다. 한 값으로 묶어 고치면 고가가 깨진다.
  const perShareForRatio =
    direction !== "high" && hasForfeitProcessing
      ? computeWeightedPerShare(pre, preTotal, priceIn, shareholders.reduce((a, s) => a + s.entitledShares, 0))
      : perShareAfter;
  // 「100분의 30」 임계는 절사하지 않는다 — 절사는 게이트를 통과시키는 쪽으로만 작동해 과다과세다.
  const perShareDiff = Math.abs(perShareForRatio - priceIn);
  const ratioMet = meetsRatioThreshold(perShareDiff, perShareForRatio);

  // §39①: 저가발행(1호) 가목(재배정)·다목(제3자배정)·라목(초과배정)은 특수관계 요건 없음.
  //        나목(실권주 미배정=실권처리)·고가발행(2호)만 특수관계인 요구.
  const relationGateApplies = direction === "high" || hasForfeitProcessing;

  const relatedSets = new Map(shareholders.map((s) => [s.id, new Set(s.relatedTo ?? [])]));
  // 「상증법」§39① 괄호 — **주권상장법인이** 자본시장법 §9⑦ 모집방법으로 배정한 몫은 「배정」에서 제외된다.
  //   한 증자에 공모 배정과 특정 배정이 섞일 수 있어 **주주별 행**으로 판정한다.
  //   ⚠️ 「주권상장법인이」는 **AND 조건**이다 — 비상장법인의 모집방법 배정은 제외 대상이 아니다(과소과세 차단).
  //      `isListed`는 여기서만 쓰이고 ㉯(`perShareAfter`)에는 접촉하지 않는다 — 안 C 유지(위 타입 주석).
  //   ⚠️ 간주모집(「상증령」§29③ · 자시령 §11③)은 제외가 취소되므로 normal과 같이 과세된다 —
  //      단, §29③ 신설(2016.2.5.) 전 증여일이면 제외가 **유지**된다(#37 · 단건 #5와 같은 술어).
  //      종전에는 cap-table에 증여일이 없어 이 시기 축이 걸리지 않았다(2016.2.4. 사안 300,000,000 과세 실측).
  const keepsDeemedExclusion = deemedOfferingKeepsExclusion(input.giftDate);
  const absoluteThreshold = capitalIncreaseAbsoluteThreshold(input.giftDate);
  const publicOfferingIds = new Set(
    input.isListed === true
      ? shareholders
          .filter(
            (s) =>
              s.allocationMethod === "public_offering" ||
              (s.allocationMethod === "deemed_public_offering" && keepsDeemedExclusion),
          )
          .map((s) => s.id)
      : [],
  );
  const splits: DonationSplit[] = [];
  const perBeneficiary: CapitalIncreaseAllocationResult["perBeneficiary"] = [];

  /** 손해비례 배분 + floor 잔액 흡수(마지막 증여자가 잔액 흡수 — 누적 −1 차단) */
  function splitByLoss(amount: number): number[] {
    let assigned = 0;
    return donors.map((d, i) => {
      const raw =
        i === donors.length - 1 ? amount - assigned : safeMultiplyThenDivide(amount, -d.delta, totalLoss);
      assigned += raw;
      return raw;
    });
  }

  /** `amount`를 `weights` 비례로 나눈다 — floor 잔액은 마지막 양수 가중치 행이 흡수(누적 −1 차단) */
  function splitByWeights(amount: number, weights: number[]): number[] {
    const sum = weights.reduce((a, w) => a + w, 0);
    const last = weights.findLastIndex((w) => w > 0);
    let assigned = 0;
    return weights.map((w, i) => {
      const raw = i === last ? amount - assigned : safeMultiplyThenDivide(amount, w, sum);
      assigned += raw;
      return raw;
    });
  }

  const shareholderById = new Map(shareholders.map((s) => [s.id, s]));

  // 「상증법」§2 9호·§4의2①·③ — 수증자가 **영리법인**이면 증여세 납세의무자가 아니다.
  //   ⚠️ 이익 자체를 부정하는 것이 아니다 — 그 금액은 「법인세법 시행령」§89⑥이 §39·§29②를
  //      준용해 계산하는 익금으로 그대로 쓰인다. ⇒ `byShareholder`·`reconciliation`(zero-sum)은
  //      **보존**하고 과세분(`value`)만 0으로 둔다.
  //   ⚠️ 「영리법인이면 항상 0」이 아니다 — §4의2②(명의신탁)·§4의2④ 단서(§45의3~§45의5)는 예외이고
  //      각자의 엔진이 다룬다. 이 축은 **§39 경로에 한정**한다.
  const forProfitCorpIds = new Set(shareholders.filter((s) => s.isCorporate === true).map((s) => s.id));

  // 「상증법」§39② — 「**제1항제1호를 적용할 때** 이익을 증여한 자가 … 소액주주로서 2명 이상인
  //   경우에는 이익을 증여한 소액주주가 **1명인 것으로 보고 이익을 계산한다**」
  //   「상증령」§29⑤ — 「발행주식총수등의 100분의 1**미만** … 액면가액의 합계액이 3억원 **미만**」
  //
  // ⚠️ **저가(제1항제1호) 한정**이다. 법문이 적용 대상을 제1항제1호로 못박고 있고, 고가(제2호)에서는
  //    증여자가 「신주를 인수한 자」로 사람 자체가 바뀐다. 범위를 넓히면 근거 없는 병합이 된다.
  // ⚠️ **총액은 바뀌지 않는다.** §29② 각 호 산식에 「증여자 수」가 들어가지 않고 증여자측 수량은
  //    전부 주식수의 합(실권주 총수·특수관계인의 실권주수)이라, N명을 1명으로 보아도 합이 같다.
  //    ⇒ **행** 병합은 요건 판정·게이트를 모두 거친 뒤 합치는 자리에서만 한다. 게이트보다 앞서
  //       합치면 각자에 대해 따로 판정해야 할 특수관계·공모·영리법인 축이 뭉개진다.
  //    ⇒ 단, 3억 금액기준은 증여자·수증자 쌍별 판정이라(아래 `unitOf`) 이 집합을 **한 증여자로** 묶어 판정한다.
  // ⚠️ 액면가액 합계 **미입력은 「소액주주 아님」**이다 — 요건 입증 없이 의제할 수 없다(타입 주석).
  //   ℹ️ 「2명 이상인 경우」 요건은 이 집합이 아니라 `mergeSmallShareholderDonors`가 **단독으로**
  //      판정한다. 양쪽에 두면 한쪽이 죽은 조건이 되어 뮤테이션에서 구별력 0으로 측정된다
  //      (S2 SURVIVED로 실측 — 여기서 `>= 2`를 `>= 1`로 바꿔도 헬퍼 가드가 그대로 막았다).
  const smallShareholderDonorIds =
    direction === "high"
      ? new Set<string>()
      : new Set(
          donors
            .filter((d) => {
              const s = shareholderById.get(d.id);
              return (
                s !== undefined &&
                s.faceValueSum !== undefined && // 미입력 = 요건 미입증 (타입이 이 가드를 강제한다)
                isSmallShareholder({ ownedShares: s.preShares, totalShares: preTotal, faceValueSum: s.faceValueSum })
              );
            })
            .map((d) => d.id),
        );

  for (const b of byShareholder) {
    if (b.delta <= 0) continue; // 이익 본 자만 수증자
    const forProfitCorpOut = forProfitCorpIds.has(b.id); // §4의2①·③ 납세의무자 아님
    // 「상증법」§4의2④ — 법인세가 부과된 영리법인의 **주주등**에는 증여세를 부과하지 아니한다.
    //   ①③과 **수범자가 다르다**(①③=수증자 자신이 법인 / ④=그 법인의 주주등).
    //   요건 ㉡(주주등 여부)은 **명부에서 읽는다** — `preShares > 0`. 행별 토글을 만들면
    //   명부와 모순되는 답이 가능해진다(`capTableShareholderOfTaxedCorpExcluded` JSDoc).
    const shareholderOfTaxedCorpOut = capTableShareholderOfTaxedCorpExcluded(
      issuerGainCorporateTaxed,
      shareholderById.get(b.id)?.preShares ?? 0,
    );

    // 「상증법」§39①1호 **가·다·라목** 몫을 나목 몫과 가른다 — 국세청 재산세과-60(2010.2.1.)은
    //   「일부는 재배정하고 나머지는 실권처리한 경우 증여이익을 **각각 산정하여 합산**」한다고 한다.
    //   · 가목(실권주 배정)·다목(제3자 직접배정)·라목(초과배정) — 법문에 **특수관계 문언이 없고**,
    //     「상증령」§29②1호에는 **기준금액 규정 자체가 없다**.
    //   · 나목(실권주 미배정) — §29②2호가 30%·3억 기준금액을 두고, 법문이 특수관계인을 요건으로 한다.
    //   가·다·라목분 = (㉯ − 인수가) × 배정받은 신주수 = §29②1호 가목 산식 그 자체다.
    //
    // 고가(§39①2호)는 「그 실권주를 **배정받은 자**가 인수함으로써 **그의 특수관계인인 포기자**가 얻은 이익」이라
    //   배정받은 자가 **증여자**다 ⇒ 가목분은 수증자 행이 아니라 **증여자(재배정 인수자) 행**의 재배정 실권주수로
    //   가른다. 「상증령」§29②3호 산식이 곧 그 귀속이다:
    //   (인수가 − ㉯) × 포기자의 실권주수 × (특수관계인이 인수한 실권주수 ÷ 실권주 총수) — 기준금액 없음.
    //   특수관계는 아래 `relationExcluded`가 증여자별로 거른다(가목도 요건이다). 손해비례로 나누면 재배정을
    //   인수하지 않은 증여자에게 가목분이 새어 특수관계 판정이 뒤바뀐다(anchor `[CT-S39-HIGH-MOK-2]`).
    //   고가 혼합을 직접 다룬 해석례는 없다 — 법문 + 집행기준 39-29-7 + 재산세과-60(저가 「각각 산정 합산」)
    //   으로 분해했다(사용자 결정 2026-09-29).
    //
    // 상한(`min(…, delta)`)이 없으면 나목분이 음수가 되고 그 음수가 게이트에 걸려 사라지면서
    //   **게이트가 세액을 늘린다** — 저가 `[CT-S39-MOK-CAP]` · 고가 `[CT-S39-HIGH-MOK-CAP]`.
    const perShareGain = perShareAfter - priceIn;
    let rawRealloc: number[];
    if (direction === "high") {
      const donorRealloc = donors.map((d) => shareholderById.get(d.id)?.reallocatedShares ?? 0);
      // b는 명부 행에서 나왔다 — 조회는 항상 성공한다
      const forfeitedByBeneficiary = forfeitedBy(shareholderById.get(b.id) as CapShareholder);
      const formula = safeMultiplyThenDivide(
        safeMultiply(-perShareGain, forfeitedByBeneficiary),
        donorRealloc.reduce((a, r) => a + r, 0),
        totalForfeit,
      );
      rawRealloc = splitByWeights(Math.min(formula, b.delta), donorRealloc);
    } else {
      const reallocShares = shareholderById.get(b.id)?.reallocatedShares ?? 0;
      const reallocGain =
        reallocShares > 0 && perShareGain > 0
          ? Math.min(safeMultiply(perShareGain, reallocShares), b.delta)
          : 0;
      rawRealloc = splitByLoss(reallocGain);
    }
    const forfeitGain = b.delta - rawRealloc.reduce((a, v) => a + v, 0); // 나목분(§29②2호·4호)
    // 나목분 배분 가중치 — 저가는 손해비례(포기자 손해 ∝ 실권주수). 고가는 「상증령」§29②4호의
    //   「신주인수를 포기한 주주의 특수관계인이 인수한 신주수」 = **자기 몫으로 인수한 신주수**(인수 − 재배정)다.
    //   손해비례로 나누면 일부 재배정 혼합에서 이미 가목(§29②3호)으로 귀속한 재배정 손해가 가중치에 다시
    //   들어가 재배정 인수자에게 나목분이 쏠린다(실측: 갑→을 227,748,341 · 호별 손계산 200,016,000 —
    //   사용자 결정 2026-12-04). 재배정이 없으면 손해 ∝ 자기 몫 인수라 두 가중치가 같다(순수 나목·교재 사례 불변).
    const rawForfeit =
      direction === "high"
        ? splitByWeights(
            forfeitGain,
            donors.map((d) => {
              const s = shareholderById.get(d.id);
              return (s?.subscribedShares ?? 0) - (s?.reallocatedShares ?? 0);
            }),
          )
        : splitByLoss(forfeitGain);
    // 특수관계는 **대칭**이다 — 「상증법」§2제10호 후단 「이 경우 본인도 특수관계인의 특수관계인으로
    //   본다」(2012~2015는 「국세기본법」§2제20호 후단, 그 전 「상증령」§29①도 「인수하거나 인수하지
    //   아니한 자와 … 관계에 있는 자」로 양 당사자 어느 쪽 기준이든 성립). 수증자 행에 증여자를 적든
    //   증여자 행에 수증자를 적든 **같은 사실의 기재**다. 누가 수증자인지는 delta가 나와야 정해지므로
    //   입력 시점에 행을 고를 수 없다(#44·#53 — 종전에는 수증자 행만 읽어 400,000,000이 0이 됐다).
    const isRelatedTo = (donorId: string) =>
      (relatedSets.get(b.id)?.has(donorId) ?? false) || (relatedSets.get(donorId)?.has(b.id) ?? false);

    // 기준금액(3억) 게이트(§29②2호 다목·4호) — 판정 대상은 **특수관계인 몫으로 가중한 뒤의 금액**이다.
    //   종전에는 분할 **전** `b.delta`로 봐서 비특수관계 증여자 몫까지 합산됐고,
    //   `b.delta ≥ 특수관계 가중액`이 항상 성립하므로 오차가 **게이트가 헐거워지는 한 방향**으로만 났다.
    // 판정 단위 = **증여자·수증자 쌍**(사용자 결정 2026-12-03). 명문·직접 해석례는 없다. 국세청은 「신주인수권을
    //   포기한 자가 2인 이상인 때에는 그 포기한 자 1인별로 계산」(서면4팀-1495 · 재삼46014-1833 — 1833은 금액
    //   기준을 「증여자 기준 vs 수증자 누적」으로 물은 질의)해 왔다. §39② 소액주주 2명 이상은 **1명으로 보고**
    //   계산하므로 한 단위로 묶는다(저가 한정 — `smallShareholderDonorIds`가 고가에서 비어 있다).
    //   종전에는 수증자 1명의 특수관계 증여자 몫을 모두 합쳐 판정했다(각 2.14억 두 명 → 428,000,000 과세).
    const smallUnit = smallShareholderDonorIds.size >= 2; // `mergeSmallShareholderDonors`의 「2명 이상」과 같은 판정
    const unitOf = (donorId: string) => (smallUnit && smallShareholderDonorIds.has(donorId) ? "§39②" : donorId);
    // §43② · 영 §32의4 4호 — 3억 금액기준만 1년 이내 같은 호 선행 이익을 더해 판정한다(비율은 건별 · 과세는
    //   당해 이익 — #19). 쌍 단위이므로 **그 증여자에게서 받은 것만** 그 쌍에 더한다.
    // ⚠️ 판정 금액은 `rawForfeit`(마지막 증여자가 floor 잔액을 흡수)가 아니라 **단위 손해비례 그 자체의 floor**다.
    //   잔액 흡수분으로 판정하면 사실관계가 같은 두 증여자 중 **행 순서상 마지막** 쪽만 1원 차로 3억을
    //   넘는다(실측: 각 299,999,999.5원 → 한쪽만 300,000,000 과세, 순서를 바꾸면 반대쪽). 잔액은 과세액
    //   배분에만 쓰고 기준금액 판정에는 쓰지 않는다.
    const priorByDonor = shareholderById.get(b.id)?.priorSameClauseGainByDonor ?? {};
    const unitLoss = new Map<string, number>(); // 단위의 특수관계 증여자 손해 합
    const unitPrior = new Map<string, number>();
    for (const d of donors) {
      const u = unitOf(d.id);
      if (isRelatedTo(d.id)) unitLoss.set(u, (unitLoss.get(u) ?? 0) + -d.delta);
      unitPrior.set(u, (unitPrior.get(u) ?? 0) + (priorByDonor[d.id] ?? 0));
    }
    const unitAmount = (u: string) =>
      safeMultiplyThenDivide(forfeitGain, unitLoss.get(u) ?? 0, totalLoss) + (unitPrior.get(u) ?? 0);
    // 특수관계가 없는 증여자 쌍은 기준금액을 따질 대상이 아니다 — 사유는 「특수관계 부재」가 맞다
    //   (종전 수증자 합산에서는 관계 있는 몫이 3억을 넘으면 게이트가 열려 이 행이 「특수관계 부재」로 표시됐다).
    const gatedOutFor = (donorId: string) =>
      hasForfeitProcessing && !ratioMet && isRelatedTo(donorId) && unitAmount(unitOf(donorId)) < absoluteThreshold;

    const byDonor: DonationSplit[] = donors.map((d, i) => {
      // §39① 적용 제외 — 제외 대상은 **배정 행위**이므로 「배정받은 자」 행으로 판정한다.
      //   저가(§39①1호): 「그 실권주를 **배정받은 자**가 배정받음으로써 얻은 이익」 ⇒ 배정받은 자 = 수증자
      //   고가(§39①2호): 「그 실권주를 **배정받은 자**가 인수함으로써 **그의 특수관계인인 포기자**가
      //                   얻은 이익」 ⇒ 배정받은 자 = **증여자**(인수자), 이익을 얻는 자와 다른 사람이다.
      //   종전에는 양쪽 다 수증자 행으로 조회해 고가에서 판정 주체가 뒤바뀌어 있었다(양방향 오류 —
      //   배정받은 자에 표시하면 제외 미발동으로 과다과세, 포기자에 표시하면 근거 없이 0원).
      const publicOfferingOut = publicOfferingIds.has(direction === "high" ? d.id : b.id);
      const isRelated = isRelatedTo(d.id);
      const relationExcluded = relationGateApplies && !isRelated;
      const gatedOut = gatedOutFor(d.id);
      // 가·다·라목분은 저가에서 특수관계·기준금액 어느 게이트도 받지 않는다.
      //   고가 가목분은 기준금액만 받지 않는다 — 특수관계는 §39①2호 가목의 요건이다.
      const taxableRealloc =
        publicOfferingOut || forProfitCorpOut || shareholderOfTaxedCorpOut || (direction === "high" && relationExcluded)
          ? 0
          : rawRealloc[i];
      const taxableForfeit =
        publicOfferingOut || forProfitCorpOut || shareholderOfTaxedCorpOut || gatedOut || relationExcluded
          ? 0
          : rawForfeit[i];
      const value = taxableRealloc + taxableForfeit;
      const excludedReason = forProfitCorpOut
        ? `영리법인 수증자 — 증여세 납세의무자가 아님 (${GIFT.FOR_PROFIT_CORP_NOT_TAXPAYER})`
        : publicOfferingOut
          ? "주권상장법인의 유가증권 모집방법 배정 — §39① 적용 제외"
        : shareholderOfTaxedCorpOut
          ? `법인세가 부과된 영리법인의 주주등 — 증여세 미부과 (${GIFT.SHAREHOLDER_OF_TAXED_CORP_EXEMPTION})`
        : value > 0
          ? undefined
          : gatedOut
            ? belowThresholdReason(absoluteThreshold, "증자후가 30%")
            : relationExcluded
              ? direction === "high"
                ? "특수관계 부재(§39①2호)"
                : "특수관계 부재(§39①1호나목)"
              : undefined;
      return { beneficiaryId: b.id, donorId: d.id, value, excludedReason };
    });

    // §39② 1인 의제 — 소액주주 증여자 행들을 **대표 1행**으로 합친다(합계 불변).
    const merged = mergeSmallShareholderDonors(byDonor, smallShareholderDonorIds);
    splits.push(...merged);
    perBeneficiary.push({ beneficiaryId: b.id, total: merged.reduce((a, r) => a + r.value, 0), byDonor: merged });
  }

  return {
    type: "capital_increase_allocation",
    perShareAfter,
    perBeneficiary,
    byShareholder,
    reconciliation: { totalGain, totalLoss, balanced: totalGain === totalLoss },
    // 「상증법」§4의2⑥ 단서 — §39는 배제 열거의 「제35조부터 제39조까지」에 든다(조건 없음)
    donorJointLiabilityExempt: jointLiabilityExemptForDeemedType("capital_increase_allocation"),
    dupExclusionApplies: dupExclusionAppliesToDeemedType("capital_increase_allocation"),
    splits,
    ...(hasForfeitProcessing && !ratioMet ? { thresholdPerPairNotice: perPairThresholdNotice(absoluteThreshold) } : {}),
    ...capitalIncreaseLawDateEcho(input.giftDate),
  };
}
