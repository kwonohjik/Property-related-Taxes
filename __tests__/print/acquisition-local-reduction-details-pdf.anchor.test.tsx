/**
 * 취득세 PDF — 인구감소지역 주택 §75의5 · 지방 미분양 아파트 §33의3④ · 농어촌 주택개량 §16 · 빈집 정비 §75의6 감면 상세
 * 화면 결과 카드(`LocalReductionDetailCards`)와 같은 정보가 PDF에 실린다. 엔진 실측 결과를 그대로 넣고 구조 순회로 문구를 확인한다.
 */
import { describe, it, expect } from "vitest";
import type { ReactNode, ReactElement } from "react";
import { isValidElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { AcquisitionReductionDetailsPdf } from "@/lib/pdf/sections/acquisition-reduction-details-section";
import { built, house, pop, rural, unsold, vacant } from "../tax-engine/acquisition-tax/regional-housing-fixtures";

/** 함수 컴포넌트는 호출해 펼치고, react-pdf 기본 요소(Text·View)는 children을 따라간다 */
function texts(node: ReactNode): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (typeof el.type === "function") return texts((el.type as (p: unknown) => ReactNode)(el.props));
    return texts(el.props.children as ReactNode);
  }
  return [];
}
const pdfText = (r: unknown) => texts(<AcquisitionReductionDetailsPdf r={r as never} />).join("\n");

describe("인구감소지역 주택 §75의5", () => {
  it("5억 + 조례 25% — 산식 · 감면율 50% · 한도 적용 전·후 · 조례 추가 · 감면 취득세 1,500,000 · 근거", () => {
    const r = house(500_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.25 }));
    const d = r.popDeclineDetail!;
    expect(d.isEligible).toBe(true);
    const t = pdfText(r);
    expect(t).toContain("인구감소지역 주택 감면 (지특법 §75의5④)");
    expect(t).toContain("산식: 취득세 5,000,000원 × 25% = 1,250,000원");
    expect(t).toContain("취득세 감면율(지방교육세 연동)");
    expect(t).toContain("50%");
    expect(t).toContain("법률분 25% 경감 (한도 적용 전)");
    expect(t).toContain("법률분 25% 경감 (한도 적용 후)");
    expect(t).toContain("지자체 조례 추가 경감");
    expect(t).toContain("합산 한도 적용(법률분 + 조례 추가 경감)");
    expect(t).toContain("감면 취득세");
    expect(t).toContain("1,500,000");
    expect(t).toContain(`근거: ${d.legalBasis.join(" · ")}`);
  });
  it("불성립 — 사유 · 확인 필요 · 한도 줄 없음", () => {
    const r = house(500_000_000, "2026-06-01", pop({ regionCode: undefined }));
    const t = pdfText(r);
    expect(t).toContain("요건 미충족 — 감면 미적용");
    for (const x of r.popDeclineDetail!.ineligibleReasons) expect(t).toContain(`• ${x}`);
    expect(t).not.toContain("법률분 25% 경감");
  });
});

describe("지방 미분양 아파트 §33의3④", () => {
  it("분양 4억 — 감면 취득세 1,000,000", () => {
    const t = pdfText(house(400_000_000, "2026-06-01", unsold()));
    expect(t).toContain("지방 미분양 아파트 감면 (지특법 §33의3④)");
    expect(t).toContain("1,000,000");
    expect(t).toContain("근거: 지방세특례제한법 §33의3④");
  });
});

describe("농어촌 주택개량 §16", () => {
  it("1억 신축 — 280만원 이하 전액 면제 산식 · 감면율 100%", () => {
    const t = pdfText(built(100_000_000, "2026-06-01", rural()));
    expect(t).toContain("농어촌 주택개량 감면 (지특법 §16)");
    expect(t).toContain("280만원 이하라 전액 면제");
    expect(t).toContain("100%");
    expect(t).toContain("2,800,000");
  });
  it("3억 신축 — 280만원 공제", () => {
    expect(pdfText(built(300_000_000, "2026-06-01", rural()))).toContain("280만원 공제");
    // AF-19 등식 — 공제 후 세액 = 5,600,000원 · 감면액 2,800,000원
    expect(pdfText(built(300_000_000, "2026-06-01", rural()))).toContain("280만원 공제 = 5,600,000원 (감면액 2,800,000원)");
  });
});

describe("빈집 정비 §75의6", () => {
  it("E-1 — 감면 취득세 750,000", () => {
    const t = pdfText(built(200_000_000, "2027-06-01", { areaSqm: 100, ...vacant() }));
    expect(t).toContain("빈집 정비 감면 (지특법 §75의6)");
    expect(t).toContain("750,000");
  });
});

describe("감면 상세가 없으면 아무것도 싣지 않는다 · 문서 전체 렌더 성공", () => {
  it("일반 매매", () => {
    expect(pdfText(house(200_000_000, "2026-06-01"))).toBe("");
  });
  const cases = {
    pop: house(500_000_000, "2026-06-01", pop({ popDeclineOrdinanceRate: 0.25 })),
    unsold: house(400_000_000, "2026-06-01", unsold()),
    rural: built(100_000_000, "2026-06-01", rural()),
    vacant: built(200_000_000, "2027-06-01", { areaSqm: 100, ...vacant() }),
  };
  for (const [name, r] of Object.entries(cases)) {
    it(`${name} 렌더`, async () => {
      for (const ids of [undefined, ["tax-detail"]]) {
        const buf = await renderToBuffer(
          <ResultPdfDocument taxType="acquisition" taxTypeLabel="취득세" createdAt="2026-12-21" resultData={r as never} selectedSectionIds={ids} />,
        );
        expect(buf.length).toBeGreaterThan(1000);
      }
    });
  }
});
