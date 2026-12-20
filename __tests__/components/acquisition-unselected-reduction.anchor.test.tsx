/**
 * 취득세 감면 코드 리뷰 2026-12 AR-08 — §180 본문 큰 1건에서 진 감면의 상세 카드·PDF는 「미적용」
 * · Q-3 — 2022.12.31. 이전 성립분에서 후보가 둘 이상 겨루면 종전 문언 「감면율이 높은 것」 확인 필요 고지
 */
import { describe, it, expect, afterEach } from "vitest";
import type { ReactNode, ReactElement } from "react";
import { isValidElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { ReductionDetailCards } from "@/components/calc/results/acquisition/AcquisitionReductionCards";
import { AcquisitionReductionDetailsPdf } from "@/lib/pdf/sections/acquisition-reduction-details-section";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { rentalBuy } from "../tax-engine/_helpers/private-rental";

afterEach(cleanup);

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

// 비수도권 3억 · 55㎡ · 공공지원 분양 → 민간임대 면제(산출 300만 > 200만 → 85% = 2,550,000)
// + 생애최초 소형(3억 이하 — 300만 한도 = 3,000,000) → 생애최초 적용
const firstHome = { isFirstHome: true, isSmallHouseFirstHome: true } as Partial<AcquisitionTaxInput>;

describe("AR-08 진 감면 상세 — 미적용", () => {
  const r = rentalBuy(300_000_000, "2025-06-10", firstHome);
  it("엔진: 생애최초 3,000,000 적용 · 민간임대 상세는 감면액 0·미적용 + 사유", () => {
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.privateRentalDetail?.isEligible).toBe(false);
    expect(r.privateRentalDetail?.amount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("생애최초 감면(3,000,000원)을 적용했습니다");
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("2,550,000원은 차감하지 않음");
  });
  it("화면 카드: 「중복 감면 배제 — 감면 미적용」 · 「감면 취득세」 금액 줄 없음", () => {
    const { getByTestId } = render(<ReductionDetailCards result={r} />);
    const card = getByTestId("rental-reduction-detail").textContent ?? "";
    expect(card).toContain("중복 감면 배제 — 감면 미적용");
    expect(card).not.toContain("감면 취득세");
    expect(card).not.toContain("요건 미충족");
  });
  it("PDF: 같은 머리말", () => {
    const t = pdfText(r);
    expect(t).toContain("중복 감면 배제 — 감면 미적용");
    expect(t).not.toContain("감면 취득세");
  });
  it("형제 — 민간임대 단독은 그대로 적용(카드 금액 줄 유지)", () => {
    const alone = rentalBuy(300_000_000, "2025-06-10");
    expect(alone.reductionType).toBe("private_rental");
    expect(alone.privateRentalDetail?.isEligible).toBe(true);
    expect(alone.privateRentalDetail?.amount).toBe(2_550_000);
    const { getByTestId } = render(<ReductionDetailCards result={alone} />);
    expect(getByTestId("rental-reduction-detail").textContent).toContain("감면 취득세");
  });
  it("형제 — 요건 미충족은 「요건 미충족」 머리말 유지", () => {
    const ng = rentalBuy(300_000_000, "2025-06-10", { rentalFirstFromBuilder: false } as Partial<AcquisitionTaxInput>);
    expect(ng.privateRentalDetail?.isEligible).toBe(false);
    const { getByTestId } = render(<ReductionDetailCards result={ng} />);
    expect(getByTestId("rental-reduction-detail").textContent).toContain("요건 미충족 — 감면 미적용");
  });
});

describe("Q-3 종전 §180 「감면율이 높은 것」 — 확인 필요 고지", () => {
  const notice = "감면율이 높은 것 하나만을 적용한다";
  it("2022-06-10 취득 · 생애최초와 민간임대가 겨룸 → 고지", () => {
    const r = rentalBuy(300_000_000, "2022-06-10", { ...firstHome, firstHomeIncomeWithin70M: true } as Partial<AcquisitionTaxInput>);
    expect(r.warnings.join(" ")).toContain(notice);
  });
  it("2023-01-01 이후 취득은 고지 없음 · 후보 하나면 고지 없음", () => {
    expect(rentalBuy(300_000_000, "2025-06-10", firstHome).warnings.join(" ")).not.toContain(notice);
    expect(rentalBuy(300_000_000, "2022-06-10").warnings.join(" ")).not.toContain(notice);
  });
});
