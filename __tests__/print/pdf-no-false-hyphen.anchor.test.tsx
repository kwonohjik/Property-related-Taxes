/**
 * 낱말 중간 가짜 하이픈 — 별지9호·부표2·부표5 이름 칸, 「주의 사항」·「계산 단계」 (2027-01-01 사양 18).
 *
 * 결함: 한글+한자 이름은 글꼴이 바뀌는 자리에서 「金壽限無-」처럼 끊겼다. 집계 표의 설정(hyphenationPenalty)만으로는 부족했다 —
 * 콜백이 받는 조각이 모두 칸보다 좁으면 끊을 자리가 없어 react-pdf가 하이픈 자리로 되돌아간다.
 * 테스트 글꼴은 대체 글꼴 구간을 만들지 못하므로(한 파일), 굵기가 다른 중첩 Text로 구간을 만든다. 실제 앱 글꼴 렌더는 수동 확인.
 */
import { it, expect, beforeAll, describe } from "vitest";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { NO_MID_WORD_BREAK, noFalseHyphen } from "@/lib/pdf/besshi-pdf-format";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { GiftWarningPdfNotes } from "@/lib/pdf/sections/gift-warning-notes";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { GiftTaxResult, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

beforeAll(registerLocalTestFonts);

/** 폭 60pt 칸에 글꼴 구간이 셋인 낱말을 그린다 */
async function drawn(parts: [string, string, string], props: object) {
  const buf = await renderToBuffer(
    <Document>
      <Page size="A4" style={{ padding: 40, fontFamily: "NanumGothic", fontSize: 10 }}>
        <View style={{ width: 60 }}>
          <Text {...props}>
            {parts[0]}<Text style={{ fontWeight: 700 }}>{parts[1]}</Text>{parts[2]}
          </Text>
        </View>
      </Page>
    </Document>,
  );
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  return items.flatMap((i) => ("str" in i && i.str.trim() ? [{ str: i.str, right: i.transform[4] + i.width }] : []));
}

describe("noFalseHyphen", () => {
  // 조각은 모두 60pt보다 좁고 낱말 전체는 넓다
  const parts: [string, string, string] = ["abcdefgh", "ijklnopq", "rstuvxyz"];

  it("조각이 모두 칸보다 좁은 넓은 낱말 — 하이픈·소실·칸 넘침이 없다", async () => {
    const text = parts.join("");
    const join = (items: { str: string }[]) => items.map((i) => i.str).join("");
    expect(join(await drawn(parts, NO_MID_WORD_BREAK))).toContain("-"); // 설정만으로는 하이픈이 남는다
    const fixed = await drawn(parts, noFalseHyphen(text, 60, 10));
    expect(join(fixed)).toBe(text);
    expect(fixed.filter((i) => i.right > 100.5)).toEqual([]);
  });

  it("칸보다 넓은 낱말의 조각만 글자 단위로 끊는다", () => {
    const { hyphenationCallback } = noFalseHyphen("주식회사 김수한무金壽限無거북이", 50, 7);
    expect(hyphenationCallback("주식회사")).toEqual(["주식회사"]);
    expect(hyphenationCallback("金壽限無")).toEqual(["金", "", "壽", "", "限", "", "無", ""]);
  });
});

/** 요소 트리를 펼쳐 글자 → Text 속성을 모은다(함수 컴포넌트는 불러서 펼친다 — hook 없음) */
function texts(node: ReactNode): { text: string; props: Record<string, unknown> }[] {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  if (typeof node.type === "function") return texts((node.type as (p: object) => ReactNode)(node.props));
  const el = node as ReactElement<Record<string, unknown> & { children?: ReactNode }>;
  const here = (node.type as unknown) === Text ? [{ text: [el.props.children].flat().join(""), props: el.props }] : [];
  return [...here, ...texts(Children.toArray(node.props.children))];
}
const unguarded = (all: ReturnType<typeof texts>, match: (t: string) => boolean) => {
  const hit = all.filter((t) => match(t.text));
  expect(hit.length).toBeGreaterThan(0);
  return hit.filter((t) => t.props.hyphenationPenalty !== 10000 || typeof t.props.hyphenationCallback !== "function").map((t) => t.text);
};

const NAME = "김수한무金壽限無거북이와두루미三千甲子동방삭";

describe("상속세 결과 PDF", () => {
  const heirs = [
    { id: "a", relation: "child", name: NAME, birthDate: "1975-01-01" },
    { id: "z", relation: "corporate", name: `${NAME}법인`, isHeir: false, isForProfit: true },
  ];
  const estateItems = [{
    id: "t", category: "real_estate_land", name: `${NAME}땅`, marketValue: 30e8,
    heirAllocations: [{ heirId: "a", amount: 20e8 }, { heirId: "z", amount: 10e8 }],
  }];
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-05-01", estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
  const resultData = { ...result, warnings: ["시험 문장 §13①-가"] } as unknown as Record<string, unknown>;
  const all = (ids: string[]) => texts(
    <ResultPdfDocument taxType="inheritance" taxTypeLabel="상속세" createdAt="x" resultData={resultData} selectedSectionIds={ids}
      inputData={{ heirs, estateItems, deathDate: "2026-05-01", decedentName: NAME, decedentResidentNumber: "" }} />,
  );

  it.each(["filing-form-9", "besshi-buppyo-2", "besshi-buppyo-5", "heir-allocation-summary"])("%s — 이름이 든 칸 모두에 설정이 있다", (id) => {
    expect(unguarded(all([id]), (t) => t.includes(NAME))).toEqual([]);
  });

  it("「주의 사항」·「계산 단계」 글자에 설정이 있다", () => {
    const list = all(["tax-summary"]);
    expect(unguarded(list, (t) => t.startsWith("※ 시험 문장"))).toEqual([]);
    // 과세표준 등 위 「계산 내역」 표와 라벨이 같은 단계를 피하려고 세액공제 단계로 본다
    const steps = result.creditDetail.breakdown.flatMap((b) => [b.label, b.note, b.lawRef]).filter((t): t is string => !!t);
    expect(unguarded(list, (t) => steps.includes(t))).toEqual([]);
  });
});

it("증여세 「주의 사항」도 같은 설정이다", () => {
  const list = texts(<GiftWarningPdfNotes result={{ warnings: ["시험 문장 §47①"] } as unknown as GiftTaxResult} />);
  expect(unguarded(list, (t) => t.startsWith("※"))).toEqual([]);
});
