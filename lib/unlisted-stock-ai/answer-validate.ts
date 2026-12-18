/**
 * 질문 답이 그 질문에 맞는 완전한 답인가 — 아니면 미답으로 본다(「모름」 없음 · D-11). 순수 함수.
 */
import type { UnlistedAiAnswer } from "./answers";
import type { PendingItem } from "./pending";

const won = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);
const nonNeg = (n: unknown): n is number => won(n) && n >= 0;
const isoDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function isValidAnswer(p: PendingItem, a: UnlistedAiAnswer | undefined): a is UnlistedAiAnswer {
  if (!a || a.code !== p.code) return false;
  switch (a.code) {
    case "J-1":
      return ["excluded_insurance_reserve", "excluded_allowance", "excluded_valued_asset", "included"].includes(a.treatment);
    case "J-2":
      return nonNeg(a.statutoryBookAmount) && (a.justification === "justified" || a.justification === "not_justified");
    case "J-3":
      return nonNeg(a.amount) && ["market", "acquisition", "supplementary"].includes(a.method);
    case "J-3b":
      return a.crossHolding === true || nonNeg(a.perShare);
    case "J-4":
      // 인쇄 오기 행(금액 null)에 칸을 고르면 금액도 받아야 한다
      return a.target === "none" || p.amount != null || nonNeg(a.amount);
    case "J-5":
      return (p.rows ?? []).every((r) => typeof a.confirmed?.[r.key] === "boolean");
    case "J-13":
      return typeof a.section25 === "boolean";
    case "J-7":
      return a.rows.every((r) => typeof r.rowId === "string" && nonNeg(r.marketValue));
    case "J-9":
      return a.years.every((y) => isoDate(y.fiscalYearEnd) && [y.shortage, y.reversal, y.forexGain, y.forexLoss].every(nonNeg));
    case "J-10":
      return a.years.every((y) => isoDate(y.fiscalYearEnd) && nonNeg(y.corporateTax) && nonNeg(y.additionalTaxes));
    case "J-11":
      return nonNeg(a.prepaidConfirmed) && a.rows.every((r) => nonNeg(r.evaluationAmount) && nonNeg(r.bookAmount) && r.accountName.trim() !== "");
    case "J-12":
      if ("value" in a) return won(a.value);
      if ("overrides" in a) return Object.values(a.overrides).every(won);
      return typeof a.useBalanceSheet === "boolean";
    case "J-15":
      return a.years.every((y) => isoDate(y.fiscalYearEnd) && nonNeg(y.amount));
    case "J-16":
      return a.rows.every((r) => nonNeg(r.evaluationAmount) && nonNeg(r.bookAmount) && r.accountName.trim() !== "");
    case "J-18":
      return [a.corporateTax, a.farmSurtax, a.localIncomeTax].every(nonNeg);
    case "J-22":
      if (a.mode === "doc" || a.mode === "none") return true;
      if (a.mode !== "fix") return false;
      return Object.values(a.overrides).every(
        (o) => (o.changeDate === undefined || isoDate(o.changeDate)) && (o.sharesIssued === undefined || (won(o.sharesIssued) && o.sharesIssued > 0)) && (o.pricePerShare === undefined || nonNeg(o.pricePerShare)),
      );
    case "J-24":
      return a.applies === false || a.personalAmounts.every((x) => x === null || won(x));
    case "F-4":
      return typeof a.isRealEstateHeavy === "boolean";
    case "F-6":
      return ["none", "liquidation", "lt3y", "real_estate_80", "stock_holding_80", "remaining_3y"].includes(a.reason);
    case "F-7":
      return isoDate(a.date);
    case "F-8":
      return nonNeg(a.amount) && a.amount > 0;
    case "J-8":
      return nonNeg(a.securedAmount);
    default:
      return nonNeg(a.amount);
  }
}
