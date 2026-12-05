/**
 * PR-D variant 본체 분리 — pickBodyVariant + variant 렌더 anchor
 *
 * Plan estate-card-followup-phase2 §FU-1·Design §4.2
 */

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import {
  pickBodyVariant,
  EstateBodySimple,
  EstateBodyRealEstate,
  EstateBodyDeposit,
  EstateBodyFinancial,
} from "@/components/calc/inheritance/estate-card/variants";
import { EstateItemEditor } from "@/components/calc/EstateItemEditor";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { SupportedCategory } from "@/components/calc/inheritance/estate-card/variants/types";

afterEach(() => cleanup());

function makeItem(category: SupportedCategory): EstateItem {
  return {
    id: `t-${category}`,
    category,
    name: "테스트",
  };
}

// ============================================================
// pickBodyVariant 매핑 매트릭스 (7 카테고리)
// ============================================================

describe("pickBodyVariant — 7 SupportedCategory 매핑", () => {
  it("real_estate_land → EstateBodyRealEstate", () => {
    expect(pickBodyVariant("real_estate_land")).toBe(EstateBodyRealEstate);
  });

  it("real_estate_building → EstateBodyRealEstate", () => {
    expect(pickBodyVariant("real_estate_building")).toBe(EstateBodyRealEstate);
  });

  it("real_estate_apartment → EstateBodyRealEstate", () => {
    expect(pickBodyVariant("real_estate_apartment")).toBe(EstateBodyRealEstate);
  });

  it("deposit → EstateBodyDeposit", () => {
    expect(pickBodyVariant("deposit")).toBe(EstateBodyDeposit);
  });

  it("cash → EstateBodySimple", () => {
    expect(pickBodyVariant("cash")).toBe(EstateBodySimple);
  });

  it("financial → EstateBodyFinancial (§63④ 예금 평가)", () => {
    expect(pickBodyVariant("financial")).toBe(EstateBodyFinancial);
  });

  it("other → EstateBodySimple", () => {
    expect(pickBodyVariant("other")).toBe(EstateBodySimple);
  });
});

// ============================================================
// EstateItemEditor.VariantBody 실제 dispatch 경로 (pickBodyVariant 미사용 — 사각지대 회귀)
//   pickBodyVariant는 cash→Simple로 올바르지만, 실제 렌더에 쓰이는 VariantBody switch가
//   별도 정의돼 있어 중복 case "cash"가 receivable로 fall through하면 단위 매핑 테스트가 못 잡음.
// ============================================================

describe("EstateItemEditor.VariantBody — cash 실제 dispatch", () => {
  it("cash → EstateBodySimple 본체 (채권평가 §58② 아님)", () => {
    render(
      <EstateItemEditor
        item={makeItem("cash")}
        index={0}
        onUpdate={() => {}}
        onRemove={() => {}}
        mode="gift"
      />,
    );
    // VariantBody가 cash를 EstateBodySimple로 dispatch — simple 본체 testid로 확정
    expect(
      screen.getByTestId("estate-body-variant-simple-t-cash"),
    ).toBeInTheDocument();
    // 채권 평가(EstateBodyReceivable §58②) 본체가 아님 — "채권 종류" 라디오 부재
    expect(screen.queryByText("채권 종류")).toBeNull();
  });
});

// ============================================================
// variant 렌더 + testid + 본체 필드 노출 매트릭스
// ============================================================

