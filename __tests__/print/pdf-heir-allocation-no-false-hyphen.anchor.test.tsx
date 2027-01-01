/**
 * 상속세 PDF 「상속인별 상속세부담액 집계」 — 한 낱말 안에서 글꼴이 바뀌는 자리에 하이픈이 생겨 줄이 나뉘지 않는다.
 *
 * 결함: 「§3①」의 ①은 대체 글꼴이라 react-pdf가 낱말을 둘로 보고 「§3-」/「① 비율」로 나눴다(textkit wrapWords가 글꼴 구간마다
 * 낱말을 자르고, 구간 사이를 하이픈 줄바꿈 자리로 둔다).
 */
import { it, expect, beforeAll } from "vitest";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { NO_MID_WORD_BREAK } from "@/lib/pdf/besshi-pdf-format";
import { InheritanceHeirAllocationSection } from "@/lib/pdf/sections/inheritance-heir-allocation-section";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

/** 좁은 칸에 「aaaa bbbbXXXX」 — XXXX만 다른 글꼴 구간 */
async function drawn(props: object) {
  const buf = await renderToBuffer(
    <Document>
      <Page size="A4" style={{ padding: 40, fontFamily: "NanumGothic", fontSize: 10 }}>
        <View style={{ width: 60 }}>
          <Text {...props}>
            aaaa bbbb<Text style={{ fontWeight: 700 }}>XXXX</Text>
          </Text>
        </View>
      </Page>
    </Document>,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  return items.map((i) => ("str" in i ? i.str : "")).join("");
}

it("글꼴이 바뀌는 자리 — 기본값은 하이픈이 생기고, 집계 표의 설정은 낱말을 통째로 다음 줄에 둔다", async () => {
  expect(await drawn({})).toContain("-"); // 라이브러리 동작이 바뀌면 여기서 알게 된다
  const fixed = await drawn(NO_MID_WORD_BREAK);
  expect(fixed).not.toContain("-");
  expect(fixed.replace(/\s/g, "")).toBe("aaaabbbbXXXX");
});

const heirs = [
  { id: "a", relation: "child", name: "갑", birthDate: "1970-01-01" },
  { id: "z", relation: "corporate", name: "법인", isHeir: false, isForProfit: true },
] as unknown as Heir[];
const land = (to: string, v: number) => ({ id: `e-${to}`, category: "real_estate_land", name: to, marketValue: v, heirAllocations: [{ heirId: to, amount: v }] });

/** 요소 트리를 펼쳐 react-pdf Text 요소를 모은다(함수 컴포넌트는 불러서 펼친다 — hook 없음) */
function texts(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  if (typeof node.type === "function") return texts((node.type as (p: object) => ReactNode)(node.props));
  const here = (node.type as unknown) === Text ? [node as ReactElement<Record<string, unknown>>] : [];
  return [...here, ...texts(Children.toArray(node.props.children))];
}

/** 조건부 안내문(법정상속분 안분·배분 주의)까지 렌더되는 입력을 함께 본다 */
it.each([
  ["협의분할 입력", [land("a", 15e8), land("z", 5e8)], 0, []],
  ["협의분할 미입력 + 채무가 상속재산 이상", [{ ...land("a", 20e8), heirAllocations: [] }], 25e8, ["법정상속분", "확인 필요"]],
])("집계 섹션의 모든 글자 칸에 그 설정이 들어 있다 — %s", (_name, estateItems, debts, notices) => {
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-08-01", estateItems, funeralExpense: 0,
    funeralIncludesBongan: false, debts, preGiftsWithin10Years: [], heirs, deductionInput: { heirs },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
  const all = texts(<InheritanceHeirAllocationSection result={result} heirs={heirs} />);
  const strings = all.map((t) => [t.props.children].flat().join(""));
  for (const notice of notices) expect(strings.some((v) => v.startsWith("ⓘ") && v.includes(notice))).toBe(true);
  expect(all.length).toBeGreaterThan(40);
  expect(all.filter((t) => t.props.hyphenationPenalty !== 10000)).toEqual([]);
});
