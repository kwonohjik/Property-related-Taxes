/**
 * 결과 PDF — 동시증여 수증자 총 납부세액 합계(상증법 §4의2①). 화면 합계 카드(GiftSimultaneousResultSections)와
 * 같은 헬퍼(`lib/calc/gift-simultaneous-total.ts`)로 더한다. 동시증여 마지막 건 별지 제10호서식 쪽 아래에 붙는다.
 */
import { View, Text } from "@react-pdf/renderer";
import { s } from "@/lib/pdf/besshi-pdf-styles";
import { giftCasePayable } from "@/lib/calc/gift-simultaneous-total";
import { giftCasePayableLabel } from "@/lib/calc/gift-simultaneous-total";
import { giftSimultaneousTotalNote } from "@/lib/calc/gift-simultaneous-total";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

function fmtAmt(n: number): string {
  return `${n.toLocaleString("ko-KR")}원`;
}

export function GiftSimultaneousTotalPdf({
  main,
  extra,
  mainLabel,
  extraLabels,
}: {
  main: GiftTaxResult;
  extra: GiftTaxResult[];
  /** 건 0 증여자 관계(화면과 같은 GIFT_DONOR_LABELS 문구) */
  mainLabel?: string;
  extraLabels?: string[];
}) {
  const all = [main, ...extra];
  const rows = [
    { label: `${giftCasePayableLabel(main, "건 0")}${mainLabel ? ` (${mainLabel})` : ""}`, amount: giftCasePayable(main) },
    ...extra.map((r, i) => ({
      label: `${giftCasePayableLabel(r, `건 ${i + 1}`)}${extraLabels?.[i] ? ` (${extraLabels[i]})` : ""}`,
      amount: giftCasePayable(r),
    })),
  ];
  return (
    <View wrap={false}>
      <Text style={s.sectionTitle}>수증자 총 납부세액 합계 (상증법 §4의2①)</Text>
      {rows.map((row, i) => (
        <View key={i} style={s.tableRow}>
          <Text style={s.cellLabel}>{row.label}</Text>
          <Text style={s.cellAmount}>{fmtAmt(row.amount)}</Text>
        </View>
      ))}
      <View style={[s.tableRow, s.finalRow]}>
        <Text style={s.cellLabel}>합계</Text>
        <Text style={s.cellAmount}>{fmtAmt(all.reduce((t, r) => t + giftCasePayable(r), 0))}</Text>
      </View>
      <Text style={{ fontSize: 7, marginTop: 2 }}>{giftSimultaneousTotalNote(all)}</Text>
    </View>
  );
}
