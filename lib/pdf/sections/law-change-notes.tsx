/**
 * 결과 PDF — 양도세 「개정 미반영」 고지(결과의 `lawChangeNotices`). 화면 「확인이 필요한 사항」 카드와 같은 문장(`amendment2027Lines`)이다.
 * PDF는 엔진 `warnings`를 싣지 않으므로 이 고지만 따로 싣는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C } from "@/lib/pdf/ResultPdfPrimitives";
import { amendment2027Lines } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

export function LawChangePdfNotes({ notices }: { notices: readonly Amendment2027Notice[] | undefined }) {
  const lines = amendment2027Lines(notices);
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontSize: 8, fontWeight: 700, color: C.muted, marginBottom: 2 }}>확인이 필요한 사항</Text>
      {lines.map((line, i) => (
        <Text key={i} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>{`※ ${line}`}</Text>
      ))}
    </View>
  );
}
