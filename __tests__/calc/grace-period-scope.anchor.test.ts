/**
 * anchor: 중과 한시유예 입력 범위 — ⑤·④·⑧이 같은 술어를 쓴다 (2026-09-05 · 코드리뷰 Q03)
 *
 * ## 종전 결함 — 세 게이트가 갈라져 Zod 400이 났다
 *
 * | 층 | 종전 조건 |
 * |---|---|
 * | ⑤ 위젯 | `isOneHousehold && 주택수≥2 && (houses>0 ‖ 분양권>0)` |
 * | ④ 전송 | `housesPayload` = `isHousingLike(주자산) && (houses>0 ‖ 분양권>0)` |
 * | ⑧ validate | `!한시배제창 && **houses.length>0**` |
 *
 * 1. **분양권·입주권만** 있으면 ⑤는 열리고 ④는 보내는데 ⑧이 검증하지 않는다 →
 *    매매계약일을 비운 채 계산하면 ⑫ Zod가 `contractDate`를 요구해 **400**.
 * 2. **한시배제 창 안**에서는 ⑤가 숨고 ⑧이 건너뛰는데 ④에는 그 게이트가 없다 →
 *    창 밖에서 넣어 둔 stale 값이 전송돼 같은 400.
 *
 * ⚠️ 「법령 질문」이 아니었다 — §167의3①12의2 본문에는 1세대 요건이 없지만, 각 호가 놓인
 *    §167의3① **각 호 외의 부분**이 「…3개 이상 소유하고 있는 **1세대**가 소유하는 주택으로서」로
 *    시작하므로 1세대 항은 유지가 맞다(A축 Q03 조문 확인 결과). 결함은 게이트 정렬이다.
 */
import { describe, it, expect } from "vitest";
import { gracePeriodInScope } from "../../lib/calc/grace-period-scope";
import { createDefaultTransferFormData } from "../../lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "../../lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "../../lib/stores/calc-wizard-store";
import { householdFactsFormView } from "../../lib/calc/household-facts-view";

/** 한시배제 창 **밖** 양도 — 2026-05-09 종료 이후 */
const OUT_OF_WINDOW = "2026-06-01";

function form(over: Partial<TransferFormData> = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: OUT_OF_WINDOW,
    assets: [
      { ...makeDefaultAsset(1), assetKind: "housing", acquisitionDate: "2015-03-01" },
    ],
    isOneHousehold: true,
    householdHousingCount: "3",
    houses: [{ id: "h1", acquisitionDate: "2016-01-01" }],
    presaleRights: [],
    ...over,
  } as unknown as TransferFormData;
}

