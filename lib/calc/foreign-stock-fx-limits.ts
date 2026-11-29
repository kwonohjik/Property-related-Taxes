/**
 * 국외주식 외화 환산 **입력 한도** 판정 — ⑧ validate · ⑫ Zod 공용 단일 소스.
 *
 * 엔진(`foreign-stock.ts` · `foreign-stock-carryover.ts`)은 외화 × 환율 [× 주식 수]를 공용 환산 leaf(`fx-krw.ts`)로 환산하고,
 * leaf는 외화액·환율 소수 4자리 초과 · 외화액 > 1e11 · 환율 > 1e7 · 환산 원화 안전 정수 초과를 `TaxCalculationError`로 던진다.
 * ⑫가 먼저 막지 않으면 route가 500을 내고, ⑧이 통과시키면 「UI 통과 ↔ API 400」 모순이다 → 두 층이 **이 함수 하나**를 부르고,
 * 이 함수는 엔진과 **같은 leaf 판정**(`fxViolation`)을 쓴다. 쌍(외화액·환율)의 구성은 엔진의 환산 호출과 1:1이다.
 *
 * ⚠️ 이 함수는 «한도»만 본다. 환율 미입력·0 이하·외화액 음수는 기존 필수 규칙(⑧ 필수 검증 · ⑫ `positive()`/`min(0)`)이 소유한다
 *    (쌍 중 하나가 양수가 아니면 건너뛴다 — 중복 오류 방지). 외화액 0은 엔진이 환산하지 않으므로(`toKrwUnlessZero`) 환율도 보지 않는다.
 * ⚠️ 필요경비·외국세는 **자기 환율로만** 환산한다 — «환율 비움 → 양도일 환율» 대체는 폐지됐다(사용자 결정 Q-2, 2026-11-28).
 *    필요경비 환율 «미입력» 판정은 아래 `foreignStockExpenseRateIssues`가 맡는다.
 */
import { fxViolation, type FxViolationTarget } from "@/lib/tax-engine/fx-krw";
import { sumForeignExactOrNull } from "@/lib/tax-engine/fx-krw";
import { TRANSFER_FOREIGN_RE } from "@/lib/tax-engine/legal-codes/transfer-foreign-realestate";
import { STOCK_FOREIGN } from "@/lib/tax-engine/legal-codes/stock";

/**
 * 외국납부세액 환율 미입력 — ⑧ 3단계 · ⑫ Zod 같은 문구. 환산일 근거는 소득세법 시행규칙 §60②
 * «외국납부세액의 원화환산은 외국세액을 납부한 때의 …기준환율» (KoreanLaw MCP 2026-11-29 · MST 286379).
 * 영 §178의5①은 «양도가액 및 필요경비»만 정한다 — 종전 «(§178의5)» 인용은 대상이 달랐다(UI 계획 UQ-5).
 */
export const FOREIGN_STOCK_FTC_RATE_REQUIRED =
  `납세일 기준환율을 입력하세요 — 외국세액을 납부한 때의 기준환율로 환산합니다 (${TRANSFER_FOREIGN_RE.RULE_60_2_FTC_FX_RATE})`;

/** 장기할부조건(소칙 §78③)인데 양도일 환율이 없을 때 — ⑧ 2단계 · ⑫ Zod 같은 문구 */
export const FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED =
  `양도일 기준환율을 입력하세요 — 장기할부조건이라 수령액 합계를 양도일 환율 1회로 환산합니다 (${TRANSFER_FOREIGN_RE.DECREE_178_5_2_INSTALLMENT})`;

export interface ForeignStockFxReceiptFacts {
  amountForeign?: number | undefined;
  exchangeRate?: number | undefined;
}

/** 사실만 받는다 — ④ body(⑧) · Zod 파싱 결과(⑫)의 같은 키를 그대로 넘긴다. 빈 칸 = `undefined`. */
export interface ForeignStockFxFacts {
  shareCount?: number | undefined;
  transferReceiptMode?: string | undefined;
  transferPriceMode?: string | undefined;
  perShareTransferPriceForeign?: number | undefined;
  totalTransferPriceForeign?: number | undefined;
  transferExchangeRate?: number | undefined;
  transferInstallmentReceipts?: readonly ForeignStockFxReceiptFacts[] | undefined;
  /**
   * 분할 수령이 장기할부조건인가 — 호출부(⑧⑫)가 같은 판정 함수(`foreignInstallmentJudgment`)로 채운다.
   * true면 엔진이 행별 환율 대신 «수령액 합계 × 양도일 환율»로 환산하므로 한도도 그 쌍으로 본다.
   */
  longTermInstallment?: boolean;
  perShareAcquisitionPriceForeign?: number | undefined;
  acquisitionExchangeRate?: number | undefined;
  capitalExpenditureForeign?: number | undefined;
  capitalExpenditureExchangeRate?: number | undefined;
  transferCostForeign?: number | undefined;
  transferCostExchangeRate?: number | undefined;
  hasForeignTax?: boolean | undefined;
  foreignTaxPaidForeign?: number | undefined;
  foreignTaxExchangeRate?: number | undefined;
  acquisitionCause?: string | undefined;
  donorPerShareAcquisitionPriceForeign?: number | undefined;
  donorAcquisitionExchangeRate?: number | undefined;
  donorCapitalExpenditureForeign?: number | undefined;
  donorCapitalExpenditureExchangeRate?: number | undefined;
}

