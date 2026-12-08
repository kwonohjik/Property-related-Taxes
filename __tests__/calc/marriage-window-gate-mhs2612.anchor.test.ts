/**
 * MHS2612-MS-14 · MS-13 — 혼인 배우자 차감 창의 클라이언트 술어(`marriageWindowQuestionApplies`) ↔ 엔진 `marriageSubtractionStatus`.
 *
 * 불변식(headline 한정): 클라이언트 창 닫힘 ⇒ 엔진 창이 열려 있지 않다. 엔진 값은 손으로 만든 엔진 입력이 아니라
 * **폼 → ④ → ⑫ → ⑭ 왕복**(`runCalc`)으로 구한다 — 양도 행 `mergeOrigin`·권리 매퍼 차이를 가리지 않는다.
 * 클라이언트에만 있는 조건(조정대상지역·한시배제)으로 숨을 때는 엔진 headline이 중과 대상이 아님을 함께 단언한다.
 */
import { describe, it, expect } from "vitest";
import { calcForm, runCalc } from "./_one-house-pr11-helpers";
import { makeHouse } from "./one-house-rulings/harness";
import { marriageWindowQuestionApplies, spouseHoldingQuestionApplies, spouseHoldingUnansweredIndexes } from "@/lib/calc/spouse-holding-scope";
import { marriageNewAcquisitionUnanswered } from "@/lib/calc/spouse-holding-scope";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { householdFactsFormView } from "@/lib/calc/household-facts-view";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry, PresaleRightEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const M = "2019-06-01";
const T = "2021-03-02";
const row = (id: string, acquisitionDate: string, over: Partial<HouseEntry> = {}): HouseEntry =>
  makeHouse(id, { acquisitionDate, mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...over });
const seller = (id: string, acquisitionDate: string): HouseEntry => row(id, acquisitionDate, { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined });
const right = (id: string, type: PresaleRightEntry["type"], acquisitionDate: string, over: Partial<PresaleRightEntry> = {}): PresaleRightEntry =>
  ({ id, type, acquisitionDate, region: "capital", spouseHeldAtTransfer: "no", ...over }) as PresaleRightEntry;
const form = (
  houses: HouseEntry[],
  top: Record<string, unknown> = {},
  asset: Record<string, unknown> = {},
): TransferFormData =>
  calcForm({
    acq: "2015-03-01",
    transfer: T,
    asset,
    top: { marriageDate: M, marriageNewAcquisition: "no", /* MHS2612-MS-15 */ householdHousingCount: String(houses.length + 1), isRegulatedArea: true, houses, ...top } as never,
  });

// MHS2612-P10-V2 — 동거봉양 합가일 시료에는 직계존속 연령을 싣는다(⑫가 합가일이 있으면 연령을 필수로 받는다 · 사용자 결정 2026-12-08).
//   이 파일은 혼인 창을 본다 — 연령 「해당 없음」으로 바꿔도 29건 모두 같은 결과였다(실측).
type Status = { state: "open" | "closed"; path?: string; reasons?: string[] } | undefined;
async function engineOf(f: TransferFormData): Promise<{ status: Status; applicable?: boolean }> {
  const r = await runCalc(f);
  expect(r.status, JSON.stringify(r.result)).toBe(200);
  const detail = r.result?.multiHouseSurchargeDetail as { marriageSubtractionStatus?: Status } | undefined;
  return { status: detail?.marriageSubtractionStatus, applicable: r.result?.multiHouseSurchargeEvaluation?.surchargeApplicable };
}
const view = (f: TransferFormData) => householdFactsFormView(f);

