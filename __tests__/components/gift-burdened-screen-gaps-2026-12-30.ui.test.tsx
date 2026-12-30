/** 증여세 부담부증여 화면 1·2·3·4번(2026-12-30) — 입력칸 노출과 저장. 계산·검증은 같은 날짜의 calc·api anchor. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BurdenedGiftTransferSection } from "@/components/calc/inheritance/estate-card/variants/BurdenedGiftTransferSection";
import type { BurdenedTransferContext } from "@/components/calc/inheritance/estate-card/variants/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BurdenedGiftTransferTaxInput } from "@/lib/tax-engine/types/inheritance-gift-estate.types";

afterEach(cleanup);
type Bgt = Partial<BurdenedGiftTransferTaxInput>;
function show(bgt: Bgt | undefined, context: BurdenedTransferContext, extra: Partial<EstateItem> = {}) {
  const onChange = vi.fn();
  const item = {
    id: "a", category: "real_estate_apartment", name: "아파트", standardPrice: 300_000_000, leaseDeposit: 150_000_000, assumedDebtForGift: 150_000_000,
    ...(bgt ? { burdenedGiftTransferTax: { acquisitionDate: new Date("2023-05-01"), standardPriceAtAcquisition: 1, isOneHousehold: true, ...bgt } } : {}), ...extra,
  } as EstateItem;
  render(<BurdenedGiftTransferSection item={item} onChange={onChange} hasOtherBurdenedGiftTransfer={false} transferDate="2025-06-01" context={context} />);
  return onChange;
}
const MAIN = { scope: "main", doneeIsSpouse: false } as const;
const saved = (f: ReturnType<typeof vi.fn>) => (f.mock.calls.at(-1)![0] as Partial<EstateItem>).burdenedGiftTransferTax!;

describe("1번 같은 세대 질문", () => {
  it("세대에 다른 주택이 있으면 묻고 답을 저장한다 · 한 채뿐이면 묻지 않는다", () => {
    const onChange = show({ householdHousingCount: 2 }, MAIN);
    const box = screen.getByTestId("donee-same-household");
    fireEvent.click(box.querySelector('input[value="yes"]')!);
    expect(saved(onChange).doneeSameHousehold).toBe(true);
    fireEvent.click(box.querySelector('input[value="no"]')!);
    expect(saved(onChange).doneeSameHousehold).toBe(false);
    cleanup();
    show({ householdHousingCount: 1 }, MAIN);
    expect(screen.queryByTestId("donee-same-household")).toBeNull();
  });
  it("배우자면 묻지 않고 같은 세대로 본다고 알린다", () => {
    show({ householdHousingCount: 2 }, { scope: "main", doneeIsSpouse: true });
    expect(screen.queryByTestId("donee-same-household")).toBeNull();
    expect(screen.getByTestId("donee-spouse-same-household").textContent).toContain("같은 세대로 봅니다");
  });
});

describe("2번 증여받은 자산", () => {
  it("배우자에게 10년 안에 받았으면 차단 안내 · 그 밖의 사람이면 없음", () => {
    show({ receivedByGift: true, receivedGiftFrom: "spouse" }, MAIN);
    expect(screen.getByTestId("bg-transfer-carryover-block").textContent).toContain("양도소득세 계산기");
    cleanup();
    show({ receivedByGift: true, receivedGiftFrom: "other" }, MAIN);
    expect(screen.queryByTestId("bg-transfer-carryover-block")).toBeNull();
  });
  it("상속으로 답하면 숨긴다 · 토지에도 있다", () => {
    show({ acquisitionCause: "inheritance" }, MAIN);
    expect(screen.queryByTestId("bg-transfer-received-by-gift")).toBeNull();
    cleanup();
    show({}, MAIN, { category: "real_estate_land" });
    expect(screen.getByTestId("bg-transfer-received-by-gift")).toBeTruthy();
  });
});

describe("3번 직접 입력한 주소", () => {
  it("안 만진 토글이 주소 판정으로 켜지고, 끄면 「끔」을 저장한다", () => {
    const onChange = show({}, MAIN, { estateAddress: { jibun: "서울특별시 강남구 역삼동 12-34", pnu: "" } as EstateItem["estateAddress"] });
    const acq = screen.getByTestId("bg-transfer-regulated-acq");
    expect(acq.textContent).toContain("입력한 주소로는 취득일 현재 조정대상지역입니다");
    expect(screen.getByTestId("bg-transfer-regulated").textContent).toContain("입력한 주소로는 증여일 현재 조정대상지역입니다");
    fireEvent.click(acq.querySelector('[role="switch"], input, button') ?? acq);
    expect(saved(onChange).wasRegulatedAtAcquisition).toBe(false);
  });
});

describe("4번 동시증여 추가 건", () => {
  it("토글 대신 첫 번째 건에서만 된다는 안내를 보인다", () => {
    show(undefined, { scope: "extra", doneeIsSpouse: false });
    expect(screen.queryByTestId("bg-transfer-toggle")).toBeNull();
    expect(screen.getByTestId("bg-transfer-extra-gift-notice").textContent).toContain("첫 번째 증여 건에서만");
    cleanup();
    show(undefined, MAIN);
    expect(screen.getByTestId("bg-transfer-toggle")).toBeTruthy();
  });
});
