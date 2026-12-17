/**
 * U-07·U-08 anchor — 비상장 V2 입력이 JSON 왕복(이력 「수정」·평가 도구 새로고침·도구 이력 재개) 뒤에도
 * Date로 돌아와 편집 화면이 깨지지 않는다.
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-07」·「U-08」
 *
 * 결함(수정 전 probe 실측):
 *   - U-07 상속·증여 이력 「수정」: normalizeRestoredFormDates가 preIpoListing.securitiesFilingDate·listingDate를
 *     빠뜨려 문자열로 남음 → UnlistedStockV2Card 렌더 TypeError 「d.getTime is not a function」.
 *   - U-08 주식 평가 도구: persist rehydrate·normalizeStockValuationFormData가 날짜를 되돌리지 않아 V2 날짜 12칸 전부 문자열
 *     → 새로고침 뒤 종목 편집 모달 TypeError 「d.getUTCFullYear is not a function」. 도구 이력 재개도 같다.
 *
 * 수정: 단일 헬퍼 reviveEstateItemUnlistedV2Dates(lib/calc/unlisted-v2-restore-dates.ts) — 필드 목록
 *       UNLISTED_V2_DATE_FIELDS는 타입에서 뽑은 Date 필드 전부를 satisfies로 요구한다.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { vi } from "vitest";
import { afterEach } from "vitest";
import { render } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { cleanup } from "@testing-library/react";
import { within } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
// 평가 도구의 이력 자동 저장(IndexedDB)은 이 anchor 밖 — 저장 훅만 비운다.
vi.mock("@/lib/storage/use-auto-save-calculation", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/use-auto-save-calculation")>()),
  useAutoSaveCalculation: () => ({ savedId: null }),
}));

import { UnlistedStockV2Card } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import { normalizeRestoredFormDates } from "@/components/calc/inheritance/normalize-restored-form-dates";
import { StockValuationTool } from "@/components/calc/tools/StockValuationTool";
import { useStockValuationStore } from "@/lib/stores/calc-stock-valuation-store";
import { resumeCalculationRecord } from "@/lib/calc/history-resume-entry";
import { UNLISTED_V2_DATE_FIELDS } from "@/lib/calc/unlisted-v2-restore-dates";
import { reviveUnlistedV2Dates } from "@/lib/calc/unlisted-v2-restore-dates";
import { reviveBySpec } from "@/lib/calc/unlisted-v2-restore-dates";
import type { DateFieldSpec } from "@/lib/calc/unlisted-v2-restore-dates";
import { toDate } from "@/lib/api/date-coerce";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { CalculationRecord } from "@/lib/storage/types";
import type { PreIpoListingInput } from "@/lib/tax-engine/property-valuation/pre-ipo-listing-section-63-2";

const d = (s: string) => toDate(s, "fixture");

/** V2 Date 필드 12칸을 모두 채운 정식평가 입력(사례 6 금액 + §63② 신고일 2024-08-01 · 합병) */
const V2: UnlistedStockValuationInput = {
  corpName: "㈜향기",
  businessStartDate: d("2000-01-01"),
  evaluationDate: d("2024-01-20"),
  faceValuePerShare: 5_000,
  totalShares: 50_000,
  ownedShares: 26_000,
  isRealEstateHeavy: false,
  fiscalYears: [
    { fiscalYearLabel: "2023", fiscalYearStartDate: d("2023-01-01"), fiscalYearEndDate: d("2023-12-31"), taxableIncome: 76_842_660 },
    { fiscalYearLabel: "2022", fiscalYearStartDate: d("2022-01-01"), fiscalYearEndDate: d("2022-12-31"), taxableIncome: 62_416_500 },
    { fiscalYearLabel: "2021", fiscalYearStartDate: d("2021-01-01"), fiscalYearEndDate: d("2021-12-31"), taxableIncome: -5_311_910 },
  ],
  capitalChanges: [{ changeType: "paid_in", changeDate: d("2022-03-15"), sharesIssued: 1_000, pricePerShare: 10_000 }],
  netAssetValueRaw: {
    bsTotalAssets: 2_476_889_520, assetValuationDelta: 91_548_350,
    corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 65_400_500, preGiftRetainedEarnings: 0,
    bsTotalLiabilities: 1_833_780_000, corporateTaxPayable: 32_627_890,
    farmingSurtax: 0, localIncomeTax: 3_262_780, dividendPayable: 0,
    retirementProvision: 445_785_000, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 301_770_000, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.10,
  isMaxShareholder: true,
  companySize: "large",
  preIpoListing: {
    publicOfferingPrice: 30_000,
    securitiesFilingDate: d("2024-08-01"),
    taxKind: "inheritance",
    listingDate: d("2024-12-01"),
    preparationType: "exchange_listing",
  },
  mergerContext: {
    mergerRegistrationDate: d("2022-07-01"),
    acquirer: [
      { shares: 50_000, netIncome: 1, startDate: d("2023-01-01"), endDate: d("2023-12-31") },
      { shares: 50_000, netIncome: 1, startDate: d("2022-01-01"), endDate: d("2022-12-31") },
      { shares: 50_000, netIncome: 1, startDate: d("2021-01-01"), endDate: d("2021-12-31") },
    ],
    targetFiscalYears: [{ netIncome: 1, startDate: d("2021-07-01"), endDate: d("2022-06-30") }],
    postMergerShares: 50_000,
  },
};

const ITEM: EstateItem = {
  id: "stock-u07",
  name: "향기 주식",
  category: "unlisted_stock",
  marketValue: 0,
  unlistedValuationMode: "formal",
  unlistedStockValuationV2: V2,
};

const roundTrip = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

type Spec = "date" | { readonly [key: string]: Spec };

/** 명세의 «date» 잎 전부를 원본·복원 값 쌍으로 펼친다(배열은 요소마다). */
function dateLeaves(spec: Spec, orig: unknown, revived: unknown, path: string, out: Array<[string, unknown, unknown]>) {
  if (spec === "date") {
    out.push([path, orig, revived]);
    return;
  }
  if (Array.isArray(orig)) {
    orig.forEach((o, i) => dateLeaves(spec, o, (revived as unknown[] | undefined)?.[i], `${path}[${i}]`, out));
    return;
  }
  for (const [k, sub] of Object.entries(spec)) {
    const o = (orig as Record<string, unknown>)[k];
    const r = (revived as Record<string, unknown> | undefined)?.[k];
    dateLeaves(sub, o, r, path ? `${path}.${k}` : k, out);
  }
}

/** 원본 V2의 날짜 칸마다 «복원값이 Date이고 같은 시각»인지 — 어긋난 칸 경로 목록(빈 배열이 정상) */
function dateMismatches(revived: UnlistedStockValuationInput | undefined): string[] {
  const leaves: Array<[string, unknown, unknown]> = [];
  dateLeaves(UNLISTED_V2_DATE_FIELDS, V2, revived, "", leaves);
  return leaves
    .filter(([, o, r]) => !(r instanceof Date && (o as Date).getTime() === r.getTime()))
    .map(([p, , r]) => `${p}=${typeof r}`);
}

/** JSON 왕복의 흔적(ISO 시각 문자열)이 V2 어디에든 남았는가 — 명세 밖 칸까지 훑는 런타임 이중 가드 */
function isoStringsLeft(x: unknown, path = ""): string[] {
  if (typeof x === "string") return /^\d{4}-\d{2}-\d{2}T/.test(x) ? [path] : [];
  if (Array.isArray(x)) return x.flatMap((v, i) => isoStringsLeft(v, `${path}[${i}]`));
  if (x && typeof x === "object" && !(x instanceof Date)) {
    return Object.entries(x).flatMap(([k, v]) => isoStringsLeft(v, path ? `${path}.${k}` : k));
  }
  return [];
}

/** 화면 DateInput(연·월·일 3칸)에 보이는 날짜 전부 */
function shownDates(root: HTMLElement): string[] {
  const ys = within(root).queryAllByLabelText("연도") as HTMLInputElement[];
  const ms = within(root).queryAllByLabelText("월") as HTMLInputElement[];
  const ds = within(root).queryAllByLabelText("일") as HTMLInputElement[];
  return ys.map((y, i) => `${y.value}-${ms[i].value.padStart(2, "0")}-${ds[i].value.padStart(2, "0")}`);
}

const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() } as unknown as Parameters<typeof resumeCalculationRecord>[1];

