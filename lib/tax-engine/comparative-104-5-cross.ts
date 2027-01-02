/**
 * §104⑤ **크로스 엔진 조정 레이어** — 부동산(§94①1·2호) ↔ 기타자산(§94①4호) 합산.
 *
 * 계획서: `docs/00-pm/cross-engine-104-5-real-estate-other-asset.plan.md` **C-2** (v1.1)
 *
 * ── 왜 별도 레이어인가 ─────────────────────────────────────────────────
 * 「소득세법」 §104⑤ 본문은 「해당 과세기간에 §94①**1호ㆍ2호 및 제4호**에서 규정한 자산을
 * **둘 이상 양도**하는 경우 … 다음 각 호의 금액 중 **큰 것**」이라 부동산과 기타자산을 원래
 * 한 덩어리로 본다. 그런데 부동산 엔진(`transfer-tax-aggregate`)과 주식 엔진
 * (`stock-transfer-aggregate`)이 분리돼 있어 **교차 조합에는 §104⑤이 전혀 적용되지 않는다**
 * (실측 과소 **25,680,000** — 계획서 §3).
 *
 * 두 엔진은 서로 import할 수 없고(서브엔진 순환 금지) 부동산 `propertyType`에 기타자산이
 * 없다. ⇒ **두 엔진 결과 위에 얹히는 순수 함수**로 해결한다.
 *
 * ## 🔒 이 함수가 **재계산하지 않는 것**
 *
 * §104⑤2호를 전면 재계산하지 **않는다**. 같은 호라도 **세율이 입력에 의존**하기 때문이다:
 *   · §104①2호 「40%(**주택 등은 60%**)」  · §104①1호 「§55①(**분양권은 60%**)」
 *   · §104⑦ **후단 MAX**(단기세율과 비교 — 보유기간 의존)
 * 부동산 정본이 버킷 대표의 `rateInput`을 통째로 실어 보내는 이유가 그것이다
 * (`transfer-tax-aggregate-helpers.ts:528·624`). 계획서 §5-A **F-1**.
 *
 * ⇒ **세율이 「호」만으로 확정되는 호만** 한 버킷으로 재합산하고, 나머지 호의 2호 세액은
 *   **각 엔진이 낸 값을 그대로 받는다**(`otherClausesTax`).
 *   해당하는 호는 **§104①8호·9호**(동일 별표)와 **§104①1호**(§55① 누진)다 —
 *   1호는 「분양권 60%」 예외가 있으나 각 엔진의 `clause1Bucket*`이 **이미 배제한 값**을 주므로
 *   이 레이어에 도달하는 1호는 순수 누진뿐이다(C-3a).
 *
 * ## floor 규약 — **9호 방식(통합 표 1회 floor)** 으로 고정
 *
 * 부동산 8호는 `floor(base×r) − d` **+** `floor(base×0.1)`로 **2회** 절사하고, 주식 9호는
 * `floor(base×(r+0.1)) − d`로 **1회**다. 실측상 6케이스 중 **3건에서 1원**이 갈린다
 * (부동산 과세표준은 천원 절사가 없다 — `transfer-tax.ts:643`).
 * ⇒ 법문 §104①**8호·9호가 동일한 별표**를 쓰고 그 표가 「기저액 + 초과액 × 세율」 **단일
 *   산식**이므로 **1회 floor가 법문에 충실**하다. 부동산의 2-floor는 「누진 + 가산」 분해
 *   구현의 부산물이다. 계획서 **F-5**.
 *   `calculateProgressiveTax`(`tax-utils.ts`)가 정확히 그 규약이다.
 *
 * ⚠️ **각 엔진의 §104⑤은 건드리지 않는다**(계획서 F-2 — 이관 삭제). 그래서 기존 anchor는
 *   전건 불변이고, floor 차이는 **이 크로스 경로에서만** 나타난다.
 */
import { calculateProgressiveTax } from "./tax-utils";
import { applyClause168_2 } from "./stock-transfer/stock-transfer-helpers";

/** 이 레이어가 읽는 브래킷 최소 구조 — 부동산 `TaxBracket`·주식 정적 표 **양쪽**과 호환된다 */
type Bracket = readonly { max?: number | null; rate: number; deduction: number }[];

