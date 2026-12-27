/**
 * 「신고 시기 답 — 확인 필요」 — 결과 화면 줄(`FiledFrom2027AnswerLine`)과 같은 문구(SR1225-120). 결과뷰가 `inputData.filedFrom2027Notes`로
 * 넘기고, 조정대상지역 확인 줄(`RegulatedAssumptionPdfNote`)처럼 항목 선택과 무관하게 그린다.
 */
import { Text, View } from "@react-pdf/renderer";
import { FILED_FROM_2027_ANSWER_TITLE, type FiledFrom2027PdfNoteLine } from "@/lib/calc/surcharge-relief-scope";

export function FiledFrom2027PdfNote({ notes }: { notes: FiledFrom2027PdfNoteLine[] | undefined }) {
  if (!notes || notes.length === 0) return null;
  return (
    <View wrap={false}>
      {notes.map((n, i) => (
        <View
          key={`filed2027-${i}`}
          style={{ marginTop: 10, padding: 8, borderWidth: 1, borderStyle: "solid", borderColor: "#fcd34d", backgroundColor: "#fffbeb", borderRadius: 4 }}
        >
          <Text style={{ fontSize: 9, fontWeight: 700, color: "#92400e", marginBottom: 4 }}>
            {n.label ? `${FILED_FROM_2027_ANSWER_TITLE} · ${n.label}` : FILED_FROM_2027_ANSWER_TITLE}
          </Text>
          <Text style={{ fontSize: 8, color: "#92400e", lineHeight: 1.4 }}>{n.text}</Text>
        </View>
      ))}
    </View>
  );
}