function record(taxType: CalculationRecord["taxType"], inputData: Record<string, unknown>): CalculationRecord {
  return {
    id: "rec-u07",
    userId: "local-user",
    taxType,
    title: "이력",
    // IndexedDB에 담긴 inputData도 새로고침 뒤 문자열 상태가 자동 저장되면 문자열이다 — JSON 왕복으로 같은 상태를 만든다.
    inputData: roundTrip(inputData),
    resultData: {},
    taxLawVersion: "2024-01-20",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2024-01-21T00:00:00.000Z",
    updatedAt: "2024-01-21T00:00:00.000Z",
  } as CalculationRecord;
}

/** 상속·증여 폼 마운트 hydration과 같은 순서 — sessionStorage 키 → JSON.parse → normalizeRestoredFormDates */
function hydrateForm(key: string) {
  const raw = sessionStorage.getItem(key);
  expect(raw).not.toBeNull();
  return normalizeRestoredFormDates(JSON.parse(raw as string) as Record<string, unknown> & {
    estateItems?: EstateItem[];
    stockItems?: EstateItem[];
    giftItems?: EstateItem[];
    simultaneousGiftForms?: Array<{ giftItems?: EstateItem[]; stockItems?: EstateItem[] }>;
  });
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  useStockValuationStore.setState({ formData: { valuationDate: "", stockItems: [] } });
});

