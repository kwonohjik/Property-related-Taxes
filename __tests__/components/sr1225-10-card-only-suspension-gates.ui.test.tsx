/**
 * anchor — SR1225-10 (검증 후속): 한시배제 창 게이트가 장기임대주택(「소득세법 시행령」 §155⑳) **카드의 임대 호**도 센다.
 *
 * 원조합원(완공 2025-03-01 · 기존주택 2005-01-01) 주택이라 기존주택 취득일을 읽어야만 보유 2년 이상이다. 그 날짜는 「다른 주택」이 있을 때만 읽으므로,
 * 임대주택을 카드에만 적은 세대에서 게이트가 명부 행만 세면 결론이 뒤집힌다. 기대값은 같은 임대주택을 명부 행으로 적은 세대의 값이다.
 *
 * | ID | 게이트 |
 * |---|---|
 * | W-1 | 혼인 창 질문(`marriageWindowQuestionApplies`) |
 * | W-2 | Step4 「④ 주택수 판정 (비과세)」 전환 |
 * | W-3 | 한시 유예 경과조치 미리보기(`GracePeriodSection`)의 보유 2년 |
 * | W-4 | 다주택 중과 판정 메뉴 ③ 한시 배제기간 안내 |
 * | V-1 | 첫 자산이 토지이고 함께 양도하는 주택에 옛 카드가 남은 폼 — ④가 그 카드를 싣지 않으므로 화면도 세지 않는다 |
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { GracePeriodSection } from "@/app/calc/transfer-tax/steps/step4-sections/GracePeriodSection";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { marriageWindowQuestionApplies } from "@/lib/calc/spouse-holding-scope";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { card, row, mkForm, blockedFields, run, PATHS } from "../api/_helpers/sr1225-card-only-forms";
import type { FormArgs, Obj } from "../api/_helpers/sr1225-card-only-forms";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const GENERAL: Obj = { acquisitionDate: "2025-03-01" };
const MEMBER: Obj = { ...GENERAL, sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2005-01-01" };
const byCard = (asset: Obj, n: number, o: FormArgs) => mkForm({ ...o, asset: { ...asset, ...card(n) } });
const byRow = (asset: Obj, n: number, o: FormArgs) => mkForm({ ...o, asset, houses: Array.from({ length: n }, (_, i) => row(`h${i}`)) });

describe("SR1225-10 한시배제 창 게이트 — 카드만 적은 세대 = 명부로 적은 세대", () => {
  it("W-1 혼인 창 질문 — 임대 2호 · 혼인 2025-06-01 · 2026-03-10 양도는 창 안이라 열리지 않는다", () => {
    const o = { transferDate: "2026-03-10", form: { marriageDate: "2025-06-01" } };
    expect([byCard(MEMBER, 2, o), byRow(MEMBER, 2, o)].map(marriageWindowQuestionApplies)).toEqual([false, false]);
    // 대조 — 일반 취득은 보유 2년 미만이라 창 밖이고 질문이 열린다
    expect([byCard(GENERAL, 2, o), byRow(GENERAL, 2, o)].map(marriageWindowQuestionApplies)).toEqual([true, true]);
  });

  it("W-2 Step4 — 2026-04-01 양도는 한시배제 분기로 그린다", () => {
    const titles = (f: ReturnType<typeof mkForm>) => {
      render(<Step4 form={f} onChange={() => {}} />);
      const got = [screen.queryAllByText("④ 주택수 판정 (비과세)").length, screen.queryAllByText("④ 주택수·중과 판정").length];
      cleanup();
      return got;
    };
    const o = { transferDate: "2026-04-01" };
    expect([titles(byCard(MEMBER, 1, o)), titles(byRow(MEMBER, 1, o))]).toEqual([[1, 0], [1, 0]]);
    expect(titles(byCard(GENERAL, 1, o))).toEqual([0, 1]);
  });

  it("W-3 경과조치 미리보기 — 2026-04-01 계약 · 2026-07-01 양도는 보유 2년을 채워 충족이다", () => {
    const met = (f: ReturnType<typeof mkForm>) => {
      render(<GracePeriodSection form={f} onChange={() => {}} />);
      const got = [screen.queryAllByText("충족 — 중과 경과조치 배제 대상").length, screen.queryAllByText(/보유기간이 2년 미만입니다/).length];
      cleanup();
      return got;
    };
    const o = { form: { gracePeriod: { contractDate: "2026-04-01", isLandPermitTarget: false, permitGranted: false, depositReceiptConfirmed: true } } };
    expect([met(byCard(MEMBER, 1, o)), met(byRow(MEMBER, 1, o))]).toEqual([[1, 0], [1, 0]]);
    expect(met(byCard(GENERAL, 1, o))).toEqual([0, 1]);
  });

  it("W-4 다주택 중과 판정 메뉴 — 2026-04-01 양도는 한시 배제기간 안내가 뜬다", () => {
    const notice = (f: ReturnType<typeof mkForm>) => {
      const form = { ...createInitialOneHouseJudgmentForm(), isOneHousehold: true, transferDate: f.transferDate, assets: f.assets, houses: f.houses } as OneHouseJudgmentFormData;
      render(<Step2 form={form} onChange={() => {}} menu="surcharge" />);
      const got = screen.queryAllByTestId("surcharge-judgment-suspended-notice").length;
      cleanup();
      return got;
    };
    const o = { transferDate: "2026-04-01" };
    expect([notice(byCard(MEMBER, 1, o)), notice(byRow(MEMBER, 1, o)), notice(byCard(GENERAL, 1, o))]).toEqual([1, 1, 0]);
  });
});

describe("SR1225-10 함께 양도하는 주택에 남은 카드 — 화면 · 본문 · 검증이 같은 수를 센다", () => {
  const TITLES = [
    "양도하는 주택은 어떻게 취득했습니까", // 명부 주택 행이 없으면(카드 임대 호만) 뒤의 「(일시적 2주택)」을 붙이지 않는다
    "양도 주택 중과배제 특례 (주택·입주권·분양권 합 2 이상 시)",
    "양도 주택 중과배제 특례 (2주택 시)",
    "양도 주택이 장기임대주택인 경우",
    "양도 주택이 조특법 감면 임대주택인 경우",
    "양도 주택이 정비구역·사업시행구역에 있나요 (1억원 이하 중과배제 단서)",
    "조정대상지역 공고 전 매매계약",
    "중과 경과조치 조건 입력 (한시 유예 나·다목)",
  ];
  /** 기존주택 취득일이 빈 원조합원 주택(기준시가 9천만원 · 임대 1호 카드) + 토지 */
  const bundle = (first: "land" | "house", houses: Obj[] = []) => {
    const [house, land] = PATHS.houseLand({ ...MEMBER, sellingHouseExistingAcquisitionDate: "", standardPriceAtTransfer: "90000000", ...card() });
    const h = { ...house, assetId: "h1" };
    const l = { ...land, assetId: "l1" };
    return mkForm({ assets: first === "land" ? [l, h] : [h, l], price: "2100000000", houses, form: { assetSplitMode: "companion" } });
  };
  const opened = (f: ReturnType<typeof mkForm>) => {
    const { container } = render(<Step4 form={f} onChange={() => {}} />);
    const got = TITLES.filter((t) => container.textContent?.includes(t));
    cleanup();
    return got;
  };

  it("V-1 토지가 첫 자산 — ④가 양도 주택 행을 싣지 않으므로 중과 질문은 열리지 않고, 켜 둔 원조합원 토글의 취득일만 묻는다", async () => {
    const f = bundle("land");
    expect((await run(f)).body.houses).toBeUndefined();
    // §154⑧1호 — 토글은 함께 양도 주택에 그려지고(④가 그 주택의 사실을 싣는다) 빈 날짜는 ⑧이 막는다.
    expect(blockedFields(f)).toEqual(["sellingHouseExistingAcquisitionDate"]);
    render(<Step4 form={f} onChange={() => {}} />);
    expect(screen.queryByTestId("original-member-rebuild-toggle")).not.toBeNull();
    cleanup();
    expect(opened(f)).toEqual([]);
  });

  it("V-1 짝 — 주택이 첫 자산이거나 명부 행이 있으면 여덟 질문이 모두 열린다", () => {
    expect(blockedFields(bundle("house"))).toEqual(["sellingHouseExistingAcquisitionDate", "sellingHouseExclusion.redevelopmentZoneAnswer"]);
    expect(opened(bundle("house"))).toEqual(TITLES);
    expect(opened(bundle("land", [row("h1")]))).toEqual(TITLES);
  });
});
