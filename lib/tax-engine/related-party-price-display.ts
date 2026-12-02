/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — **표시 문구 정본** (순수 함수 · 부동산 결과 카드·신고서·계산 내역서·PDF 공용)
 *
 * 계획서: `docs/01-plan/features/related-party-price-adjustment.plan.md` §4.5 · Q-10 (PR-5)
 * 값은 전부 엔진 echo(`TransferTaxResult.relatedPartyPriceAdjustment` = leaf `RelatedPartyPriceAdjustment`)이고 여기서 새로 계산하지 않는다
 * (표시 드리프트 방지). 한국어 풀어쓰기 — 변수 약어·`floor()` 금지, 숫자 옆에 변수명 라벨. 유불리·절감 표현을 쓰지 않는다.
 * echo 가 없는 결과(조정을 쓰지 않았거나 옛 이력)는 아무것도 그리지 않는다.
 */
import { RELATED_PARTY_PRICE } from "./legal-codes/related-party-price";
import type { RelatedPartyPriceAdjustment, RelatedPartySide } from "./related-party-price-adjustment";
import { UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE } from "./related-party-price-notices";

export interface RelatedPartyPriceEcho {
  sale?: RelatedPartyPriceAdjustment;
  purchase?: RelatedPartyPriceAdjustment;
}

/** 근거 조문 이름 — 호 단위 한 줄 (§96③2호의 가목·나목 구분은 2026.1.1. 시행분부터라 2017~2025 양도분에도 맞도록 호까지만 쓴다) */
const BASIS_LAW: Record<NonNullable<RelatedPartyPriceAdjustment["basis"]>, string> = {
  "96_3_1": RELATED_PARTY_PRICE.SEC96_3_CLAUSE1,
  "96_3_2_ga": RELATED_PARTY_PRICE.SEC96_3_CLAUSE2,
  "163_10_1": RELATED_PARTY_PRICE.DECREE163_10_CLAUSE1,
  "163_10_2": RELATED_PARTY_PRICE.DECREE163_10_CLAUSE2,
};

const won = (n: number): string => n.toLocaleString("ko-KR");

export interface RelatedPartyPriceStep {
  label: string;
  amount: number;
  note?: string;
  lawRef?: string;
}

export interface RelatedPartyPriceSideView {
  side: RelatedPartySide;
  /** 「양도가액」 · 「취득가액」 */
  priceLabel: string;
  /** 카드·PDF 소제목 — 「양도가액 조정」 · 「취득가액 조정」 */
  title: string;
  applied: boolean;
  /** 조정값 */
  adjustedPrice: number;
  /** 거래대가(조정 전) */
  contractPrice: number;
  /** 적용 시 우변 — 「거래대가 1,000,000,000 − 증여재산가액 350,000,000」 */
  rhs?: string;
  /** 적용 시 한 줄 산식 — 「양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000」 */
  formula?: string;
  /** 근거 조문 — 적용 시 호 단위 */
  law?: string;
  /** 미적용 한 줄 — 「조정하지 않음 — …」 (모름이면 「확인 필요」 포함) */
  statusLine?: string;
  /** 확인 필요 — 결과 `warnings` 가 같은 사실을 「확인이 필요한 사항」으로 이미 보여 준다. 적용(나목 모름)일 수도 있다 */
  needsConfirmation: boolean;
  /** 「모름」 하나만으로 조정하지 않음 — 카드가 statusLine 대신 「모름으로 선택해 조정하지 않았습니다」 한 줄을 쓴다. 적용이거나 다른 사유가 함께 있으면 false */
  unknownOnly: boolean;
  /** 접힘 상세 — 시가·차액·공제·증여재산가액(최종 「조정 후」 줄은 산식과 겹쳐 뺀다) */
  steps: RelatedPartyPriceStep[];
  /** 적용 조문 목록 */
  laws: string[];
}