describe("U-07·U-08 필드 목록 = 타입의 Date 필드 전부(컴파일 타임 가드)", () => {
  it("V2 타입에 Date 필드가 추가되면 현재 목록은 satisfies를 통과하지 못한다(최상위·중첩)", () => {
    type WithNewRoot = UnlistedStockValuationInput & { newRootDate?: Date };
    type WithNewNested = Omit<UnlistedStockValuationInput, "preIpoListing"> & {
      preIpoListing?: PreIpoListingInput & { newNestedDate: Date };
    };
    // @ts-expect-error — 최상위 새 Date 필드 누락
    const root = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithNewRoot>;
    // @ts-expect-error — preIpoListing 안 새 Date 필드 누락
    const nested = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithNewNested>;
    // `Date | string`(문자열이 타입 계약 안)은 목록 대상이 아니다 — 요구되지 않으므로 오류 없음.
    type WithDateOrString = UnlistedStockValuationInput & { looseDate?: Date | string };
    const loose = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithDateOrString>;
    expect([root, nested, loose].every((x) => x === UNLISTED_V2_DATE_FIELDS)).toBe(true);
  });

  it("리뷰 후속: `Date[]` 필드는 «date» 잎을 요구하고(빈 명세 `{}` 거부) 런타임도 요소마다 되돌린다", () => {
    type WithDateArray = UnlistedStockValuationInput & { fakeDates?: Date[] };
    // @ts-expect-error — 새 Date[] 필드 누락
    const missing = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithDateArray>;
    // @ts-expect-error — Date[]에 빈 명세 `{}`는 잎이 아니다(종전엔 통과해 복원이 아무것도 안 했다)
    const emptyLeaf = { ...UNLISTED_V2_DATE_FIELDS, fakeDates: {} } as const satisfies DateFieldSpec<WithDateArray>;
    const listed = { ...UNLISTED_V2_DATE_FIELDS, fakeDates: "date" } as const satisfies DateFieldSpec<WithDateArray>;
    const revived = reviveBySpec({ fakeDates: ["2024-01-01T00:00:00.000Z"] }, listed) as { fakeDates: unknown[] };
    expect(revived.fakeDates[0]).toEqual(toDate("2024-01-01", "fakeDates"));
    expect([missing, emptyLeaf].every(Boolean)).toBe(true);
  });

  it("리뷰 후속: 유니언 객체의 일부 변형에만 있는 Date 필드도 요구 · 값 없는 칸(`?: undefined`)은 요구하지 않는다", () => {
    type WithUnion = UnlistedStockValuationInput & { du?: { kind: "a"; d: Date } | { kind: "b" } };
    // @ts-expect-error — 한 변형에만 있는 Date 필드 누락(종전엔 공통 키만 봐서 통과)
    const missing = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithUnion>;
    const listed = { ...UNLISTED_V2_DATE_FIELDS, du: { d: "date" } } as const satisfies DateFieldSpec<WithUnion>;
    const revived = reviveBySpec({ du: [{ kind: "a", d: "2024-01-01T00:00:00.000Z" }, { kind: "b" }] }, { du: listed.du }) as {
      du: Array<Record<string, unknown>>;
    };
    expect(revived.du[0].d).toEqual(toDate("2024-01-01", "d"));
    expect(revived.du[1]).toEqual({ kind: "b" });
    type WithNone = UnlistedStockValuationInput & { none?: undefined; nested?: { kind: "b"; d?: undefined } };
    const none = UNLISTED_V2_DATE_FIELDS satisfies DateFieldSpec<WithNone>;
    expect([missing, none].every(Boolean)).toBe(true);
  });

  it("fixture가 목록의 날짜 칸 12개를 모두 채운다(런타임 경로가 빈 칸을 지나치지 않게)", () => {
    const leaves: Array<[string, unknown, unknown]> = [];
    dateLeaves(UNLISTED_V2_DATE_FIELDS, V2, V2, "", leaves);
    expect(leaves.every(([, o]) => o instanceof Date)).toBe(true);
    // 배열 칸은 요소마다 센다: 최상위 2 + 사업연도 3×2 + 자본변동 1 + §63② 2 + 합병 1 + 합병법인 3×2 + 피합병 1×2 = 20
    expect(leaves).toHaveLength(20);
  });
});

