/**
 * Anchor — 상속세 연부연납 일정표 묶음 G (별지 제9호 리뷰 2026-12-25 · N-09·54·55·58·59·60·73·74·79~83)
 *
 * 폼(이력 복원) → 「계산하기」(⑧) → Route POST → 결과 화면 일정표 카드의 글자로 잰다.
 * 기대 금액은 리뷰 보고서가 손계산으로 확정한 값이다(docs/review/inheritance-filing-form-2026-12).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
// 이력 저장(IndexedDB)은 화면이 사라진 뒤에 끝나 상태를 바꾼다 — 느린 CI에서 「window is not defined」로 잡힌다
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<object>()),
  useAutoSaveCalculation: () => ({ savedId: null, status: "idle" }),
}));
vi.mock("@/components/calc/inheritance-tax-save-handler", async (orig) => ({
  ...(await orig<object>()),
  useRecordCount: () => 0,
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { InheritanceTaxForm } from "@/components/calc/InheritanceTaxForm";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";

// 회차별 가산금은 「오늘」 앞뒤로 율이 갈린다 — 날짜를 고정한다(타이머는 그대로)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-09-30T03:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  sessionStorage.clear();
});

const HEIR = {
  id: "h1", relation: "child", name: "박자녀", residentNumber: "790505-1234567", birthDate: "1979-05-05", gender: "male",
};
const fbLand = (v: number) => ({
  id: "fb", category: "real_estate_land", name: "공장부지", marketValue: v, familyBusinessCategory: "business_real_estate",
});
const land = (v: number) => ({ id: "gn", category: "real_estate_land", name: "나대지", marketValue: v });

const text = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const won = (s: string) => Number(s.replace(/[^0-9-]/g, ""));
const byId = (t: string) => document.querySelector(`[data-testid='${t}']`);

interface Row { no: number; date: string; seg: string; principal: number; surcharge: number }

/** 입력 화면(공제·세액공제 단계)까지 연다 */
async function openStep(over: Record<string, unknown>) {
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (!String(url).includes("/api/calc/inheritance")) return new Response("{}", { status: 404 });
    return POST(
      new NextRequest("http://localhost/api/calc/inheritance", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: init!.body!,
      }),
    );
  }) as typeof fetch;
  Element.prototype.scrollIntoView = () => {};
  sessionStorage.setItem(
    "inheritanceTaxResumeInput",
    JSON.stringify({ ...INITIAL_FORM, decedentName: "김피상", heirs: [HEIR], installmentEnabled: true, installmentYears: "10", ...over }),
  );
  render(<InheritanceTaxForm />);
  const step = screen
    .getAllByRole("button")
    .find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").includes("공제·세액공제"));
  await act(async () => { fireEvent.click(step!); });
}

/** 「계산하기」까지 눌러 결과 화면(또는 ⑧ 오류)을 읽는다 */
async function run(over: Record<string, unknown>) {
  await openStep(over);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^계산하기$/ })); });
  await waitFor(
    () => {
      if (!document.querySelector("[data-testid='ff9-cover-section'],[data-testid='inheritance-step-error']")) throw new Error("대기");
    },
    { timeout: 30_000 },
  );
  const card = byId("installment-schedule-card");
  const rows: Row[] = card
    ? [...card.querySelectorAll("tbody tr")].slice(0, -1).map((tr) => {
        const td = [...tr.querySelectorAll("td")].map(text);
        const hasSeg = td.length === 6;
        return {
          no: won(td[0]), date: td[1], seg: hasSeg ? td[2] : "",
          principal: won(td[hasSeg ? 3 : 2]), surcharge: won(td[hasSeg ? 4 : 3]),
        };
      })
    : [];
  const sum = (f: (r: Row) => boolean, k: "principal" | "surcharge" = "principal") =>
    rows.filter(f).reduce((s, r) => s + r[k], 0);
  return {
    error: text(byId("inheritance-step-error")),
    blocked: text(byId("installment-schedule-unsupported")),
    card, rows, sum,
    cardText: text(card),
    target: won(text(byId("installment-target-amount"))),
    immediate: sum((r) => r.no === 0),
    fbTotal: sum((r) => r.seg === "가업"),
  };
}

