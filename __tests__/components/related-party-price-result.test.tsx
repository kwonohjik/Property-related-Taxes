/**
 * ⑦ 특수관계인 가격 조정 — 양도세 결과 카드·신고서 표·계산 내역서·PDF (계획서 §4.5 · Q-10 · PR-5)
 * 시료는 실제 route 응답(mock 세율)이다 — 폼 → ④ 본문 → POST → 결과뷰/PDF 섹션을 그대로 탄다.
 * 교재 문제 03: Y 양도가액 10억 → 6.5억(증여재산가액 3.5억) · X 5억 → 시가 3억 · C 취득가액 1억 → 3.5억 · 모름 → 조정 없음.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { TransferSection } from "@/lib/pdf/ResultPdfTransferSections";
import { buildSingleFilingHeadPdfRows } from "@/components/calc/results/transfer/filing-head-pdf-rows";
import { relatedPartyPriceViews, relatedPartySaleDisplayPrice } from "@/lib/tax-engine/related-party-price-display";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(cleanup);

function landForm(over: Partial<AssetForm> & { sale: string; acqDate: string; acqPrice: string }): TransferFormData {
  const { sale, acqDate, acqPrice, ...rest } = over;
  const a: AssetForm = {
    ...makeDefaultAsset(1),
    assetKind: "land",
    acquisitionCause: "purchase",
    acquisitionDate: acqDate,
    fixedAcquisitionPrice: acqPrice,
    actualSalePrice: sale,
    ...rest,
  };
  return { ...createDefaultTransferFormData(), transferDate: "2026-06-01", contractTotalPrice: sale, assets: [a] } as TransferFormData;
}
const CORP = (over: Partial<AssetForm> = {}) =>
  landForm({
    ...SALE, sale: "500000000",
    rpSaleCounterparty: "unrelated_corp", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "none", rpSaleCorpDisposition: "unknown",
    ...over,
  });

async function calc(form: TransferFormData): Promise<TransferTaxResult> {
  const res = await POST(
    new NextRequest("http://l/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildTransferTaxRequestBody(form)),
    }),
  );
  const json = await res.json();
  expect(res.status, JSON.stringify(json.error)).toBe(200);
  // 화면이 받는 것 = JSON 왕복 뒤 값(이력 저장 resultData와 같은 모양)
  return json.data.result as TransferTaxResult;
}
const SALE = { acqDate: "2018-06-01", acqPrice: "100000000" };
const ACQ = { sale: "800000000", acqDate: "2020-01-01" };
const Y = () => landForm({ ...SALE, sale: "1000000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" });
const X = () =>
  landForm({ ...SALE, sale: "500000000", rpSaleCounterparty: "related_corp", rpSaleMarketValue: "300000000", rpSaleCorpDisposition: "yes" });
const C = () => landForm({ ...ACQ, acqPrice: "100000000", rpAcqCounterparty: "related_person", rpAcqMarketValue: "500000000", rpAcqGiftTaxed: "yes" });

function renderView(result: TransferTaxResult, form: TransferFormData) {
  return render(<TransferTaxResultView result={result} formData={form} onReset={() => {}} onBack={() => {}} />);
}
const bodyText = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

function collect(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) collect(c, out); return out; }
  const el = node as ReactElement<{ children?: unknown }> & { type?: unknown };
  if (typeof el.type === "function") {
    try { collect((el.type as (p: unknown) => unknown)(el.props), out); } catch { /* 렌더 불가 노드 */ }
    return out;
  }
  collect((el.props ?? {}).children, out);
  return out;
}

