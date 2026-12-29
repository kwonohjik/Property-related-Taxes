/**
 * P4-2b-1 앵커 — 판정 메뉴 **배관**: 폼 → ④ 본문 → ⑫ Zod → ⑭ 엔진
 *
 * 계획서 §20.4 · §20.8 · UI 설계 §10.
 *
 * ## 왜 본문만 보지 않고 **route까지 통과**시키는가
 *
 * 「본문에 키가 있다」는 도달을 증명하지 않는다. Zod가 모르는 키는 **침묵 strip**되고,
 * ⑭ 매핑이 없으면 엔진에 닿지 않는다 — P4-2b-0이 §155의2·§155의3에서 정확히 그 상태를
 * 발견했다. ⇒ 여기 anchor는 대부분 **`POST`를 직접 불러** 판정 결과로 관측한다
 * (`feedback_leaf_anchor_skips_zod_layer`).
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/one-house-exemption/route";
import {
  buildOneHouseExemptionApiBody,
  callOneHouseExemptionAPI,
} from "@/lib/calc/one-house-exemption-api";
import {
  createInitialOneHouseJudgmentForm,
  deriveJudgmentHouseCount,
  deriveJudgmentRightCount,
  withDerivedHouseCount,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import {
  validateStep2,
  validateStep3,
  computeOneHouseJudgmentSummary,
} from "@/lib/calc/one-house-exemption-validate";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { judgmentDerivedNewHouse, judgmentTempTwoHouseVerdict } from "@/lib/calc/one-house-judgment-temp-two-house";
import { answeredNo } from "./_helpers/phrp-154-10-answer";

/**
 * 판정 기준일(오늘)을 고정한다 — route가 이미 지난 「이 날까지 양도」 기한을 빼므로(2026-09-29),
 * 과거 기한을 단언하는 테스트는 그 기한 **이전의 오늘**에서 돌려야 한다. `Date`만 가짜로 돌린다.
 */
