/**
 * 사례 K(평가기준일 2025.3.20.) 제3호·제15호·기타사항 연도별 지방세 — 추출 결과 모양(PR-2b 실호출 3회차의 숫자·과목명만).
 * 인쇄 오기 quote(「18,7263,640」 등)는 원본 그대로 둔다 — 교재 원문·PDF는 저장소 밖.
 */
import type { ExtractedDocument, SourcedAmount } from "@/lib/unlisted-stock-ai/document-schemas";

export const a = (amount: number, page: number, quote = amount.toLocaleString("en-US")): SourcedAmount => ({ amount, quote, page });
const row = (side: "addback" | "deduction", account: string, amount: SourcedAmount, disposition: string, code: string) => ({ side, account, amount, disposition, code });
export const form3 = (fiscalYearStart: string, fiscalYearEnd: string, page: number, codes: Record<string, SourcedAmount>): ExtractedDocument =>
  ({ docKey: `form3:${fiscalYearEnd}:0`, fileIndex: 0, pages: [page], kind: "form3", data: { fiscalYearStart, fiscalYearEnd, corpName: "", bizNo: "", codes } }) as ExtractedDocument;
export const form15 = (fiscalYearStart: string, fiscalYearEnd: string, page: number, rows: ReturnType<typeof row>[]): ExtractedDocument =>
  ({ docKey: `form15:${fiscalYearEnd}:0`, fileIndex: 0, pages: [page], kind: "form15", data: { fiscalYearStart, fiscalYearEnd, bizNo: "", rows, totals: {} } }) as ExtractedDocument;
const misc = (yearlyLocalTaxes: { fiscalYearEnd: string; localIncomeTax: SourcedAmount; farmSurtax: SourcedAmount }[]): ExtractedDocument =>
  ({ docKey: "misc_notes:-:0", fileIndex: 0, pages: [2, 3], kind: "misc_notes", data: { items: {}, payableResolutionDate: "", yearlyLocalTaxes } }) as ExtractedDocument;

