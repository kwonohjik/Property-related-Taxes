/**
 * anchor — 건물 기준시가 리뷰(2026-11-30) 묶음 L: G-11 증여 호출부의 세목 구분(상속/증여).
 *
 * 증여 맥락 호출부(증여세 재산 카드·부담부증여 ④)의 계산기가 세목 구분 기본값 「상속세」로 열려
 * 증여 계산서가 「상속 건물 기준시가 계산」으로 출력됐다. 계산서 제목·Ⅰ.구분 ○는 스냅샷의
 * `inheritanceGiftKind`에서 결정되므로(`buildNtsReportContext` → `buildNtsReportModel`),
 * 모달 폼이 열릴 때 그 값이 호출부 맥락과 맞는지를 화면에서 잡는다.
 *
 * - 상속 호출부(기본)는 그대로 「상속」(회귀 대조군).
 * - 양도·부담부증여 §164 취득 런처(`lockedTaxType="transfer"`)는 kind가 쓰이지 않는다(상증 모드 전용).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { BurdenedGiftBlock } from "@/components/calc/transfer/BurdenedGiftBlock";
import { EstateBodySupplementaryValuation } from "@/components/calc/inheritance/estate-card/variants/EstateBodySupplementaryValuation";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { useBuildingStdSnapshotStore } from "@/lib/stores/building-std-snapshot-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { initialBuildingStdPriceForm } from "@/lib/calc/building-std-price-form";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  useBuildingStdSnapshotStore.setState({ snapshots: {} });
});

/** 모달을 열어 세목 구분 라디오(상속세/증여세)의 체크된 값을 읽는다. */
function openAndReadKind(launcher: HTMLElement): string | undefined {
  fireEvent.click(launcher);
  const checked = document.querySelector<HTMLInputElement>('input[name="inheritanceGiftKind"]:checked');
  return checked?.value;
}

describe("G-11 BuildingStdPriceModalButton — inheritanceGiftKind 호출부 계약", () => {
  it("기본(미지정)은 상속 — 상속 호출부 회귀 대조군", () => {
    render(<BuildingStdPriceModalButton lockedTaxType="inheritance_gift" buttonLabel="계산기" />);
    expect(openAndReadKind(screen.getByRole("button", { name: "계산기" }))).toBe("inheritance");
  });

  it("inheritanceGiftKind=gift 를 넘기면 증여로 열린다", () => {
    render(
      <BuildingStdPriceModalButton
        lockedTaxType="inheritance_gift"
        inheritanceGiftKind="gift"
        buttonLabel="계산기"
      />,
    );
    expect(openAndReadKind(screen.getByRole("button", { name: "계산기" }))).toBe("gift");
  });

  it("🔴 prefill(상위 폼 값)이 없어도 주입된다 — 호출부 계약이다", () => {
    render(
      <BuildingStdPriceModalButton
        lockedTaxType="inheritance_gift"
        inheritanceGiftKind="gift"
        snapshotKey="bsp-estate-x"
        buttonLabel="계산기"
      />,
    );
    expect(openAndReadKind(screen.getByRole("button", { name: "계산기" }))).toBe("gift");
  });

  it("호출부 계약이 저장된 스냅샷의 옛 기본값(상속)을 이긴다", () => {
    // 수정 전 증여 맥락에서 저장된 스냅샷은 기본값 「상속」을 품고 있다.
    useBuildingStdSnapshotStore.setState({
      snapshots: {
        "bsp-estate-y": {
          ...initialBuildingStdPriceForm,
          taxType: "inheritance_gift",
          inheritanceGiftKind: "inheritance",
          origin: "single",
        },
      },
    });
    render(
      <BuildingStdPriceModalButton
        lockedTaxType="inheritance_gift"
        inheritanceGiftKind="gift"
        snapshotKey="bsp-estate-y"
        buttonLabel="계산기"
      />,
    );
    expect(openAndReadKind(screen.getByRole("button", { name: "계산기" }))).toBe("gift");
  });
});

describe("G-11 부담부증여 ④ 증여재산 평가 (-bggift) 런처", () => {
  it("계산기가 증여로 열린다", () => {
    const asset: AssetForm = {
      ...makeDefaultAsset(1),
      transferType: "burdened_gift",
      bgValuationMode: "sangjeungbeop_standard",
      assetKind: "general_building",
    };
    render(<BurdenedGiftBlock asset={asset} onChange={() => {}} transferDate="2025-06-01" />);
    const launcher = screen.getByRole("button", { name: /건물 기준시가 계산 \(상속·증여\)/ });
    expect(openAndReadKind(launcher)).toBe("gift");
  });
});

describe("G-11 상속·증여세 재산 카드 보충적 평가 런처", () => {
  const item = {
    id: "e1",
    category: "real_estate_building",
    name: "건물",
    standardPrice: 1_000_000,
  } as unknown as EstateItem;

  function renderSupp(mode: "inheritance" | "gift") {
    render(
      <EstateBodySupplementaryValuation
        item={item}
        set={() => {}}
        cat="real_estate_building"
        propertyKind="building_non_residential"
        valuationDate="2025-06-01"
        addrValue={{ jibun: "", dong: "", ho: "" } as never}
        supplementaryLabel="보충적 평가"
        mode={mode}
      />,
    );
    // 경로 B(건물+부수토지 분리)에서만 런처가 뜬다
    fireEvent.click(screen.getByTestId("cb-route-separate-e1"));
    return screen.getByRole("button", { name: "건물 기준시가 계산" });
  }

  it("증여세 계산기(mode=gift)는 증여로 열린다", () => {
    expect(openAndReadKind(renderSupp("gift"))).toBe("gift");
  });

  it("상속세 계산기(mode=inheritance)는 상속으로 열린다 — 회귀 대조군", () => {
    expect(openAndReadKind(renderSupp("inheritance"))).toBe("inheritance");
  });
});
