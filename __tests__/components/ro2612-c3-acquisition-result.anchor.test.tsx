/**
 * anchor: RO2612 C3 — 취득세 결과 화면·인쇄 결함 (계산 결과 출력 리뷰 2026-12-07)
 *
 * - print-wiring-02 「계산 과정」 접힘이 조건부 렌더라 인쇄에 단계가 없었다 → 항상 마운트 + hidden print:block
 * - print-wiring-07 · view-09 흐름도 단계 설명·주택 수 검산 상세가 접혀 있으면 인쇄에서 빠졌다
 * - view-06 비과세 인용 「지방세법 §9①1~6」 — 현행 §9①은 호 없는 단일 항(신탁 반환 ③2호·임시건축물 ⑤)
 * - view-10 세율표 「← 현재」 행을 적용 세율 값만 보고 골랐다(비조정 3주택 8% → 2주택 행)
 * - view-11 흐름도 배지가 경고 문자열 검색으로 판정해 엔진과 달랐다
 * - view-12 사치성 근거 §13①(본점·공장) 오인용 · 저가 배제 「§28의2①1호」(§28의2는 항 없음)
 * - view-13 「보유 N주택 중 M주택 제외」가 제외된 보유 주택을 세지 않았다
 * - view-14 과점주주 설립 시 주식 비과세에 「상장법인」 사유
 * - view-18 법인·공장 중과 카드에 내부 id(surchargeType)
 * - view-19 일시적 2주택 안내 「처분기한 3년」 고정
 * - view-20 연부취득 60일 신고 근거 「시행령 §20①」
 * - view-21 선형보간 끝맺음 「(소수점 5자리)」
 * - view-22 버킷 세율 칸 「물건별 (아래 표)」 — 표는 위에 있다
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { AcquisitionTaxResultView } from "@/components/calc/results/AcquisitionTaxResultView";
import { SurchargeFlowDiagram } from "@/components/calc/results/acquisition/SurchargeFlowDiagram";
import { HouseCountVerifier } from "@/components/calc/results/acquisition/HouseCountVerifier";
import { RateScenarioTable } from "@/components/calc/results/acquisition/RateScenarioTable";
import { ReductionPossibilityPanel } from "@/components/calc/results/acquisition/ReductionPossibilityPanel";
import { DeemedAcquisitionResultCard } from "@/components/calc/results/acquisition/DeemedAcquisitionResultCard";
import { InstallmentResultCard } from "@/components/calc/results/acquisition/InstallmentResultCard";
import { LinearInterpolationGraph } from "@/components/calc/results/acquisition/LinearInterpolationGraph";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput, AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";

afterEach(cleanup);

const calc = (x: Record<string, unknown>) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquiredBy: "individual",
    acquisitionCause: "purchase",
    reportedPrice: 500_000_000,
    standardValue: 400_000_000,
    balancePaymentDate: "2025-03-01",
    areaSqm: 100,
    ...x,
  } as AcquisitionTaxInput);

/** 흐름도 단계 행(번호·라벨·배지) — 「N 라벨 배지」 텍스트로 */
function flowBadge(r: AcquisitionTaxResult, label: string): string | null {
  const { container } = render(<SurchargeFlowDiagram result={r} />);
  const btn = [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label));
  cleanup();
  if (!btn) return null;
  return [...btn.querySelectorAll("span")].map((s) => s.textContent).find((t) => t === "적용" || t === "배제" || t === "미해당") ?? null;
}

describe("print-wiring-02 — 계산 과정은 접혀 있어도 인쇄된다", () => {
  it("펼치지 않은 상태에서 단계 라벨이 DOM에 있고 hidden print:block · 토글 버튼은 print:hidden", () => {
    const r = calc({ houseCountAfter: 1 });
    const { container } = render(<AcquisitionTaxResultView result={r} />);
    const steps = container.querySelector('[data-print-id="steps"]')!;
    expect(steps.textContent).toContain(r.steps[0].label);
    expect(steps.querySelector(".hidden.print\\:block")).not.toBeNull();
    expect(steps.querySelector("button")!.className).toContain("print:hidden");
  });
});