export const caseKIncomeBundle = (): ExtractedDocument[] => [
  misc([{ fiscalYearEnd: "2024-12-31", localIncomeTax: a(48572505, 3), farmSurtax: a(0, 3, "-") }, { fiscalYearEnd: "2023-12-31", localIncomeTax: a(22529008, 3), farmSurtax: a(2150000, 3) }, { fiscalYearEnd: "2022-12-31", localIncomeTax: a(60851228, 3), farmSurtax: a(2480000, 3, "2,480,000원") }]),
  form3("2024-01-01", "2024-12-31", 4, { "01": a(2164933862, 4), "02": a(1384457282, 4), "03": a(1020765846, 4), "04": a(2528625298, 4), "06": a(2528625298, 4), "17": a(72858758, 4), "18": a(412866301, 4), "21": a(412866301, 4), "26": a(111863180, 4), "28": a(111863180, 4), "30": a(301003121, 4), "46": a(301003121, 4) }),
  form15("2024-01-01", "2024-12-31", 5, [
      row("addback", "기업업무추진비", a(300000, 5), "기타사외유출", "500"),
      row("addback", "퇴직급여충당부채", a(55596120, 5), "유보", "400"),
      row("addback", "감가상각비", a(169339617, 5), "유보", "400"),
      row("addback", "지급이자", a(46840650, 5), "기타사외유출", "500"),
      row("addback", "미수수익", a(8678186, 5), "유보", "400"),
      row("addback", "미확정비용", a(265465336, 5), "유보", "400"),
      row("addback", "잡손실", a(877520, 5), "기타사외유출", "500"),
      row("addback", "선급비용", a(57702, 5), "유보", "400"),
      row("addback", "연차수당", a(21435406, 5), "기타사외유출", "500"),
      row("addback", "재고자산평가충당금", a(335458281, 5), "유보", "400"),
      row("addback", "업무용승용차한도초과액", a(18969658, 5), "기타사외유출", "500"),
      row("addback", "법인세등", a(461438806, 5), "기타사외유출", "500"),
      row("deduction", "대손충당금", a(307253583, 5), "유보", "100"),
      row("deduction", "퇴직급여충당부채", a(102033520, 5), "유보", "100"),
      row("deduction", "국세환급금이자", a(500000, 5), "유보", "100"),
      row("deduction", "감가상각비", a(122030499, 5), "유보", "100"),
      row("deduction", "미수수익", a(12058493, 5), "유보", "100"),
      row("deduction", "미확정비용", a(261308200, 5), "유보", "100"),
      row("deduction", "재고자산평가충당금", a(159815051, 5), "유보", "100"),
      row("deduction", "퇴직연금부담금", a(46766500, 5), "유보", "100"),
      row("deduction", "수입배당금", a(10000000, 5), "유보", "100"),
    ]),
  form3("2023-01-01", "2023-12-31", 6, { "01": a(829196122, 6), "02": a(1200717584, 6), "03": a(794463282, 6), "04": a(1235450424, 6), "06": a(1226450424, 6), "17": a(10750000, 6), "18": a(214540084, 6), "21": a(214540084, 6), "26": a(293501370, 6), "28": a(293501370, 6), "46": a(-78961286, 6), "54": a(9000000, 6) }),
  form15("2023-01-01", "2023-12-31", 7, [
      row("addback", "감가상각비", a(167287058, 7), "유보", "400"),
      row("addback", "업무용승용차한도초과액", a(37339719, 7), "기타사외유출", "500"),
      row("addback", "지급이자", a(12268408, 7), "기타사외유출", "500"),
      row("addback", "대손충당금", a(307253583, 7), "유보", "400"),
      row("addback", "미수수익", a(4481603, 7), "유보", "400"),
      row("addback", "미확정비용", a(261308200, 7), "유보", "400"),
      row("addback", "잡손실", a(744870, 7), "기타사외유출", "500"),
      row("addback", "접대비", a(1000000, 7), "유보", "400"),
      row("addback", "재고자산평가충당금", a(169815051, 7), "기타사외유출", "500"),
      row("addback", "법인세등", a(239219092, 7), "", ""),
      row("deduction", "퇴직급여충당부채", a(187263640, 7, "18,7263,640"), "유보", "100"),
      row("deduction", "퇴직연금부담금", a(32777100, 7), "유보", "100"),
      row("deduction", "수입배당금", a(10000000, 7), "유보", "100"),
      row("deduction", "대손충당금", a(282101511, 7), "유보", "100"),
      row("deduction", "선급비용", a(57702, 7), "유보", "100"),
      row("deduction", "미수수익", a(8678186, 7), "유보", "100"),
      row("deduction", "미확정비용", a(135784030, 7), "유보", "100"),
      row("deduction", "재고자산평가충당금", a(306341113, 7), "유보", "100"),
    ]),
  form3("2022-01-01", "2022-12-31", 8, { "01": a(2345335690, 8), "02": a(2138958744, 8), "03": a(1400232992, 8), "04": a(3084061442, 8), "05": a(9000000, 8), "06": a(3093061442, 8), "17": a(12400000, 8), "18": a(586212288, 8), "21": a(586212288, 8), "26": a(155009860, 8), "28": a(155009860, 8), "38": a(9900000, 8), "41": a(9900000, 8), "45": a(9900900, 8), "46": a(441102428, 8) }),
  form15("2022-01-01", "2022-12-31", 9, [
      row("addback", "미수수익", a(1214652, 9), "유보", "400"),
      row("addback", "세금과공과금", a(253556430, 9), "기타사외유출", "500"),
      row("addback", "지급이자", a(11457886, 9), "기타사외유출", "500"),
      row("addback", "퇴직급여충당부채", a(4002480, 9), "유보", "400"),
      row("addback", "퇴직급여부담금", a(85638800, 9), "유보", "400"),
      row("addback", "대손충당금", a(362463076, 9), "유보", "400"),
      row("addback", "감가상각비", a(279042836, 9), "유보", "400"),
      row("addback", "재고자산평가충당금", a(316341113, 9), "유보", "400"),
      row("addback", "접대비", a(700000, 9), "유보", "400"),
      row("addback", "미확정비용", a(135784030, 9), "유보", "500"),
      row("addback", "업무용승용차한도초과액", a(39911926, 9), "기타사외유출", "500"),
      row("addback", "잡손실", a(292000, 9), "기타사외유출", "500"),
      row("addback", "법인세등", a(648553515, 9), "기타사외유출", ""),
      row("deduction", "재고자산평가충당금", a(620595360, 9), "유보", "100"),
      row("deduction", "미수수익", a(4481603, 9), "유보", "100"),
      row("deduction", "퇴직연금부담금", a(46553800, 9), "유보", "100"),
      row("deduction", "수입배당금", a(10000000, 9), "유보", "100"),
      row("deduction", "대손충당금", a(391998905, 9), "유보", "100"),
      row("deduction", "미확정비용", a(322337390, 9), "유보", "100"),
      row("deduction", "업무용승용차한도초과액", a(4265934, 9), "유보", "100"),
    ]),
];
