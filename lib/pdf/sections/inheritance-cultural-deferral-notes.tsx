/**
 * 결과 PDF — 상속세 §74 문화유산 등 징수유예 확인 필요 고지(엔진 `culturalHeritageDeferralDetail.notices`).
 *
 * 상속 PDF의 「주의 사항」(inheritance-warning-notes.tsx)은 이 고지와 겹치는 문구를 빼고, 징수유예 카드는 화면 전용(SCREEN)이다. 그런데 징수유예를 뺀 금액
 * (맨 위 금액 카드 「징수유예 차감」·가산세, 계산 내역, 별지9호 ㊴·㊶)은 항목 선택과 무관하게 PDF에 찍히므로,
 * 그 근거 고지도 선택과 무관하게 싣는다(RegulatedAssumptionPdfNote 선례 · RO2612 별건 4 사용자 결정).
 *
 * 렌더 술어 = 화면 `CulturalHeritageDeferralCard`와 같다(detail · hasCulturalDeferralContent) + 고지 또는 뺀 금액이 있음.
 * 문구는 엔진 값을 그대로 옮긴다(재계산 없음). fontFamily를 지정하지 않는다 — 페이지 글꼴 스택을 물려받는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C } from "@/lib/pdf/ResultPdfPrimitives";
import { INH } from "@/lib/tax-engine/legal-codes";
import { culturalContributionDeductionNote } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { culturalCorporateExclusionNote } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { hasCulturalDeferralContent } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritanceCulturalDeferralPdfNotes({ result }: { result: InheritanceTaxResult }) {
  const detail = result.culturalHeritageDeferralDetail;
  const notices = detail?.notices ?? [];
  const deducted = detail?.contributionDeductedValue ?? 0;
  const corporateExcluded = detail?.corporateExcludedValue ?? 0;
  if (!detail || !hasCulturalDeferralContent(result) || (notices.length === 0 && deducted <= 0 && corporateExcluded <= 0))
    return null;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontSize: 8, fontWeight: 700, color: C.muted, marginBottom: 2 }}>
        문화유산 등 징수유예 ({INH.CULTURAL_HERITAGE_DEFERRAL}){notices.length > 0 ? " 확인 필요" : ""}
      </Text>
      {deducted > 0 && (
        <Text style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {culturalContributionDeductionNote(deducted)}</Text>
      )}
      {corporateExcluded > 0 && (
        <Text style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {culturalCorporateExclusionNote(corporateExcluded)}</Text>
      )}
      {notices.map((n, i) => (
        <Text key={i} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {n}</Text>
      ))}
    </View>
  );
}
