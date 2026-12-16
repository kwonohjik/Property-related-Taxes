/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 PDF(증여세 결과 PDF의 `filing-form-10-3`) — 본표·부표1~5. 계획: gift-related-corp-45-3-besshi10-3.plan.md PR-5.
 * 화면(`RcBesshiGiftSection`)과 같은 echo·같은 파생(`deriveRcBesshi`)을 읽는다 — 화면에 나온 값 칸·각주가 PDF에도 같은 문자열로 있는지(parity)와
 * 국세청 책자 사례 1·2 금액, 선택·옛 결과 게이트, 서식 칸 번호 글리프(V-15)를 본다. 엔진 결과는 실제 경로처럼 JSON 왕복 후 넘긴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { RcBesshiDeemedPdfDocument } from "@/lib/pdf/GiftRelatedCorpBesshiPdf";
import { RcBesshiGiftSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { pickRcRecipient, rcFormCarry, rcIdentityCarry } from "@/lib/calc/gift-deemed-rc-form";
import { rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

type R = Record<string, unknown>;
/** react-pdf 요소 트리를 펼쳐 줄 단위 문자열을 모은다 — Text 하나 = 한 줄 */
function lines(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) lines(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return lines((el.type as (p: unknown) => unknown)(el.props), out);
  const parts = lines(el.props.children, []);
  if (el.type === "TEXT") out.push(parts.join("")); else out.push(...parts);
  return out;
}
const json = <T,>(v: T): R => JSON.parse(JSON.stringify(v)) as R;
const norm = (t: string) => t.replace(/\s+/g, " ").trim();

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;

const RRN_KI = "800101-1234567";
const BIZ = (n: number) => `${n}${n}${n}-11-1111${n}`;
const P = (idNo: string, relationLabel: string, maxHolder: "" | "yes" | "no", extra: Partial<{ email: string; address: string; phone: string }> = {}) => ({
  idNo, relationLabel, maxHolder, email: "", address: "", phone: "", ...extra,
});
/** 책자 사례 1 전 칸 입력(`related-corp-besshi-10-3-identity.test.tsx`의 ID1과 같다) */
const ID1: RelatedCorpIdentity = rcIdentityOf({
  beneficiaryName: "㈜서울",
  beneficiaryBizNo: BIZ(1),
  beneficiaryAddress: "서울 중구 세종대로",
  fiscalYearStart: "2025-01-01",
  agentName: "세무법인 가나",
  agentBizNo: BIZ(2),
  agentMgmtNo: "M-77",
  agentBirthDate: "1970-01-01",
  agentPhone: "02-000-0000",
  largeCorpKind: "mutual",
  parties: {
    ki: P(RRN_KI, "본인", "yes", { email: "kim@example.test", address: "서울 강남구", phone: "010-1111-2222" }),
    jb: P("820202-2345678", "처", "yes"),
    pk: P("", "", "no"),
    gn: P(BIZ(3), "특수관계", "yes"),
    dj: P("", "", "no"),
  },
  partners: {
    b: { bizNo: BIZ(4), address: "경기 성남시", phone: "031-111-1111", specialRelation: "6" },
    a: { bizNo: BIZ(5), address: "", phone: "", specialRelation: "6" },
    c: { bizNo: BIZ(6), address: "", phone: "", specialRelation: "7" },
  },
});

function carried(result: DeemedGiftResult, idx: number, identity?: Partial<RelatedCorpIdentity>): EstateItem {
  const selected = pickRcRecipient(result.recipientBreakdown, idx)!;
  return {
    id: `deemed-rc-${selected.recipientName}`,
    category: "other",
    name: `일감몰아주기 이익 — ${selected.recipientName}`,
    marketValue: selected.subtotal,
    isAggregationExcludedGift: true,
    aggregationExcludedClass: "deemed_profit",
    ...rcFormCarry(result, selected),
    ...(identity ? rcIdentityCarry({ rcIdentity: identity }) : {}),
  };
}
const giftInput = (items: EstateItem[]): GiftTaxInput => ({
  giftDate: "2025-12-31",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
});
const pdfEl = (items: EstateItem[], ids: string[] = ["filing-form-10-3"], extra: R = {}) =>
  GiftSelectedBesshiPages({
    resultData: json(calcGiftTax(giftInput(items))),
    inputData: json({ giftItems: items, donor: "father", ...extra }),
    selectedSectionIds: ids,
  });
const pdf = (items: EstateItem[], ids?: string[], extra?: R) => lines(pdfEl(items, ids, extra));
const screen = (item: EstateItem, items: EstateItem[] = [item]) =>
  render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput(items))} singleItem={items.length === 1} />).container;

