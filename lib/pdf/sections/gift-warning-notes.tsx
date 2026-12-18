/**
 * 결과 PDF — 증여세 「주의 사항」. 화면 「주의 사항」 카드와 같은 목록(`giftResultWarnings`).
 *
 * 2026-12-18 전에는 증여 PDF에 엔진 경고가 하나도 없었다(평가 경고·사전증여 합산·감면 안내 등).
 * 상속 PDF 「주의 사항」(inheritance-warning-notes.tsx)과 같이 금액의 확인 필요 사항이라 항목 선택과 무관하게 싣는다.
 * 문구는 엔진 값을 그대로 옮긴다. fontFamily를 지정하지 않는다 — 페이지 글꼴 스택을 물려받는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C } from "@/lib/pdf/ResultPdfPrimitives";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function GiftWarningPdfNotes({ result }: { result: GiftTaxResult }) {
  const warnings = giftResultWarnings(result);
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