async function atToday<T>(isoDate: string, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${isoDate}T03:00:00Z`));
  try {
    return await fn();
  } finally {
    vi.useRealTimers();
  }
}


/** 판정이 실제로 나오는 최소 폼 — 각 테스트가 한 축씩만 바꾼다. */
function baseForm(over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2024-06-01",
    contractTotalPrice: "1000000000",
    residencePeriodMonths: "60",
    assets: [{ ...f.assets[0], rentalHousingException: answeredNo(f.assets[0].rentalHousingException), residenceInputMode: "direct", residencePeriods: [], assetKind: "housing", acquisitionDate: "2019-06-01" }],
    ...over,
  };
}

/**
 * 명부 1행 — **UI가 실제로 만드는 모양**이다(`HousesListSection.tsx:443-461` `addHouse` 인라인 팩토리).
 *
 * 🔴 손으로 줄여 쓰면 `region`·`isLongTermRental` 누락으로 ⑫가 400을 낸다(실측). 그 상태로
 *    「본문만」 단언하는 테스트를 썼다면 **화면에서는 통과하지 못할 시료**를 고정했을 것이다 —
 *    route까지 통과시키기로 한 이유가 여기서 드러났다.
 */
const house = (id: string, over: Partial<HouseEntry> = {}): HouseEntry =>
  ({
    id,
    region: "capital",
    acquisitionDate: "2018-01-01",
    officialPrice: "300000000",
    isInherited: false,
    isLongTermRental: false,
    isApartment: false,
    isOfficetel: false,
    isUnsoldHousing: false,
    acquisitionOrigin: "general",
    acquisitionPrice: "",
    exclusiveArea: "",
    isUnsoldNewHouse: false,
    completionDate: "",
    isSpouseOwned: false,
    isCoInherited: false,
    decedentSameHouseholdAtInheritance: false, decedentHouseholdSeparate: true,
    isRankingDisqualifiedInheritedHouse: false,
    ...over,
  }) as HouseEntry;

async function postForm(form: OneHouseJudgmentFormData) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/one-house-exemption", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(buildOneHouseExemptionApiBody(form)),
    }),
  );
  return { status: res.status, json: await res.json() };
}

// ── 1. 주택 수 — 명부가 정본 (G-1) ──────────────────────────────────
describe("P4-2b-1 — 명부 파생 주택 수", () => {
  it("[HC-1] 명부가 비면 1채(양도 대상뿐) — 명부는 「다른 보유 주택」이다", () => {
    expect(deriveJudgmentHouseCount(baseForm())).toBe(1);
  });

  it("[HC-2] 명부 1행이면 2채 — 양도 대상 1채를 더한다", () => {
    expect(deriveJudgmentHouseCount(baseForm({ houses: [house("h1")] }))).toBe(2);
    expect(deriveJudgmentHouseCount(baseForm({ houses: [house("h1"), house("h2")] }))).toBe(3);
  });

  it("[HC-3] 분양권·입주권은 더하지 않는다 — §89①3호의 주택 수가 아니다", () => {
    const f = baseForm();
    f.presaleRights = [{ id: "p1", acquisitionDate: "2022-01-01" }] as typeof f.presaleRights;
    expect(deriveJudgmentHouseCount(f)).toBe(1);
  });

  /**
   * 🔴 **이것이 P4-2a와 맞물리는 지점이다.** route는 본문의 스칼라를 믿지 않고
   *    엔진 명부 길이로 **독립 도출**한다. 두 계산이 어긋나면 화면이 말하는 주택 수와
   *    판정에 쓰인 주택 수가 갈린다.
   */
  it("[HC-4] 폼 파생값 == route가 독립 도출한 값 (0·1·2행 전건)", async () => {
    for (const houses of [[], [house("h1")], [house("h1"), house("h2")]]) {
      const form = baseForm({ houses });
      const { json } = await postForm(form);
      expect(json.data.houseCount.total).toBe(deriveJudgmentHouseCount(form));
    }
  });

  it("[HC-5] `withDerivedHouseCount`는 원본을 바꾸지 않는다 — 읽기 전용 파생 뷰", () => {
    const form = baseForm({ houses: [house("h1")] });
    const view = withDerivedHouseCount(form);
    expect(view.householdHousingCount).toBe("2");
    expect(form.householdHousingCount).not.toBe("2");
  });
});

// ── 2. 🔴 provisoGate 함정 — §154① 단서가 조용히 사라지는 자리 ────────
describe("P4-2b-1 — §154① 단서는 파생 주택 수로 게이트된다", () => {
  /**
   * `provisoGate`는 `householdHousingCount` **스칼라**를 인자로 받아 `parseInt`한다.
   * 판정 메뉴는 그 값을 store에 두지 않으므로(Q-8), 어댑터가 파생값을 넣지 않으면
   * `parseInt("") = NaN` → `visible:false` → 사유가 **미전송**된다.
   * 그러면 해외이주로 거주요건이 면제되는 사람이 「거주요건 미충족」 과세 판정을 받는다.
   */
  const OVERSEAS = {
    provisoReason: "overseas_migration" as const,
    provisoDepartureDate: "2023-06-01",
    provisoDepartureOnlyHouse: "yes" as const,
    // 거주요건이 **실제로 걸리는** 시료 — 아니면 단서가 사라져도 결과가 같다(구별력 0).
    wasRegulatedAtAcquisition: true,
    residencePeriodMonths: "0",
  };

  it("[PV-1] 본문에 `oneHouseExemptionProviso`가 실린다", () => {
    const body = buildOneHouseExemptionApiBody(baseForm(OVERSEAS));
    expect(body.oneHouseExemptionProviso).toEqual({
      reason: "overseas_migration",
      departureDate: "2023-06-01",
      departureOnlyHouse: true,
    });
  });

  it("[PV-2] 그 사유가 엔진에 닿아 **비과세**가 된다", async () => {
    const { json } = await postForm(baseForm(OVERSEAS));
    expect(json.data.judgment.isExempt).toBe(true);
  });

  it("[PV-3] 음성 짝 — 사유가 없으면 같은 시료가 **과세**다", async () => {
    const { json } = await postForm(
      baseForm({ wasRegulatedAtAcquisition: true, residencePeriodMonths: "0" }),
    );
    expect(json.data.judgment.isExempt).toBe(false);
  });

  it("[PV-4] 주택 3채면 단서 카드 자체가 닫히므로 사유를 보내지 않는다 (게이트가 산다)", () => {
    const body = buildOneHouseExemptionApiBody(
      baseForm({ ...OVERSEAS, houses: [house("h1"), house("h2")] }),
    );
    expect(body.oneHouseExemptionProviso).toBeUndefined();
  });
});

// ── 3. 재사용 leaf가 실제로 조립된다 ────────────────────────────────
describe("P4-2b-1 — 계산기 leaf 재사용", () => {
  it("[LF-1] §155① 일시적 2주택 FLAT → nested (`buildHouseholdSpecialPayload`)", async () => {
    const form = baseForm({
      houses: [house("h1")],
      temporaryTwoHouseSpecial: true,
      newHouseAcquisitionDate: "2020-07-01",
    });
    const body = buildOneHouseExemptionApiBody(form);
    expect(body.temporaryTwoHouse).toEqual({
      previousAcquisitionDate: "2019-06-01",
      newAcquisitionDate: "2020-07-01",
      // 결정 #43 — 명부 행 없이 신규 주택 취득일만 받는 흐름은 취득 경위를 묻지 못했다고 싣는다.
      newHouseOrigin: { kind: "not_collected" },
    });
    // 기한 도과 → 조건부·기한이 판정에 실린다(P4-1 축이 배관을 탄다).
    //   기한 2023-07-03이 아직 오지 않은 「오늘」에서 판정한다 — 지났으면 이룰 수 없어 빠진다.
    const { json } = await atToday("2023-06-01", () => postForm(form));
    expect(json.data.judgment.pending.map((p: { id: string }) => p.id)).toEqual([
      "155-1-disposal-deadline",
    ]);
  });

  /**
   * 결정 #43-3 — 직접 선언 경로(명부 행 없음)가 신규 주택 취득 경위를 받는다. 판정 메뉴 route(⑫⑭)까지 닿아 결론이 방향을 바꾼다:
   * 양도 주택 2019-06-01 · 신규 주택 완공 2022-09-01(직접 선언) · 양도 2024-06-01 — 승계 입주권을 종전주택보다 **앞선** 2018-09-01에
   * 취득했으면 순차 사례라 일시적 2주택이 아니다. 미답은 종전과 같다(not_collected).
   */
  it("[LF-1b] 직접 선언 경로의 신규 주택 경위 — 순차 사례는 비과세 → 과세, 미답은 종전과 같다", async () => {
    const declared = (over: Partial<OneHouseJudgmentFormData> = {}) =>
      baseForm({ houses: [house("h1")], temporaryTwoHouseSpecial: true, newHouseAcquisitionDate: "2022-09-01", ...over });
    const unanswered = declared();
    expect(buildOneHouseExemptionApiBody(unanswered).temporaryTwoHouse).toMatchObject({ newHouseOrigin: { kind: "not_collected" } });
    const seq = declared({ newHouseOriginKind: "successor_right", newHouseRightAcquisitionDate: "2018-09-01" });
    expect(buildOneHouseExemptionApiBody(seq).temporaryTwoHouse).toMatchObject({
      newHouseOrigin: { kind: "successor_right", rightAcquisitionDate: "2018-09-01" },
    });
    const a = await postForm(unanswered);
    const b = await postForm(seq);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.json.data.judgment.isExempt).toBe(true);
    expect(b.json.data.judgment.isExempt).toBe(false);
    // ⑤ 판정 카드·⑧이 읽는 도출(`judgmentDerivedNewHouse`)도 같은 답을 읽는다 — 카드는 요건 D 미충족, 미답은 확인 필요
    expect(judgmentDerivedNewHouse(seq)?.newHouseOrigin).toEqual({ kind: "successor_right", rightAcquisitionDate: "2018-09-01" });
    expect((judgmentTempTwoHouseVerdict(seq) as { origin?: object }).origin).toMatchObject({ blocked: true });
    expect((judgmentTempTwoHouseVerdict(unanswered) as { origin?: object }).origin).toMatchObject({ blocked: false });
    // ⑧ — 앞뒤가 안 맞는 답(권리 취득일 누락)은 막고, 미답은 막지 않는다
    expect(validateStep2(unanswered).some((e) => e.field === "newHouseOriginKind")).toBe(false);
    expect(validateStep2(declared({ newHouseOriginKind: "presale" })).some((e) => e.field === "newHouseOriginKind")).toBe(true);
  });

  it("[LF-2] 명부는 `id:\"selling\"` 행이 앞에 붙어 전송된다", () => {
    const body = buildOneHouseExemptionApiBody(baseForm({ houses: [house("h1")] }));
    const houses = body.houses as Array<{ id: string }>;
    expect(houses[0].id).toBe("selling");
    expect(houses).toHaveLength(2);
    expect(body.sellingHouseId).toBe("selling");
  });

  it("[LF-3] §155② 상속주택이 주택 수에서 빠져 비과세가 된다 (명부 → 제외 → 판정)", async () => {
    const { json } = await postForm(
      // 상속개시일은 필수(⑧·⑫) — 양도 주택(2019-06-01 취득)을 이미 보유한 뒤 상속받아야 §155②다.
      baseForm({ houses: [house("h1", { isInherited: true, inheritedDate: "2020-01-01" })] }),
    );
    expect(json.data.houseCount.total).toBe(2);
    expect(json.data.houseCount.countedForExemption).toBe(1);
    expect(json.data.judgment.isExempt).toBe(true);
  });

  it("[LF-4] 중과 전용 `sellingHouseExclusion`은 보내지 않는다 (§3.2-C)", () => {
    const body = buildOneHouseExemptionApiBody(baseForm({ houses: [house("h1")] }));
    const houses = body.houses as Array<Record<string, unknown>>;
    expect(houses[0].isEmployeeHousing).toBeUndefined();
    expect(houses[0].isDayCareCenter).toBeUndefined();
  });
});