describe("본표 — 책자 금액", () => {
  it("P-1 사례 1: ⑰ 증여일 · ㉒ 29,160,000 · ㉚ 2,828,520 (본표 세액 칸)", () => {
    const t = pdf([carried(res1(), 0)]);
    expect(t).toContain("증여세과세표준신고 및 자진납부계산서");
    expect(t).toContain("2025.12.31.");
    expect(t).toContain("29,160,000");
    expect(t).toContain("2,828,520");
  });
  it("P-2 사례 2: ㉒ 합계 3,652,485,176 · ㉚ 1,325,255,311(엔진 값 — 책자 …310은 1원 오기, Q-5)", () => {
    const t = pdf([carried(res2(), 0)]);
    expect(t).toContain("3,652,485,176");
    expect(t).toContain("1,325,255,311");
    expect(t).not.toContain("1,325,255,310");
  });
  it("P-3 쪽 구성 — 본표 → 부표1 → 부표3 → 부표4 → 부표5 순서(부표2는 작성 대상일 때만)", () => {
    const t = pdf([carried(res1(), 0)]);
    const at = (needle: string) => t.findIndex((l) => l.includes(needle));
    const order = ["[별지 제10호의3서식] <개정 2025. 3. 21.>", "[별지 제10호의3서식 부표 1]", "[별지 제10호의3서식 부표 3]", "[별지 제10호의3서식 부표 4]", "[별지 제10호의3서식 부표 5]"].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("게이트", () => {
  it("P-4 선택하지 않으면 쪽이 없다 · 이관 항목이 없어도 없다", () => {
    const item = carried(res1(), 0);
    expect(pdf([item], ["filing-form-10"]).some((l) => l.includes("별지 제10호의3서식"))).toBe(false);
    expect(pdf([{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }]).length).toBe(0);
  });
  it("P-5 옛 결과(echo 없음)는 쪽이 없고 throw하지 않는다", () => {
    const { relatedCorpForm: _drop, ...bare } = carried(res1(), 0);
    void _drop;
    expect(() => pdf([bare as EstateItem])).not.toThrow();
    expect(pdf([bare as EstateItem]).length).toBe(0);
  });
  it("P-6 다른 증여가 섞이면 세액 칸 ㉓~㉝는 빈칸 + 안내(화면과 같은 Q-6 가드)", () => {
    const t = pdf([carried(res1(), 0), { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }]);
    expect(t).not.toContain("2,828,520");
    expect(t.some((l) => l.includes("다른 증여도 있어"))).toBe(true);
  });
  it("P-7 마법사 증여일을 바꾸면 ⑰과 달라 세액 칸을 비운다(화면과 같은 giftDate 가드)", () => {
    const item = carried(res1(), 0);
    expect(pdf([item], undefined, { giftDate: "2025-12-31" })).toContain("2,828,520");
    const t = pdf([item], undefined, { giftDate: "2026-01-15" });
    expect(t).not.toContain("2,828,520");
    expect(t.some((l) => l.includes("증여일을 바꿔"))).toBe(true);
  });
});

/** 화면의 값 칸·각주를 모아 PDF 줄과 대조한다 — 못 찾은 칸을 `id=값`으로 돌려준다 */
function missingFromPdf(container: HTMLElement, t: string[]): { missing: string[]; cells: number; notes: number } {
  const hay = t.map(norm);
  const has = (needle: string) => hay.some((l) => l.includes(needle));
  const leaves = [...container.querySelectorAll<HTMLElement>('[data-testid^="rc-form-"]')].filter((e) => !e.querySelector("[data-testid]"));
  const noteEls = [...container.querySelectorAll<HTMLElement>('[data-testid="rc-form-main-notes"] li, p.text-micro')].filter((e) => !/^210mm/.test(norm(e.textContent ?? "")));
  const cellMiss = leaves
    .map((e) => ({ id: e.dataset.testid as string, text: norm(e.textContent ?? "") }))
    .filter((c) => c.text !== "" && !c.id.endsWith("-section"))
    .filter((c) => !has(c.text))
    .map((c) => `${c.id}=${c.text}`);
  const noteMiss = noteEls.map((e) => norm(e.textContent ?? "")).filter((x) => x !== "" && !has(x)).map((x) => `[각주] ${x.slice(0, 40)}…`);
  return { missing: [...cellMiss, ...noteMiss], cells: leaves.length, notes: noteEls.length };
}

describe("parity — 화면의 모든 값 칸·각주가 PDF에 같은 문자열로 있다", () => {
  const cases: [string, () => EstateItem][] = [
    ["사례 1 · 입력 없음", () => carried(res1(), 0)],
    ["사례 1 · 정배우(수증자 2)", () => carried(res1(), 1)],
    ["사례 2 · 입력 없음(다층·배당)", () => carried(res2(), 0)],
    ["사례 1 · 인적사항 전 칸 입력", () => carried(res1(), 0, ID1)],
  ];
  for (const [name, mk] of cases) {
    it(`P-8 ${name}`, () => {
      const item = mk();
      const { container } = render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />);
      const r = missingFromPdf(container, pdf([item]));
      expect(r.cells).toBeGreaterThan(60);
      expect(r.notes).toBeGreaterThan(3);
      expect(r.missing).toEqual([]);
    });
  }
  it("P-9 인적사항을 넣으면 본표 ②~⑯·부표1·4·5의 입력 칸이 값으로 채워진다", () => {
    const t = pdf([carried(res1(), 0, ID1)]);
    for (const v of [RRN_KI, "kim@example.test", "㈜서울", "세무법인 가나", "M-77", BIZ(4)]) expect(t.some((l) => l.includes(v))).toBe(true);
    expect(t.some((l) => l.includes("입력하지 않아 비워 두었습니다"))).toBe(false);
    expect(pdf([carried(res1(), 0)]).some((l) => l.includes("인적사항은 입력하지 않아 비워 두었습니다"))).toBe(true);
  });
  it("P-10 화면 검증 도구 자체 점검 — 칸 하나를 PDF에서 지우면 빨강이 된다", () => {
    const item = carried(res1(), 0);
    const { container } = render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />);
    const t = pdf([item]).filter((l) => l !== "2,828,520");
    expect(missingFromPdf(container, t).missing.some((x) => x.includes("2,828,520"))).toBe(true);
  });
});

describe("실제 PDF 렌더·글리프(V-15)", () => {
  it("P-11 통합 결과 PDF(ResultPdfDocument)가 사례 1·2·인적사항 전부 던지지 않고 만든다", async () => {
    registerLocalTestFonts();
    for (const item of [carried(res1(), 0), carried(res2(), 0), carried(res1(), 0, ID1)]) {
      const buf = await renderToBuffer(
        <ResultPdfDocument
          taxType="gift"
          taxTypeLabel="증여세"
          createdAt="2026-12-13"
          resultData={json(calcGiftTax(giftInput([item])))}
          inputData={json({ giftItems: [item], giftDate: "2025-12-31", donor: "father" })}
          selectedSectionIds={["filing-form-10-3"]}
        />,
      );
      expect(buf.length).toBeGreaterThan(8000);
    }
  }, 30_000); // 실제 PDF 3건 렌더 — 단독 1.0s지만 pre-push 전체 병렬 실행에서 5s 기본 제한을 넘김(2026-12-16 2회 실측 5,005~5,012ms)
  it("P-12 증여의제 결과 화면용 PDF 한 벌(세액 칸 제외)도 만든다", async () => {
    registerLocalTestFonts();
    const buf = await renderToBuffer(<RcBesshiDeemedPdfDocument result={res1()} selectedDoneeIndex={0} />);
    expect(buf.length).toBeGreaterThan(5000);
  });
  it("P-13 V-15 글리프 — PDF에 쓰는 enclosed 글자는 실측(2026-12-13, fontkit)으로 IBM Plex Sans KR 폴백에 있는 범위(①~⑳ ㉑~㉟ ㊱~㊴ ㉠~㉻ ⓐ~ⓒ)뿐이다", () => {
    // NanumGothic에는 이 글자가 없고 BesshiEnclosed(IBM Plex Sans KR)·HanjaFallback(Noto Sans KR)에 U+2460~2473·3251~325F·32B1~32B4·3260~327B·24D0~24D2가 모두 있다.
    // 글꼴은 CDN에서 받으므로 테스트에서 다시 열지 않고, 새 글자(예: ㊵~)가 서식에 생기면 이 범위를 넘어 빨강이 되게 한다.
    const ok = (cp: number) => (cp >= 0x2460 && cp <= 0x2473) || (cp >= 0x3251 && cp <= 0x325f) || (cp >= 0x32b1 && cp <= 0x32b4) || (cp >= 0x3260 && cp <= 0x327b) || (cp >= 0x24d0 && cp <= 0x24d2) || cp === 0x321c;
    const used = new Set<string>();
    for (const item of [carried(res1(), 0, ID1), carried(res2(), 0)]) for (const l of pdf([item])) for (const ch of l) if (/[\u2460-\u24ff\u3200-\u33ff]/.test(ch)) used.add(ch);
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((ch) => !ok(ch.codePointAt(0)!))).toEqual([]);
  });
});

void screen;