interface Sample {
  id: string;
  f: TransferFormData;
  client: boolean;
  /** 엔진 창 상태 — 클라이언트가 닫혀 있으면 `open`이 아니어야 한다 */
  engine: "open" | "closed" | "any";
}
const samples: Sample[] = [
  { id: "G-0 주택 3", f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")]), client: true, engine: "open" },
  {
    id: "G-6 혼인 뒤 2021 전 분양권(불산입)",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { presaleRights: [right("pre", "presale_right", "2020-03-01")] }),
    client: true,
    engine: "open",
  },
  {
    id: "G-7 혼인 뒤 산입 분양권",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { presaleRights: [right("post", "presale_right", "2021-02-01")] }),
    client: false,
    engine: "closed",
  },
  {
    id: "G-12 주택 2 + 혼인 전 입주권",
    f: form([row("b", "2013-01-01")], { presaleRights: [right("rr", "redevelopment_right", "2018-01-01")] }),
    client: true,
    engine: "open",
  },
  {
    id: "G-13 혼인 뒤 취득 주택",
    f: form([row("b", "2013-01-01"), row("n", "2020-01-01", { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined })]),
    client: false,
    engine: "closed",
  },
  {
    id: "G-18 산입 권리 경로 + 혼인 뒤 2021 전 분양권",
    f: form([row("B", "2013-01-01"), row("C", "2014-01-01")], {
      presaleRights: [right("rr", "redevelopment_right", "2018-01-01"), right("pre", "presale_right", "2020-03-01")],
    }),
    client: true,
    engine: "open",
  },
  {
    id: "G-19 혼인 뒤 지방 저가 권리(low_value_local)",
    f: form([row("B", "2013-01-01"), row("C", "2014-01-01")], {
      presaleRights: [
        right("rr", "redevelopment_right", "2018-01-01"),
        right("low", "redevelopment_right", "2021-02-01", { region: "non_capital", regionCriteria: "VALUE", rightValue: "200000000" }),
      ],
    }),
    client: false,
    engine: "closed",
  },
  {
    id: "G-20 혼인 먼저 이중 합가 + 혼인 전 입주권(출처 모름)",
    f: form(
      [row("b", "2013-01-01"), row("p", "2010-01-01", { mergeOrigin: "second_merge_side", spouseHeldAtTransfer: undefined })],
      { parentalCareMergeDate: "2020-06-01", parentalCareParentAge: "over_60", presaleRights: [right("r", "redevelopment_right", "2018-01-01", { spouseHeldAtTransfer: "yes" })] },
    ),
    client: true,
    engine: "closed",
  },
  {
    id: "G-21 혼인 먼저 이중 합가 + 합가한 부모의 혼인 전 입주권",
    f: form([row("b", "2013-01-01")], { parentalCareMergeDate: "2020-06-01", parentalCareParentAge: "over_60", presaleRights: [right("rp", "redevelopment_right", "2018-01-01")] }),
    client: true,
    engine: "closed",
  },
  {
    id: "G-14 5년 경과",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { transferDate: "2025-06-02" }),
    client: false,
    engine: "closed",
  },
  {
    id: "S03 양도일 당일 취득 주택 — 양도일 현재 보유가 아니라 단서가 아니다",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01"), row("same", T, { mergeOrigin: "seller_side", spouseHeldAtTransfer: undefined })]),
    client: true,
    engine: "open",
  },
  {
    id: "S03 양도일 당일 취득 권리(p02sync-01 [2]) — ⑭가 보유분에서 뺀다",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { presaleRights: [right("sameday", "redevelopment_right", T)] }),
    client: true,
    engine: "open",
  },
  {
    id: "S03 비조정 양도 주택 — 클라이언트만 숨는다",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { isRegulatedArea: false }, { regionCode: "2611010100" }),
    client: false,
    engine: "any",
  },
  // ── P-02-a 보완: 계획 §5.3이 요구한 나머지 시료 ──
  {
    id: "G-1 혼인 먼저 이중 합가, 혼인일 현재 2",
    f: form([row("b", "2013-01-01"), row("p", "2010-01-01", { mergeOrigin: "second_merge_side", spouseHeldAtTransfer: undefined })], { parentalCareMergeDate: "2020-06-01", parentalCareParentAge: "over_60" }),
    client: false,
    engine: "closed",
  },
  {
    id: "G-2 동거봉양이 먼저인 이중 합가",
    f: form([row("b", "2013-01-01", { mergeOrigin: "second_merge_side" }), row("p", "2010-01-01")], { parentalCareMergeDate: "2019-01-01", parentalCareParentAge: "over_60" }),
    client: true,
    engine: "open",
  },
  {
    id: "G-3 혼인 전 행의 출처 빈 값",
    f: form([makeHouse("a2", { acquisitionDate: "2012-01-01" }), row("b", "2013-01-01")]),
    client: true,
    engine: "open",
  },
  {
    id: "G-8 주택 3, 배우자 2",
    f: form([row("b", "2013-01-01"), row("c", "2014-01-01")]),
    client: true,
    engine: "open",
  },
  {
    id: "G-9 + 혼인 뒤 산입 분양권",
    f: form([row("b", "2013-01-01"), row("c", "2014-01-01")], { presaleRights: [right("post", "presale_right", "2021-02-01")] }),
    client: false,
    engine: "closed",
  },
  {
    id: "G-10 + 혼인 뒤 2021 전 분양권",
    f: form([row("b", "2013-01-01"), row("c", "2014-01-01")], { presaleRights: [right("pre", "presale_right", "2020-03-01")] }),
    client: true,
    engine: "open",
  },
  {
    id: "G-11 + 혼인 전 본인 입주권",
    f: form([row("b", "2013-01-01"), row("c", "2014-01-01")], { presaleRights: [right("rr", "redevelopment_right", "2018-01-01")] }),
    client: true,
    engine: "open",
  },
  {
    id: "G-16 창 열림 + 배우자 행 「아니오」",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01", { spouseHeldAtTransfer: "no" })]),
    client: true,
    engine: "open",
  },
  {
    id: "S03 한시배제 양도 — 클라이언트만 숨는다(headline 중과 아님)",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], { transferDate: "2023-03-02" }),
    client: false,
    engine: "any",
  },
  {
    id: "S03 상속 2021 전 분양권(동일세대 피상속인 취득일 기준) — ⑭와 같은 취득일 키",
    f: form([seller("a2", "2012-01-01"), row("b", "2013-01-01")], {
      presaleRights: [
        right("inh", "presale_right", "2021-02-01", { isInherited: true, decedentAcquisitionDate: "2020-03-01", decedentSameHouseholdAtInheritance: true }),
      ],
    }),
    client: true,
    engine: "open",
  },
];