describe("표시 문구 정본 — 한국어 풀어쓰기 산식 (값은 엔진 echo)", () => {
  it("Y(부친): 양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000 · 근거 §96③2호", async () => {
    const r = await calc(Y());
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect(v.formula).toBe("양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000");
    expect(v.law).toBe("소득세법 §96 ③ 2호");
    // 접힘 상세 — 시가·거래대가·차액·공제·증여재산가액(마지막 「조정 후」 줄은 산식과 겹쳐 뺀다)
    expect(v.steps.map((s) => s.amount)).toEqual([500_000_000, 1_000_000_000, 500_000_000, -150_000_000, 350_000_000]);
  });

  it("X(특수관계법인 1호): 시가로 대체 — 거래대가 5억 대신 시가 3억", async () => {
    const r = await calc(X());
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect(v.formula).toBe("양도가액 300,000,000 = 법인세법 §52에 따른 시가 300,000,000 (거래대가 500,000,000을 시가로 대체)");
    expect(v.law).toBe("소득세법 §96 ③ 1호");
  });

  it("C(조부 저가양수): 취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000 · 근거 영 §163⑩1호", async () => {
    const r = await calc(C());
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect(v.side).toBe("purchase");
    expect(v.formula).toBe("취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
    expect(v.law).toBe("소득세법 시행령 §163 ⑩ 1호");
  });

  it("echo 가 없으면(옛 이력 · 조정 미사용) 빈 목록이고 양도가액은 폼 값 그대로다", () => {
    expect(relatedPartyPriceViews(undefined)).toEqual([]);
    expect(relatedPartySaleDisplayPrice(undefined, 123)).toBe(123);
  });

  it("양도측 미적용(모름)이면 폼 값 그대로 · 취득측만 적용이면 양도가액은 폼 값 그대로", async () => {
    const unknown = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown",
    });
    const r = await calc(unknown);
    expect(r.relatedPartyPriceAdjustment?.sale?.status).toBe("not_applied");
    expect(relatedPartySaleDisplayPrice(r.relatedPartyPriceAdjustment, 500_000_000)).toBe(500_000_000);
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect(v.applied).toBe(false);
    expect(v.needsConfirmation).toBe(true);
    expect(v.statusLine).toContain("모름");
    const c = await calc(C());
    expect(relatedPartySaleDisplayPrice(c.relatedPartyPriceAdjustment, 800_000_000)).toBe(800_000_000);
  });
});

