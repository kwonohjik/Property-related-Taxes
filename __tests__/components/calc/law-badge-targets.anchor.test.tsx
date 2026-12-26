/**
 * 조문 배지가 여는 법령 — 법·시행령·시행규칙·타법 오연결 회귀
 *
 * 법령명 없이 쓴 «§N»은 `lawLinks` 기본값으로 연결된다. 법과 영은 같은 번호가 흔해서
 * 잘못된 기본값은 «다른 조문»이 조용히 열린다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import { DeemedInputFields, DeemedTypeSelector, INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { SubstituteHeirPanel } from "@/components/calc/inheritance/SubstituteHeirPanel";
import { FbDecedentRequirementsSection } from "@/components/calc/inheritance/family-business/FbDecedentRequirementsSection";
import { FbAdditionalBusinessesSection } from "@/components/calc/inheritance/family-business/FbAdditionalBusinessesSection";
import { StockMaxShareholderPremiumToggle } from "@/components/calc/inheritance/shared/StockMaxShareholderPremiumToggle";
import { EvaluationCommitteeToggle } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeToggle";
import { EstimatedProfitToggle } from "@/components/calc/inheritance/unlisted-stock-v2/EstimatedProfitToggle";
import { SimilarListedComparisonFields } from "@/components/calc/inheritance/unlisted-stock-v2/SimilarListedComparisonFields";
import { parseLawRef, parseLawRefsForModal } from "@/lib/utils/law-url";
import { section8BadgeLabel } from "@/lib/tax-engine/comprehensive-section8-number";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes/acquisition";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

vi.mock("@/components/ui/law-article-modal", () => ({
  LawArticleModal: ({ legalBasis, label }: { legalBasis: string; label?: string }) => (
    <span data-law={legalBasis}>{label ?? legalBasis}</span>
  ),
}));

afterEach(() => cleanup());

const LAW = "상속세및증여세법";
const DECREE = "상속세및증여세법 시행령";
const RULE = "상속세및증여세법 시행규칙";
const CAPITAL_ACT = "자본시장법";

function badges(ui: React.ReactElement): string[] {
  const { container } = render(ui);
  return Array.from(container.querySelectorAll("[data-law]"), (n) => n.getAttribute("data-law")!);
}

function expectBadges(ui: React.ReactElement, has: string[], not: string[]) {
  const got = badges(ui);
  for (const b of has) expect(got).toContain(b);
  for (const b of not) expect(got).not.toContain(b);
}

const deemed = (over: Partial<DeemedFormState>) => (
  <DeemedInputFields form={{ ...INITIAL_DEEMED, ...over }} set={vi.fn()} />
);

describe("간주증여 화면", () => {
  it("유형 선택 — 신탁 §61은 시행령", () => {
    expectBadges(
      <DeemedTypeSelector value="trust_benefit" onChange={vi.fn()} />,
      [`${DECREE} §61`],
      [`${LAW} §61`],
    );
  });

  it("신탁이익 — §61①·§62는 시행령, §19의2②는 시행규칙", () => {
    expectBadges(
      deemed({ type: "trust_benefit" }),
      [`${DECREE} §61①`, `${DECREE} §62`, `${RULE} §19의2②`],
      [`${LAW} §61①`, `${LAW} §62`, `${LAW} §19의2②`],
    );
  });

  it("합병 — §28의 요건 항은 시행령(§38은 법)", () => {
    expectBadges(
      deemed({ type: "merger", mrgCaseType: "stock", mrgIsSplitMerger: false }),
      [`${DECREE} §28③`, `${DECREE} §28①`, `${DECREE} §28⑦`, `${LAW} §38`, `${CAPITAL_ACT} §165의4`],
      [`${LAW} §28③`, `${LAW} §28①`, `${LAW} §28⑦`],
    );
  });

  it("현물출자 — §29②는 시행령", () => {
    expectBadges(deemed({ type: "contribution" }), [`${DECREE} §29②`], [`${LAW} §29②`]);
  });

  it.each(["capital_increase", "convertible_stock"] as const)(
    "%s — 공모는 자본시장법 §9⑦, 영리법인의 §89⑥은 법인세법 시행령",
    (type) => {
      expectBadges(
        deemed({ type }),
        [`${CAPITAL_ACT} §9⑦`, "법인세법 시행령 §89⑥", `${DECREE} §29②`],
        [`${LAW} §9⑦`, `${LAW} §89`, `${LAW} §89⑥`, `${LAW} §29②`],
      );
    },
  );
});

describe("상속 화면", () => {
  const heirs: Heir[] = [
    { id: "a", relation: "child", name: "갑" },
    { id: "b", relation: "child", name: "을" },
  ];

  it("대습상속 — §1010·§1003②는 민법", () => {
    expectBadges(
      <SubstituteHeirPanel heir={{ ...heirs[1], substituteGroupId: "g1" }} index={1} allHeirs={heirs} set={vi.fn()} />,
      ["민법 §1010", "민법 §1003②"],
      [`${LAW} §1010`, `${LAW} §1003②`],
    );
  });

  it("가업 피상속인 요건 — §15③은 시행령", () => {
    expectBadges(
      <FbDecedentRequirementsSection familyBusiness={{} as never} deathDate="2026-01-01" onChange={vi.fn()} />,
      [`${DECREE} §15③`],
      [`${LAW} §15③`],
    );
  });

  it("복수가업 — §15④는 시행령, §5는 시행규칙", () => {
    expectBadges(
      <FbAdditionalBusinessesSection
        value={[]}
        onChange={vi.fn()}
        mainOperatingYears={30}
        mainValue={1}
        deathDate="2026-01-01"
        eligible
      />,
      [`${DECREE} §15④`, `${RULE} §5`],
      [`${LAW} §5`],
    );
  });

  const stock = { id: "s", category: "listed_stock", name: "주식", isMaxShareholder: true } as EstateItem;
  const premium = (valuationDate: string) => (
    <StockMaxShareholderPremiumToggle item={stock} set={vi.fn()} taxKind="inheritance" valuationDate={valuationDate} />
  );

  it("할증 배제 — §53⑧은 시행령", () => {
    expectBadges(premium("2026-06-01"), [`${DECREE} §53⑧`], [`${LAW} §53⑧`]);
  });

  it("2005~2019 중소기업 «구 조특법»은 현행 조문을 열지 않는다", () => {
    expect(badges(premium("2015-06-01")).filter((b) => b.startsWith("조세특례제한법"))).toEqual([]);
  });

  it("평가심의위원회 — §54⑥은 시행령, 훈령 §20·§21은 배지 없음", () => {
    expectBadges(
      <EvaluationCommitteeToggle value={{ method: "clm" } as never} onChange={vi.fn()} />,
      [`${DECREE} §54⑥`],
      [`${LAW} §54⑥`, `${LAW} §20`, `${LAW} §21`],
    );
  });

  it("유사상장 비교 — 훈령 §20·§21은 배지 없음", () => {
    expectBadges(
      <SimilarListedComparisonFields value={undefined} onChange={vi.fn()} />,
      [],
      [`${LAW} §20`, `${LAW} §21`],
    );
  });

  it("추정이익 — §56②는 시행령, §17의3①은 시행규칙", () => {
    expectBadges(
      <EstimatedProfitToggle value={undefined} onChange={vi.fn()} />,
      [`${DECREE} §56②`, `${RULE} §17의3①`],
      [`${LAW} §56②`, `${LAW} §17의3①`],
    );
  });
});

describe("상수·약칭", () => {
  it("§8 배지의 항은 귀속연도와 조회일의 번호 체계가 같을 때만 강조한다", () => {
    const before = new Date(Date.UTC(2026, 11, 31));
    const after = new Date(Date.UTC(2027, 0, 1));
    expect(section8BadgeLabel("§8④", 2026, before)).toBe("§8④");
    expect(section8BadgeLabel("§8⑤", 2027, before)).toBe("§8");
    expect(section8BadgeLabel("§8⑤", 2027, after)).toBe("§8⑤");
    expect(section8BadgeLabel("§8④", 2026, after)).toBe("§8");
  });

  it("띄어쓰기 없는 «지방세법시행령»과 «자시령»이 법령명으로 풀린다", () => {
    expect(parseLawRef("지방세법시행령 §28의5")?.lawName).toBe("지방세법 시행령");
    expect(parseLawRef("자시령 §11③")?.lawName).toBe("자본시장과 금융투자업에 관한 법률 시행령");
  });

  it("취득 시기는 지방세법 시행령 §20 (법 §20은 신고·납부)", () => {
    expect(ACQUISITION.ACQUISITION_TIMING).toBe("지방세법 시행령 §20");
  });

  it("개정 전 규정은 현행 조문을 열지 않는다", () => {
    expect(parseLawRefsForModal(GIFT.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT)).toEqual([]);
    expect(parseLawRefsForModal("구 조특법 §99의3 ① (2001.1.16. 시행 원시 규정)")).toEqual([]);
  });
});