const D = "2026-03-05";
const fbDeduct = (value: number, years: string) => ({
  familyBusinessValue: String(value), familyBusinessYears: years, installmentFamilyBusiness: true,
});

describe("N-09 · N-82 가업상속재산분 — 2023.1.1. 전 상속개시는 일정표를 만들지 않는다 (법률 제19195호 부칙 §9)", () => {
  const items = { estateItems: [fbLand(40_000_000_000), land(60_000_000_000)], ...fbDeduct(40_000_000_000, "12") };

  it("2022-01-01 · 2022-12-31 개시 → 차단 + 당시 기간(10년 · 3년 거치 7년)", async () => {
    for (const deathDate of ["2022-01-01", "2022-12-31"]) {
      const r = await run({ ...items, deathDate });
      expect(r.card).toBeNull();
      expect(r.blocked).toContain("2023. 1. 1.");
      expect(r.blocked).toContain("3년이 되는 날부터 7년");
      cleanup();
    }
  }, 60_000);

  it("2023-01-01 개시 → 가업분 20년 일정", async () => {
    const r = await run({ ...items, deathDate: "2023-01-01" });
    expect(r.blocked).toBe("");
    expect(Math.max(...r.rows.map((x) => x.no))).toBe(20);
  }, 60_000);

  it("2016-08-10 개시 → 차단 사유의 「당시」 기간은 2년 거치 5년 · 3년 거치 12년 (2018.1.1. 전 시행본)", async () => {
    const r = await run({ ...items, deathDate: "2016-08-10", installmentYears: "5" });
    expect(r.blocked).toContain("2년이 되는 날부터 5년");
    expect(r.blocked).toContain("3년이 되는 날부터 12년");
    expect(r.blocked).not.toContain("3년이 되는 날부터 7년");
  }, 60_000);

  it("2022년 개시 + 공제 0원(영위 3년 · 공제 입력 없음)도 차단 — 화면에 없는 근거를 바꾸라고 하지 않는다", async () => {
    const estateItems = [fbLand(2_000_000_000), land(2_000_000_000)];
    for (const over of [fbDeduct(2_000_000_000, "3"), { installmentFamilyBusiness: true }]) {
      const r = await run({ deathDate: "2022-06-15", estateItems, ...over });
      expect(r.card).toBeNull();
      expect(r.blocked).toContain("2023. 1. 1.");
      expect(r.blocked).not.toContain("근거를");
      cleanup();
    }
  }, 60_000);

  it("2022년 개시라도 가업분을 켜지 않으면 일반분 10년은 그대로", async () => {
    const r = await run({ ...items, installmentFamilyBusiness: false, deathDate: "2022-06-15" });
    expect(Math.max(...r.rows.map((x) => x.no))).toBe(10);
  }, 60_000);
});

describe("N-54 연부연납 대상에서 물납 신청액을 뺀다 (상증법 §70①4호·6호, 재삼01254-2105)", () => {
  it("㊶ 812,860,000 · ㊸ 500,000,000 → 대상 312,860,000", async () => {
    const r = await run({
      deathDate: D, estateItems: [land(3_000_000_000)], installmentYears: "5",
      paymentInKindEnabled: true, paymentInKindRequestedAmount: "500000000",
    });
    expect(r.target).toBe(312_860_000);
    expect(r.sum(() => true)).toBe(312_860_000);
    expect(r.cardText).toContain("물납 신청액");
  }, 60_000);
});

