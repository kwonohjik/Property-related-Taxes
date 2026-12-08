/**
 * anchor: RO2612 view-acq-prop-comp-07 — 재산세 분납 안내는 주택(§115①3호)과 비주택(§118 분할납부)이 다르다.
 *
 * 결함: 카드가 유형과 무관하게 「20만원을 초과하여 7월과 9월에 나누어 납부」·「1차 (7월)/2차 (9월)」을 썼다.
 * 지방세법 §118(2026.7.1. 시행본): 납부세액 250만원 초과 → 「납부기한이 지난 날부터 3개월 이내에 분할납부」.
 * 시행령 §116①(2026.12.3. 시행본): 500만원 이하는 250만원을 초과하는 금액, 500만원 초과는 100분의 50 이하.
 * RO2612 X-prop-inst: 엔진이 §116①대로 분할납부세액을 산정(splitAmountRule echo)하므로 금액을 다시 싣는다.
 * echo가 없는 비주택 이력(C3~X-prop-inst 사이 저장분 — 종전 1/2 균등 금액)은 금액 없이 기준 문구만 보인다.
 * RO2612 prop-118-installment: 기준 세액 = 본세 + 도시지역분(운영예규 법118-1 1.①) · 기준액·기간은 과세연도별 echo ·
 * 종전 "decree_116_1"(본세 기준) 이력은 금액 대신 기준 문구만 · 주택은 §118 안내 플래그가 있을 때만 안내.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { PropertyTaxResultView } from "@/components/calc/results/PropertyTaxResultView";
import { PropertyInstallmentNotice } from "@/components/calc/results/PropertyInstallmentNotice";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { TONE } from "@/components/calc/shared/tones";

type Input = Parameters<typeof calculatePropertyTax>[0];
afterEach(cleanup);

const installmentCard = (input: Record<string, unknown>) => {
  const result = calculatePropertyTax(input as unknown as Input);
  const { container } = render(<PropertyTaxResultView result={result} />);
  return { result, text: container.querySelector('[data-print-id="installment"]')?.textContent ?? null };
};

describe("view-07 — 재산세 분납 안내 카드", () => {
  it("건축물(일반) 공시 20억 — §118 분할납부 · 7월/9월 회차·20만원 문구 없음", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 2_000_000_000 });
    expect(result.determinedTax).toBe(3_500_000);
    expect(result.installment.eligible).toBe(true);
    expect(text).not.toBeNull();
    expect(text).toContain("지방세법 §118");
    expect(text).toContain("250만원을 초과");
    expect(text).toContain("납부기한이 지난 날부터 3개월 이내");
    expect(text).toContain("지방세법 시행령 §116①");
    expect(text).not.toContain("20만원을 초과");
    expect(text).not.toContain("1차 (7월)");
    expect(text).not.toContain("2차 (9월)");
    // 시행령 §116①1호: 3,500,000 중 250만원 초과분 1,000,000만 분할
    expect(text).toContain("납부기한까지 납부");
    // 기준 세액 = 본세 + 도시지역분(RO2612 prop-118-installment) — 도시지역 아님이라 도시지역분 0
    expect(text).toContain("재산세(도시지역분 포함) 납부기한까지 납부");
    expect(text).toContain("본세에 §112 도시지역분");
    expect(text).toContain("지방교육세도 함께 분납 처리됩니다");
    expect(text).toContain("이 결과는 이 물건만 기준입니다");
    expect(text).toContain("2,500,000");
    expect(text).toContain("분할납부세액");
    expect(text).toContain("1,000,000");
    expect(text).not.toContain("1,750,000");
  });

  it("건축물(일반) 공시 50억 — §116①2호 100분의 50 이하 → 최대 금액임을 밝힌다", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 5_000_000_000 });
    expect(result.determinedTax).toBe(8_750_000);
    expect(text).toContain("4,375,000");
    expect(text).toContain("최대");
  });

  /** echo(splitAmountRule·split*)가 없는 옛 비주택 이력 카드 텍스트 — 과세연도는 targetDate로 정한다 */
  const legacyNonHousingText = (targetDate: string) => {
    const result = calculatePropertyTax({ objectType: "building", publishedPrice: 2_000_000_000, targetDate } as unknown as Input);
    const legacy = {
      ...result,
      installment: { eligible: true, firstPayment: 1_750_000, secondPayment: 1_750_000, basis: "non_housing" as const },
    };
    const { container } = render(<PropertyTaxResultView result={legacy} />);
    return container.querySelector('[data-print-id="installment"]')?.textContent ?? "";
  };

  it("splitAmountRule echo 없는 비주택 이력(종전 1/2 균등) — 금액은 숨기고 그 과세연도의 법정 기준 문구는 엔진 연혁 헬퍼로 채운다(2026: 250만원·3개월)", () => {
    const text = legacyNonHousingText("2026-06-01");
    expect(text).toContain("지방세법 §118");
    expect(text).toContain("지방세법 시행령 §116①");
    expect(text).not.toContain("1,750,000");
    expect(text).not.toContain("납부기한까지 납부");
    expect(text).toContain("250만원을 초과");
    expect(text).toContain("납부기한이 지난 날부터 3개월 이내");
    expect(text).toContain("500만원 이하이면 250만원을 초과하는 금액");
    expect(text).toContain("지방세관계법 운영 예규 법118-1 1.②");
  });

  it("echo 없는 옛 이력 2018 과세연도 — 500만원·1천만원·2개월 · 예규(2019.6.1. 제정본) 시행일 전 연도라 예규 대신 §112①", () => {
    const text = legacyNonHousingText("2018-06-01");
    expect(text).toContain("500만원을 초과");
    expect(text).toContain("납부기한이 지난 날부터 2개월 이내");
    expect(text).toContain("1천만원 이하이면 500만원을 초과하는 금액");
    expect(text).not.toContain("운영 예규");
    expect(text).toContain("지방교육세도 함께 분납 처리됩니다");
  });

  it("echo 없는 옛 이력 2010 과세연도(2011년 전) — 현행 기준을 조용히 적용하지 않고 「확인 필요」", () => {
    const text = legacyNonHousingText("2010-06-01");
    expect(text).toContain("과세연도(2010년) 기준은 확인하지 못했습니다");
    expect(text).not.toContain("250만원");
    expect(text).not.toContain("500만원을 초과");
  });

  it("새 결과 2018 과세연도 — echo가 있어도 예규 인용 없이 §112①(법118-1은 2019.6.1. 제정)", () => {
    const { text } = installmentCard({ objectType: "building", publishedPrice: 4_571_428_572, targetDate: "2018-06-01" });
    expect(text).toContain("지방세법 §112①");
    expect(text).not.toContain("운영 예규");
    const { text: t2026 } = installmentCard({ objectType: "building", publishedPrice: 2_000_000_000, isUrbanArea: true, targetDate: "2026-06-01" });
    expect(t2026).toContain("지방세관계법 운영 예규 법118-1 1.①");
  });

  it("주택 공시 10억 — 종전 §115 7월·9월 1/2 안내 유지 (회귀)", () => {
    const { result, text } = installmentCard({ objectType: "housing", publishedPrice: 1_000_000_000 });
    expect(result.installment.eligible).toBe(true);
    expect(text).toContain("20만원을 초과하여 7월과 9월에 2분의 1씩 나누어 부과·징수");
    expect(text).toContain("20만원 이하이면 조례로 정하는 바에 따라 7월에 한꺼번에");
    expect(text).toContain("1차 (7월)");
    expect(text).toContain("2차 (9월)");
  });

  it("주택·비주택 두 분기 모두 ToneCard(sky) 톤 — 인라인 blue 톤 하드코딩 없음 (RO2612 C3 리뷰)", () => {
    for (const objectType of ["building", "housing"]) {
      const result = calculatePropertyTax({ objectType, publishedPrice: 2_000_000_000 } as unknown as Input);
      const { container } = render(<PropertyTaxResultView result={result} />);
      const card = container.querySelector('[data-print-id="installment"]')!.firstElementChild as HTMLElement;
      expect(card.className).toContain(TONE.sky.card);
      expect(card.innerHTML).not.toMatch(/(bg|text|border)-blue-/);
      cleanup();
    }
  });
  it("도시지역 건축물 시가표준액 1,142,857,143 — 본세 2,000,000 + 도시지역분 1,120,000 → 납기 내 2,500,000 · 분할 620,000 + 지방교육세·소방분·합산 한계 문구", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 1_142_857_143, isUrbanArea: true });
    expect(result.installment.secondPayment).toBe(620_000);
    expect(text).toContain("재산세(도시지역분 포함) 납부기한까지 납부");
    expect(text).toContain("2,500,000");
    expect(text).toContain("620,000");
    expect(text).toContain("1,120,000원");
    expect(text).toContain("3,120,000원");
    expect(text).toContain("지방교육세도 함께 분납 처리됩니다");
    expect(text).toContain("지방교육세 분할 금액은 관할 시·군·구 확인 필요");
    expect(text).toContain("소방분 지역자원시설세는 재산세를 분할납부하는 경우에 한해");
    expect(text).toContain("이 결과는 이 물건만 기준입니다");
    expect(text).not.toContain("250만원 이상");
  });

  it("2019 과세연도 건축물 본세 8,000,000 — 기준액·기간을 echo로 그린다(500만원·1천만원·2개월), 소방분 문구 없음(2022년분부터)", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 4_571_428_572, targetDate: "2019-06-01" });
    expect(result.determinedTax).toBe(8_000_000);
    expect(text).toContain("500만원을 초과하여");
    expect(text).toContain("납부기한이 지난 날부터 2개월 이내");
    expect(text).toContain("1천만원 이하이면 500만원을 초과하는 금액");
    expect(text).not.toContain("3개월");
    expect(text).not.toContain("250만원");
    expect(text).not.toContain("소방분");
    expect(result.installment.secondPayment).toBe(3_000_000);
  });

  it('종전 "decree_116_1"(본세 기준) 이력 — 금액을 싣지 않고 다시 계산 안내', () => {
    const result = calculatePropertyTax({ objectType: "building", publishedPrice: 2_000_000_000 } as unknown as Input);
    const legacy = {
      ...result,
      installment: { eligible: true, firstPayment: 2_500_000, secondPayment: 1_000_000, basis: "non_housing" as const, splitAmountRule: "decree_116_1" as const },
    };
    const { container } = render(<PropertyTaxResultView result={legacy} />);
    const text = container.querySelector('[data-print-id="installment"]')?.textContent ?? "";
    expect(text).toContain("종전 기준(재산세 본세만)");
    expect(text).not.toContain("1,000,000");
    expect(text).not.toContain("납부기한까지 납부");
  });

  it("주택 30억 도시지역 — 7월·9월 금액 그대로 + 각 기분 재산세액 250만원 초과 §118 안내(금액 없음)", () => {
    const { result, text } = installmentCard({ objectType: "housing", publishedPrice: 3_000_000_000, isUrbanArea: true });
    expect(result.installment.housingSplitNotice).toBe(true);
    expect(text).toContain("5,202,000");
    expect(text).toContain("각 기분 재산세액(도시지역분 포함)이 250만원을 넘으면 납부기한이 지난 날부터 3개월 이내 분할납부할 수 있습니다");
    expect(text).toContain("판정 단위(기분별·연세액)는 관할 시·군·구 확인 필요");
    expect(text).toContain("지방교육세 분할 금액은 관할 시·군·구 확인 필요");
    expect(text).not.toContain("분할납부세액");
  });

  it("주택 30억 도시지역 + 건물분 소방분 — §118 안내와 함께 소방분 §147② 준용 안내(건물분 없으면 안내 없음)", () => {
    const base = { objectType: "housing", publishedPrice: 3_000_000_000, isUrbanArea: true };
    const { result, text } = installmentCard({ ...base, housingBuildingValue: 500_000_000 });
    expect(result.installment.fireServiceSplitNotice).toBe(true);
    expect(text).toContain("소방분 지역자원시설세는 재산세를 분할납부하는 경우에 한해");
    expect(text).toContain("지방세법 §147②");
    cleanup();
    expect(installmentCard(base).text).not.toContain("소방분");
  });

  it("주택 10억(기분 재산세액 기준액 이하) — 플래그 전용 §118 문구 없음 · 같은 시·군·구 합산 안내 한 줄(RO2612 prop-118-same-sigungu-notice)", () => {
    const { text } = installmentCard({ objectType: "housing", publishedPrice: 1_000_000_000 });
    expect(text).not.toContain("각 기분 재산세액(도시지역분 포함)이 250만원을 넘으면");
    expect(text).toContain("이 물건의 연 재산세액(도시지역분 포함) 1,770,000원은 250만원 이하라 이 물건만으로는 분할납부 대상이 아닙니다");
    expect(text).toContain("같은 시·군·구 안의 다른 재산세 물건과 합산한 재산세액이 250만원을 초과하면 납부기한이 지난 날부터 3개월 이내에 분할납부할 수 있습니다");
    expect(text).toContain("합산 단위(납기별 고지서 기준인지)는 관할 시·군·구 확인 필요");
  });
});

