/**
 * 결과 PDF — 양도세 「확인이 필요한 사항」. 화면 카드(`CalculationWarningsCard`)와 같은 문장이다(`transfer-result-warnings.ts`).
 * 개정 고지(`lawChangeNotices`)와 엔진 고지(`warnings`·일반건물 초과분)를 모두 싣고, 고지가 없으면 절을 그리지 않는다.
 * fontFamily를 지정하지 않는다 — 페이지 글꼴 스택을 물려받는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C, type R } from "@/lib/pdf/ResultPdfPrimitives";
import { calculationWarningLines, transferResultWarnings } from "@/lib/calc/transfer-result-warnings";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

export function transferPdfConfirmLines(r: R): string[] {
  return calculationWarningLines(
    transferResultWarnings(r as Parameters<typeof transferResultWarnings>[0]),
    r.lawChangeNotices as Amendment2027Notice[] | undefined,
  );
}

export function TransferConfirmPdfNotes({ lines }: { lines: readonly string[] }) {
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