export interface ForeignStockFxIssue {
  /** Zod 이슈 경로 — 분할 수령 행은 `["transferInstallmentReceipts", i, "amountForeign" | "exchangeRate"]` */
  path: (string | number)[];
  message: string;
}

/** 칸 이름 → 한국어 라벨 (메시지용) */
const LABEL: Record<string, string> = {
  perShareTransferPriceForeign: "1주당 양도가액 (외화)",
  totalTransferPriceForeign: "총 양도가액 (외화)",
  transferExchangeRate: "양도일 기준환율",
  perShareAcquisitionPriceForeign: "1주당 취득가액 (외화)",
  acquisitionExchangeRate: "취득일 기준환율",
  capitalExpenditureForeign: "자본적지출 (외화)",
  capitalExpenditureExchangeRate: "자본적지출 지출일 기준환율",
  transferCostForeign: "양도비 (외화)",
  transferCostExchangeRate: "양도비 지출일 기준환율",
  foreignTaxPaidForeign: "외국납부세액 (외화)",
  foreignTaxExchangeRate: "납세일 기준환율",
  donorPerShareAcquisitionPriceForeign: "증여자 1주당 취득가액 (외화)",
  donorAcquisitionExchangeRate: "증여자 취득일 기준환율",
  donorCapitalExpenditureForeign: "증여자 자본적지출 (외화)",
  donorCapitalExpenditureExchangeRate: "증여자 자본적지출 지출일 기준환율",
  shareCount: "양도 주식 수",
};

/** 이 판정이 지키는 칸 이름 전부 — ⑧↔⑫ 패리티 테스트의 완전성 가드가 격자 행이 모든 칸을 덮는지 대조한다 */
export const FOREIGN_STOCK_FX_FIELDS: readonly string[] = Object.keys(LABEL);

const positive = (v: number | undefined): v is number => v !== undefined && v > 0;

