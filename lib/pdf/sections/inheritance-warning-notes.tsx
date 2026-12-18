/**
 * 결과 PDF — 상속세 「주의 사항」(엔진 경고 중 화면의 다른 카드에 이미 나오지 않는 것).
 *
 * 목록은 화면 「주의 사항」 카드와 같은 헬퍼(`inheritanceResidualWarnings`)로 만든다. 이 경고들은 맨 위 금액 카드·
 * 별지9호·부표2에 찍히는 금액의 확인 필요 사항(§3의2② 유증 면제 누락·배부표 ⑮ 합계 ≠ 결정세액·가산세 기준 ㊱ 포함 등)이라
 * 징수유예 고지(inheritance-cultural-deferral-notes.tsx)처럼 항목 선택과 무관하게 싣는다.
 * 문구는 엔진 값을 그대로 옮긴다. fontFamily를 지정하지 않는다 — 페이지 글꼴 스택을 물려받는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C } from "@/lib/pdf/ResultPdfPrimitives";
import { inheritanceResidualWarnings } from "@/lib/calc/inheritance-result-warnings";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function InheritanceWarningPdfNotes({ result }: { result: InheritanceTaxResult }) {
  const warnings = inheritanceResidualWarnings(result);
  if (warnings.length === 0) return null;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontSize: 8, fontWeight: 700, color: C.muted, marginBottom: 2 }}>주의 사항</Text>
      {warnings.map((w, i) => (
        <Text key={i} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {w}</Text>
      ))}
    </View>
  );
}