// ── 4. §155의2 · §155의3 — 판정 메뉴가 유일한 입력 경로다 ────────────
describe("P4-2b-1 — §155의2·§155의3 FLAT → nested", () => {
  const RESIDENCE_BINDS = { wasRegulatedAtAcquisition: true, residencePeriodMonths: "0" };

  const MORTGAGE_ON = {
    longTermMortgageSpecial: true,
    longTermMortgageContractDate: "2016-01-01",
    longTermMortgageBorrowerAge: "60",
    longTermMortgageContractYears: "10",
    longTermMortgageMaturityLumpSum: true,
  };

  const WIN_WIN_ON = {
    winWinRentalSpecial: true,
    winWinRentalContractDate: "2022-03-01",
    winWinRentalIncreaseRatePct: "5",
    winWinRentalPriorLeaseMonths: "18",
    winWinRentalLeaseMonths: "24",
  };

  it("[MW-1] §155의2 — 문자열 폼값이 number·boolean으로 변환돼 실린다", () => {
    const body = buildOneHouseExemptionApiBody(baseForm(MORTGAGE_ON));
    expect(body.longTermMortgageHouse).toEqual({
      contractDate: "2016-01-01",
      borrowerAgeAtContract: 60,
      contractYears: 10,
      maturityLumpSumRepayment: true,
      transferredBeforeMaturity: false,
      isTransferredHouseMortgaged: true,
    });
  });

  it("[MW-2] §155의2가 엔진에 닿아 거주요건이 면제된다", async () => {
    const { json } = await postForm(baseForm({ ...RESIDENCE_BINDS, ...MORTGAGE_ON }));
    expect(json.data.judgment.isExempt).toBe(true);
  });

  it("[MW-3] 토글 OFF면 값이 남아 있어도 보내지 않는다", () => {
    const body = buildOneHouseExemptionApiBody(
      buildFormWith({ ...MORTGAGE_ON, longTermMortgageSpecial: false }),
    );
    expect(body.longTermMortgageHouse).toBeUndefined();
  });

  it("[MW-4] §155의3 — 증가율은 **인하(음수)도 통과**한다 (5% 이하 요건)", async () => {
    const body = buildOneHouseExemptionApiBody(
      baseForm({ ...WIN_WIN_ON, winWinRentalIncreaseRatePct: "-3" }),
    );
    expect((body.winWinRentalHouse as { increaseRatePct: number }).increaseRatePct).toBe(-3);
    const { json } = await postForm(baseForm({ ...RESIDENCE_BINDS, ...WIN_WIN_ON }));
    expect(json.data.judgment.isExempt).toBe(true);
  });

  it("[MW-5] 음성 짝 — 두 특례 없이는 같은 시료가 과세다", async () => {
    const { json } = await postForm(baseForm(RESIDENCE_BINDS));
    expect(json.data.judgment.isExempt).toBe(false);
  });

  function buildFormWith(over: Partial<OneHouseJudgmentFormData>) {
    return baseForm(over);
  }
});