describe("gracePeriodInScope — 세 층 공용 술어", () => {
  it("보유 주택 1건 이상 → 범위 안 (종전에도 세 층 모두 동의하던 케이스)", () => {
    expect(gracePeriodInScope(form())).toBe(true);
  });

  it("🔴 분양권·입주권만 있고 보유 주택 0건 → **범위 안** (종전에는 ⑧만 빠져 400이 났다)", () => {
    expect(
      gracePeriodInScope(
        form({
          houses: [],
          presaleRights: [{ id: "p1", acquisitionDate: "2021-05-01" }],
        } as unknown as Partial<TransferFormData>),
      ),
    ).toBe(true);
  });

  it("🔴 한시배제 창 안 → 범위 밖 (종전에는 ④에만 이 게이트가 없어 stale 값이 전송됐다)", () => {
    // 창 안에서는 `checkGracePeriodExemption`의 가목 우선 게이트가 내용과 무관하게
    // `suspended: true`를 내므로 이 입력은 **증명 가능한 no-op**이다.
    expect(gracePeriodInScope(form({ transferDate: "2024-06-01" }))).toBe(false);
  });

  it("주택 계열이 아닌 자산 → 범위 밖 (④가 이미 요구하던 조건)", () => {
    expect(
      gracePeriodInScope(
        form({
          assets: [{ ...makeDefaultAsset(1), assetKind: "land", acquisitionDate: "2015-03-01" }],
        } as unknown as Partial<TransferFormData>),
      ),
    ).toBe(false);
  });

  it("1세대 미해당 → 범위 밖 (§167의3① 각 호 외의 부분이 「1세대가 소유하는 주택」)", () => {
    expect(gracePeriodInScope(form({ isOneHousehold: false }))).toBe(false);
  });

  it("세대 주택 1채 → 범위 밖 (중과 축 자체가 없다)", () => {
    expect(gracePeriodInScope(form({ householdHousingCount: "1" }))).toBe(false);
  });

  it("보유 항목이 하나도 없으면 범위 밖 (엔진이 houses[] 경로에서만 소비한다)", () => {
    expect(
      gracePeriodInScope(form({ houses: [], presaleRights: [] } as unknown as Partial<TransferFormData>)),
    ).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────────────────────
// MHS2612-MS-04 — 주택 + 조합원입주권·분양권 세대 · 세대 기준 자산 (P-06 §5.1 #1~#13)
//   법 §104⑦2호·4호는 주택과 권리 수를 합쳐 센다 — 한시 유예 나·다목 입력 게이트가 주택만 세던 결함.
// ────────────────────────────────────────────────────────────────────────────
const IN_WINDOW_2024 = "2024-06-01";
const rights = (...r: Array<Record<string, unknown>>) => ({ presaleRights: r }) as unknown as Partial<TransferFormData>;
const oneHousePlus = (extra: Partial<TransferFormData>) =>
  form({ householdHousingCount: "1", houses: [], presaleRights: [], ...extra } as unknown as Partial<TransferFormData>);
const asset = (assetKind: string) =>
  ({ assets: [{ ...makeDefaultAsset(1), assetKind, acquisitionDate: "2015-03-01" }] }) as unknown as Partial<TransferFormData>;

describe("gracePeriodInScope — MHS2612-MS-04 주택 + 권리 수 (§5.1)", () => {
  it("#1 주택 1 · 권리 0 → false", () => {
    expect(gracePeriodInScope(oneHousePlus({}))).toBe(false);
  });
  it("#2 주택 1 + 분양권 1(2022 취득) → true", () => {
    expect(gracePeriodInScope(oneHousePlus(rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" })))).toBe(true);
  });
  it("#3 주택 1 + 조합원입주권 1(승계) → true", () => {
    expect(gracePeriodInScope(oneHousePlus(rights({ id: "p1", type: "redevelopment_right", acquisitionDate: "2022-05-01" })))).toBe(true);
  });
  it("#4 주택 1 + 조합원입주권 2 → true", () => {
    expect(
      gracePeriodInScope(
        oneHousePlus(
          rights(
            { id: "p1", type: "redevelopment_right", acquisitionDate: "2022-05-01" },
            { id: "p2", type: "redevelopment_right", acquisitionDate: "2023-05-01" },
          ),
        ),
      ),
    ).toBe(true);
  });
  it("#5 주택 1 + 분양권 1(취득일 = 양도일) → false — 양도일 현재 보유가 아니다", () => {
    expect(gracePeriodInScope(oneHousePlus(rights({ id: "p1", type: "presale_right", acquisitionDate: OUT_OF_WINDOW })))).toBe(false);
  });
  it("#6 주택 1 + 분양권 1(취득일 빈 값) → false — D-3: ④가 싣지 않는 행은 세지 않는다 (D-3 필터를 지우면 뒤집힌다)", () => {
    expect(gracePeriodInScope(oneHousePlus(rights({ id: "p1", type: "presale_right", acquisitionDate: "" })))).toBe(false);
  });
  it("#7 주택 1 + 분양권 1(2020-12-01 · 불산입) → true — D-4: 산입 여부는 화면에서 판정하지 않는다(과다 개방, 결론은 엔진)", () => {
    expect(gracePeriodInScope(oneHousePlus(rights({ id: "p1", type: "presale_right", acquisitionDate: "2020-12-01" })))).toBe(true);
  });
  it("#8 입주권 양도 + 스칼라 1 + 분양권 1 → false — D-2: 권리를 더하는 양도 대상은 주택·재개발APT뿐 (D-2를 지우면 뒤집힌다)", () => {
    expect(
      gracePeriodInScope(oneHousePlus({ ...asset("right_to_move_in"), ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }), houses: [{ id: "h1", acquisitionDate: "2016-01-01" }] } as unknown as Partial<TransferFormData>)),
    ).toBe(false);
  });
  it("#8a 재개발 완공APT 양도 + 스칼라 1 + 분양권 1 → true — D-2가 넣는 종류", () => {
    expect(
      gracePeriodInScope(oneHousePlus({ ...asset("redevelopment_apt"), ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }) })),
    ).toBe(true);
  });
  it("#8b 분양권 양도 + 스칼라 1 + 분양권 1 → false — isHousingLike이지만 D-2 밖 (D-2를 지우면 뒤집힌다)", () => {
    expect(
      gracePeriodInScope(oneHousePlus({ ...asset("presale_right"), ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }) })),
    ).toBe(false);
  });
  it("#9 한시배제 창 안(2024-06-01) + 1+1 → false (창 게이트가 먼저)", () => {
    expect(gracePeriodInScope(oneHousePlus({ transferDate: IN_WINDOW_2024, ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }) }))).toBe(false);
  });
  it("#10 1세대 아님 + 1+1 → false", () => {
    expect(gracePeriodInScope(oneHousePlus({ isOneHousehold: false, ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }) }))).toBe(false);
  });
  it("#11 주택 2(명부 1) → true", () => {
    expect(gracePeriodInScope(form({ householdHousingCount: "2" }))).toBe(true);
  });

  const LAND_FIRST = (over: Partial<TransferFormData>) =>
    form({
      assets: [
        { ...makeDefaultAsset(1), assetKind: "land", acquisitionDate: "2015-03-01" },
        { ...makeDefaultAsset(2), assetKind: "housing", acquisitionDate: "2015-03-01" },
      ],
      ...over,
    } as unknown as Partial<TransferFormData>);

  it("#12 토지 먼저 함께 양도 묶음 · 주택 2 — 원래 폼 = 세대 기준 뷰 = true (D-8 · N-2)", () => {
    const f = LAND_FIRST({ householdHousingCount: "2" });
    expect(gracePeriodInScope(f)).toBe(true);
    expect(gracePeriodInScope(householdFactsFormView(f))).toBe(true);
  });
  it("#13 토지 먼저 함께 양도 묶음 · 주택 1 + 분양권 1 — 원래 폼 = 세대 기준 뷰 = true (D-8)", () => {
    const f = LAND_FIRST({ householdHousingCount: "1", houses: [], ...rights({ id: "p1", type: "presale_right", acquisitionDate: "2022-05-01" }) });
    expect(gracePeriodInScope(f)).toBe(true);
    expect(gracePeriodInScope(householdFactsFormView(f))).toBe(true);
  });
});