describe("결과뷰 — 카드 · 신고서 표 · 계산 내역서", () => {
  it("Y: 카드에 산식·근거, 신고서 양도가액 칸은 조정값 650,000,000(1,000,000,000 아님)만", async () => {
    const form = Y();
    renderView(await calc(form), form);
    expect(screen.getByTestId("rp-result-sale-formula").textContent).toContain(
      "양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000",
    );
    expect(screen.getByTestId("rp-result-sale-law").textContent).toContain("소득세법 §96 ③ 2호");
    expect(screen.queryByTestId("rp-result-purchase")).toBeNull();
    // 신고서 양식 표 — 양도가액 행
    const table = document.querySelector("[data-print-section='form-table']")!;
    const row = Array.from(table.querySelectorAll("tr")).find((tr) => tr.textContent?.trim().startsWith("양도가액"))!;
    // 행 = 라벨 + 칸 값(조정 후)만 — 칸 주석(거래대가 부기)은 뺐다(2026-12-18 신고서 양식은 항목명·금액만). 같은 산식은 위 카드·상세명세서가 적는다.
    expect(row.textContent).toBe("양도가액650,000,000");
    // 취득가액 행 — 양도가액 − 양도차익 − 필요경비 역산이라 입력 취득가 1억이 그대로 나온다(자기일관)
    const acqRow = Array.from(table.querySelectorAll("tr")).find((tr) => tr.textContent?.trim().startsWith("취득가액"))!;
    expect(acqRow.textContent).toContain("100,000,000");
    // 계산 내역서 — 양도가액 줄의 근거 문구가 「사용자 입력」이 아니라 조정 산식
    expect(bodyText()).toContain("양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000 — 소득세법 §96 ③ 2호");
    expect(bodyText()).not.toContain("사용자 입력 (실제 매매계약서상 거래금액)");
  });

  it("C: 카드 취득측 산식 · 신고서 취득가액 350,000,000 · 계산 내역서 취득가액 산식에 조정 근거", async () => {
    const form = C();
    renderView(await calc(form), form);
    expect(screen.getByTestId("rp-result-purchase-formula").textContent).toContain(
      "취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000",
    );
    expect(screen.queryByTestId("rp-result-sale")).toBeNull();
    const table = document.querySelector("[data-print-section='form-table']")!;
    const acqRow = Array.from(table.querySelectorAll("tr")).find((tr) => tr.textContent?.trim().startsWith("취득가액"))!;
    expect(acqRow.textContent).toContain("350,000,000");
    expect(bodyText()).toContain("취득가액 = 거래대가 100,000,000 + 증여재산가액 250,000,000 — 소득세법 시행령 §163 ⑩ 1호");
  });

  it("X: 시가 대체 산식이 카드에 보이고 신고서 양도가액 칸은 300,000,000만", async () => {
    const form = X();
    renderView(await calc(form), form);
    expect(screen.getByTestId("rp-result-sale-formula").textContent).toContain("시가로 대체");
    const table = document.querySelector("[data-print-section='form-table']")!;
    const row = Array.from(table.querySelectorAll("tr")).find((tr) => tr.textContent?.trim().startsWith("양도가액"))!;
    expect(row.textContent).toBe("양도가액300,000,000"); // 칸 주석 없음(2026-12-18) — 시가 대체 산식은 카드(위)·상세명세서가 적는다
  });

  it("모름: 카드는 조정하지 않았다는 사실만 · [양도측] 확인 필요는 「확인이 필요한 사항」에 한 번만(중복 없음)", async () => {
    const form = landForm({
      ...SALE, sale: "500000000",
      rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown",
    });
    renderView(await calc(form), form);
    expect(screen.getByTestId("rp-result-sale-unknown").textContent).toContain("거래대가 500,000,000 그대로");
    expect(screen.queryByTestId("rp-result-sale-formula")).toBeNull();
    expect(bodyText().split("정당한 사유 유무를 모름").length - 1).toBe(1);
    // 신고서 양도가액은 폼 값 그대로
    const table = document.querySelector("[data-print-section='form-table']")!;
    const row = Array.from(table.querySelectorAll("tr")).find((tr) => tr.textContent?.trim().startsWith("양도가액"))!;
    expect(row.textContent).toContain("500,000,000");
  });

  describe("특수관계 없는 법인 + 나목 처분 모름(후속 리뷰 F-1)", () => {
    it("조정 적용 + 나목 모름: 카드는 산식만 · 「조정하지 않았습니다」 모순 줄이 없다 · 확인 필요는 warnings 한 번", async () => {
      const form = CORP();
      const r = await calc(form);
      expect(r.relatedPartyPriceAdjustment?.sale?.status).toBe("applied");
      const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
      expect([v.applied, v.needsConfirmation, v.unknownOnly]).toEqual([true, true, false]);
      renderView(r, form);
      expect(screen.getByTestId("rp-result-sale-formula").textContent).toContain("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
      expect(screen.queryByTestId("rp-result-sale-unknown")).toBeNull();
      expect(screen.queryByTestId("rp-result-sale-status")).toBeNull();
      expect(screen.getByTestId("rp-result-card").textContent).not.toContain("조정하지 않았습니다");
      expect(bodyText().split("배당·기타소득 처분 여부를 모름").length - 1).toBe(1);
    });

    it("미적용(정당한 사유 있음) + 나목 모름: 실제 사유가 보이고 「모름으로 선택해 조정하지 않았습니다」로 바뀌지 않는다", async () => {
      const form = CORP({ rpSaleJustifiableReason: "exists" });
      const r = await calc(form);
      const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
      expect([v.applied, v.needsConfirmation, v.unknownOnly]).toEqual([false, true, false]);
      renderView(r, form);
      expect(screen.queryByTestId("rp-result-sale-unknown")).toBeNull();
      const status = screen.getByTestId("rp-result-sale-status").textContent ?? "";
      expect(status).toContain("정당한 사유 있음");
      expect(status).toContain("배당·기타소득 처분 여부를 모름");
    });
  });

  it("조정 미사용(echo 없음): 카드가 없고 신고서 양도가액은 폼 값", async () => {
    const form = landForm({ ...SALE, sale: "700000000" });
    const r = await calc(form);
    expect(r.relatedPartyPriceAdjustment).toBeUndefined();
    renderView(r, form);
    expect(screen.queryByTestId("rp-result-card")).toBeNull();
  });

  it("인쇄 자동 펼침 — 접힘 상세는 hidden print:block, 토글 버튼은 print:hidden", async () => {
    const form = Y();
    renderView(await calc(form), form);
    const steps = screen.getByTestId("rp-result-sale-steps");
    expect(steps.className).toContain("hidden");
    expect(steps.className).toContain("print:block");
    // DOM 에는 상세가 이미 들어 있다(조건부 렌더 아님) — 인쇄 시 CSS 만으로 보인다
    expect(steps.textContent).toContain("증여재산가액");
    expect(steps.textContent).toContain("− 150,000,000");
    const toggle = screen.getByRole("button", { name: /펼치기/ });
    expect(toggle.className).toContain("print:hidden");
  });

  it("V-21 이력 resultData 호환 — JSON 왕복 뒤에도 같은 echo · 옛 결과(필드 없음)도 렌더", async () => {
    const form = Y();
    const r = await calc(form);
    const roundTrip = JSON.parse(JSON.stringify(r)) as TransferTaxResult;
    expect(roundTrip.relatedPartyPriceAdjustment).toEqual(r.relatedPartyPriceAdjustment);
    expect(relatedPartyPriceViews(roundTrip.relatedPartyPriceAdjustment)[0].formula).toContain("650,000,000");
    const legacy = { ...r } as Partial<TransferTaxResult>;
    delete legacy.relatedPartyPriceAdjustment;
    expect(() => renderView(legacy as TransferTaxResult, form)).not.toThrow();
  });
});

describe("PDF 계산 내역 — 신고서 양식 섹션", () => {
  /** 화면 신고서 표와 같은 머리 행(`buildSingleFilingHeadPdfRows`) — 호출부(결과뷰 PDF)가 inputData 로 넘긴다 */
  async function pdfTexts(form: TransferFormData) {
    const r = await calc(form);
    const headRows = buildSingleFilingHeadPdfRows({ result: r, formData: form });
    return collect(TransferSection({ r: r as unknown as Record<string, unknown>, headRows }));
  }

  it("Y: 양도가액 칸 650,000,000 + 조정 산식 주석(근거 조문 포함) — 한 번만", async () => {
    const t = await pdfTexts(Y());
    const i = t.indexOf("양도가액");
    expect(t[i + 1]).toBe("650,000,000");
    const txt = t.join(" ");
    expect(txt.split("양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000 — 소득세법 §96 ③ 2호").length - 1).toBe(1);
  });

  it("C: 취득가액 칸 350,000,000 + 취득측 산식 주석", async () => {
    const t = await pdfTexts(C());
    const i = t.indexOf("취득가액");
    expect(t[i + 1]).toBe("350,000,000");
    expect(t.join(" ")).toContain("취득가액 350,000,000 = 거래대가 100,000,000 + 증여재산가액 250,000,000");
  });

  it("조정 적용 + 나목 모름: PDF 에도 확인 필요 고지가 실린다(PDF 는 warnings 를 싣지 않는다)", async () => {
    const txt = (await pdfTexts(CORP())).join(" ");
    expect(txt).toContain("양도가액 400,000,000 = 거래대가 500,000,000 − 증여재산가액 100,000,000");
    expect(txt).toContain("배당·기타소득 처분 여부를 모름");
    expect(txt).toContain("확인 필요");
  });

  it("모름: 확인 필요 사유가 PDF에도 실린다(PDF 는 warnings 를 싣지 않는다)", async () => {
    const txt = (
      await pdfTexts(
        landForm({ ...SALE, sale: "500000000", rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown" }),
      )
    ).join(" ");
    expect(txt).toContain("양도가액 조정");
    expect(txt).toContain("확인 필요");
  });

  it("headRows 가 없는 호출(이력 PDF 등)은 적용 산식을 직접 싣는다 · echo 없는 결과는 조정 줄이 없다", async () => {
    const r = await calc(Y());
    const txt = collect(TransferSection({ r: r as unknown as Record<string, unknown> })).join(" ");
    expect(txt).toContain("※ 양도가액 650,000,000 = 거래대가 1,000,000,000 − 증여재산가액 350,000,000 — 소득세법 §96 ③ 2호");
    const plain = await calc(landForm({ ...SALE, sale: "700000000" }));
    expect(collect(TransferSection({ r: plain as unknown as Record<string, unknown> })).join(" ")).not.toContain("조정");
  });
});

describe("리뷰 반영 — 2017~2025 양도분 근거는 호 단위(가목·나목 구분은 2026.1.1. 시행분부터) · PDF 확인 필요 고지", () => {
  const Y2025 = () => ({ ...Y(), transferDate: "2025-06-01" });

  it("2025 양도: 카드 제목·근거 칩·산식 어디에도 「가목」이 없다", async () => {
    const form = Y2025();
    const r = await calc(form);
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect(v.law).toBe("소득세법 §96 ③ 2호");
    expect(v.laws.join(" ")).not.toContain("가목");
    renderView(r, form);
    expect(bodyText()).not.toContain("가목");
    expect(screen.getByTestId("rp-result-sale-law").textContent).toContain("소득세법 §96 ③ 2호");
    // 카드 제목과 칩이 같은 표기(「§96 ③」)다
    expect(bodyText()).toContain("양도가액 조정 — 소득세법 §96 ③");
    expect((r.warnings ?? []).join(" ")).not.toContain("가목");
  });

  it("2025 양도: PDF 에도 「가목」이 없다", async () => {
    const r = await calc(Y2025());
    const txt = collect(TransferSection({ r: r as unknown as Record<string, unknown> })).join(" ");
    expect(txt).toContain("소득세법 §96 ③ 2호");
    expect(txt).not.toContain("가목");
  });

  it("Y: PDF 에 「증여재산가액으로 과세받는지」 확인 필요 고지가 실린다", async () => {
    const r = await calc(Y());
    expect((r.warnings ?? []).join(" ")).toContain("증여재산가액으로 과세받는지");
    const txt = collect(TransferSection({ r: r as unknown as Record<string, unknown> })).join(" ");
    expect(txt).toContain("증여재산가액으로 과세받는지는 별도로 확인이 필요합니다");
  });

  it("특수관계인 저가양도(대가 3억 · 시가 5억): PDF 에 §101① 반대 방향 고지가 실린다", async () => {
    const r = await calc(landForm({ ...SALE, sale: "300000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" }));
    expect((r.warnings ?? []).join(" ")).toContain("§101①");
    const txt = collect(TransferSection({ r: r as unknown as Record<string, unknown> })).join(" ");
    expect(txt).toContain("§101①(부당행위계산)");
  });

  it("미적용 한 줄에는 구분 줄표(—)가 한 번만 들어간다", async () => {
    const r = await calc(landForm({ ...SALE, sale: "300000000", rpSaleCounterparty: "related_person", rpSaleMarketValue: "500000000" }));
    const [v] = relatedPartyPriceViews(r.relatedPartyPriceAdjustment);
    expect((v.statusLine ?? "").split("—").length - 1).toBeLessThanOrEqual(1);
  });
});