// ── 5. ⑧ validate ↔ ④ 어댑터 fallback 일치 (3중 패턴) ───────────────
describe("P4-2b-1 — validate는 어댑터와 같은 자리에서 막는다", () => {
  it("[VD-1] 예상 양도가액 0은 차단 — Zod `positive()`가 400을 내기 전에 잡는다", async () => {
    const form = baseForm({ contractTotalPrice: "" });
    expect(validateStep3(form).some((e) => e.field === "contractTotalPrice")).toBe(true);
    // 막지 않았다면 route가 400을 냈을 것이라는 증거
    const { status } = await postForm(form);
    expect(status).toBe(400);
  });

  it("[VD-2] 긍정 짝 — 양도가액이 있으면 통과하고 route도 200이다", async () => {
    expect(validateStep3(baseForm()).filter((e) => e.severity === "error")).toEqual([]);
    expect((await postForm(baseForm())).status).toBe(200);
  });

  /**
   * 🔄 2026-09-23 재배치 — §155의2 입력이 ② 양도 대상 화면으로 옮겨가며 ⑧도 `validateStep3`로
   *    따라갔다. **⑤와 ⑧이 같은 화면에 있어야 한다**는 3중 패턴 규약이라, 여기서 부르는 함수가
   *    바뀐 것 자체가 그 규약이 지켜졌다는 증거다.
   */
  it("[VD-3] §155의2 토글 ON + 계약일 미입력 = 어댑터가 포기하는 조건 ↔ validate가 막는 조건", () => {
    const form = baseForm({ longTermMortgageSpecial: true });
    expect(buildOneHouseExemptionApiBody(form).longTermMortgageHouse).toBeUndefined();
    expect(validateStep3(form).some((e) => e.field === "longTermMortgageContractDate")).toBe(true);
    // 입력이 없는 화면의 ⑧은 막지 않는다 — 「화면엔 칸이 없는데 ⑧이 요구」를 만들지 않는다.
    expect(validateStep2(form).some((e) => e.field === "longTermMortgageContractDate")).toBe(false);
  });

  it("[VD-4] 1세대 비해당은 **warning**이다 — 사실대로 적을 수 있어야 한다", async () => {
    const form = baseForm({ isOneHousehold: false });
    const { status, json } = await postForm(form);
    expect(status).toBe(200);
    expect(json.data.judgment.isExempt).toBe(false);
  });

  it("[VD-5] 명부 행 취득일 누락은 차단", () => {
    const form = baseForm({ houses: [house("h1", { acquisitionDate: "" })] });
    expect(validateStep2(form).some((e) => e.field === "houses.0.acquisitionDate")).toBe(true);
  });
});