describe("N-54 물납 + 가업분 — §68② 산식의 납부세액은 물납을 빼기 전 금액 (별지 제11호서식 부표 ⑧·⑪)", () => {
  const items = {
    deathDate: D, estateItems: [fbLand(50_000_000_000), land(10_000_000_000)], ...fbDeduct(50_000_000_000, "12"),
    paymentInKindEnabled: true,
  };
  it("물납 30억 → 가업분 9,239,250,000 그대로, 일반분 1,619,625,000 · 신고기한 587,203,100", async () => {
    const r = await run({ ...items, paymentInKindRequestedAmount: "3000000000" });
    expect(r.target).toBe(10_858_875_000);
    expect(r.fbTotal).toBe(9_239_250_000);
    expect(r.immediate).toBe(587_203_100);
    expect(r.cardText).toContain("일반분에서 먼저 뺐습니다");
  }, 60_000);

  it("나눌 기간이 없어 막을 때도 징수유예·물납을 뺀 사실을 적는다", async () => {
    const r = await run({
      deathDate: D, installmentYears: "5",
      estateItems: [land(7_000_000_000), { ...land(3_000_000_000), id: "h", name: "문화유산", culturalHeritageType: "designated" }],
      paymentInKindEnabled: true, paymentInKindRequestedAmount: "2895000000",
    });
    const box = text(byId("installment-schedule-unsupported")?.parentElement);
    expect(r.blocked).toContain("15,588,357원");
    expect(box).toContain("징수유예");
    expect(box).toContain("물납 신청액");
  }, 60_000);
});

describe("N-55 가업분 안분 분모에 §13 사전증여를 넣는다 (상증령 §68② · 별지 제11호서식 부표 작성방법 7)", () => {
  it("가업 500억(공제 300억) + 일반 100억 + 사전증여 40억 → 가업분 8,429,014,705 · 신고기한 937,773,600", async () => {
    const r = await run({
      deathDate: D, estateItems: [fbLand(50_000_000_000), land(10_000_000_000)], ...fbDeduct(50_000_000_000, "12"),
      priorGifts: [{
        id: "g1", giftDate: "2020-05-01", isHeir: true, giftAmount: 4_000_000_000, giftTaxPaid: 0,
        doneeRelation: "lineal_descendant", doneeId: "h1", doneeName: "박자녀",
      }],
    });
    expect(r.error).toBe("");
    expect(r.fbTotal).toBe(8_429_014_705);
    expect(r.immediate).toBe(937_773_600);
  }, 60_000);
});