describe("U-07 상속·증여 이력 「수정」 복원", () => {
  it("상속: estateItems·stockItems의 V2 날짜 전부 Date·값 일치(수정 전 preIpoListing 2칸 문자열)", async () => {
    await resumeCalculationRecord(record("inheritance", { deathDate: "2024-01-20", estateItems: [ITEM], stockItems: [ITEM] }), router);
    const form = hydrateForm("inheritanceTaxResumeInput");
    expect(dateMismatches(form.estateItems?.[0].unlistedStockValuationV2)).toEqual([]);
    expect(dateMismatches(form.stockItems?.[0].unlistedStockValuationV2)).toEqual([]);
    expect(isoStringsLeft(form.stockItems?.[0].unlistedStockValuationV2)).toEqual([]);
  });

  it("증여: giftItems·stockItems·동시증여 추가 건의 V2 날짜 전부 Date·값 일치", async () => {
    await resumeCalculationRecord(
      record("gift", {
        giftDate: "2024-01-20",
        giftItems: [ITEM],
        stockItems: [ITEM],
        simultaneousGiftForms: [{ giftItems: [ITEM], stockItems: [ITEM] }],
      }),
      router,
    );
    const form = hydrateForm("giftTaxResumeInput");
    expect(dateMismatches(form.giftItems?.[0].unlistedStockValuationV2)).toEqual([]);
    expect(dateMismatches(form.stockItems?.[0].unlistedStockValuationV2)).toEqual([]);
    expect(dateMismatches(form.simultaneousGiftForms?.[0].giftItems?.[0].unlistedStockValuationV2)).toEqual([]);
    expect(dateMismatches(form.simultaneousGiftForms?.[0].stockItems?.[0].unlistedStockValuationV2)).toEqual([]);
  });

  it("복원한 V2로 편집 카드 렌더 — 크래시 없음 · §63② 신고일 2024-08-01·상장일 2024-12-01 표시(수정 전 TypeError d.getTime)", async () => {
    await resumeCalculationRecord(record("inheritance", { estateItems: [ITEM] }), router);
    const v2 = hydrateForm("inheritanceTaxResumeInput").estateItems?.[0].unlistedStockValuationV2;
    const { container } = render(<UnlistedStockV2Card input={v2 as UnlistedStockValuationInput} onChange={() => {}} taxKind="inheritance" />);
    const shown = shownDates(container);
    expect(shown).toContain("2024-08-01");
    expect(shown).toContain("2024-12-01");
    expect(shown).toContain("2000-01-01");
    expect(shown).toContain("2024-01-20");
  });
});

