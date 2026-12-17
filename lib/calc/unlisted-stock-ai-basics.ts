/**
 * 비상장주식 PDF 자동 입력 첫 화면 입력(D-19) — 작성 중 값 → `UnlistedAiBasics` + 막는 사유. 순수 함수.
 *
 * 최대주주 할증 칸(기업 규모·50% 초과·§53⑧ 배제 사유·2호 보조 입력)은 기존 `StockMaxShareholderPremiumToggle`을 그대로 쓰므로
 * 같은 키(`isMaxShareholder`·`companySize`·…)를 담고, 판정은 같은 술어(`premiumEraInputIssues`)를 쓴다.
 * 최대주주가 아니면 기업 규모는 계산에 쓰이지 않는다(엔진 할증 계산에만 쓰인다) — 그때는 묻지 않는다(D-18).
 */
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { premiumEraInputIssues } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";
import type { UnlistedAiBasics } from "@/lib/unlisted-stock-ai/answers";

export type BasicsDraft = {
  purpose: "" | "inheritance" | "gift";
  evaluationDate: string;
  ownedShares: string;
  /** `StockMaxShareholderPremiumToggle`이 읽고 쓰는 칸만 담은 가상 종목 */
  premium: Pick<EstateItem, "id" | "category" | "name" | "isMaxShareholder" | "companySize" | "isMaxShareholderOver50" | "premiumExclusionReason" | "section53_8_2">;
};

export const emptyBasicsDraft = (evaluationDate = ""): BasicsDraft => ({
  purpose: "",
  evaluationDate,
  ownedShares: "",
  premium: { id: "unlisted-pdf-basics", category: "unlisted_stock", name: "" },
});

/** 막는 사유가 없으면 `basics` */
export function resolveBasics(d: BasicsDraft): { basics: UnlistedAiBasics | null; issues: string[] } {
  const issues: string[] = [];
  if (!d.purpose) issues.push("평가 목적(상속·증여)을 고르세요.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.evaluationDate)) issues.push("평가기준일을 입력하세요.");
  const shares = Number(d.ownedShares.replace(/,/g, ""));
  if (!Number.isSafeInteger(shares) || shares <= 0) issues.push("보유주식수를 입력하세요.");
  const p = d.premium;
  const isMax = p.isMaxShareholder === true;
  issues.push(...premiumEraInputIssues(p, d.evaluationDate || undefined, { requireSize: true }).map((x) => x.message));
  if (issues.length > 0 || !d.purpose) return { basics: null, issues };
  return {
    basics: {
      purpose: d.purpose,
      evaluationDate: d.evaluationDate,
      ownedShares: shares,
      isMaxShareholder: isMax,
      // 비최대주주면 기업 규모는 계산에 쓰이지 않는다 — 엔진 타입이 필수라 넣을 뿐이다
      companySize: isMax ? (p.companySize ?? "small") : "small",
      premiumExclusionReason: isMax ? (p.premiumExclusionReason ?? "none") : "none",
      ...(isMax && p.isMaxShareholderOver50 !== undefined ? { isMaxShareholderOver50: p.isMaxShareholderOver50 } : {}),
      ...(isMax && p.section53_8_2 ? { section53_8_2: p.section53_8_2 } : {}),
    },
    issues,
  };
}
