/** 사례 K 문서 묶음 전체(순자산·제1쪽 + 제3호·제15호 + 기타사항 한 문서) + 첫 화면 입력 — PR-3d·PR-4 테스트 공용 */
import type { UnlistedAiBasics } from "@/lib/unlisted-stock-ai/answers";
import { caseKIncomeBundle } from "./_case-k-income.fixture";
import { caseKNetAssetBundle } from "./_case-k-net-asset.fixture";

export const caseKBundle = () => [...caseKNetAssetBundle().filter((d) => d.kind !== "misc_notes"), ...caseKIncomeBundle().filter((d) => d.kind !== "misc_notes"), mergedMisc()];
/** 사례 K 기타사항은 한 문서(연도별 지방세 표 + 평가기준일 항목) */
function mergedMisc() {
  const a = caseKNetAssetBundle().find((d) => d.kind === "misc_notes")!;
  const b = caseKIncomeBundle().find((d) => d.kind === "misc_notes")!;
  return { ...a, data: { ...(a.data as object), yearlyLocalTaxes: (b.data as { yearlyLocalTaxes: unknown[] }).yearlyLocalTaxes } } as typeof a;
}

export const CASE_K_BASICS: UnlistedAiBasics = {
  purpose: "gift", evaluationDate: "2025-03-20", ownedShares: 10_000, isMaxShareholder: false, premiumExclusionReason: "none", companySize: "small",
};