// ── 5b. 🔴 거주기간은 **자산-수준**에서 온다 ─────────────────────────
/**
 * ③에서 재사용하는 `ResidencePeriodSection`은 **자산-수준** `residencePeriods[]`(구간) 또는
 * `residencePeriodMonthsAsset`(직접)에 쓴다. 폼-전역 `residencePeriodMonths`는 그 위젯이
 * **건드리지 않는 옛 필드**다.
 *
 * 🔴 어댑터가 폼-전역만 읽으면 사용자가 「5년 거주」를 입력해도 판정에는 **0개월**이 들어가
 *    비과세가 탈락한다. 아래 anchor는 **거주요건이 실제로 걸리는 시료**
 *    (취득 당시 조정지역)에서만 갈린다 — 비조정이면 거주요건 자체가 없어 구별력이 0이다.
 *
 * ⚠️ 이 결함은 다른 anchor들이 **픽스처로 가리고 있었다** — `baseForm`이 폼-전역 값을
 *    직접 채워 두기 때문이다(`feedback_fixture_default_masks_gate_defect`).
 */
describe("P4-2b-1 — 거주기간은 위젯이 쓰는 자산-수준 필드에서 온다", () => {
  const BINDS = { wasRegulatedAtAcquisition: true };
  /** 폼-전역 거주기간을 **비운** 폼 — 위젯만 쓴 실제 상태를 재현한다. */
  const noFormGlobal = (assetOver: Record<string, unknown>) => {
    const f = baseForm({ ...BINDS, residencePeriodMonths: "" });
    return { ...f, assets: [{ ...f.assets[0], ...assetOver }] } as OneHouseJudgmentFormData;
  };

  it("[RS-1] 음성 짝 — 어디에도 거주기간이 없으면 과세다", async () => {
    const { json } = await postForm(noFormGlobal({}));
    expect(json.data.judgment.isExempt).toBe(false);
  });

  it("[RS-2] 직접 입력(`residencePeriodMonthsAsset`)이 판정에 도달한다", async () => {
    const form = noFormGlobal({ residenceInputMode: "direct", residencePeriodMonthsAsset: "30" });
    expect(buildOneHouseExemptionApiBody(form).residencePeriodMonths).toBe(30);
    expect((await postForm(form)).json.data.judgment.isExempt).toBe(true);
  });

  it("[RS-3] 구간 입력(`residencePeriods[]`)이 합산돼 판정에 도달한다", async () => {
    const form = noFormGlobal({
      residenceInputMode: "interval",
      residencePeriods: [{ moveInDate: "2019-06-01", moveOutDate: "2022-06-01" }],
    });
    expect(buildOneHouseExemptionApiBody(form).residencePeriodMonths).toBe(36);
    expect((await postForm(form)).json.data.judgment.isExempt).toBe(true);
  });

  it("[RS-4] 2년 경계 — 23개월 과세 / 24개월 비과세", async () => {
    const at = async (m: string) =>
      (await postForm(noFormGlobal({ residenceInputMode: "direct", residencePeriodMonthsAsset: m })))
        .json.data.judgment.isExempt;
    expect(await at("23")).toBe(false);
    expect(await at("24")).toBe(true);
  });
});