function rhsOf(a: RelatedPartyPriceAdjustment): string | undefined {
  const c = `거래대가 ${won(a.contractPrice)}`;
  switch (a.basis) {
    case "96_3_1":
      return `법인세법 §52에 따른 시가 ${won(a.marketValue)} (거래대가 ${won(a.contractPrice)}을 시가로 대체)`;
    case "96_3_2_ga":
      return `${c} − 증여재산가액 ${won(a.giftAmount)}`;
    case "163_10_1":
      return `${c} + 증여재산가액 ${won(a.giftAmount)}`;
    case "163_10_2":
      return `${c} + 법인세법 §67 소득처분 금액 ${won(a.disposalAdjustment)}`;
    default:
      return undefined;
  }
}

/** 미적용 한 줄 — 모름은 leaf 문구를 그대로 쓴다(확인 필요 포함). 나머지는 사유 그대로 */
function statusLineOf(a: RelatedPartyPriceAdjustment, priceLabel: string): string | undefined {
  if (a.status === "applied") return undefined;
  const msg = a.message ?? "요건 미충족";
  return `${priceLabel}은 거래대가 ${won(a.contractPrice)} 그대로입니다. ${msg}`;
}

/** 「모름」 선택 자체가 미적용 사유인 코드 */
const UNKNOWN_ONLY_CODES: ReadonlySet<string> = new Set(["justifiable_reason_unknown", "corp_disposition_unknown", "gift_taxed_unknown"]);

export function relatedPartySideView(a: RelatedPartyPriceAdjustment | undefined): RelatedPartyPriceSideView | undefined {
  if (!a) return undefined;
  const priceLabel = a.side === "sale" ? "양도가액" : "취득가액";
  const applied = a.status === "applied";
  const rhs = applied ? rhsOf(a) : undefined;
  const lastIdx = a.breakdown.length - 1;
  // 적용 시 마지막 줄은 「조정 후 …」 결과 줄이라 위 산식과 겹친다 — 접힘 상세에서는 뺀다
  const steps = (applied ? a.breakdown.slice(0, Math.max(0, lastIdx)) : a.breakdown).map((b) => ({
    label: b.label,
    amount: b.amount,
    ...(b.note ? { note: b.note } : {}),
    ...(b.lawRef ? { lawRef: b.lawRef } : {}),
  }));
  return {
    side: a.side,
    priceLabel,
    title: `${priceLabel} 조정`,
    applied,
    adjustedPrice: a.adjustedPrice,
    contractPrice: a.contractPrice,
    ...(rhs ? { rhs, formula: `${priceLabel} ${won(a.adjustedPrice)} = ${rhs}` } : {}),
    ...(applied && a.basis ? { law: BASIS_LAW[a.basis] } : {}),
    ...(statusLineOf(a, priceLabel) ? { statusLine: statusLineOf(a, priceLabel) } : {}),
    needsConfirmation: a.needsConfirmation,
    unknownOnly:
      !applied &&
      a.needsConfirmation &&
      UNKNOWN_ONLY_CODES.has(a.notAppliedCode ?? "") &&
      !(a.message ?? "").includes(UNRELATED_CORP_DISPOSITION_UNKNOWN_MESSAGE),
    steps,
    laws: a.appliedLaws,
  };
}

/** 양도측 → 취득측 순서. echo 가 없거나 두 쪽 모두 비면 빈 배열 */
export function relatedPartyPriceViews(echo: RelatedPartyPriceEcho | undefined): RelatedPartyPriceSideView[] {
  if (!echo) return [];
  return [relatedPartySideView(echo.sale), relatedPartySideView(echo.purchase)].filter(
    (v): v is RelatedPartyPriceSideView => v !== undefined,
  );
}

/**
 * 신고서·계산 내역서가 읽는 **양도가액** — 조정이 적용됐으면 조정값, 아니면 폼 값(fallback)을 그대로.
 * 엔진은 route 가 치환한 값으로 계산하지만 신고서·명세서 단건 경로는 폼의 거래대가를 읽어 양도가액 칸이 조정 전 값으로 보였다(PR-4 브라우저 확인).
 * 취득가액 칸은 「양도가액 − 양도차익 − 필요경비」 역산이라 이 값이 맞으면 함께 맞는다.
 */
export function relatedPartySaleDisplayPrice(echo: RelatedPartyPriceEcho | undefined, fallback: number): number {
  const sale = echo?.sale;
  return sale?.status === "applied" ? sale.adjustedPrice : fallback;
}
