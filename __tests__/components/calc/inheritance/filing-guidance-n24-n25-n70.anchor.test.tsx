/**
 * @vitest-environment jsdom
 *
 * 별지 제9호 리뷰(2026-12) 안내 문구 — N-24(보험금 상속재산 산식) · N-25(합산배제증여재산) · N-70(§74 카드의 법 이름).
 * N-70 시행일: 「문화유산의 보존 및 활용에 관한 법률」·「자연유산의 보존 및 활용에 관한 법률」 2024.5.17.
 * (자연유산법 부칙 제1조는 법률 제20194호 부칙으로 2024.5.17. 시행) · 「근현대문화유산의 보존 및 활용에 관한 법률」 2024.9.15.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DeemedCategorySection } from "@/components/calc/inheritance/DeemedCategorySection";
import { CulturalHeritageSection } from "@/components/calc/inheritance/CulturalHeritageSection";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import { AGGREGATION_EXCLUDED_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import type { EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};

describe("N-24 보험금 카드 — 상증령 §4① 산식", () => {
  const insurance = { id: "i1", category: "financial", name: "보험금", marketValue: 1, deemedCategory: "insurance" } as EstateItem;

  it("산식과 상증령 §4 법령 단추", () => {
    const { container } = render(<DeemedCategorySection item={insurance} onUpdate={noop} />);
    expect(container.textContent).toContain(
      "지급받은 보험금에, 피상속인의 사망 시까지 납입된 보험료 총합계액 중 피상속인이 부담한 보험료의 비율을 곱한 금액",
    );
    expect(container.textContent).toContain("상증령 §4①");
    expect(screen.getByRole("button", { name: /상증령 §4 / })).toBeTruthy();
  });

  it("보험금이 아니면 산식이 없다", () => {
    const { container } = render(<DeemedCategorySection item={{ ...insurance, deemedCategory: "retirement" }} onUpdate={noop} />);
    expect(container.textContent).not.toContain("부담한 보험료");
  });
});

describe("N-25 합산배제증여재산", () => {
  const gift = { ...makeEmptyGift(), donor: "father", giftAmount: 100_000_000, isHeir: true } as PriorGift;
  const mount = (mode: "gift" | "inheritance", over: Partial<PriorGift> = {}) =>
    render(
      <GiftRowEditor
        gift={{ ...gift, ...over }} index={0} hideHeader showIsHeir={mode === "inheritance"} showGiftPhaseA={mode === "gift"}
        onUpdate={noop} onRemove={noop}
      />,
    );

  it("상속 모드: 가액 칸에 넣지 않는다는 안내 (§47①·§13③)", () => {
    mount("inheritance");
    const note = screen.getByTestId("prior-gift-aggregation-excluded-note").textContent ?? "";
    expect(note).toContain("합산배제증여재산");
    expect(note).toContain("넣지 않습니다");
    expect(note).toContain("§47①");
    expect(note).toContain("§13③");
  });

  it("상속 모드 영리법인 행에도 안내", () => {
    mount("inheritance", { beneficiaryType: "corporate", isHeir: false });
    expect(screen.getByTestId("prior-gift-aggregation-excluded-note")).toBeTruthy();
  });

  it("증여 모드에는 상속세 안내를 띄우지 않는다", () => {
    mount("gift");
    expect(screen.queryByTestId("prior-gift-aggregation-excluded-note")).toBeNull();
  });

  it("이력 제외 문구 — 그 부분은 넣지 않는다", () => {
    expect(AGGREGATION_EXCLUDED_HISTORY_MESSAGE).toContain("합산배제 증여재산 부분은 넣지 말고");
    expect(AGGREGATION_EXCLUDED_HISTORY_MESSAGE).not.toContain("제외되는 부분을 나눠 직접 입력");
  });
});

describe("N-70 §74 징수유예 카드 — 상속개시일의 법 이름", () => {
  const item = { id: "h1", category: "other", name: "유산", marketValue: 1, culturalHeritageType: "designated" } as EstateItem;
  const text = (deathDate?: string) => {
    const { container } = render(<CulturalHeritageSection item={item} onUpdate={noop} deathDate={deathDate} />);
    const t = container.textContent ?? "";
    cleanup();
    return t;
  };

  it("2024.5.16. 개시 — 「문화재보호법」·문화재 용어", () => {
    const t = text("2024-05-16");
    expect(t).toContain("「문화재보호법」");
    expect(t).not.toContain("「문화유산의 보존 및 활용에 관한 법률」");
    expect(t).not.toContain("「자연유산의 보존 및 활용에 관한 법률」");
    expect(t).toContain("3호 — 국가지정문화재등");
    expect(t).toContain("1호 — 문화재자료등");
  });

  it("2024.5.17. 개시 — 문화유산법·자연유산법", () => {
    const t = text("2024-05-17");
    expect(t).not.toContain("문화재보호법");
    expect(t).toContain("「문화유산의 보존 및 활용에 관한 법률」");
    expect(t).toContain("「자연유산의 보존 및 활용에 관한 법률」");
    expect(t).not.toContain("「근현대문화유산의 보존 및 활용에 관한 법률」");
    expect(t).toContain("3호 — 국가지정문화유산등");
  });

  it("2024.9.15. 개시·개시일 없음 — 근현대문화유산법 포함", () => {
    for (const d of ["2024-09-15", undefined]) {
      expect(text(d)).toContain("「근현대문화유산의 보존 및 활용에 관한 법률」");
    }
  });

  it("2호 박물관자료는 지정 재산과 따로 적는다", () => {
    const t = text("2026-01-10");
    expect(t).not.toContain("지정된 재산");
    expect(t).toContain("2호는 「박물관 및 미술관 진흥법」에 따라 등록한 박물관자료·미술관자료");
  });
});
