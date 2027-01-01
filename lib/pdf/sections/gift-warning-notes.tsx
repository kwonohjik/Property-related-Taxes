/**
 * 결과 PDF — 증여세 「주의 사항」. 화면 「주의 사항」 카드와 같은 목록(`giftResultWarnings`).
 *
 * 2026-12-18 전에는 증여 PDF에 엔진 경고가 하나도 없었다(평가 경고·사전증여 합산·감면 안내 등).
 * 상속 PDF 「주의 사항」(inheritance-warning-notes.tsx)과 같이 금액의 확인 필요 사항이라 항목 선택과 무관하게 싣는다.
 * 동시증여 추가 건 경고는 건별 제목 아래에 잇는다(같은 이유로 항목 선택과 무관).
 * 문구는 엔진 값을 그대로 옮긴다. fontFamily를 지정하지 않는다 — 페이지 글꼴 스택을 물려받는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { C } from "@/lib/pdf/ResultPdfPrimitives";
import { CONTENT_PT } from "@/lib/pdf/ResultPdfPrimitives";
import { noFalseHyphen } from "@/lib/pdf/besshi-pdf-format";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export function GiftWarningPdfNotes({
  result,
  simultaneousResults,
  simultaneousLabels,
}: {
  result: GiftTaxResult;
  /** 동시증여 추가 건(건 1..N) — 화면에서는 건별 별지 표 아래 「안내 사항」에 보인다 */
  simultaneousResults?: GiftTaxResult[];
  simultaneousLabels?: string[];
}) {
  const warnings = giftResultWarnings(result);
  const groups = (simultaneousResults ?? [])
    .map((sr, i) => ({
      title: `동시증여 건 ${i + 1}${simultaneousLabels?.[i] ? ` — ${simultaneousLabels[i]}` : ""}`,
      warnings: giftResultWarnings(sr),
    }))
    .filter((g) => g.warnings.length > 0);
  if (warnings.length === 0 && groups.length === 0) return null;
  return (
    <View style={{ marginTop: 8 }}>
      <Text style={{ fontSize: 8, fontWeight: 700, color: C.muted, marginBottom: 2 }}>주의 사항</Text>
      {warnings.map((w, i) => (
        <Text key={i} {...noFalseHyphen(w, CONTENT_PT, 7)} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {w}</Text>
      ))}
      {groups.map((g, gi) => (
        <View key={`g-${gi}`} style={{ marginTop: 3 }}>
          <Text {...noFalseHyphen(g.title, CONTENT_PT, 7)} style={{ fontSize: 7, fontWeight: 700, color: C.muted, marginBottom: 1 }}>{g.title}</Text>
          {g.warnings.map((w, i) => (
            <Text key={i} {...noFalseHyphen(w, CONTENT_PT, 7)} style={{ fontSize: 7, color: C.muted, marginBottom: 2 }}>※ {w}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}