/**
 * §104⑤ 본문 괄호 — 「감면액이 있는 경우에는 해당 **감면세액을 차감한 세액이 더 큰 경우의
 * 산출세액**을 말한다」.
 *
 * ⚠️ **호마다 값이 다르다.** 감면세액은 산출세액에 비례해 계산되므로(조특법 §90①
 * 「산출세액 × 감면소득금액 / 양도소득금액」) 1호를 택했을 때와 2호를 택했을 때가 다르다.
 * **단일 값으로 받으면 양쪽에서 같은 값을 빼게 되어 비교가 무의미해진다** — 그래서 두 값을
 * 받는다. 감면이 없으면 `{ ifClause1: 0, ifClause2: 0 }`.
 *
 * 호출자(엔진)가 자기 감면 로직으로 두 시나리오를 계산해 넘긴다 — §133 유형별 한도 capping은
 * 이 레이어가 알 수 없다. 계획서 **F-4**.
 */
export interface Cross1045Reduction {
  ifClause1: number;
  ifClause2: number;
}

/**
 * §104⑤ 본문 후단 **8호·9호 의제**만 반영한 **조정액** — 1호 비교는 하지 않는다.
 *
 * 완전한 §104⑤(1호·2호 MAX)을 내려면 반대편 엔진의 **과세표준 합계·산출세액**까지 필요한데,
 * 그건 사용자가 4개 숫자를 옮겨 적어야 한다(계획서 §5-B **G-3**). 반면 조정액은
 * **8호 과세표준 1칸**이면 나온다 — 9호는 이 엔진이 안다.
 *
 * ⚠️ **1호가 이기는 경우를 놓친다**(G-5). 다만 8호·9호가 있으면 +10%p가 붙어 2호가 커지므로
 *   누락 위험이 4개 숫자 오입력 위험보다 낮다고 판단했다. **UI 문구에 그 한계를 적어야 한다.**
 * ⚠️ 조정액에 **귀속이 없다**(G-4) — §104⑤은 전체 산출세액을 하나로 정하므로 부동산 몫인지
 *   주식 몫인지 정해지지 않는다. ⇒ **세액에 반영하지 말고 안내로만** 쓴다.
 */
export interface Cross1045Adjustment {
  /** 사용자가 입력한 부동산 §104①8호 과세표준 */
  clause8TaxBase: number;
  /** 이 신고의 §104①9호 과세표준 */
  clause9TaxBase: number;
  /** 8호·9호를 **합산**했을 때의 세액 */
  merged89Tax: number;
  /** 따로 계산했을 때의 합 (= 현행 단순합) */
  separate89Tax: number;
  /** `merged89Tax − separate89Tax` — 「동일한 자산으로 보아」 늘어나는 세액 */
  adjustment: number;
}

/**
 * 8호·9호 의제 조정액만 계산한다. **둘 중 하나라도 0이면 `undefined`**
 * (합칠 대상이 없으면 조정도 없다).
 */
export function computeCross89Adjustment(args: {
  clause8TaxBase: number;
  clause9TaxBase: number;
  nbl89Brackets: Bracket;
}): Cross1045Adjustment | undefined {
  const { clause8TaxBase, clause9TaxBase, nbl89Brackets } = args;
  if (clause8TaxBase <= 0 || clause9TaxBase <= 0) return undefined;

  const merged89Tax = calculateProgressiveTax(clause8TaxBase + clause9TaxBase, nbl89Brackets);
  const separate89Tax =
    calculateProgressiveTax(clause8TaxBase, nbl89Brackets) +
    calculateProgressiveTax(clause9TaxBase, nbl89Brackets);

  return {
    clause8TaxBase,
    clause9TaxBase,
    merged89Tax,
    separate89Tax,
    adjustment: merged89Tax - separate89Tax,
  };
}