describe("EstateBodySimple — cash/other 본체 (financial은 EstateBodyFinancial로 이동)", () => {
  it("cash → 자산명 + 현금 금액, 감정가 미노출", () => {
    render(
      <EstateBodySimple
        item={makeItem("cash")}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(screen.getByTestId("estate-body-variant-simple-t-cash")).toBeInTheDocument();
    expect(screen.getByText("자산 명칭")).toBeInTheDocument();
    expect(screen.getByText("현금 금액")).toBeInTheDocument();
    // 감정평가액 미노출
    expect(screen.queryByText("감정평가액")).toBeNull();
  });

  it("financial → EstateBodyFinancial 렌더 (§63④ 예금·저금·적금 평가 섹션)", () => {
    // financial은 EstateBodySimple이 아닌 EstateBodyFinancial로 라우팅됨
    render(
      <EstateBodyFinancial
        item={makeItem("financial")}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(screen.getByTestId("estate-body-variant-financial-t-financial")).toBeInTheDocument();
    // §63④ 잔액평가 기본 — "예금·저금·적금 평가" 섹션 타이틀 및 잔액 필드
    expect(screen.getByText("예금·저금·적금 평가")).toBeInTheDocument();
    // 감정평가액 미노출 (예금 카테고리에는 없음)
    expect(screen.queryByText("감정평가액")).toBeNull();
  });

  it("other → 시가 + 감정평가액 input 노출", () => {
    render(
      <EstateBodySimple
        item={makeItem("other")}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(screen.getByText("시가 (매매·수용·경매가액)")).toBeInTheDocument();
    expect(screen.getByText("감정평가액")).toBeInTheDocument();
  });
});

describe("EstateBodyDeposit — 전세보증금", () => {
  it("자산명 + 임대보증금 + §22 미적용 hint", () => {
    render(
      <EstateBodyDeposit
        item={makeItem("deposit")}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(
      screen.getByTestId("estate-body-variant-deposit-t-deposit"),
    ).toBeInTheDocument();
    expect(screen.getByText("자산 명칭")).toBeInTheDocument();
    expect(screen.getByText("임대보증금")).toBeInTheDocument();
    // 안내문 하나를 특정한다 — `/전세보증금/`는 hint에도 걸려 다중 매칭이 된다
    // (memory feedback_hint_quoting_toggle_title_breaks_selector).
    expect(screen.getByText(/임차인이 임대인에게 맡긴/)).toBeInTheDocument();
  });

  // 대장 IG-042 — 머리글·subtitle·hint 셋이 「÷12%」를, 본문 안내문만 액면가를 적어
  // 파일이 자기 자신과 모순이었다. 엔진은 액면 그대로다(property-valuation.ts:405).
  it("IG-042 · 화면 어디에도 「÷12%」 환산 산식이 없다 (엔진은 액면 평가)", () => {
    const { container } = render(
      <EstateBodyDeposit
        item={makeItem("deposit")}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    // 긍정 짝 — 「없다」만 단언하면 렌더가 통째로 비어도 통과한다
    expect(screen.getAllByText(/반환받을 채권 액면가/).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/12\s*%/);
  });
});

describe("EstateBodyRealEstate — 부동산 3종", () => {
  it("real_estate_land → 임대보증금·월 임대료 input 노출 (§61⑤ — UV2-1 토지 미노출 철회)", () => {
    // §61⑤는 「사실상 임대차계약이 체결되거나 임차권이 등기된 재산」 전부 — 토지를 빼지 않는다
    // (상증령 §50⑧도 토지·건물 각각의 환산가액을 전제). 교재 「임대한 재산의 평가」 사례가 토지다.
    // 담보·임대 토글은 접혀 있으면 칸이 렌더되지 않으므로 월세를 미리 넣어 자동 펼침으로 확인한다.
    render(
      <EstateBodyRealEstate
        item={{ ...makeItem("real_estate_land"), monthlyRent: 3_000_000 }}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(
      screen.getByTestId("estate-body-variant-realestate-t-real_estate_land"),
    ).toBeInTheDocument();
    expect(screen.getByText("임대보증금 (세입자 있는 경우)")).toBeInTheDocument();
    expect(screen.getByText("월 임대료 (원)")).toBeInTheDocument();
  });

  it("real_estate_apartment → 임대보증금 input 노출 (advanced ON 또는 leaseDeposit 사전세팅) [UX3-Issue3 정정]", () => {
    // 변경(2026-05-29 UX3): 시가·감정가·임대보증금·저당권은 advanced 토글 children으로 이동.
    // 자동 ON 조건: marketValue/appraisedValue/leaseDeposit/mortgageAmount 중 하나라도 > 0.
    // 사전 leaseDeposit 세팅으로 자동 ON 검증.
    render(
      <EstateBodyRealEstate
        item={{
          ...makeItem("real_estate_apartment"),
          leaseDeposit: 100_000_000,
        }}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(screen.getByText("임대보증금 (세입자 있는 경우)")).toBeInTheDocument();
  });

  it("fishing 자산 → AddressSearch 라벨 '선적지·어장 연안 검색'", () => {
    const item: EstateItem = {
      ...makeItem("real_estate_land"),
      farmingCategory: "fishing_vessel",
    };
    render(
      <EstateBodyRealEstate
        item={item}
        onUpdate={() => {}}
        showCollateralDeductToggle={false}
        mode="inheritance"
      />,
    );
    expect(screen.getByText(/선적지·어장 연안 검색/)).toBeInTheDocument();
  });
});