// ── 6. ⑥ 사이드바 요약 ──────────────────────────────────────────────
describe("P4-2b-1 — 사이드바 요약", () => {
  it("[SB-1] 주택 수는 명부 파생 단일 소스를 쓴다", () => {
    const items = computeOneHouseJudgmentSummary(baseForm({ houses: [house("h1")] }));
    expect(items.find((i) => i.label === "세대 보유 주택 수")?.value).toBe("2채");
  });

  it("[SB-2] 선언한 특례만 나열한다 — 성립 여부는 말하지 않는다(엔진 몫)", () => {
    const items = computeOneHouseJudgmentSummary(baseForm({ winWinRentalSpecial: true }));
    expect(items.find((i) => i.label === "선언한 특례")?.value).toBe("상생임대주택");
  });

  /**
   * D-2 — `temporaryTwoHouseSpecial`은 §155①이 명부 도출로 바뀐 뒤 true로 쓰는 화면이
   * 없다(죽은 필드). 남은 이력 JSON에 옛 값이 있어도 「선언한 특례」에 적지 않는다.
   */
  it("[SB-2 D-2] temporaryTwoHouseSpecial=true(옛 이력 잔존)는 「일시적 2주택」을 적지 않는다", () => {
    const items = computeOneHouseJudgmentSummary(
      baseForm({ temporaryTwoHouseSpecial: true, winWinRentalSpecial: true }),
    );
    expect(items.find((i) => i.label === "선언한 특례")?.value).toBe("상생임대주택");
  });

  it("[SB-3] 미입력 금액은 항목 자체를 만들지 않는다 (0원 행 금지)", () => {
    const items = computeOneHouseJudgmentSummary(baseForm({ contractTotalPrice: "" }));
    expect(items.find((i) => i.label === "예상 양도가액")).toBeUndefined();
  });
});