describe("MS-14·MS-13 클라이언트 창 술어 ↔ 엔진 창 (폼 → ④ → ⑭ 왕복)", () => {
  it.each(samples)("$id", async ({ f, client, engine }) => {
    expect(marriageWindowQuestionApplies(view(f))).toBe(client);
    const e = await engineOf(f);
    if (engine !== "any") expect(e.status?.state).toBe(engine);
    // 상위집합 불변식 — 클라이언트 닫힘 ⇒ 엔진 열림 아님(단 클라이언트 전용 조건으로 숨을 때는 headline이 중과 대상이 아니어야 한다)
    if (!client && e.status?.state === "open") expect(e.applicable).toBe(false);
  }, 60_000);

  it("공허 통과 방지 — 열려야 하는 시료는 엔진 status가 실제로 open이다", async () => {
    for (const id of [
      "G-0 주택 3",
      "G-6 혼인 뒤 2021 전 분양권(불산입)",
      "G-12 주택 2 + 혼인 전 입주권",
      "G-18 산입 권리 경로 + 혼인 뒤 2021 전 분양권",
      "G-2 동거봉양이 먼저인 이중 합가",
      "G-16 창 열림 + 배우자 행 「아니오」",
      "S03 상속 2021 전 분양권(동일세대 피상속인 취득일 기준) — ⑭와 같은 취득일 키",
    ]) {
      const s = samples.find((x) => x.id === id)!;
      expect((await engineOf(s.f)).status).toMatchObject({ state: "open" });
    }
  }, 120_000);

  it("G-6 — 열리는 시료에서 질문이 열린다(MS-13 이전에는 단서 날짜에 걸려 숨었다)", () => {
    const s = samples.find((x) => x.id.startsWith("G-6"))!;
    expect(spouseHoldingQuestionApplies(view(s.f))).toBe(true);
  });

  it("⑧ 호출은 세대 기준 뷰다 — 첫 자산이 토지인 NH-14 폼에서 ⑤(뷰)는 열리는데 원래 폼은 닫혀 있다 → ⑧도 뷰로 막는다 (MS-14 0-15)", () => {
    const base = form([seller("a2", "2012-01-01"), row("b", "2013-01-01"), row("c", "2014-01-01", { spouseHeldAtTransfer: undefined })]);
    const land = { ...base.assets[0], assetKind: "land" as const };
    const housing = { ...base.assets[0], assetId: "asset-2", assetKind: "housing" as const };
    const f: TransferFormData = { ...base, assets: [land, housing] };
    expect(marriageWindowQuestionApplies(f)).toBe(false);
    expect(marriageWindowQuestionApplies(view(f))).toBe(true);
    expect(spouseHoldingUnansweredIndexes(f)).toEqual([]);
    expect(spouseHoldingUnansweredIndexes(view(f))).toEqual([2]);
    // 호출부(⑧ `collectStep1Issues`)가 그 뷰로 막는다 — 종전엔 원래 폼으로 불러 ⑤는 열리는데 ⑧은 통과시켰다.
    expect(collectStep1Issues(f).filter((i) => i.message.includes("양도일 현재도 배우자 쪽이"))).toHaveLength(1);
  });
});