export interface Cross1045Input {
  /** §104⑤**1호**용 — 부동산 + 기타자산 **전체** 양도소득과세표준 합계 */
  totalTaxBase: number;
  /**
   * §104①**1호**(§55① 일반 누진) 버킷 과세표준 — **부동산** 쪽. 없으면 0.
   *
   * 예규가 2호의 「자산별」을 「**각 호별로 합산한 자산**」으로 확정했으므로 **1호끼리도 합산
   * 대상**이다(기획재정부 재산세제과-536). 8호·9호와 달리 §104⑤ **본문 후단의 의제**가 아니라
   * **본문 그 자체**라 조건이 없다.
   *
   * ⚠️ 8호·9호는 이름만으로 출처가 정해지지만(8호=부동산·9호=기타자산) **1호는 양쪽에 다 있어**
   *   출처를 이름에 담는다 — 합쳐서 받으면 「따로 계산했을 때」를 낼 수 없다.
   *
   * 🔒 **분양권은 여기 들어오면 안 된다.** 호는 1호이나 세율이 단일 60%라 기본누진으로 재계산하면
   *   대폭 과소가 된다(실측 62,720,000). 각 엔진의 `clause1Bucket*`이 이미 배제한 값이다.
   */
  realEstateClause1TaxBase: number;
  /** §104①**1호** 버킷 과세표준 — **기타자산**(§94①4호) 쪽. 없으면 0 */
  otherAssetClause1TaxBase: number;
  /** §104①**8호**(부동산 비사업용 토지) 과세표준. 없으면 0 */
  clause8TaxBase: number;
  /** §104①**9호**(비사업용 토지 과다소유법인 주식) 과세표준. 없으면 0 */
  clause9TaxBase: number;
  /**
   * §104⑤**2호** 중 **1호·8호·9호를 뺀** 나머지 호의 산출세액 합.
   * 각 엔진이 이미 낸 값을 그대로 넣는다 — 이 레이어는 재계산하지 않는다(F-1).
   *
   * ⚠️ 부동산 쪽 출처는 **`calculatedTaxByGroups`(§104⑤2호)**이지 `calculatedTax`가 아니다 —
   *   후자는 이미 1호와 MAX를 취한 값이라 여기 넣으면 **비교가 두 번** 걸린다.
   */
  otherClausesTax: number;
  /**
   * 영 §168② 차감액 — 주식 엔진이 다목 산출세액을 한도로 정한 금액. 위 세액은 모두 차감 전이고,
   * 1호·2호 중 큰 금액을 고른 뒤 한 번 뺀다(다종목 엔진 `sumClause168_2Deductions`와 같은 순서).
   */
  clause168_2Deducted?: number;
  /** 감면세액(호별). 생략 시 감면 없음 */
  reduction?: Cross1045Reduction;
  /**
   * §104⑤ 본문 후단 «8호 및 9호의 자산은 **동일한 자산으로 보고**»를 적용하는가. **생략하면 적용**(현행).
   *
   * 후단은 **2018.1.1. 양도분부터**다(법률 제15225호 부칙). 그 전 과세기간이면 8호·9호는 **별개의 자산**이라
   * 2호가 둘을 **따로** 계산한 값의 합(`separate89Tax`)을 쓴다. 시기 판정은 호출부가 한다
   * (`data/sec104-5-latter-clause-era.ts` — 이 엔진은 날짜를 모른다). 계획서 `transfer-104-5-latter-clause-start-date.plan.md` Q-2.
   */
  merge89AsSameAsset?: boolean;
  /**
   * §104⑤ 본문 **감면 괄호** — «감면세액을 차감한 세액이 더 큰 경우의 산출세액»으로 1호·2호를 고르는가. **생략하면 적용**(현행).
   *
   * 괄호는 **2020.1.1. 양도분부터**다(법률 제16834호 부칙 제2조②). 그 전 과세기간이면 감면 전 산출세액이 더 큰 쪽을 고른다
   * (그 세액에 감면을 적용한다). 시기 판정은 호출부가 한다(`data/sec104-5-reduction-parenthesis-era.ts`).
   */
  reductionParenthesisApplies?: boolean;
  /** §55① 기본누진 8구간 — 세율 데이터는 **매개변수로 주입**한다(두 엔진 미의존) */
  basicBrackets: Bracket;
  /** §104①8호·9호 표(= 기본세율 + 10%p) */
  nbl89Brackets: Bracket;
}

export interface Cross1045Result {
  /** §104⑤1호 — 과세표준 합계액 × §55① */
  clause1Tax: number;
  /** §104⑤2호 — `otherClausesTax` + **1호 합산 세액** + 8호·9호 합산 세액 */
  clause2Tax: number;
  /** §104①1호 버킷을 **양쪽 합산**해 계산한 세액 */
  merged1Tax: number;
  /** 1호를 **따로** 계산했을 때의 합 — 현행 대비 조정액 산출용 참고값 */
  separate1Tax: number;
  /** 8호·9호를 **합산**했을 때의 세액 — `merge89Applied`가 false면 2호에 쓰이지 않는 참고값이다 */
  merged89Tax: number;
  /** 후단 8호·9호 동일자산 의제를 2호에 적용했는가(false = 2018.1.1. 전 과세기간 — 별개 자산) */
  merge89Applied: boolean;
  /**
   * 8호·9호를 **따로** 계산했을 때의 합 — 「현행(교차 미적용)」 대비 조정액 산출용 참고값.
   * `merged89Tax − separate89Tax`가 8호·9호 의제로 늘어나는 세액이다.
   */
  separate89Tax: number;
  /** 감면 괄호를 적용해 비교했는가(false = 2020.1.1. 전 과세기간 — 감면 전 산출세액 MAX) */
  reductionParenthesisApplied: boolean;
  /** 채택된 호(괄호 적용 시 감면 차감 후 비교, 아니면 감면 전 비교) */
  applied: "clause1" | "clause2";
  /** 채택된 호의 **산출세액**(감면 차감 전 — 법문이 「산출세액을 말한다」로 정한다). 영 §168② 차감이 있으면 차감 후 금액 */
  calculatedTax: number;
  /** 영 §168② 차감액 — 차감이 있을 때만 싣는다 */
  clause168_2Deducted?: number;
}

