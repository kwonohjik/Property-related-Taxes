/**
 * §164⑦ 3-시점 토글 자동 켜짐 — 사용자가 끈 값 지키기(Q-1 a) · 공동주택은 켜지 않음(Q-2 a)
 *
 * 계획서: docs/00-pm/phd-auto-on-user-off.plan.md (§1.1 렌더 probe P1~P9 반전)
 * 짝 E2E: e2e/phd-auto-on-user-off.spec.ts (단계 이동·새로고침)
 *
 * 결함(수정 전): 자동 켜짐 effect(`CompanionAcqPurchaseBlock`)가 마운트마다 돌고 `false`를 「아직 안 켬」으로 읽어,
 * 사용자가 끈 토글이 다시 마운트되면 되살아났다(P2·P8). 공동주택으로 확인된 자산도 켰다(P3·P4·P9).
 */
import { describe, it, expect, afterEach } from "vitest";
import { useEffect, useState } from "react";
import { render, cleanup } from "@testing-library/react";
import { CompanionAcquisitionCauseSection } from "@/components/calc/transfer/CompanionAcquisitionCauseSection";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { PHD_APARTMENT_TOGGLE_HINT } from "@/lib/calc/phd-housing-term";
import { housingFlagResetPatchForAssetKind } from "@/components/calc/transfer/asset-sections/housing-flag-reset";

afterEach(cleanup); // RTL 자동 cleanup 미설정 — 수동

function asset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(1),
    addressJibun: "서울 강남구 테스트동 1-1",
    assetKind: "housing",
    acquisitionCause: "purchase",
    useEstimatedAcquisition: true,
    acquisitionDate: "2003-05-01",
    ...over,
  } as AssetForm;
}

/** 상태를 가진 호스트로 마운트 — effect가 쓴 patch를 반영한 최종 자산과 화면을 돌려준다. */
function mount(initial: AssetForm) {
  const seen: { a: AssetForm | null } = { a: null };
  function Host() {
    const [a, setA] = useState(initial);
    useEffect(() => {
      seen.a = a;
    }, [a]);
    return (
      <CompanionAcquisitionCauseSection asset={a} onChange={(p) => setA((prev) => ({ ...prev, ...p }))} transferDate="2026-06-30" isNewConstruction={false} />
    );
  }
  const { container } = render(<Host />);
  return { a: seen.a!, text: container.textContent ?? "" };
}

const APT_UNITS = { addressDong: "101", addressHo: "1001" } as const;

describe("Q-1 a — 1회 래치: 한 번 켠 뒤에는 다시 켜지 않는다", () => {
  it("A1 새 단독주택 2003 → 자동 켜짐 + 래치(긍정 짝)", () => {
    const { a } = mount(asset());
    expect(a.usePreHousingDisclosure).toBe(true);
    expect(a.phdAutoOnApplied).toBe(true);
  });

  it("A2 사용자가 끈 상태(래치 true · 플래그 false)로 다시 마운트 → 꺼진 채 유지 (수정 전 P2: true)", () => {
    const { a } = mount(asset({ usePreHousingDisclosure: false, phdAutoOnApplied: true }));
    expect(a.usePreHousingDisclosure).toBe(false);
  });

  it("A3 옛 세션(래치 키 없음) → 종전처럼 한 번은 켜지고 래치가 선다", () => {
    const old = asset();
    delete (old as Partial<AssetForm>).phdAutoOnApplied;
    const { a } = mount(old);
    expect(a.usePreHousingDisclosure).toBe(true);
    expect(a.phdAutoOnApplied).toBe(true);
  });

  it("A4 겸용주택도 같은 래치 — 끈 상태로 다시 마운트 → 꺼진 채 유지 (수정 전 P8: true) · 새 겸용은 켜짐(긍정 짝)", () => {
    expect(mount(asset({ isMixedUseHouse: true, usePreHousingDisclosure: false, phdAutoOnApplied: true })).a.usePreHousingDisclosure).toBe(false);
    cleanup();
    expect(mount(asset({ isMixedUseHouse: true })).a.usePreHousingDisclosure).toBe(true);
  });

  it("A5 2005-04-29 이후 취득은 종전처럼 켜지 않고 래치도 서지 않는다", () => {
    const { a } = mount(asset({ acquisitionDate: "2006-05-01" }));
    expect(a.usePreHousingDisclosure).toBe(false);
    expect(a.phdAutoOnApplied).toBe(false);
  });

  it("A6 자산 종류 전환 리셋은 래치도 함께 푼다(주택으로 돌아오면 한 번 다시 켜진다)", () => {
    expect(housingFlagResetPatchForAssetKind("land")).toMatchObject({ usePreHousingDisclosure: false, phdAutoOnApplied: false });
    expect(housingFlagResetPatchForAssetKind("building")).not.toHaveProperty("phdAutoOnApplied");
  });
});

describe("Q-2 a — 공동주택으로 확인된 자산은 자동으로 켜지 않고 안내를 띄운다", () => {
  it("B1 동·호 + 라디오 apartment · 2003 → 꺼진 채 · 래치 안 섬 · 안내 표시 (수정 전 P3: true)", () => {
    const { a, text } = mount(asset({ phdHousingType: "apartment", ...APT_UNITS }));
    expect(a.usePreHousingDisclosure).toBe(false);
    expect(a.phdAutoOnApplied).toBe(false);
    expect(text).toContain(PHD_APARTMENT_TOGGLE_HINT);
  });

  it("B2 강남 교재 모양 — 공동주택 1983-06-15 · 최초 고시일 빈칸 → 꺼진 채 (수정 전 P4: true)", () => {
    expect(mount(asset({ acquisitionDate: "1983-06-15", phdHousingType: "apartment" })).a.usePreHousingDisclosure).toBe(false);
  });

  it("B3 동·호만 있음(라디오 individual) → resolveHousingKind 공동주택 → 꺼진 채 (수정 전 P9: true)", () => {
    expect(mount(asset({ phdHousingType: "individual", ...APT_UNITS })).a.usePreHousingDisclosure).toBe(false);
  });

  it("B4 사용자가 켠 공동주택은 그대로 켜져 있다(effect는 끄지 않는다)", () => {
    expect(mount(asset({ phdHousingType: "apartment", ...APT_UNITS, usePreHousingDisclosure: true })).a.usePreHousingDisclosure).toBe(true);
  });

  it("B5 단독주택에는 안내가 없다(긍정 짝 — 안내는 공동주택에만)", () => {
    const { text } = mount(asset());
    expect(text).toContain("취득 당시 개별주택가격 미공시");
    expect(text).not.toContain(PHD_APARTMENT_TOGGLE_HINT);
  });
});