// ── 7. 🔴 응답 envelope — 다른 계산 route와 다르다 (§20.2) ───────────
describe("P4-2b-1 — fetch 래퍼는 판정 route의 envelope를 푼다", () => {
  const origFetch = globalThis.fetch;

  it("[EV-1] 성공은 `data`를 벗겨 낸다 (`result`가 아니다)", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: { judgment: { isExempt: true }, houseCount: {} } }), {
        status: 200,
      })) as typeof fetch;
    try {
      const r = await callOneHouseExemptionAPI(baseForm());
      expect(r.judgment.isExempt).toBe(true);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("[EV-2] 실패는 `error.message`를 꺼낸다 — 객체를 그대로 쓰면 `[object Object]`가 된다", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: { code: "INVALID_INPUT", message: "입력값이 올바르지 않습니다" } }),
        { status: 400 },
      )) as typeof fetch;
    try {
      await expect(callOneHouseExemptionAPI(baseForm())).rejects.toThrow(
        "입력값이 올바르지 않습니다",
      );
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

/**
 * P4-3a — §155⑳ 장기임대주택 특례가 ⑬ body를 타고 route까지 간다.
 *
 * 🔴 **leaf 단언만으로는 부족하다.** `toRentalHousingExceptionApi`가 무엇을 만드는지는
 *    계산기 테스트가 이미 보지만, 판정 메뉴의 폼이 그 leaf에 **닿는지**는 별개다.
 *    닿지 않으면 화면에서 특례를 켜도 판정이 그대로 비과세로 나온다(침묵 누락).
 */
describe("P4-3a — §155⑳ 판정 배선", () => {
  /** UI 팩토리(`makeDefaultRentalUnit`)가 만드는 모양 위에 요건 충족값만 얹는다. */
  function passingRentalForm(over: Record<string, unknown> = {}): OneHouseJudgmentFormData {
    const f = baseForm();
    const unit = {
      ...makeDefaultRentalUnit(),
      businessRegistrationDate: "2015-01-01",
      rentalRegistrationDate: "2015-01-01",
      standardPriceAtRentalStart: "500000000",
      acquisitionOfficialPrice: "500000000",
      isNationalSizeHousing: true,
      hasContractDepositProof: true,
      hasMinimum2Units: true,
      hasMinimum5UnitsInCity: true,
      rentalMonths: "120",
      requirementsConfirmed: true,
      ...over,
    };
    /**
     * 🔴 거주기간은 **자산-수준**에 둔다. 폼-전역 `residencePeriodMonths`는 이 화면에서
     *    **무효**다 — `residencePeriodMonthsAsset`의 기본값이 `""`가 아니라 `"0"`이라
     *    `deriveResidencePeriodMonths`의 `||` 폴백이 절대 폼-전역에 닿지 않는다
     *    (실측: 폼-전역 60을 넣어도 body는 0). RS-1~4가 쓰는 규약과 같다.
     */
    return {
      ...f,
      residencePeriodMonths: "",
      assets: [
        {
          ...f.assets[0],
          residenceInputMode: "direct" as const,
          residencePeriodMonthsAsset: "60",
          // 🔴 PR6a(S06-9) — 양도 2024-06-01 · 취득 2019-06-01은 「생애 한 차례」 구간이다. 이력 미입력은 「모름 = 혜택 불성립」이라
          //    통과 시료에는 「없음」을 입력한다(⑧ facts도 이 구간에서는 이력을 필수로 막는다 — 화면에서 통과하는 시료여야 한다).
          rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit], priorRentalExemptionHistory: "none" },
        },
      ],
    };
  }

  it("[RA-1] 토글 OFF면 body에 싣지 않는다", () => {
    const body = buildOneHouseExemptionApiBody(baseForm()) as Record<string, unknown>;
    expect(body.rentalHousingException).toBeUndefined();
  });

  it("[RA-2] 토글 ON이면 ⑬ body에 실린다", () => {
    const body = buildOneHouseExemptionApiBody(passingRentalForm()) as Record<string, unknown>;
    const rhe = body.rentalHousingException as Record<string, unknown> | undefined;
    expect(rhe).toBeDefined();
    expect(rhe?.applyException).toBe(true);
    expect((rhe?.rentalUnits as unknown[]).length).toBe(1);
  });

  it("[RA-3] route까지 관통해 §155⑳ 결론이 돌아온다", async () => {
    const { status, json } = await postForm(passingRentalForm());
    expect(status).toBe(200);
    expect(json.data.rentalHousingException?.passed).toBe(true);
  });

  /** 🔴 요건 미충족이면 비과세가 꺼져야 한다 — 화면 입력에서 route까지의 end-to-end. */
  it("[RA-4] 거주 2년 미달이면 화면 입력 그대로 **과세**로 돌아온다", async () => {
    const f = passingRentalForm();
    const form = {
      ...f,
      assets: [{ ...f.assets[0], residencePeriodMonthsAsset: "12" }],
    };
    const { status, json } = await postForm(form);
    expect(status).toBe(200);
    expect(json.data.rentalHousingException?.passed).toBe(false);
    expect(json.data.judgment.isExempt).toBe(false);
  });

  /** ⑧ — §161 안분 입력은 판정 메뉴에서 **묻지 않는다**(⑤가 감추므로). */
  it("[RA-5] 시나리오 B를 안분 입력 없이 둬도 ⑧이 차단하지 않는다", () => {
    const f = passingRentalForm();
    const form = {
      ...f,
      assets: [
        {
          ...f.assets[0],
          rentalHousingException: { ...f.assets[0].rentalHousingException, scenario: "B" as const },
        },
      ],
    };
    const blocking = validateStep2(form).filter((e) => e.severity === "error");
    expect(blocking).toEqual([]);
  });

  /**
   * 🔴 **뮤테이션이 찾아낸 앵커 구멍이다.** RA-5·RA-6은 「막지 않는다」만 보므로 ⑧ 배선을
   *    통째로 지워도 전부 초록이었다. **판정이 불가능한 입력은 막는다**는 긍정 짝이 필요하다
   *    (`feedback_negative_anchor_needs_positive_twin`).
   *
   * 🔑 여기서 막는 것은 「요건 미달」이 아니라 **판정 자체가 불가능한 입력**이다 —
   *    등록일이 없으면 어느 목(가·나·다)인지조차 도출되지 않는다.
   */
  /**
   * 🔄 2026-09-23 재배치 — §155⑳ 입력이 ② 양도 대상 화면으로 옮겨가며 **차단(error)** 은
   *    `validateStep3`로 따라갔다. **경고(warning)만 `validateStep2`에 남았다**(RA-6) —
   *    그 조건이 `form.houses.length > 0`이라 명부가 있는 화면에서만 의미가 있기 때문이다.
   */
  it("[RA-7] 등록일 미입력은 ⑧이 막는다 (요건 미달과 다르다)", () => {
    const f = passingRentalForm({ businessRegistrationDate: "" });
    const blocking = validateStep3(f).filter((e) => e.severity === "error");
    expect(blocking.length).toBeGreaterThan(0);
    expect(blocking[0].field).toBe("rentalHousingException");
  });

  /** 임대주택을 명부에도 넣으면 주택 수가 이중 계상된다 — 경고하되 막지는 않는다. */
  it("[RA-6] 명부 이중 입력은 warning이지 error가 아니다", () => {
    const form = { ...passingRentalForm(), houses: [house("h1")] };
    const errors = validateStep2(form);
    expect(errors.some((e) => e.severity === "warning" && e.field === "houses")).toBe(true);
    expect(errors.filter((e) => e.severity === "error")).toEqual([]);
  });
});

/**
 * P4-3b — §89①4호 1세대1입주권이 화면 입력에서 route까지 관통한다.
 *
 * 🔴 계산기의 `buildRedevelopmentPayload`를 쓰지 않는 것이 이 축의 핵심이다 — 그 payload는
 *    §166 3분할 **산식 입력**을 Zod 필수로 끌고 오고, 판정 하나를 받으려고 그것을 0으로
 *    지어내면 거짓 데이터를 보내는 일이 된다(Q-7 분할선).
 */