describe("print-wiring-07 · view-09 — 접힌 상세도 인쇄에 남는다", () => {
  it("흐름도 단계 설명(step.detail)이 접힌 상태에서도 DOM에 있고 hidden print:block", () => {
    const r = calc({ houseCountAfter: 1 });
    const { container } = render(<SurchargeFlowDiagram result={r} />);
    expect(container.textContent).toContain("기본세율 적용 — ");
    expect(container.querySelectorAll(".hidden.print\\:block").length).toBeGreaterThan(0);
  });

  it("주택 수 검산기 산정 기준일·제외 항목이 접힌 상태에서도 DOM에 있다", () => {
    const r = {
      houseCountDetail: {
        totalCount: 3,
        effectiveCount: 3,
        pendingAcquisitionIncluded: true,
        excludedDetails: [{ assetId: "h3", assetType: "house", reason: "low_value_metro", legalBasis: "x", description: "시가표준액 50,000,000 ≤ 100,000,000원" }],
        referenceDate: "2025-03-01",
      },
    } as unknown as AcquisitionTaxResult;
    const { container } = render(<HouseCountVerifier result={r} />);
    expect(container.textContent).toContain("산정 기준일");
    expect(container.textContent).toContain("시가표준액 50,000,000");
    expect(container.querySelector(".hidden.print\\:block")).not.toBeNull();
  });
});

describe("view-13 — 제외된 보유 주택도 「N주택 중 M주택 제외」에 센다", () => {
  // 엔진 totalCount는 제외분을 뺀 baseCount + 취득 1 (house-count/index.ts Step 8) — 보유 3채 중 1채 저가 제외 + 취득 1
  const r = {
    houseCountDetail: {
      totalCount: 3,
      effectiveCount: 3,
      pendingAcquisitionIncluded: true,
      excludedDetails: [{ assetId: "h3", assetType: "house", reason: "low_value_metro", legalBasis: "x", description: "저가" }],
      referenceDate: "2025-03-01",
    },
    warnings: [],
    rateType: "surcharge_regulated",
    isSurcharged: true,
    appliedRate: 0.12,
  } as unknown as AcquisitionTaxResult;

  it("검산기 헤더 — 보유 4주택 중 1주택 제외", () => {
    const t = render(<HouseCountVerifier result={r} />).container.textContent ?? "";
    expect(t).toContain("보유 4주택 중 1주택 제외");
  });

  it("흐름도 ⑥ 상세 — 제외 1주택", () => {
    const t = render(<SurchargeFlowDiagram result={r} />).container.textContent ?? "";
    expect(t).toContain("산정 3주택 (보유 4주택 중 제외 1주택)");
  });
});

describe("view-11 · view-12 — 흐름도 배지·근거는 엔진 판정·상수와 같다", () => {
  it("수도권 시가표준액 9천만원 조정 2주택 — ③ 저가 배제 「배제」", () => {
    const r = calc({ houseCountAfter: 2, isRegulatedArea: true, wholeHouseStandardValue: 90_000_000, isMetropolitanRegion: true });
    expect(r.surchargeDetail?.surchargeExceptions?.[0]).toContain("중과 배제");
    expect(flowBadge(r, "시가표준액 1억/2억 이하 중과 배제")).toBe("배제");
  });

  it("비조정 3주택 8%(시가표준액 미입력 경고 있음) — ③ 「미해당」 (경고 문자열 「시가표준액」으로 켜지지 않는다)", () => {
    const r = calc({ houseCountAfter: 3, isRegulatedArea: false, standardValue: undefined });
    expect(r.warnings.some((w) => w.includes("시가표준액"))).toBe(true);
    expect(flowBadge(r, "시가표준액 1억/2억 이하 중과 배제")).toBe("미해당");
  });

  it("조정지역 증여 12% — ③ 미해당 · ⑦은 증여 중과 「적용」(다주택 중과 아님)", () => {
    const r = calc({ acquisitionCause: "gift", houseCountAfter: 1, isRegulatedArea: true, wholeHouseStandardValue: 400_000_000 });
    expect(r.appliedRate).toBe(0.12);
    expect(flowBadge(r, "시가표준액 1억/2억 이하 중과 배제")).toBe("미해당");
    expect(flowBadge(r, "증여 취득 중과")).toBe("적용");
    expect(flowBadge(r, "다주택 중과 적용")).toBeNull();
  });

  it("법인 주택 12% — ⑦ 다주택 중과 「미해당」 · 「기본세율 적용 — 12%」 문구 없음", () => {
    const r = calc({ acquiredBy: "corporation", houseCountAfter: 1 });
    expect(r.rateType).toBe("surcharge_corporate");
    expect(flowBadge(r, "법인 주택 12% 중과")).toBe("적용");
    expect(flowBadge(r, "다주택 중과 적용")).toBe("미해당");
    const t = render(<SurchargeFlowDiagram result={r} />).container.textContent ?? "";
    expect(t).not.toContain("기본세율 적용 — 12%");
  });

  it("조정 2주택 8% — ⑦ 다주택 중과 「적용」 (회귀)", () => {
    const r = calc({ houseCountAfter: 2, isRegulatedArea: true });
    expect(flowBadge(r, "다주택 중과 적용")).toBe("적용");
  });

  it("사치성 근거는 지방세법 §13⑤ · 저가 배제 근거는 시행령 §28의2 1호", () => {
    const r = calc({ houseCountAfter: 1 });
    const t = render(<SurchargeFlowDiagram result={r} />).container.textContent ?? "";
    expect(t).toContain("지방세법 §13⑤");
    expect(t).not.toContain("지방세법 §13①");
    expect(t).toContain("지방세법 시행령 §28의2 1호");
    expect(t).not.toContain("§28의2①1호");
  });
});

