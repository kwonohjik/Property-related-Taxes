"use client";

/**
 * InheritanceDeductionBesshiPdf — 부표3·별지5호·별지1호·별지2호·별지6호의2 react-pdf Document (서식별 Page).
 * 화면과 동일 어댑터 결과(bp3·b5·b1·b2·b6_2) 소비 → dual-truth 0. 폰트 per-glyph fallback.
 * 별지2호 Page는 `Besshi2FarmingPage`에 있다.
 */

import React from "react";
import { Document, Page, View, Text } from "@react-pdf/renderer";
import { registerFonts } from "./fonts";
import { s, C } from "./besshi-pdf-styles";
import { breakLongWord } from "./besshi-pdf-format";
import { Besshi2Page } from "./Besshi2FarmingPage";
import type { Besshi2Data } from "@/lib/calc/besshi-2-farming-data";
import type { Besshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { besshi6_2ShareText } from "@/lib/calc/cohabit-besshi-data";
import type { Buppyo3Data, Besshi5Data, Besshi1Data } from "@/lib/calc/deduction-besshi-data";
import {
  BP3,
  BP3_COLS,
  B5,
  B5_COLS,
  B5_LIMIT_TABLE,
  B1,
  B1_COLS,
  BP3_DEDUCTION_ROWS,
} from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import { BP3_COMBINED_DEBT_NOTE } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import { B6_2 } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import { B6_2_FOOT } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import { B6_2_EXCEPTION_TYPES } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";

registerFonts();

const f = (n: number): string => n.toLocaleString("ko-KR");

/** 부표 3 가. 채무 ①(16%)·③(14%) 칸 안쪽 폭(pt) — 긴 종류·상호가 옆 칸을 덮지 않게 */
const BP3_KIND_PT = 80;
const BP3_NAME_PT = 70;
/** 별지5 「상호」(16%) 칸 안쪽 폭(pt) */
const B5_NAME_PT = 80;

function Buppyo3Page({ d }: { d: Buppyo3Data }) {
  const DE = BP3_COLS.debt;
  const UT = BP3_COLS.utility;
  const FU = BP3_COLS.funeral;
  const DD = BP3_COLS.deduction;
  const total = (arr: readonly string[]) => `${arr.reduce((a, w) => a + parseFloat(w), 0)}%`;
  const share = (w: string, group: readonly string[]) => `${(parseFloat(w) / parseFloat(total(group))) * 100}%`;
  const sum = (arr: readonly string[]) => total(arr.slice(0, -1));
  return (
    <Page size="A4" style={s.page}>
      {/* 채무가 많아 다음 쪽으로 넘어가면 그 쪽 머리에 서식명·「(계속)」을 반복한다(첫 쪽은 아래 제목이 있다 — r2-print-layout-08) */}
      <Text
        fixed
        style={{ position: "absolute", top: 12, left: 30, right: 30, fontSize: 8, color: "#6b7280" }}
        render={({ subPageNumber }) => (subPageNumber > 1 ? `${BP3.subtitle} ${BP3.title} (계속)` : "")}
      />
      <Text style={{ fontSize: 8, color: "#6b7280", marginBottom: 2 }}>{BP3.subtitle}</Text>
      <Text style={s.title}>{BP3.title}</Text>

      {/* 가. 채무 */}
      <Text style={b1SectionTitle}>가. 채무</Text>
      <View style={b1Wrap}>
        {/* 머리 2단 — ② 차입기간 · 채권자 묶음(별지 제9호서식 부표 3) */}
        <View style={b1RowS}>
          <Cell w={DE[0]} kind="head">① 채무종류</Cell>
          <View style={{ width: total(DE.slice(1, 3)) }}>
            <Cell w="100%" kind="head">② 차입기간</Cell>
            <View style={b1HeadRow}>
              <Cell w={share(DE[1], DE.slice(1, 3))} kind="head">발생연월일</Cell>
              <Cell w={share(DE[2], DE.slice(1, 3))} kind="head">종료(예정)연월일</Cell>
            </View>
          </View>
          <View style={{ width: total(DE.slice(3, 6)) }}>
            <Cell w="100%" kind="head">채권자</Cell>
            <View style={b1HeadRow}>
              <Cell w={share(DE[3], DE.slice(3, 6))} kind="head">③ 성명(상호)</Cell>
              <Cell w={share(DE[4], DE.slice(3, 6))} kind="head">{"④ 주민등록번호\n(사업자등록번호)"}</Cell>
              <Cell w={share(DE[5], DE.slice(3, 6))} kind="head">⑤ 주소(소재지)</Cell>
            </View>
          </View>
          <Cell w={DE[6]} kind="head">⑥ 금액</Cell>
        </View>
        {d.debtRows.map((r, i) => (
          <View key={`d${i}`} style={b1RowS}>
            <Cell w={DE[0]} kind="val" breakAt={BP3_KIND_PT}>{r.kindLabel}</Cell><Cell w={DE[1]} kind="val">{r.incurredDate ?? " "}</Cell>
            <Cell w={DE[2]} kind="val"> </Cell><Cell w={DE[3]} kind="val" breakAt={BP3_NAME_PT}>{r.creditorName ?? " "}</Cell>
            <Cell w={DE[4]} kind="val"> </Cell><Cell w={DE[5]} kind="val">{r.creditorAddress ?? " "}</Cell>
            <Cell w={DE[6]} kind="amt">{f(r.amount)}</Cell>
          </View>
        ))}
        <PadRows count={Math.max(0, BP3.rowsDebt - d.debtRows.length)} widths={DE} amtIdx={[6]} />
        <View style={b1RowS}><Cell w={sum(DE)} kind="head">⑦ 계</Cell><Cell w={DE[6]} kind="amt">{f(d.debtTotal)}</Cell></View>
      </View>
      {d.combinedDebtUtilityRow ? (
        <Text style={{ fontSize: 7, color: "#374151", marginTop: -4, marginBottom: 4 }}>{BP3_COMBINED_DEBT_NOTE}</Text>
      ) : null}

      {/* 나. 공과금 */}
      <Text style={b1SectionTitle}>나. 공과금</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={UT[0]} kind="head">⑧ 공과금종류코드</Cell><Cell w={UT[1]} kind="head">⑨ 연도별</Cell>
          <Cell w={UT[2]} kind="head">⑩ 분기별</Cell><Cell w={UT[3]} kind="head">⑪ 금액</Cell>
        </View>
        {d.utilityRows.map((r, i) => (
          <View key={`u${i}`} style={b1RowS}>
            <Cell w={UT[0]} kind="val">{r.code ?? " "}</Cell><Cell w={UT[1]} kind="val"> </Cell>
            <Cell w={UT[2]} kind="val"> </Cell><Cell w={UT[3]} kind="amt">{f(r.amount)}</Cell>
          </View>
        ))}
        <PadRows count={Math.max(0, BP3.rowsUtility - d.utilityRows.length)} widths={UT} amtIdx={[3]} />
        <View style={b1RowS}><Cell w={sum(UT)} kind="head">⑫ 계</Cell><Cell w={UT[3]} kind="amt">{f(d.utilityTotal)}</Cell></View>
      </View>

      {/* 다. 장례비용 */}
      <Text style={b1SectionTitle}>다. 장례비용</Text>
      <View style={b1Wrap}>
        {/* 머리 2단 — 지급처 묶음(별지 제9호서식 부표 3) */}
        <View style={b1RowS}>
          <View style={{ width: total(FU.slice(0, 2)) }}>
            <Cell w="100%" kind="head">지급처</Cell>
            <View style={b1HeadRow}>
              <Cell w={share(FU[0], FU.slice(0, 2))} kind="head">{"⑬ 주민등록번호\n(사업자등록번호)"}</Cell>
              <Cell w={share(FU[1], FU.slice(0, 2))} kind="head">⑭ 성명(상호)</Cell>
            </View>
          </View>
          <Cell w={FU[2]} kind="head">⑮ 지급내역</Cell><Cell w={FU[3]} kind="head">⑯ 금액</Cell>
        </View>
        {d.funeralRows.map((r, i) => (
          <View key={`f${i}`} style={b1RowS}>
            <Cell w={FU[0]} kind="val"> </Cell><Cell w={FU[1]} kind="val"> </Cell>
            <Cell w={FU[2]} kind="val">{r.detail}</Cell><Cell w={FU[3]} kind="amt">{f(r.amount)}</Cell>
          </View>
        ))}
        <PadRows count={Math.max(0, BP3.rowsFuneral - d.funeralRows.length)} widths={FU} amtIdx={[3]} />
        <View style={b1RowS}><Cell w={sum(FU)} kind="head">⑰ 계</Cell><Cell w={FU[3]} kind="amt">{f(d.funeralTotal)}</Cell></View>
      </View>

      {/* 라. 상속공제 — 제목·표를 한 덩어리로 다음 쪽에 넘긴다(쪽 경계에서 행이 갈라지지 않게 — r2-print-layout-08) */}
      <View wrap={false}>
      <Text style={b1SectionTitle}>라. 상속공제</Text>
      <View style={b1Wrap}>
        {BP3_DEDUCTION_ROWS.map((row) => {
          const v = d.deduction[row.key] as number | null;
          const txt = row.key === "total" ? f(d.deduction.total) : dval(v, row.key === "ceiling");
          const grp = "group" in row ? (row as { group?: string }).group : undefined;
          return (
            <View key={row.key} style={b1RowS}>
              <Cell w={DD[0]} kind="val">{`${grp ? `[${grp}] ` : ""}${row.no} ${row.label}`}</Cell>
              <Cell w={DD[1]} kind="amt">{txt}</Cell>
            </View>
          );
        })}
      </View>
      </View>
      <Text style={s.footer}>{BP3.subtitle} · 인쇄 후 식별정보 수기 작성</Text>
    </Page>
  );
}

// 별지5호 금융재산/금융채무 명세 (6열) — 화면 FinancialTable 1:1
function B5FinancialTable({ rows, totalLabel, total }: {
  rows: { kindLabel: string; institution?: string; amount: number }[];
  totalLabel: string;
  total: number;
}) {
  const FN = B5_COLS.financial;
  const sum = `${FN.slice(0, -1).reduce((a, w) => a + parseFloat(w), 0)}%`;
  return (
    <View style={b1Wrap}>
      <View style={b1RowS}>
        <Cell w={FN[0]} kind="head">종류</Cell><Cell w={FN[1]} kind="head">계좌번호 등</Cell>
        <Cell w={FN[2]} kind="head">상호</Cell><Cell w={FN[3]} kind="head">사업자등록번호</Cell>
        <Cell w={FN[4]} kind="head">단가</Cell><Cell w={FN[5]} kind="head">가액</Cell>
      </View>
      {rows.map((r, i) => (
        <View key={`fr${i}`} style={b1RowS}>
          <Cell w={FN[0]} kind="val">{r.kindLabel}</Cell><Cell w={FN[1]} kind="val"> </Cell>
          <Cell w={FN[2]} kind="val" breakAt={B5_NAME_PT}>{r.institution ?? " "}</Cell><Cell w={FN[3]} kind="val"> </Cell>
          <Cell w={FN[4]} kind="val"> </Cell><Cell w={FN[5]} kind="amt">{f(r.amount)}</Cell>
        </View>
      ))}
      <PadRows count={Math.max(0, B5.rows - rows.length)} widths={FN} amtIdx={[5]} />
      <View style={b1RowS}><Cell w={sum} kind="head">{totalLabel}</Cell><Cell w={FN[5]} kind="amt">{f(total)}</Cell></View>
    </View>
  );
}

/** 신고서 항목 주석 — 화면 FormNotes와 같은 문구 */
function BesshiNotes({ notes }: { notes?: string[] }) {
  if (!notes?.length) return null;
  return (
    <View style={{ marginTop: 6 }}>
      <Text style={{ fontSize: 7, color: "#374151" }}>신고서 항목 주석</Text>
      {notes.map((n) => (
        <Text key={n} style={{ fontSize: 7, color: "#374151", marginTop: 1 }}>{n}</Text>
      ))}
    </View>
  );
}

function Besshi5Page({ d }: { d: Besshi5Data }) {
  const P = B5_COLS.person;
  const AM = B5_COLS.amount;
  const LM = B5_COLS.limit;
  return (
    <Page size="A4" style={s.page}>
      <Text style={{ fontSize: 8, color: "#6b7280", marginBottom: 2 }}>{B5.subtitle}</Text>
      <Text style={s.title}>{B5.title}</Text>

      {/* 1. 인적사항 */}
      <Text style={b1SectionTitle}>1. 피상속인 및 신고인(상속인) 인적사항</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">피상속인 성명</Cell><Cell w={P[1]} kind="val">{d.decedentName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">주민등록번호</Cell><Cell w={P[3]} kind="val">{d.decedentResidentNumber ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">상속인 성명</Cell><Cell w={P[1]} kind="val">{d.heirName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">주민등록번호</Cell><Cell w={P[3]} kind="val">{d.heirResidentNumber ?? " "}</Cell>
        </View>
      </View>

      {/* 2. 금융재산·금융채무 명세 */}
      <Text style={b1SectionTitle}>2. 금융재산 및 금융채무 명세</Text>
      <Text style={b1SubLabel}>가-1. 금융재산</Text>
      <B5FinancialTable rows={d.assetRows} totalLabel="① 합계" total={d.assetTotal} />
      <Text style={b1SubLabel}>가-2. 금융채무</Text>
      <B5FinancialTable rows={d.debtRows} totalLabel="② 합계" total={d.debtTotal} />

      {/* 3. 공제금액 */}
      <Text style={b1SectionTitle}>3. 금융재산 상속공제금액</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={AM[0]} kind="val">③ 순금융재산가액 (① − ②)</Cell><Cell w={AM[1]} kind="amt">{f(d.netFinancial)}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={AM[0]} kind="val">④ 금융재산 상속공제 한도액</Cell><Cell w={AM[1]} kind="amt">{f(d.capLimit)}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={AM[0]} kind="val">⑤ 금융재산 상속공제금액 (③과 ④ 중 적은 금액)</Cell><Cell w={AM[1]} kind="amt">{f(d.deduction)}</Cell>
        </View>
      </View>

      {/* ④ 한도액 산정표 (작성방법) */}
      <Text style={b1SubLabel}>④ 한도액 산정표</Text>
      <View style={b1Wrap}>
        {B5_LIMIT_TABLE.map((r, i) => (
          <View key={`lm${i}`} style={b1RowS}>
            <Cell w={LM[0]} kind="val">{r.range}</Cell><Cell w={LM[1]} kind="val">{r.deduct}</Cell>
          </View>
        ))}
      </View>
      <BesshiNotes notes={d.notes} />
      <Text style={s.footer}>{B5.subtitle} · 인쇄 후 식별정보 수기 작성</Text>
    </Page>
  );
}

// 별지1호 그리드 셀 — 화면(Besshi1FormTable) 음영·폭·테두리 1:1 재현.
// 테이블 컨테이너에 top/left 테두리, 셀에 right/bottom → 전체 격자.
const b1Wrap = {
  borderTopWidth: 0.5,
  borderLeftWidth: 0.5,
  borderColor: C.black,
  borderStyle: "solid" as const,
  marginBottom: 6,
};
const b1RowS = { flexDirection: "row" as const };
// 묶음 머리 아랫단 — 긴 제목이 두 줄이 되면 칸 높이를 함께 늘린다
const b1HeadRow = { flexDirection: "row" as const, flexGrow: 1 };
const b1CellBase = {
  padding: 2,
  fontSize: 7,
  borderRightWidth: 0.5,
  borderBottomWidth: 0.5,
  borderColor: C.black,
  borderStyle: "solid" as const,
};
const b1Head = { ...b1CellBase, textAlign: "center" as const, backgroundColor: C.gray100, fontWeight: 700 as const };
const b1Val = b1CellBase;
const b1Amt = { ...b1CellBase, textAlign: "right" as const };
const b1SectionTitle = { fontSize: 9, fontWeight: 700 as const, marginTop: 6, marginBottom: 2 };

const b1SubLabel = { fontSize: 8, color: "#374151", marginTop: 4, marginBottom: 2 };

function Cell({ w, kind, breakAt, children }: {
  w: string;
  kind: "head" | "val" | "amt";
  /** 칸 안쪽 폭(pt) — 주면 칸보다 긴 낱말(긴 성명·분수)을 칸 안에서 줄바꿈한다 */
  breakAt?: number;
  children?: React.ReactNode;
}) {
  const base = kind === "head" ? b1Head : kind === "amt" ? b1Amt : b1Val;
  return (
    <Text style={{ ...base, width: w }} hyphenationCallback={breakAt ? breakLongWord(breakAt, base.fontSize) : undefined}>
      {children}
    </Text>
  );
}
function b1chk(label: string, on: boolean | undefined): string {
  return `${on ? "[√]" : "[ ]"} ${label}`;
}
function dval(v: number | null, force = false): string {
  if (v == null) return "—";
  if (v === 0 && !force) return "—";
  return f(v);
}
// 빈 패딩행 (열 종류 배열 그대로, 금액 열 인덱스만 우측정렬)
function PadRows({ count, widths, amtIdx }: { count: number; widths: readonly string[]; amtIdx: number[] }) {
  return (
    <>
      {Array.from({ length: count }).map((_, r) => (
        <View key={`pad${r}`} style={b1RowS}>
          {widths.map((w, c) => (
            <Cell key={c} w={w} kind={amtIdx.includes(c) ? "amt" : "val"}> </Cell>
          ))}
        </View>
      ))}
    </>
  );
}

function Besshi1Page({ d }: { d: Besshi1Data }) {
  const P = B1_COLS.pair;
  const SME = B1_COLS.sme;
  const AS = B1_COLS.asset;
  const DEC = B1_COLS.declare;
  const padCount = Math.max(0, B1.rowsAsset - d.assetRows.length);
  return (
    <Page size="A4" style={s.page}>
      <Text style={{ fontSize: 8, color: "#6b7280", marginBottom: 2 }}>{B1.subtitle}</Text>
      <Text style={s.title}>{B1.title}</Text>

      {/* 가. 가업현황 */}
      <Text style={b1SectionTitle}>가. 가업현황</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">상호(법인명)</Cell><Cell w={P[1]} kind="val">{d.businessName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">사업자등록번호</Cell><Cell w={P[3]} kind="val">{d.bizNo ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">성명(대표자)</Cell><Cell w={P[1]} kind="val">{d.representativeName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">주민등록번호</Cell><Cell w={P[3]} kind="val">{d.residentId ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">개업연월일</Cell><Cell w={P[1]} kind="val">{d.openDate ?? " "}</Cell>
          <Cell w={P[2]} kind="head">업종</Cell><Cell w={P[3]} kind="val">{d.industry ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">기준총급여액</Cell><Cell w={P[1]} kind="amt">{d.baseSalary != null ? f(d.baseSalary) : " "}</Cell>
          <Cell w={P[2]} kind="head">기준고용인원</Cell><Cell w={P[3]} kind="val">{d.baseHeadcount != null ? `${d.baseHeadcount}명` : " "}</Cell>
        </View>
      </View>

      {/* 나. 중소·중견 여부 */}
      <Text style={b1SectionTitle}>나. 중소기업 또는 중견기업 여부</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={SME[0]} kind="head">중소기업 여부</Cell>
          <Cell w={SME[1]} kind="val">{b1chk("해당", d.isSme)} {b1chk("해당안됨", d.isSme === false)}</Cell>
          <Cell w={SME[2]} kind="head">상장여부</Cell>
          <Cell w={SME[3]} kind="val">{b1chk("상장", d.isListed)} {b1chk("비상장", d.isListed === false)}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={SME[0]} kind="head">중견기업 여부</Cell>
          <Cell w={SME[1]} kind="val">{b1chk("해당", d.isMedium)} {b1chk("해당안됨", d.isMedium === false)}</Cell>
          <Cell w={SME[2]} kind="head">직전 3개 사업연도 평균 매출액</Cell>
          <Cell w={SME[3]} kind="amt">{d.avgRevenue3Y != null ? f(d.avgRevenue3Y) : ""}</Cell>
        </View>
      </View>

      {/* 다. 피상속인 */}
      <Text style={b1SectionTitle}>다. 피상속인</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">성명</Cell><Cell w={P[1]} kind="val">{d.decedentName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">주민등록번호</Cell><Cell w={P[3]} kind="val">{d.decedentResidentId ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">가업영위기간</Cell><Cell w={P[1]} kind="val">{`${d.operatingYears}년`}</Cell>
          <Cell w={P[2]} kind="head">대표이사 재직기간</Cell><Cell w={P[3]} kind="val">{d.ceoTenure ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">최대주주등 여부</Cell>
          <Cell w={P[1]} kind="val">{d.isMajorShareholder == null ? "" : d.isMajorShareholder ? "여" : "부"}</Cell>
          <Cell w={P[2]} kind="head">특수관계인포함 지분율</Cell><Cell w={P[3]} kind="val">{d.shareRatio ?? " "}</Cell>
        </View>
      </View>

      {/* 라. 가업상속인 */}
      <Text style={b1SectionTitle}>라. 가업상속인</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">성명</Cell><Cell w={P[1]} kind="val">{d.heirName ?? " "}</Cell>
          <Cell w={P[2]} kind="head">주민등록번호</Cell><Cell w={P[3]} kind="val">{d.heirResidentNumber ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">가업종사기간</Cell><Cell w={P[1]} kind="val">{d.heirEngagement ?? " "}</Cell>
          <Cell w={P[2]} kind="head">임원/대표이사 취임일</Cell><Cell w={P[3]} kind="val">{d.officerAppointDate ?? " "}</Cell>
        </View>
        <View style={b1RowS}>
          <Cell w={P[0]} kind="head">주소</Cell>
          <Cell w={`${100 - parseFloat(P[0])}%`} kind="val">{d.heirAddress ?? " "}</Cell>
        </View>
      </View>

      {/* 마. 가업상속 재산가액 */}
      <Text style={b1SectionTitle}>마. 가업상속 재산가액</Text>
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={AS[0]} kind="head">종류</Cell><Cell w={AS[1]} kind="head">수량(면적)</Cell>
          <Cell w={AS[2]} kind="head">단가</Cell><Cell w={AS[3]} kind="head">가액</Cell><Cell w={AS[4]} kind="head">비고</Cell>
        </View>
        {d.assetRows.map((r, i) => (
          <View key={`m${i}`} style={b1RowS}>
            <Cell w={AS[0]} kind="val">{r.kindLabel}</Cell>
            <Cell w={AS[1]} kind="val">{r.quantity ?? " "}</Cell>
            <Cell w={AS[2]} kind="amt">{r.unitPrice != null ? f(r.unitPrice) : " "}</Cell>
            <Cell w={AS[3]} kind="amt">{f(r.amount)}</Cell>
            <Cell w={AS[4]} kind="val">{r.note ?? " "}</Cell>
          </View>
        ))}
        {Array.from({ length: padCount }).map((_, i) => (
          <View key={`me${i}`} style={b1RowS}>
            <Cell w={AS[0]} kind="val"> </Cell><Cell w={AS[1]} kind="val"> </Cell>
            <Cell w={AS[2]} kind="amt"> </Cell><Cell w={AS[3]} kind="amt"> </Cell><Cell w={AS[4]} kind="val"> </Cell>
          </View>
        ))}
      </View>

      {/* 바. 신고액 */}
      <View style={b1Wrap}>
        <View style={b1RowS}>
          <Cell w={DEC[0]} kind="head">바. 가업상속공제 신고액</Cell>
          <Cell w={DEC[1]} kind="amt">{f(d.declaredAmount)}</Cell>
        </View>
      </View>
      {d.appliedCap != null ? (
        <Text style={{ fontSize: 7, color: "#6b7280", marginTop: 2 }}>
          ※ 적용 한도: {f(d.appliedCap)} (영위기간 기준)
        </Text>
      ) : null}
      <BesshiNotes notes={d.notes} />
      <Text style={s.footer}>{B1.subtitle} · 인쇄 후 식별정보 수기 작성</Text>
    </Page>
  );
}

// 별지6호의2 — react-pdf에는 rowSpan이 없어 「왼쪽 묶음 칸 + 오른쪽 열(View)」로 만든다. 오른쪽 열 안의 %는 그 열 기준이다.
function B62Band({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={b1RowS}>
      <Cell w="8%" kind="head">{label}</Cell>
      <View style={{ width: "92%" }}>{children}</View>
    </View>
  );
}

/** ⑤·⑧·⑨ 분수 칸 안쪽 폭(pt) — 약분되지 않는 긴 분수를 칸 안에서 줄바꿈한다 */
const B62_SHARE_PT = 55;
/** 상속인 성명 칸 안쪽 폭(pt) */
const B62_NAME_PT = 70;
/** 상속인 표 열 폭 — 성명·주민번호·⑤·⑥·⑦·⑧ (오른쪽 열 기준) */
const B62_HEIR = ["15%", "18%", "12%", "12%", "31%", "12%"] as const;

function Besshi6_2Page({ d }: { d: Besshi6_2Data }) {
  const money = (v: number | undefined) => (v != null ? f(v) : " ");
  const person = (name: string | undefined, residentNumber: string | undefined) => (
    <View style={b1RowS}>
      <Cell w="14%" kind="head">성명</Cell><Cell w="24%" kind="val" breakAt={110}>{name ?? " "}</Cell>
      <Cell w="22%" kind="head">주민등록번호</Cell><Cell w="40%" kind="val">{residentNumber ?? " "}</Cell>
    </View>
  );
  const wide = (label: string, value: string | undefined) => (
    <View style={b1RowS}>
      <Cell w="14%" kind="head">{label}</Cell><Cell w="86%" kind="val">{value ?? " "}</Cell>
    </View>
  );
  const [NM, RN, SH, TEN, HOME, QS] = B62_HEIR;
  const heirRow = (key: string, cells: string[]) => (
    <View key={key} style={b1RowS} wrap={false}>
      <Cell w={NM} kind="val" breakAt={B62_NAME_PT}>{cells[0]}</Cell>
      <Cell w={RN} kind="val">{cells[1]}</Cell>
      <Cell w={SH} kind="amt" breakAt={B62_SHARE_PT}>{cells[2]}</Cell>
      <Cell w={TEN} kind="val">{cells[3]}</Cell>
      <Cell w={HOME} kind="val"> </Cell>
      <Cell w={QS} kind="amt" breakAt={B62_SHARE_PT}>{cells[4]}</Cell>
    </View>
  );

  return (
    <Page size="A4" style={s.page}>
      <Text style={{ fontSize: 8, color: "#6b7280", marginBottom: 2 }}>{B6_2.subtitle}</Text>
      <Text style={s.title}>{B6_2.title}</Text>
      <Text style={{ fontSize: 7, color: "#6b7280", marginBottom: 4 }}>※ 뒤쪽의 작성방법을 읽고 작성하시기 바랍니다.</Text>

      <Text style={b1SectionTitle}>1. 신고자</Text>
      <View style={b1Wrap}>
        <B62Band label="피상속인">
          {person(d.decedentName, d.decedentResidentNumber)}
          {wide("상속개시일", d.deathDate)}
        </B62Band>
        <B62Band label={"신청인\n(상속인)"}>
          {person(d.applicantName, d.applicantResidentNumber)}
          {wide("주소", undefined)}
        </B62Band>
      </View>

      <Text style={b1SectionTitle}>2. 동거주택 현황</Text>
      <View style={b1Wrap}>
        <B62Band label="동거주택">
          {wide("소재지", d.address)}
          <View style={b1RowS}>
            <Cell w="12%" kind="head">취득일</Cell>
            <Cell w="12%" kind="val">{d.acquisitionDate ?? " "}</Cell>
            <Cell w="22%" kind="head">{"① 동거기간\n(상속인이 미성년자인 기간은 제외)"}</Cell>
            <Cell w="16%" kind="val">{d.cohabitPeriod ?? " "}</Cell>
            <Cell w="22%" kind="head">{"② 평가가액\n(주택가액-담보채무액)"}</Cell>
            <Cell w="16%" kind="amt">{money(d.evaluatedValue)}</Cell>
          </View>
          <View style={b1RowS}>
            <Cell w="40%" kind="head">③ 상속개시일부터 소급하여 10년 이상 계속 1세대 1주택 여부</Cell>
            <View style={{ width: "60%" }}>
              <Cell w="100%" kind="val">{b1chk("해당", d.isSingleHousehold)}</Cell>
              <View style={b1RowS}>
                <Cell w="28%" kind="val">{b1chk("해당안됨", d.isSingleHousehold === false)}</Cell>
                <Cell w="52%" kind="val">④ 예외유형</Cell>
                <Cell w="20%" kind="val"> </Cell>
              </View>
            </View>
          </View>
        </B62Band>
      </View>
      <Text style={{ fontSize: 7, color: "#374151", marginTop: -4, marginBottom: 4 }}>
        {`④ 예외유형: ${B6_2_EXCEPTION_TYPES.join(" / ")}`}
      </Text>

      <View style={b1Wrap}>
        <B62Band label="상속인">
          <View style={b1RowS}>
            <Cell w={NM} kind="head">성명</Cell>
            <Cell w={RN} kind="head">주민등록번호</Cell>
            <Cell w={SH} kind="head">⑤ 동거주택지분</Cell>
            <View style={{ width: `${parseFloat(TEN) + parseFloat(HOME)}%` }}>
              <Cell w="100%" kind="head">요건충족 여부</Cell>
              <View style={b1HeadRow}>
                <Cell w={`${(parseFloat(TEN) / (parseFloat(TEN) + parseFloat(HOME))) * 100}%`} kind="head">⑥ 10년 이상 동거</Cell>
                <Cell w={`${(parseFloat(HOME) / (parseFloat(TEN) + parseFloat(HOME))) * 100}%`} kind="head">
                  {"⑦ 무주택자\n(피상속인과 공동으로 1세대 1주택을 보유한 자 포함)"}
                </Cell>
              </View>
            </View>
            <Cell w={QS} kind="head">{"⑧ 요건충족\n지분"}</Cell>
          </View>
          {d.heirRows.map((r, i) =>
            heirRow(`h${i}`, [
              r.name,
              r.residentNumber ?? " ",
              besshi6_2ShareText(r.cohabitShareLabel, r.cohabitShare) || " ",
              r.meetsCohabitYears === undefined ? " " : r.meetsCohabitYears ? "○" : "×",
              besshi6_2ShareText(r.qualifiedShareLabel, r.qualifiedShare) || " ",
            ]),
          )}
          {Array.from({ length: Math.max(0, B6_2.minHeirRows - d.heirRows.length) }, (_, i) =>
            heirRow(`b62-pad-${i}`, [" ", " ", " ", " ", " "]),
          )}
          <View style={b1RowS}>
            <Cell w={`${100 - parseFloat(QS)}%`} kind="head">⑨ 계</Cell>
            <Cell w={QS} kind="amt" breakAt={B62_SHARE_PT}>
              {besshi6_2ShareText(d.totalQualifiedShareLabel, d.totalQualifiedShare) || " "}
            </Cell>
          </View>
        </B62Band>
      </View>

      {/* 제목·표를 한 덩어리로 다음 쪽에 넘긴다 */}
      <View wrap={false}>
        <Text style={b1SectionTitle}>3. 동거주택 상속공제</Text>
        <View style={b1Wrap}>
          <View style={b1RowS}>
            <Cell w="58%" kind="head">
              {`⑩ 동거주택 공제대상액 (② 평가가액 × ⑨ 요건충족지분${d.deductionRatePercent ? ` × 공제율 ${d.deductionRatePercent}%` : ""})`}
            </Cell>
            <Cell w="42%" kind="amt">{money(d.deductionBase)}</Cell>
          </View>
          <View style={b1RowS}>
            <Cell w="10%" kind="head">{"동거주택\n상속공제"}</Cell>
            <View style={{ width: "90%" }}>
              <View style={b1RowS}>
                <Cell w="53.33%" kind="head">⑪ 한도금액</Cell><Cell w="46.67%" kind="amt">{f(d.cap)}</Cell>
              </View>
              <View style={b1RowS}>
                <Cell w="53.33%" kind="head">⑫ 동거주택상속공제액 (⑩과 ⑪ 중 적은 금액)</Cell>
                <Cell w="46.67%" kind="amt">{money(d.deductionAmount)}</Cell>
              </View>
            </View>
          </View>
        </View>
      </View>

      <View wrap={false} style={{ marginTop: 6 }}>
        <Text style={{ fontSize: 8 }}>
          「상속세 및 증여세법」 제23조의2 및 같은 법 시행령 제20조의2에 따라 동거주택상속공제신고서를 제출합니다.
        </Text>
        <Text style={{ fontSize: 8, textAlign: "right", marginTop: 6 }}>
          년     월     일     신고인 (서명 또는 인)  세무서장 귀하
        </Text>
      </View>
      <View wrap={false} style={{ marginTop: 8 }}>
        <View style={b1Wrap}>
          {/* 「수수료 없음」은 두 행을 합친 한 칸(원문) */}
          <View style={b1RowS}>
            <View style={{ width: "88%" }}>
              <View style={b1RowS}>
                <Cell w="20.45%" kind="head">{"신청(신고)인\n제출서류"}</Cell>
                <Cell w="79.55%" kind="val">{B6_2_FOOT.attach.join("\n")}</Cell>
              </View>
              <View style={b1RowS}>
                <Cell w="20.45%" kind="head">{"담당공무원\n확인사항"}</Cell>
                <Cell w="79.55%" kind="val">{B6_2_FOOT.official.join("\n")}</Cell>
              </View>
            </View>
            <Cell w="12%" kind="head">{B6_2_FOOT.fee}</Cell>
          </View>
        </View>
        <Text style={{ fontSize: 8, fontWeight: 700, textAlign: "center", marginTop: 4 }}>{B6_2_FOOT.consentTitle}</Text>
        <Text style={{ fontSize: 7, marginTop: 2 }}>{B6_2_FOOT.consent}</Text>
        <Text style={{ fontSize: 8, textAlign: "right", marginTop: 6 }}>{B6_2_FOOT.consentSign}</Text>
      </View>
      <BesshiNotes notes={d.notes} />
      <Text style={s.footer}>{B6_2.subtitle} · 인쇄 후 식별정보 수기 작성</Text>
    </Page>
  );
}

/** 부표3·별지5호·별지1호·별지2호·별지6호의2 Page 배열 — 통합 결과 PDF에서 재사용(화면 서식 순서) */
export function DeductionBesshiPages({
  bp3,
  b5,
  b1,
  b2,
  b6_2,
}: DeductionBesshiData) {
  return (
    <>
      <Buppyo3Page d={bp3} />
      {b5 ? <Besshi5Page d={b5} /> : null}
      {b1 ? <Besshi1Page d={b1} /> : null}
      {b2 ? <Besshi2Page d={b2} /> : null}
      {b6_2 ? <Besshi6_2Page d={b6_2} /> : null}
    </>
  );
}

export interface DeductionBesshiData {
  bp3: Buppyo3Data;
  b5: Besshi5Data | null;
  b1: Besshi1Data | null;
  b2: Besshi2Data | null;
  b6_2: Besshi6_2Data | null;
}

export function InheritanceDeductionBesshiPdf(props: DeductionBesshiData) {
  return (
    <Document>
      <DeductionBesshiPages {...props} />
    </Document>
  );
}

export function generateDeductionBesshiPdfFilename(deathDate?: string): string {
  return `채무공과장례상속공제외_${deathDate ?? "별지"}.pdf`;
}