describe("N-58 가업분 기간도 회분 1천만원 초과 요건을 채우는 가장 긴 기간으로 줄인다 (상증법 §71② 단서)", () => {
  const items = { deathDate: D, estateItems: [fbLand(30_500_000_000), land(1_500_000_000)], ...fbDeduct(30_500_000_000, "12") };
  it("20년 균등: 가업분 106,215,000 → 9년 · 회분 10,621,500 · 신고기한 39,589,300", async () => {
    const r = await run(items);
    const fb = r.rows.filter((x) => x.seg === "가업");
    expect(fb).toHaveLength(10);
    expect(fb.every((x) => x.principal === 10_621_500)).toBe(true);
    expect(r.immediate).toBe(39_589_300);
  }, 60_000);

  it("10년 거치: 거치 뒤 원금 회분도 1천만원을 넘는 기간(9년)으로", async () => {
    const r = await run({ ...items, installmentFbMode: "grace10" });
    const paid = r.rows.filter((x) => x.seg === "가업" && x.principal > 0);
    expect(paid.map((x) => x.no)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(Math.min(...paid.map((x) => x.principal))).toBeGreaterThan(10_000_000);
  }, 60_000);
});

describe("N-59 가업상속공제 직접 입력 — 가업상속재산가액으로 나눈다 (상증령 §68②)", () => {
  // 직접 입력에도 경영 연수가 필수다(2026-12-26) — 12년 = 한도 300억
  const items = { deathDate: D, estateItems: [fbLand(50_000_000_000), land(10_000_000_000)], installmentFamilyBusiness: true, familyBusinessYears: "12" };
  it("직접 입력 300억 + 가업상속재산가액 500억 → 신고기한 859,930,400 (가업가액으로 공제받은 것과 같다)", async () => {
    const r = await run({ ...items, familyBusinessDirectAmount: "30000000000", familyBusinessValue: "50000000000" });
    expect(r.immediate).toBe(859_930_400);
  }, 60_000);

  it("직접 입력 550억도 12년 한도 300억까지만 — 가업상속재산가액 500억보다 작아 막히지 않는다", async () => {
    const r = await run({ ...items, familyBusinessDirectAmount: "55000000000", familyBusinessValue: "50000000000" });
    expect(r.immediate).toBe(859_930_400);
  }, 60_000);

  it("가업상속재산가액 칸이 비면 「가업상속 재산」으로 표시한 자산의 합(500억)을 쓴다", async () => {
    const r = await run({ ...items, familyBusinessDirectAmount: "30000000000" });
    expect(r.immediate).toBe(859_930_400);
  }, 60_000);

  it("총 상속재산가액보다 큰 가액이면 나누지 않는다 — 전액을 가업분으로 자르지 않는다", async () => {
    const r = await run({ ...items, familyBusinessDirectAmount: "30000000000", installmentFbBusinessValue: "500000000000" });
    expect(r.card).toBeNull();
    expect(r.blocked).toContain("총 상속재산가액 60,000,000,000원보다 커서");
  }, 60_000);

  it("기업상속재산가액 칸의 0은 빈칸이 아니다 — ⑧이 막는다", async () => {
    const r = await run({ ...items, familyBusinessDirectAmount: "30000000000", installmentFbBusinessValue: "0" });
    expect(r.error).toContain("가업상속재산가액이 필요합니다");
  }, 60_000);

  it("칸도 비고 표시한 자산도 없으면 ⑧이 막는다", async () => {
    const r = await run({ ...items, estateItems: [land(60_000_000_000)], familyBusinessDirectAmount: "30000000000" });
    expect(r.error).toContain("가업상속재산가액");
  }, 60_000);
});

describe("N-60 가업분 20년은 가업상속공제를 받았거나 상증령 §68③ 요건을 갖춘 때만", () => {
  const items = { deathDate: D, estateItems: [fbLand(2_000_000_000), land(2_000_000_000)] };
  it("영위 3년(공제 0) → 전액 일반 10년 113,534,100 + 적용하지 않은 이유", async () => {
    const r = await run({ ...items, ...fbDeduct(2_000_000_000, "3") });
    expect(r.immediate).toBe(113_534_100);
    expect(r.cardText).toContain("가업상속공제를 받지 않아");
  }, 60_000);

  it("공제 입력 없이 토글만 켬 → 전액 일반 10년 + 적용하지 않은 이유", async () => {
    const r = await run({ ...items, installmentFamilyBusiness: true });
    expect(r.immediate).toBe(113_534_100);
    expect(r.cardText).toContain("가업상속공제를 받지 않아");
  }, 60_000);

  /** 영위 7년 비상장법인 — 가업상속공제는 0이지만 §68③은 모두 갖춤 */
  const REQ = {
    isSmeOrMedium: true, businessType: "unlisted", sharePercent: "40", shareHeldSince: "2021-03-05",
    managedSince: "2019-03-05", ceoFrom: "2019-03-05", ceoTo: "", heirSucceededCeo: false,
    heirIsAdult: true, heirOfficerByDeadline: true, heirCeoWithinTwoYears: true,
  };
  const byReq = (over: Record<string, unknown> = {}) => ({
    ...items, installmentFamilyBusiness: true, installmentFbBasis: "requirements",
    installmentFbRequirements: { ...REQ, ...over },
  });

  it("공제 없이 §68③ 요건을 모두 갖추면 20년 — 가업분 20/40, 신고기한 86,502,400", async () => {
    const r = await run(byReq());
    expect(r.error).toBe("");
    expect(Math.max(...r.rows.map((x) => x.no))).toBe(20);
    expect(r.fbTotal).toBe(624_437_500);
    expect(r.immediate).toBe(86_502_400);
    expect(r.cardText).toContain("상증령 §68③ 요건을 모두 갖춘 것으로 보고");
  }, 60_000);

  it("§68③ 요건 하나라도 못 갖추면 전액 일반 10년 + 못 갖춘 요건", async () => {
    const r = await run(byReq({ sharePercent: "39.99" }));
    expect(r.immediate).toBe(113_534_100);
    expect(r.cardText).toContain("최대주주등 지분 40% 이상");
  }, 60_000);

  it("§68③ 요건을 못 갖추면 기업상속재산가액을 묻지 않고 안내대로 전액 일반분", async () => {
    const r = await run({ ...byReq({ heirIsAdult: false }), estateItems: [land(4_000_000_000)] });
    expect(r.error).toBe("");
    expect(r.immediate).toBe(113_534_100);
  }, 60_000);

  it("요건을 갖췄는데 가액을 모르면 ⑧이 막는다", async () => {
    const r = await run({ ...byReq(), estateItems: [land(4_000_000_000)] });
    expect(r.error).toContain("가업상속재산가액이 필요합니다");
  }, 60_000);

  it("근거를 요건으로 골랐어도 공제를 받으면 공제가 근거 — 요건·가액 칸을 쓰지 않았다고 적는다", async () => {
    const r = await run({
      ...byReq({ heirIsAdult: false }), estateItems: [fbLand(50_000_000_000), land(10_000_000_000)],
      familyBusinessValue: "50000000000", familyBusinessYears: "12", installmentFbBusinessValue: "40000000000",
    });
    expect(r.fbTotal).toBe(9_239_250_000);
    expect(r.cardText).toContain("요건은 쓰지 않았습니다");
    expect(r.cardText).toContain("가업상속재산가액은 50,000,000,000원으로");
  }, 60_000);

  it("요건 칸이 비면 ⑧이 막는다", async () => {
    const r = await run(byReq({ managedSince: "", shareHeldSince: "" }));
    expect(r.error).toContain("경영을 시작한 날");
    expect(r.error).toContain("지분 보유 시작일");
  }, 60_000);

  it("입력 화면 — 근거를 고르면 요건 칸과 현재 판정이 나온다", async () => {
    await openStep(byReq({ heirIsAdult: false, managedSince: "" }));
    fireEvent.click(screen.getByRole("button", { name: /납부 방법/ }));
    // 빈칸이 있으면 ⑧이 막으므로 「계산합니다」가 아니라 판정할 수 없다고 적는다
    expect(text(byId("installment-fb-requirements-status"))).toContain("아직 요건을 판정할 수 없습니다");
    cleanup();
    await openStep(byReq({ heirIsAdult: false }));
    fireEvent.click(screen.getByRole("button", { name: /납부 방법/ }));
    expect(text(byId("installment-fb-requirements-status"))).toContain("상속인 18세 이상");
    fireEvent.click(screen.getByRole("switch", { name: /18세 이상/ }));
    expect(text(byId("installment-fb-requirements-status"))).toContain("모두 갖췄습니다");
    fireEvent.click(byId("installment-fb-basis-deduction")!);
    expect(byId("installment-fb-requirements-status")).toBeNull();
  }, 60_000);
});

describe("N-73 가업상속공제가 전액이면 분자가 0이다", () => {
  it("가업 20억 · 공제 20억 → 「분모가 0 이하」가 아니라 전액 공제", async () => {
    const r = await run({ deathDate: D, estateItems: [fbLand(2_000_000_000), land(3_000_000_000)], ...fbDeduct(2_000_000_000, "12") });
    expect(r.cardText).not.toContain("0 이하");
    expect(r.cardText).toContain("전액 공제");
  }, 60_000);
});

describe("N-74 신고기한은 국세기본법 §5①로 늘어난 날을 보인다", () => {
  it("2025-08-20 개시 → 0회 2026-03-03", async () => {
    const r = await run({ deathDate: "2025-08-20", estateItems: [land(3_000_000_000)], installmentYears: "5" });
    expect(r.rows[0].date).toBe("2026-03-03");
    expect(r.cardText).toContain("2026-02-28");
  }, 60_000);
});

describe("N-79 1년으로 줄여도 회분 1천만원을 넘지 못하면 나누지 않는다 (상증법 §71② 단서)", () => {
  it("결정세액 20,000,001 → 일정표 대신 신청할 수 없다는 사유", async () => {
    const r = await run({ deathDate: D, estateItems: [land(658_092_790)], installmentYears: "5" });
    expect(r.card).toBeNull();
    expect(r.blocked).toContain("신청할 수 있는 연부연납 기간이 없습니다");
  }, 60_000);

  it("가업분은 되고 일반분만 안 되면 일반분 전액을 신고기한에 낸다 — 신고기한 210,623,000", async () => {
    const r = await run({ deathDate: D, estateItems: [fbLand(40_000_000_000), land(30_000_000)], ...fbDeduct(40_000_000_000, "12") });
    expect(r.rows.filter((x) => x.seg === "일반")).toHaveLength(1);
    expect(r.immediate).toBe(210_623_000);
    expect(r.cardText).not.toContain("1년 적용");
  }, 60_000);
});

describe("N-80 허가일이 신고기한보다 빠르면 허가일에 신청한 것으로 본다 (영 제30391호 부칙 §12)", () => {
  const items = { deathDate: "2019-10-05", estateItems: [land(3_000_000_000)], installmentYears: "5", installmentPermitDate: "2020-01-20" };
  it("허가일 2020-01-20 → 전 회차 신청일 율 2.1% · 가산금 38,777,830", async () => {
    const r = await run(items);
    expect(r.rows.slice(1).map((x) => x.surcharge)).toEqual([10_327_770, 11_380_030, 8_535_020, 5_690_010, 2_845_000]);
  }, 60_000);
  it("입력 화면에 2020년 개정 선택 토글이 나온다", async () => {
    await openStep(items);
    fireEvent.click(screen.getByRole("button", { name: /납부 방법/ }));
    expect(screen.queryByRole("switch", { name: /2020\. 2\. 11\. 개정 가산율/ })).not.toBeNull();
  }, 60_000);
});

describe("N-81 §69② 배제 선택은 허가일로 가른다 (영 제33278호 부칙 §9②)", () => {
  const late = { deathDate: "2022-03-10", estateItems: [land(3_000_000_000)], installmentYears: "5", installmentPermitDate: "2023-05-15", installmentOptOut2023: true };
  const early = { deathDate: "2022-08-15", estateItems: [land(3_000_000_000)], installmentYears: "5", installmentPermitDate: "2023-02-10" };
  const toggle = () => screen.queryByRole("switch", { name: /§69② 적용 안 함/ });

  it("허가 2023-05-15 → 토글이 없고 「적용 안 함을 선택」 주석도 없다", async () => {
    const r = await run(late);
    expect(r.cardText).not.toContain("적용 안 함을 선택");
    cleanup();
    await openStep(late);
    fireEvent.click(screen.getByRole("button", { name: /납부 방법/ }));
    expect(toggle()).toBeNull();
  }, 60_000);

  it("신고기한 2023-02-28 · 허가 2023-02-10 → 토글이 나오고 선택하면 62,840,730", async () => {
    await openStep(early);
    fireEvent.click(screen.getByRole("button", { name: /납부 방법/ }));
    expect(toggle()).not.toBeNull();
    cleanup();
    const r = await run({ ...early, installmentOptOut2023: true });
    expect(r.sum(() => true, "surcharge")).toBe(62_840_730);
    expect(r.cardText).toContain("적용 안 함을 선택");
  }, 60_000);
});

describe("N-83 미래 가산율 0은 0으로 계산한다", () => {
  it("0% → 가산금 0원", async () => {
    const r = await run({ deathDate: D, estateItems: [land(3_000_000_000)], installmentYears: "5", installmentFutureRate: "0" });
    expect(r.sum(() => true, "surcharge")).toBe(0);
    expect(r.cardText).toContain("연 0%");
  }, 60_000);
});