/**
 * anchor: RO2612 prop-118-same-sigungu-notice — 이 물건만으로는 §118 기준액 이하일 때 같은 시·군·구 합산 안내.
 * 지방세관계법 운영 예규 법118-1(행정안전부예규 제249호) 1.①: 「"동일 시ㆍ군ㆍ구"별로 납세자가 납부할 재산세의 세액이 250만원 초과
 * 여부로 판단하되, 초과 여부는 재산세액(「지방세법」제112조에 따른 도시지역분을 포함한 금액을 말한다)만을 기준으로 한다.」
 * 합산 단위(납기별 여부)는 법 §118·영 §116·예규에 명문이 없어 「확인 필요」. 주택은 판정 단위(기분별·연세액)도 미확인.
 */
describe("RO2612 prop-118-same-sigungu-notice — 같은 시·군·구 합산 안내", () => {
  it("건축물 공시 10억 비도시(본세 1,750,000) — 비대상 전용 카드: 금액·기준액·기간 + 합산 단위 확인 필요, 분할 금액 그리드·종전 기준 문구 없음", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 1_000_000_000 });
    expect(result.installment.eligible).toBe(false);
    expect(text).not.toBeNull();
    expect(text).toContain("분할납부 안내 (지방세법 §118)");
    expect(text).toContain("이 물건의 재산세액(도시지역분 포함) 1,750,000원은 250만원 이하라 이 물건만으로는 분할납부 대상이 아닙니다");
    expect(text).toContain("같은 시·군·구 안의 다른 재산세 물건과 합산해 납세자가 납부할 재산세의 세액(도시지역분 포함, 지방세관계법 운영 예규 법118-1 1.①)이 250만원을 초과하면");
    expect(text).toContain("납부할 세액의 일부를 납부기한이 지난 날부터 3개월 이내에 분할납부할 수 있습니다");
    expect(text).toContain("합산 단위(납기별 고지서 기준인지)는 관할 시·군·구 확인 필요");
    expect(text).not.toContain("납부기한까지 납부");
    expect(text).not.toContain("분할납부세액");
    expect(text).not.toContain("종전 기준");
    expect(text).not.toContain("이 결과는 이 물건만 기준입니다");
    expect(text).not.toContain("공유재산");
  });

  it("인쇄 항목 가드와 렌더 가드가 함께 열린다 — 비대상 안내가 있으면 인쇄 선택 목록에 「분납 안내」", () => {
    const result = calculatePropertyTax({ objectType: "building", publishedPrice: 1_000_000_000 } as unknown as Input);
    const { container } = render(<PropertyTaxResultView result={result} />);
    expect(container.textContent).toContain("분납 안내");
  });

  it("건축물 공시 20억(대상) — 비대상 문구 없음 · 기존 합산 한계 문구 1회(중복 없음)", () => {
    const { text } = installmentCard({ objectType: "building", publishedPrice: 2_000_000_000 });
    expect(text).not.toContain("이 물건만으로는 분할납부 대상이 아닙니다");
    expect(text!.split("같은 시·군·구").length - 1).toBe(1);
  });

  it("2019 과세연도 건축물 본세 4,000,000 — 500만원·2개월 echo로 안내 · 2018은 예규 시행 전 합산 근거 확인 필요", () => {
    const { result, text } = installmentCard({ objectType: "building", publishedPrice: 2_285_714_286, targetDate: "2019-06-01" });
    expect(result.determinedTax).toBe(4_000_000);
    expect(text).toContain("4,000,000원은 500만원 이하라");
    expect(text).toContain("납부기한이 지난 날부터 2개월 이내");
    expect(text).not.toContain("전 과세연도의 같은 시·군·구 합산 판단 근거는 확인 필요");
    cleanup();
    const { text: t2018 } = installmentCard({ objectType: "building", publishedPrice: 2_285_714_286, targetDate: "2018-06-01" });
    expect(t2018).toContain("지방세법 §112①");
    expect(t2018).toContain("(2019.6.1. 시행) 전 과세연도의 같은 시·군·구 합산 판단 근거는 확인 필요");
  });

  it("echo 없는 옛 비주택 비대상 이력 · splitBase 0 · 2010 과세연도 — 안내 없음(현행 유지)", () => {
    const result = calculatePropertyTax({ objectType: "building", publishedPrice: 1_000_000_000 } as unknown as Input);
    const variants = [
      { eligible: false, firstPayment: 1_750_000, secondPayment: 0, basis: "non_housing" as const },
      { eligible: false, firstPayment: 0, secondPayment: 0, basis: "non_housing" as const, splitBase: 0, splitThreshold: 2_500_000, splitPeriodText: "3개월" },
    ];
    for (const installment of variants) {
      const { container } = render(<PropertyTaxResultView result={{ ...result, installment }} />);
      expect(container.querySelector('[data-print-id="installment"]')).toBeNull();
      expect(container.textContent).not.toContain("분납 안내");
      cleanup();
    }
    expect(installmentCard({ objectType: "building", publishedPrice: 1_000_000_000, targetDate: "2010-06-01" }).text).toBeNull();
  });

  it("주택 공시 1억(본세 20만원 이하) — 카드 신설 안 함", () => {
    expect(installmentCard({ objectType: "housing", publishedPrice: 100_000_000 }).text).toBeNull();
  });

  it("주택 공시 15억 도시지역 — 연 재산세액 4,230,000 > 250만원 ≥ 기분액: 「이 물건만으로는 이하」라고 단정하지 않고 판정 단위별 결론을 밝힌다", () => {
    const { text } = installmentCard({ objectType: "housing", publishedPrice: 1_500_000_000, isUrbanArea: true });
    expect(text).toContain("이 물건의 연 재산세액(도시지역분 포함) 4,230,000원은 250만원을 넘지만 각 기분(7월분·9월분) 재산세액은 250만원 이하입니다");
    expect(text).toContain("연세액으로 판정하면 이 물건만으로도, 기분별로 판정하면 같은 시·군·구 안의 다른 재산세 물건과 합산해 250만원을 초과할 때");
    expect(text).toContain("판정 단위(기분별·연세액)와 합산 단위(납기별 고지서 기준인지)는 관할 시·군·구 확인 필요");
    expect(text).not.toContain("이 물건만으로는 분할납부 대상이 아닙니다");
  });

  it("주택 공시 30억 도시지역(플래그) — 새 한 줄 없음 · 기존 §118 안내 유지(중복 없음)", () => {
    const { text } = installmentCard({ objectType: "housing", publishedPrice: 3_000_000_000, isUrbanArea: true });
    expect(text).toContain("각 기분 재산세액(도시지역분 포함)이 250만원을 넘으면");
    expect(text).not.toContain("연 재산세액");
  });

  it("공유재산 결과 — 안내 금액이 물건 전체 기준임을 덧붙인다(지방세법 §107①1호)", () => {
    const nonHousing = { eligible: false, firstPayment: 1_750_000, secondPayment: 0, basis: "non_housing" as const, splitBase: 1_750_000, splitThreshold: 2_500_000, splitPeriodText: "3개월" };
    const { container } = render(<PropertyInstallmentNotice installment={nonHousing} targetDate="2026-06-01" coOwned />);
    expect(container.textContent).toContain("공유재산이면 이 금액은 물건 전체 기준입니다");
    cleanup();
    const housing = { eligible: true, firstPayment: 1_062_000, secondPayment: 1_062_000, basis: "housing" as const, splitBase: 1_770_000, splitThreshold: 2_500_000, splitPeriodText: "3개월" };
    const { container: c2 } = render(<PropertyInstallmentNotice installment={housing} targetDate="2026-06-01" coOwned />);
    expect(c2.textContent).toContain("공유재산이면 이 금액은 물건 전체 기준입니다");
  });

  it("결과 화면 배선 — 공유 안분(coOwnershipDistribution)이 있는 결과면 카드에 공유재산 문구가 붙고, 없으면 안 붙는다", () => {
    // 건축물 10억 — 비주택 비대상(splitBase 250만원 이하) 카드: 공유재산 문구가 붙는 자리
    const base = { objectType: "building", publishedPrice: 1_000_000_000 };
    const shared = installmentCard({
      ...base,
      taxpayerInfo: {
        registeredOwner: "갑",
        coOwnershipShares: [
          { ownerId: "갑", shareRatio: 0.6 },
          { ownerId: "을", shareRatio: 0.4 },
        ],
      },
    });
    expect(shared.result.coOwnershipDistribution).toBeDefined();
    expect(shared.text).toContain("공유재산이면 이 금액은 물건 전체 기준입니다");
    cleanup();
    const sole = installmentCard(base);
    expect(sole.result.coOwnershipDistribution).toBeUndefined();
    expect(sole.text).not.toContain("공유재산이면");
  });
});