describe("view-10 — 세율표 「← 현재」 행은 주택 수·실효 조정 여부로", () => {
  function currentRow(r: AcquisitionTaxResult, isRegulatedArea: boolean) {
    const { container } = render(
      <RateScenarioTable result={r} isRegulatedArea={isRegulatedArea} isCorporation={false} acquisitionValue={r.acquisitionValue} />,
    );
    const rows = [...container.querySelectorAll("tbody tr")].filter((tr) => tr.textContent?.includes("← 현재"));
    const highlighted = [...container.querySelectorAll("tbody td.font-bold")].map((td) => td.textContent);
    return { labels: rows.map((tr) => tr.querySelector("td")?.textContent?.replace("← 현재", "")), highlighted };
  }

  it("비조정 3주택 8% → 「3주택」 행 · 비조정 칸 8%", () => {
    const r = calc({ houseCountAfter: 3, isRegulatedArea: false });
    expect(currentRow(r, false)).toEqual({ labels: ["3주택"], highlighted: ["8%"] });
  });

  it("비조정 4주택 12% → 「4주택 이상」 행 · 비조정 칸 12%", () => {
    const r = calc({ houseCountAfter: 4, isRegulatedArea: false });
    expect(currentRow(r, false)).toEqual({ labels: ["4주택 이상"], highlighted: ["12%"] });
  });

  it("조정 2주택 8% → 「2주택 (일시적 X)」 행 (회귀)", () => {
    const r = calc({ houseCountAfter: 2, isRegulatedArea: true });
    expect(currentRow(r, true)).toEqual({ labels: ["2주택 (일시적 X)"], highlighted: ["8%"] });
  });

  it("조정지역 증여 12% → 주택 수별 행은 강조하지 않는다", () => {
    const r = calc({ acquisitionCause: "gift", houseCountAfter: 1, isRegulatedArea: true, wholeHouseStandardValue: 400_000_000 });
    expect(currentRow(r, true).labels).toEqual([]);
  });
});

describe("view-06 · view-18 — 비과세 인용·법인 중과 유형 라벨", () => {
  it("국가·지자체 취득 비과세 — 지방세법 §9① (존재하지 않는 「§9①1」 아님)", () => {
    const r = calc({ acquiredBy: "government" });
    expect(r.isExempt).toBe(true);
    const t = render(<AcquisitionTaxResultView result={r} />).container.textContent ?? "";
    expect(t).toContain("(지방세법 §9①)");
    expect(t).not.toContain("§9①1");
  });

  it("법인·공장 중과 카드 — 내부 id 대신 한국어 유형", () => {
    const base = calc({ houseCountAfter: 1 });
    const r = {
      ...base,
      corpSurchargeDetail: { surchargeType: "metro_corp_5yr", basicRate: 0.04, surchargeRate: 0.08, reason: "대도시 내 법인 설립·전입 5년 이내 취득", legalBasis: [] },
    } as AcquisitionTaxResult;
    const t = render(<AcquisitionTaxResultView result={r} />).container.textContent ?? "";
    expect(t).not.toContain("metro_corp_5yr");
    expect(t).toContain("중과 유형: 대도시 법인 설립·전입 5년 이내 취득");
  });
});