describe("P4-3b — §89①4호 판정 배선", () => {
  function rightForm(assetOver: Record<string, unknown> = {}, over: Partial<OneHouseJudgmentFormData> = {}) {
    const f = baseForm();
    return {
      ...f,
      assets: [
        {
          ...f.assets[0],
          assetKind: "right_to_move_in" as const,
          redevSubject: "right" as const,
          redevExemptionEligibleAtApproval: "yes" as const,
          ...assetOver,
        },
      ],
      ...over,
    } as OneHouseJudgmentFormData;
  }

  it("[RG-1] 주택 양도면 판정 사실 블록을 싣지 않는다", () => {
    const body = buildOneHouseExemptionApiBody(baseForm()) as Record<string, unknown>;
    expect(body.oneRightExemptionFacts).toBeUndefined();
    expect(body.propertyType).toBe("housing");
  });

  it("[RG-2] 입주권 양도면 **판정 사실만** 싣는다 (§166 산식 입력 없음)", () => {
    const body = buildOneHouseExemptionApiBody(rightForm()) as Record<string, unknown>;
    expect(body.propertyType).toBe("right_to_move_in");
    expect(body.oneRightExemptionFacts).toEqual({
      eligibleAtApproval: true,
      otherHouseAcquisitionDate: undefined,
      // #13 후속 — 출자 자산(기본 주택)도 판정 사실이다. 세대원 건물 선언은 토지일 때만 싣는다.
      originalAssetType: "housing",
    });
    // 🔴 §166 3분할 산식 블록을 지어내지 않는다 — 이것이 Q-7 분할선이다.
    expect(body.redevelopment).toBeUndefined();
  });

  it("[RG-3] 화면 입력 그대로 route까지 가 가목이 성립한다", async () => {
    const { status, json } = await postForm(rightForm());
    expect(status).toBe(200);
    expect(json.data.oneRightExemption.clause).toBe("ga");
    expect(json.data.judgment.isExempt).toBe(true);
    // 🔴 명부가 비었어도 **0채**여야 가목이 선다.
    expect(json.data.houseCount.total).toBe(0);
  });

  it("[RG-4] 토글 OFF(빈 문자열)는 미선언으로 간다 — 「아니오」 선언이 아니다", () => {
    const body = buildOneHouseExemptionApiBody(
      rightForm({ redevExemptionEligibleAtApproval: "" }),
    ) as Record<string, unknown>;
    expect((body.oneRightExemptionFacts as Record<string, unknown>).eligibleAtApproval).toBe(false);
  });

  it("[RG-5] 나목 취득일이 body를 타고 3년 판정에 도달한다", async () => {
    const form = rightForm(
      { redevOtherHouseAcquisitionDate: "2023-01-01" },
      { houses: [house("h1", { acquisitionDate: "2023-01-01" })] },
    );
    const body = buildOneHouseExemptionApiBody(form) as Record<string, unknown>;
    expect((body.oneRightExemptionFacts as Record<string, unknown>).otherHouseAcquisitionDate).toBe(
      "2023-01-01",
    );
    const { json } = await postForm(form);
    expect(json.data.oneRightExemption.clause).toBe("na");
  });

  it("[RG-5b] 입주권 인가일(E-3 후속)이 body를 타고 분양권 요건 연혁에 도달한다", async () => {
    const form = rightForm({ redevApprovalDate: "2020-01-01" }, {
      presaleRights: [
        { id: "p1", type: "presale_right", acquisitionDate: "2023-01-01", region: "capital" },
      ] as OneHouseJudgmentFormData["presaleRights"],
    });
    const body = buildOneHouseExemptionApiBody(form) as Record<string, unknown>;
    expect((body.oneRightExemptionFacts as Record<string, unknown>).approvalDate).toBe("2020-01-01"); // 취득일(2019-06-01) 뒤 — 앞이면 승계 입주권이라 불성립이다
    const { json } = await postForm(form);
    expect(json.data.oneRightExemption.clause).toBe("ga");
    // 대조 — 인가일을 비우면 같은 분양권으로 판정 불가(미성립)
    const { json: noDate } = await postForm(rightForm({}, { presaleRights: form.presaleRights }));
    expect(noDate.data.oneRightExemption.clause).toBeNull();
  });

  /** 파생 2축이 클라이언트에서도 갈린다 — 사이드바·섹션 게이트가 이 값을 읽는다. */
  it("[RG-6] 클라이언트 파생도 같은 갈래를 쓴다", () => {
    expect(deriveJudgmentHouseCount(baseForm())).toBe(1);
    expect(deriveJudgmentHouseCount(rightForm())).toBe(0);
    expect(deriveJudgmentRightCount(rightForm())).toBe(1);
    expect(deriveJudgmentRightCount(baseForm())).toBe(0);
  });
});