export function foreignStockFxIssues(f: ForeignStockFxFacts): ForeignStockFxIssue[] {
  const out: ForeignStockFxIssue[] = [];
  const seen = new Set<string>();
  /** 끝 인용 — 양도가액·취득가액·필요경비는 영 §178의5, 외국납부세액은 소칙 §60②(납부한 때 환율 · UQ-5) */
  const add = (path: (string | number)[], label: string, reason: string, cite: string) => {
    const message = `${label}: ${reason} (${cite})`;
    const key = `${path.join(".")}|${reason}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ path, message });
  };

  /** 쌍 하나 — 위반 대상 칸(amount/rate/quantity)으로 이슈를 돌린다 */
  const pair = (
    amount: number | undefined,
    rate: number | undefined,
    quantity: number | undefined,
    cells: { amount: (string | number)[]; rate: (string | number)[]; amountLabel: string; rateLabel: string },
    cite: string = STOCK_FOREIGN.SECTION_178_5_FX_RATE,
  ) => {
    if (!positive(amount) || !positive(rate)) return;
    const v = fxViolation(amount, rate, quantity ?? 1);
    if (!v) return;
    const target: FxViolationTarget = v.target;
    if (target === "rate") add(cells.rate, cells.rateLabel, v.reason, cite);
    else if (target === "quantity") add(["shareCount"], LABEL.shareCount, v.reason, cite);
    else add(cells.amount, cells.amountLabel, v.reason, cite);
  };

  const cell = (key: string) => ({
    amount: [key] as (string | number)[],
    amountLabel: LABEL[key],
  });
  const rateCell = (key: string) => ({ rate: [key] as (string | number)[], rateLabel: LABEL[key] });
  const cells = (amountKey: string, rateKey: string) => ({ ...cell(amountKey), ...rateCell(rateKey) });

  // ── 양도가액 (영 §178의5①·②) ──
  if ((f.transferReceiptMode ?? "single") === "installments" && f.longTermInstallment) {
    // 장기할부조건(영 §178의5②) — 엔진: toKrw(정확 십진 합, 양도일 환율). 행별 환율 칸은 쓰지 않는다(숨김·stale 값을 막지 않는다).
    const receipts = f.transferInstallmentReceipts ?? [];
    receipts.forEach((r, i) => {
      // 외화액 자릿수·상한은 행 칸에, 양도일 환율 자릿수·상한은 양도일 환율 칸에
      pair(r.amountForeign, f.transferExchangeRate, 1, {
        amount: ["transferInstallmentReceipts", i, "amountForeign"],
        rate: ["transferExchangeRate"],
        amountLabel: `${i + 1}번째 수령 수령액 (외화)`,
        rateLabel: LABEL.transferExchangeRate,
      });
    });
    const amounts = receipts.map((r) => r.amountForeign);
    if (amounts.every(positive)) {
      const total = sumForeignExactOrNull(amounts as number[]);
      if (total !== null) {
        pair(total, f.transferExchangeRate, 1, {
          amount: ["transferInstallmentReceipts"],
          rate: ["transferExchangeRate"],
          amountLabel: "수령액 합계 (외화)",
          rateLabel: LABEL.transferExchangeRate,
        });
      }
    }
  } else if ((f.transferReceiptMode ?? "single") === "installments") {
    (f.transferInstallmentReceipts ?? []).forEach((r, i) => {
      const n = `${i + 1}번째 수령`;
      pair(r.amountForeign, r.exchangeRate, 1, {
        amount: ["transferInstallmentReceipts", i, "amountForeign"],
        rate: ["transferInstallmentReceipts", i, "exchangeRate"],
        amountLabel: `${n} 수령액 (외화)`,
        rateLabel: `${n} 기준환율`,
      });
    });
  } else if ((f.transferPriceMode ?? "per_share") === "total") {
    pair(f.totalTransferPriceForeign, f.transferExchangeRate, 1, cells("totalTransferPriceForeign", "transferExchangeRate"));
  } else {
    pair(f.perShareTransferPriceForeign, f.transferExchangeRate, f.shareCount, cells("perShareTransferPriceForeign", "transferExchangeRate"));
  }

  // ── 취득가액 (영 §178의5① — 실가·시가 두 모드가 같은 칸) ──
  pair(f.perShareAcquisitionPriceForeign, f.acquisitionExchangeRate, f.shareCount, cells("perShareAcquisitionPriceForeign", "acquisitionExchangeRate"));

  // ── 필요경비 — 지출일 환율로만 (`foreign-stock.ts` STEP 4) ──
  pair(f.capitalExpenditureForeign, f.capitalExpenditureExchangeRate, 1, cells("capitalExpenditureForeign", "capitalExpenditureExchangeRate"));
  pair(f.transferCostForeign, f.transferCostExchangeRate, 1, cells("transferCostForeign", "transferCostExchangeRate"));

  // ── 외국납부세액 (소득세법 시행규칙 §60② — 납부한 때 환율) ──
  if (f.hasForeignTax) {
    pair(
      f.foreignTaxPaidForeign,
      f.foreignTaxExchangeRate,
      1,
      cells("foreignTaxPaidForeign", "foreignTaxExchangeRate"),
      TRANSFER_FOREIGN_RE.RULE_60_2_FTC_FX_RATE,
    );
  }

  // ── §97의2① 이월과세 — 증여자 취득가액 · 자본적지출 (선언한 종목만) ──
  if (f.acquisitionCause === "carryover_gift") {
    pair(
      f.donorPerShareAcquisitionPriceForeign,
      f.donorAcquisitionExchangeRate,
      f.shareCount,
      cells("donorPerShareAcquisitionPriceForeign", "donorAcquisitionExchangeRate"),
    );
    pair(
      f.donorCapitalExpenditureForeign,
      f.donorCapitalExpenditureExchangeRate,
      1,
      cells("donorCapitalExpenditureForeign", "donorCapitalExpenditureExchangeRate"),
    );
  }

  return out;
}

/**
 * 필요경비 지출일 환율 **미입력** 판정 — ⑧ validate(3단계) · ⑫ Zod 공용 단일 소스.
 *
 * 영 §178의5①은 필요경비를 «지출한 날» 기준환율로 환산하라고 하고, 양도일 환율로 대신할 근거 조문은 없다.
 * 사용자 결정 Q-2(2026-11-28): **금액 > 0이면 지출일 환율 필수** — 엔진은 대체 없이 leaf가 «환율 미입력 불가»로 던지므로
 * ⑧·⑫가 그 전에 같은 조건으로 막는다. 금액 0이면 환산하지 않으므로 묻지 않는다(화면도 그때 칸을 숨긴다).
 * 0 이하 환율은 기존 규칙(⑧ `checkExpenseRate` · ⑫ `positive()`)이 소유한다 — 여기선 «없음»만 본다.
 */
export function foreignStockExpenseRateIssues(f: ForeignStockFxFacts): ForeignStockFxIssue[] {
  const out: ForeignStockFxIssue[] = [];
  const need = (amount: number | undefined, rate: number | undefined, rateKey: string) => {
    if (!positive(amount) || rate !== undefined) return;
    out.push({
      path: [rateKey],
      message: `${LABEL[rateKey]}을 입력하세요 — 지출한 날의 환율로 환산합니다. 양도일 환율과 같다면 그 값을 입력하세요 (소득세법 시행령 §178의5①)`,
    });
  };
  need(f.capitalExpenditureForeign, f.capitalExpenditureExchangeRate, "capitalExpenditureExchangeRate");
  need(f.transferCostForeign, f.transferCostExchangeRate, "transferCostExchangeRate");
  return out;
}