/**
 * 두 엔진 결과 위에서 §104⑤ 1호·2호를 다시 내고 MAX를 취한다.
 *
 * - **2호** = `otherClausesTax` + `f_기본(부동산1호 + 기타1호)` + `f₈₉(clause8 + clause9)`
 * - **1호** = `f_기본누진(totalTaxBase)`
 * - **MAX** — 비교는 **감면세액 차감 후**로 하고, 반환은 **채택된 호의 산출세액**이다
 *   (§104⑤ 본문 괄호: 「… 차감한 세액이 더 큰 경우의 **산출세액**을 말한다」).
 *
 * ⚠️ **8호·9호가 모두 0이면** 이 레이어가 재계산할 것이 없다 — 그래도 1호 비교는 유효하므로
 *   그대로 계산한다(1호가 이길 수 있다).
 */
export function computeCross1045(input: Cross1045Input): Cross1045Result {
  const {
    totalTaxBase,
    realEstateClause1TaxBase,
    otherAssetClause1TaxBase,
    clause8TaxBase,
    clause9TaxBase,
    otherClausesTax,
    clause168_2Deducted = 0,
    reduction = { ifClause1: 0, ifClause2: 0 },
    basicBrackets,
    nbl89Brackets,
    merge89AsSameAsset = true,
    reductionParenthesisApplies = true,
  } = input;

  const merged89Tax = calculateProgressiveTax(clause8TaxBase + clause9TaxBase, nbl89Brackets);
  const separate89Tax =
    calculateProgressiveTax(clause8TaxBase, nbl89Brackets) +
    calculateProgressiveTax(clause9TaxBase, nbl89Brackets);

  // §104①1호 버킷 — **양쪽을 합쳐 §55① 누진 1회**. 8호·9호와 달리 「의제」가 아니라 본문이다.
  const merged1Tax = calculateProgressiveTax(
    realEstateClause1TaxBase + otherAssetClause1TaxBase,
    basicBrackets,
  );
  const separate1Tax =
    calculateProgressiveTax(realEstateClause1TaxBase, basicBrackets) +
    calculateProgressiveTax(otherAssetClause1TaxBase, basicBrackets);

  // 8호·9호: 후단 시행(2018.1.1.) 후 = 합산 1회, 전 = 별개의 자산이라 각자 계산
  const clause2Tax = otherClausesTax + merged1Tax + (merge89AsSameAsset ? merged89Tax : separate89Tax);
  const clause1Tax = calculateProgressiveTax(totalTaxBase, basicBrackets);

  // 감면 차감 후 비교 — 같은 값을 빼면 순서가 불변이므로 **호별 감면세액**이어야 의미가 있다.
  const net1 = reductionParenthesisApplies ? clause1Tax - reduction.ifClause1 : clause1Tax;
  const net2 = reductionParenthesisApplies ? clause2Tax - reduction.ifClause2 : clause2Tax;
  const applied: "clause1" | "clause2" = net1 > net2 ? "clause1" : "clause2";
  const grossTax = applied === "clause1" ? clause1Tax : clause2Tax;
  // 차감이 없으면 10원 미만 절사도 하지 않는다 — 종전 값 그대로
  const credit = clause168_2Deducted > 0 ? applyClause168_2(grossTax, true, clause168_2Deducted) : undefined;

  return {
    clause1Tax,
    clause2Tax,
    merged1Tax,
    separate1Tax,
    merged89Tax,
    merge89Applied: merge89AsSameAsset,
    reductionParenthesisApplied: reductionParenthesisApplies,
    separate89Tax,
    applied,
    calculatedTax: credit?.calculatedTax ?? grossTax,
    ...(credit ? { clause168_2Deducted: credit.deducted } : {}),
  };
}