// MHS2612-MS-12 (P-05-b 보완) — 엔진이 §155⑳ 카드 임대 호를 혼인일 현재 보유로 세므로(Step 1.5 `cardRentalHouseIds`) 클라이언트 창 술어도 같이 센다.
// 종전에는 카드 호를 명부 수에 넣지 않아 「클라이언트 창 닫힘 ⇒ 엔진 창 닫힘」이 깨졌다 — 질문이 숨어 ⑧이 막지 못한 채 엔진은 응답 미입력으로 3주택 이상 중과가 됐다.
describe("MS-12 카드 임대 호 × 혼인 창 — 클라이언트 술어 = 엔진(m-1 화면 모양)", () => {
  const cardForm = (top: Record<string, unknown> = {}) =>
    form([row("sp", "2012-01-01")], { transferDate: "2020-08-03", marriageDate: "2020-01-01", marriageNewAcquisition: undefined, householdHousingCount: "2", ...top }, {
      regionCode: "1168010100",
      rentalHousingException: {
        applyException: true, scenario: "A", priorRentalExemptionHistory: "none",
        rentalUnits: [{
          ...makeDefaultRentalUnit(), unitId: "u1", businessRegistrationDate: "2018-01-15", rentalRegistrationDate: "2018-01-15",
          standardPriceAtRentalStart: "250,000,000", rentalInputMode: "direct" as const, rentalMonths: "100", requirementsConfirmed: true,
        }],
      },
    });
  it("명부 2행(양도 + 배우자 쪽) + 카드 1호 → 혼인일 현재 3 — 질문이 열리고 응답 미입력은 ⑧이 막는다", () => {
    const f = view(cardForm());
    expect(marriageWindowQuestionApplies(f)).toBe(true);
    expect(spouseHoldingQuestionApplies(f)).toBe(true);
    expect(marriageNewAcquisitionUnanswered(f)).toBe(true);
  });
  it("엔진도 응답 「아니오」면 창이 열린다(공허 통과 방지)", async () => {
    expect((await engineOf(cardForm({ marriageNewAcquisition: "no" }))).status).toMatchObject({ state: "open" });
  }, 60_000);
  it("역단언 — 카드가 없으면 같은 폼의 창은 닫힌다(수 2)", () => {
    const f = cardForm();
    f.assets[0] = { ...f.assets[0], rentalHousingException: { ...f.assets[0].rentalHousingException, applyException: false, rentalUnits: [] } };
    expect(marriageWindowQuestionApplies(view(f))).toBe(false);
  });
});