describe("view-19 — 일시적 2주택 안내는 처분기한을 3년으로 고정하지 않는다", () => {
  it("조정 2주택 중과 결과 — 「처분기한 3년」 문구 없음", () => {
    const r = calc({ houseCountAfter: 2, isRegulatedArea: true });
    const t = render(<ReductionPossibilityPanel result={r} />).container.textContent ?? "";
    expect(t).toContain("일시적 2주택 중과 배제");
    expect(t).not.toContain("처분기한 3년");
    expect(t).toContain("1~3년");
  });
});

describe("view-14 · view-22 — 간주취득 카드", () => {
  const ms = (m: Record<string, unknown>) =>
    calcAcquisitionTax({
      propertyType: "land",
      acquisitionCause: "deemed_major_shareholder",
      reportedPrice: 0,
      standardValue: 0,
      acquiredBy: "individual",
      balancePaymentDate: "2025-06-01",
      deemedInput: { majorShareholder: { corporateAssetValue: 2_500_000_000, prevShareRatio: 0, newShareRatio: 0.7, isListed: false, ...m } },
    } as unknown as AcquisitionTaxInput);

  it("비상장 설립 시 주식 — 비과세 사유가 「상장법인」이 아니라 법인 설립 시 주식 취득", () => {
    const t = render(<DeemedAcquisitionResultCard result={ms({ isFoundingShare: true })} />).container.textContent ?? "";
    expect(t).not.toContain("상장법인 주주의 과점주주 간주취득 적용 제외");
    expect(t).toMatch(/비과세 사유법인 설립 시 발행 주식/);
  });

  it("상장법인 — 종전 사유 유지 (회귀)", () => {
    const t = render(<DeemedAcquisitionResultCard result={ms({ isListed: true })} />).container.textContent ?? "";
    expect(t).toContain("상장법인 주주의 과점주주 간주취득 적용 제외");
  });

  it("§15② 단서 버킷 — 세율 칸은 「물건별 (위 표)」", () => {
    const r = ms({
      newShareRatio: 1,
      assetBuckets: [
        { label: "회원제 골프장 구분등록 토지", bookValue: 3_000_000_000, proviso: "luxury", luxuryType: "golf_course" },
        { label: "일반 사업용 토지", bookValue: 7_000_000_000, proviso: "none" },
      ],
    });
    const t = render(<DeemedAcquisitionResultCard result={r} />).container.textContent ?? "";
    expect(t).toContain("물건별 (위 표)");
    expect(t).not.toContain("물건별 (아래 표)");
  });
});

describe("view-20 · view-21 — 인용·끝맺음 문구", () => {
  it("연부취득 60일 신고·납부 근거는 지방세법 §20① (시행령 §20①은 무상취득 시기)", () => {
    const t = render(
      <InstallmentResultCard
        installmentFilingSchedule={[{ paymentDate: "2025-03-01", deadline: "2025-04-30", label: "1회차" }]}
        acquisitionTax={1_000_000}
      />,
    ).container.textContent ?? "";
    expect(t).toContain("지방세법 시행령 §20⑤·지방세법 §20①");
    expect(t).not.toContain("(시행령 §20⑤·§20①)");
  });

  it("선형보간 — 「소수점 이하 다섯째 자리에서 반올림해 넷째 자리까지」", () => {
    const t = render(<LinearInterpolationGraph acquisitionValue={700_000_000} appliedRate={0.0167} />).container.textContent ?? "";
    expect(t).toContain("(소수점 이하 다섯째 자리에서 반올림해 넷째 자리까지)");
    expect(t).not.toContain("(소수점 5자리)");
  });
});