describe("U-08 주식 평가 도구 — 새로고침·이력 재개", () => {
  function persistAndRehydrate() {
    sessionStorage.setItem(
      "stock-valuation-tool",
      JSON.stringify({ state: { formData: { valuationDate: "2024-01-20", stockItems: [ITEM] } }, version: 0 }),
    );
    return useStockValuationStore.persist.rehydrate();
  }

  it("새로고침(persist rehydrate): V2 날짜 전부 Date·값 일치(수정 전 12칸 전부 문자열)", async () => {
    await persistAndRehydrate();
    const v2 = useStockValuationStore.getState().formData.stockItems[0]?.unlistedStockValuationV2;
    expect(dateMismatches(v2)).toEqual([]);
    expect(isoStringsLeft(v2)).toEqual([]);
  });

  it("새로고침 뒤 종목 편집 모달 — 크래시 없음 · 사업개시일·§63② 신고일 표시(수정 전 TypeError d.getUTCFullYear) · 평가기준일 칸 없음", async () => {
    await persistAndRehydrate();
    render(<StockValuationTool />);
    fireEvent.click(screen.getAllByTestId("stock-card")[0]);
    const dialog = screen.getByTestId("stock-edit-dialog");
    const shown = shownDates(dialog);
    expect(shown).toContain("2000-01-01");
    // 도구는 평가기준일을 첫 화면 한 칸에서만 받는다(2026-12-18 사용자 요청) — 편집 창에는 그 칸이 없다
    expect(shown).not.toContain("2024-01-20");
    expect(within(dialog).queryByText("평가기준일", { exact: true, selector: "label span" })).toBeNull();
    expect(shown).toContain("2024-08-01");
  });

  it("도구 이력 「수정」 재개(resumeCalculationRecord): V2 날짜 전부 Date·값 일치", async () => {
    await resumeCalculationRecord(record("stock_valuation", { valuationDate: "2024-01-20", stockItems: [ITEM] }), router);
    const v2 = useStockValuationStore.getState().formData.stockItems[0]?.unlistedStockValuationV2;
    expect(dateMismatches(v2)).toEqual([]);
  });
});

describe("단일 헬퍼 경계", () => {
  it("Date는 그대로 · 빈 문자열은 undefined(⑧ 미입력 차단) · V2 없는 항목·없는 선택 칸은 손대지 않는다", () => {
    const revived = reviveUnlistedV2Dates({
      ...roundTrip(V2),
      evaluationDate: V2.evaluationDate,
      capitalChanges: [{ changeType: "paid_in", changeDate: "" as unknown as Date, sharesIssued: 1 }],
      preIpoListing: undefined,
      mergerContext: undefined,
    });
    expect(revived.evaluationDate).toBe(V2.evaluationDate);
    expect(revived.capitalChanges[0].changeDate).toBeUndefined();
    expect("preIpoListing" in revived && revived.preIpoListing).toBeFalsy();
    expect(revived.fiscalYears[0].fiscalYearEndDate).toBeInstanceOf(Date);
    const plain = normalizeRestoredFormDates({ estateItems: [{ id: "x", name: "전세보증금", category: "deposit", marketValue: 1 } as EstateItem] });
    expect(plain.estateItems?.[0]).toEqual({ id: "x", name: "전세보증금", category: "deposit", marketValue: 1 });
  });
});
