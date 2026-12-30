/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 PR-4 화면 층 — 표시 전용 입력(`RelatedCorpIdentity`)이 서식 화면(본표·부표1~5)의 칸을 채운다.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §2 Q-9·11·12·13 · PR-4 lib 결과 노트. 값 기대는 lib 앵커 `__tests__/calc/gift-deemed-rc-identity.anchor.test.ts` 와 같은 입력.
 *
 * 불변
 *  - 입력이 없으면 PR-3까지의 화면과 **byte 동일**(`_fixtures/rc-besshi-pr3-screen-baseline.json` — 입력 없음·null·EMPTY 모두). 단 입력 카드가 생긴 뒤 「입력 칸이 없어 비워 두었습니다」가 사실과 달라 「입력하지 않아 비워 두었습니다」로 바꿨고(2026-12-13, 해시 6건 길이 −5~−6자 — 문구 외 변화 없음), 기준선을 그 문구로 다시 떴다. 2026-12-13 인쇄 레이아웃 수정(표 래퍼 `print:overflow-visible`·`print:min-w-0`·부표 `print:break-before-page` — 클래스 추가뿐, 해시 길이 +626(사례 1)·+961(사례 2))으로 한 번 더 다시 떴다. 2026-12-18 신고서 양식 주석 정리(서식 테두리 안 앱 설명 문단을 테두리 밖 「신고서 항목 주석」 상자로 이동 — 문구 변화 없음, 해시 길이 +804 전 사례 동일)로 다시 떴다.
 *  - 입력은 빈칸만 채운다 — ㉢ 지배주주·대표증여자·증여의제이익은 엔진 값 그대로.
 *  - ㉠ 「최대주주등 포함」은 일부만 응답하면 ⑨ 계를 그리지 않고 안내만 한다. 동명 수증자는 ③④⑤ 빈칸 + 안내.
 *  - ①+②−③·④−⑤−⑥ 불일치는 **차단 없이** 서식 화면의 안내로만 알린다.
 *  - 증여의제 결과는 `form.rcIdentity`를, 증여세 결과는 `item.relatedCorpIdentity`를 `deriveRcBesshi` 세 번째 인자로 넘긴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { createHash } from "node:crypto";
import { render, cleanup } from "@testing-library/react";
import baseline from "./_fixtures/rc-besshi-pr3-screen-baseline.json";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { RcBesshiDeemedSection, RcBesshiGiftSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import { pickRcRecipient, rcFormCarry, rcIdentityCarry } from "@/lib/calc/gift-deemed-rc-form";
import { EMPTY_RC_IDENTITY, rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** 기준선 뒤에 펼치기 버튼에만 붙은 줄바꿈 금지 클래스(2026-12-30)는 빼고 비교한다 */
const baselineHtml = (c: HTMLElement) => c.innerHTML.replace(/ whitespace-nowrap(?=">(▼ 펼치기|▲ 접기)<)/g, "");

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/ /g, "").trim() ?? null;
const exists = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`) !== null;
const all = (c: HTMLElement, re: RegExp): string[] =>
  Array.from(c.querySelectorAll("[data-testid]"))
    .filter((el) => re.test(el.getAttribute("data-testid") ?? ""))
    .map((el) => el.textContent?.replace(/ /g, "").trim() ?? "");

const RRN_KI = "800101-1234567";
const RRN_JB = "820202-2345678";
const BIZ = (n: number) => `${n}${n}${n}-11-1111${n}`;
const P = (idNo: string, relationLabel: string, maxHolder: "" | "yes" | "no", extra: Partial<{ email: string; address: string; phone: string }> = {}) => ({
  idNo,
  relationLabel,
  maxHolder,
  email: "",
  address: "",
  phone: "",
  ...extra,
});
/** 책자 사례 1 전 칸 입력(lib 앵커 ID1과 같다) — 키는 엔진 입력 행 id(ki·jb·pk·gn·dj / 매출처 a·b·c) */
const ID1: RelatedCorpIdentity = rcIdentityOf({
  beneficiaryName: "㈜서울",
  beneficiaryBizNo: BIZ(1),
  beneficiaryAddress: "서울 중구 세종대로",
  fiscalYearStart: "2025-01-01",
  agentName: "세무법인 가나",
  agentBizNo: BIZ(2),
  agentMgmtNo: "M-77",
  agentBirthDate: "1970-01-01",
  agentPhone: "02-000-0000",
  largeCorpKind: "mutual", // 사례 1은 중소 — 무시
  parties: {
    ki: P(RRN_KI, "본인", "yes", { email: "kim@example.test", address: "서울 강남구", phone: "010-1111-2222" }),
    jb: P(RRN_JB, "처", "yes"),
    pk: P("", "", "no"),
    gn: P(BIZ(3), "특수관계", "yes"),
    dj: P("", "", "no"),
  },
  partners: {
    b: { bizNo: BIZ(4), address: "경기 성남시", phone: "031-111-1111", specialRelation: "6" },
    a: { bizNo: BIZ(5), address: "", phone: "", specialRelation: "6" },
    c: { bizNo: BIZ(6), address: "", phone: "", specialRelation: "7" },
  },
});
const ID2: RelatedCorpIdentity = rcIdentityOf({
  beneficiaryName: "㈜광주",
  largeCorpKind: "general",
  parties: { kn: P("700101-1000000", "본인", "yes"), kj: P("000101-3000000", "자", "") },
  partners: { scP: { bizNo: BIZ(7), address: "전남 순천시", phone: "", specialRelation: "7" } },
});

const deemed = (r: DeemedGiftResult, idx: number, identity?: Partial<RelatedCorpIdentity> | null) =>
  render(<RcBesshiDeemedSection result={r} selectedDoneeIndex={idx} identity={identity} />).container;

const giftInput = (items: EstateItem[]): GiftTaxInput => ({
  giftDate: "2025-12-31",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
});
function carried(result: DeemedGiftResult, idx: number, identity?: Partial<RelatedCorpIdentity>): EstateItem {
  const selected = pickRcRecipient(result.recipientBreakdown, idx)!;
  return {
    id: `deemed-rc-${selected.recipientName}`,
    category: "other",
    name: `일감몰아주기 이익 — ${selected.recipientName}`,
    marketValue: selected.subtotal,
    isAggregationExcludedGift: true,
    aggregationExcludedClass: "deemed_profit",
    ...rcFormCarry(result, selected),
    ...(identity ? rcIdentityCarry({ rcIdentity: identity }) : {}),
  };
}
const gift = (item: EstateItem) => render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />).container;

describe("RS-1 입력이 없으면 PR-3까지의 화면과 byte 동일", () => {
  const cases: [string, DeemedGiftResult, number][] = [
    ["case1-0", res1(), 0],
    ["case1-1", res1(), 1],
    ["case2-0", res2(), 0],
  ];
  const nothing: [string, Partial<RelatedCorpIdentity> | null | undefined][] = [
    ["identity 인자 없음", undefined],
    ["null", null],
    ["EMPTY", EMPTY_RC_IDENTITY],
    ["공백만 있는 부분 값", rcIdentityOf({ parties: { ki: P("  ", "", "") } })],
  ];
  for (const [key, res, idx] of cases) {
    for (const [label, id] of nothing) {
      it(`${key} 증여의제 결과 — ${label}`, () => {
        const html = baselineHtml(deemed(res, idx, id));
        const base = (baseline as Record<string, { sha256: string; length: number }>)[`deemed-${key}`];
        expect(html.length).toBe(base.length);
        expect(sha(html)).toBe(base.sha256);
      });
      it(`${key} 증여세 결과 — ${label}`, () => {
        const item = carried(res, idx, id ?? undefined);
        const html = baselineHtml(gift(item));
        const base = (baseline as Record<string, { sha256: string; length: number }>)[`gift-${key}`];
        expect(html.length).toBe(base.length);
        expect(sha(html)).toBe(base.sha256);
      });
    }
  }
});

describe("RS-2 본표 — 사례 1 김일감 전 칸 입력", () => {
  const c = () => deemed(res1(), 0, ID1);
  it("② 성명은 결과의 수증자, ③④⑤ = 수증자 주주 행(키 ki)의 값", () => {
    const x = c();
    expect(text(x, "rc-form-main-②")).toBe("김일감");
    expect(text(x, "rc-form-main-③")).toBe(RRN_KI);
    expect(text(x, "rc-form-main-④")).toBe("kim@example.test");
    expect(text(x, "rc-form-main-⑤")).toBe("서울 강남구");
    expect(text(x, "rc-form-main-donee-phone")).toBe("010-1111-2222");
  });
  it("수증자를 정배우로 바꾸면 ③④⑤는 정배우의 값(김일감의 값이 섞이지 않는다)", () => {
    const x = deemed(res1(), 1, ID1);
    expect(text(x, "rc-form-main-②")).toBe("정배우");
    expect(text(x, "rc-form-main-③")).toBe(RRN_JB);
    expect(text(x, "rc-form-main-④")).toBe("");
    expect(text(x, "rc-form-main-⑤")).toBe("");
  });
  it("⑥ 대표증여자 이름은 엔진 값 — ⑦⑧(+전화)만 입력(매출처 키 b)", () => {
    const x = c();
    expect(text(x, "rc-form-main-⑥")).toContain("강동");
    expect(text(x, "rc-form-main-⑦")).toBe(BIZ(4));
    expect(text(x, "rc-form-main-⑧")).toBe("경기 성남시");
    expect(text(x, "rc-form-main-provider-phone")).toBe("031-111-1111");
  });
  it("⑨⑩ 수혜법인 · ⑪ 법인구분(중소 자동) · ⑫~⑯ 세무대리인", () => {
    const x = c();
    expect(text(x, "rc-form-main-⑨")).toBe("㈜서울");
    expect(text(x, "rc-form-main-⑩")).toBe(BIZ(1));
    expect(text(x, "rc-form-main-⑪")).toContain("4.중소[○]");
    expect([text(x, "rc-form-main-⑫"), text(x, "rc-form-main-⑬"), text(x, "rc-form-main-⑭"), text(x, "rc-form-main-⑮"), text(x, "rc-form-main-⑯")]).toEqual([
      "세무법인 가나",
      BIZ(2),
      "M-77",
      "1970-01-01",
      "02-000-0000",
    ]);
  });
  it("세액·이익 칸은 입력 유무와 상관없이 같다(표시 전용)", () => {
    const a = c();
    const b = deemed(res1(), 0);
    for (const k of ["⑱-direct", "⑲-direct", "⑳-direct", "㉒-direct", "㉒-total"]) expect(text(a, `rc-form-main-${k}`)).toBe(text(b, `rc-form-main-${k}`));
  });
  it("입력이 있으면 「입력하지 않아 비워 두었습니다」 안내 대신 「입력한 칸만 적었습니다」 안내가 나온다", () => {
    const x = c();
    expect(text(x, "rc-form-main-notes")).not.toContain("입력하지 않아 비워 두었");
  });
});

describe("RS-3 본표 ⑪ Q-12 — 일반 규모는 고른 값, 비우면 빈칸", () => {
  it("사례 2 large + 「일반」 → 2.일반[○]", () => {
    expect(text(deemed(res2(), 0, ID2), "rc-form-main-⑪")).toBe("1.상호[ ], 2.일반[○], 3.중견[ ], 4.중소[ ]");
    expect(text(deemed(res2(), 0, rcIdentityOf({ ...ID2, largeCorpKind: "mutual" })), "rc-form-main-⑪")).toBe("1.상호[○], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
  });
  it("고르지 않으면 빈 칸 + 직접 표시 안내(자동 「일반」 금지)", () => {
    const x = deemed(res2(), 0, rcIdentityOf({ ...ID2, largeCorpKind: "" }));
    expect(text(x, "rc-form-main-⑪")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
    expect(text(x, "rc-form-main-notes")).toContain("일반 규모");
  });
  it("부표1 ⑤ 도 같은 값", () => {
    expect(text(deemed(res2(), 0, ID2), "rc-form-s1-⑤")).toBe("1.상호[ ], 2.일반[○], 3.중견[ ], 4.중소[ ]");
  });
});

describe("RS-4 부표1 — 가·나(㉠㉡)·다·라", () => {
  const c = () => deemed(res1(), 0, ID1);
  it("① 법인명 · ② 사업자번호 · ③ 소재지 · ④ 개시일 ~ 종료일", () => {
    const x = c();
    expect(text(x, "rc-form-s1-①")).toBe("㈜서울");
    expect(text(x, "rc-form-s1-②")).toBe(BIZ(1));
    expect(text(x, "rc-form-s1-③")).toBe("서울 중구 세종대로");
    expect(text(x, "rc-form-s1-④")).toBe("2025.01.01. ~ 2025.12.31.");
  });
  it("④ 개시일을 비우면 「~ 종료일」만(종료일−12개월로 되메우지 않는다)", () => {
    const x = deemed(res1(), 0, rcIdentityOf({ ...ID1, fiscalYearStart: "" }));
    expect(text(x, "rc-form-s1-④")).toBe("~ 2025.12.31.");
    expect(text(x, "rc-form-s1-④")).not.toContain("2025.01.01");
  });
  it("㉠ 전원 응답 — 「포함」 행만(김일감·정배우·강남), ⑦ 번호 · ⑧ 관계, ⑨ 계 75.00%", () => {
    const x = c();
    expect(all(x, /^rc-form-s1-row\d+-⑥$/).filter(Boolean)).toEqual(["김일감", "정배우", "강남"]);
    expect(text(x, "rc-form-s1-row0-⑦")).toBe(RRN_KI);
    expect(text(x, "rc-form-s1-row0-⑧")).toBe("본인");
    expect(text(x, "rc-form-s1-row1-⑦")).toBe(RRN_JB);
    expect(text(x, "rc-form-s1-row1-⑧")).toBe("처");
    expect(text(x, "rc-form-s1-row2-⑦")).toBe(BIZ(3));
    expect(text(x, "rc-form-s1-sum-⑨")).toBe("75.00%");
    expect(exists(x, "rc-form-s1-maxholder-note")).toBe(false);
  });
  it("㉠ 일부만 응답(partial) — 「포함」 행만 보이고 ⑨ 계는 비운다 + 안내", () => {
    const x = deemed(res1(), 0, rcIdentityOf({ parties: { ki: P(RRN_KI, "본인", "yes") } }));
    expect(all(x, /^rc-form-s1-row\d+-⑥$/).filter(Boolean)).toEqual(["김일감"]);
    expect(text(x, "rc-form-s1-sum-⑨")).toBe("");
    expect(text(x, "rc-form-s1-maxholder-note")).toContain("일부 주주만 응답해 계를 적지 않았습니다");
  });
  it("㉠ 응답이 하나도 없으면 후보 전체(PR-3 표시) + 계 없음 + 응답 안내 없음", () => {
    const x = deemed(res1(), 0, rcIdentityOf({ beneficiaryName: "㈜서울" }));
    expect(all(x, /^rc-form-s1-row\d+-⑥$/).filter(Boolean)).toEqual(["김일감", "정배우", "박기타", "강남", "동작"]);
    expect(text(x, "rc-form-s1-sum-⑨")).toBe("");
    expect(exists(x, "rc-form-s1-maxholder-note")).toBe(false);
  });
  it("㉢ 지배주주는 엔진 판정 그대로 — 김일감을 「포함 안 함」으로 해도 같다", () => {
    const flipped = rcIdentityOf({ ...ID1, parties: { ...ID1.parties, ki: { ...ID1.parties.ki, maxHolder: "no" } } });
    expect(text(deemed(res1(), 0, flipped), "rc-form-s1-㉢")).toBe("김일감");
    expect(text(c(), "rc-form-s1-㉢")).toBe("김일감");
  });
  it("㉡ 간접출자법인 사업자번호(⑪ 칸) · ⑭ 주민번호(주주 키)", () => {
    const x = c();
    expect(text(x, "rc-form-s1-⑪-bizno")).toContain(BIZ(3));
    expect(all(x, /^rc-form-s1-ind\d+-⑭$/).filter(Boolean)).toEqual([RRN_KI, RRN_JB]);
  });
  it("다 ⑱ 주민번호 · ⑲ 관계(첫 줄은 서식 고정 「지배주주」)", () => {
    const x = c();
    expect(text(x, "rc-form-s1-donee0-⑱")).toBe(RRN_KI);
    expect(text(x, "rc-form-s1-donee0-⑲")).toBe("지배주주");
    expect(text(x, "rc-form-s1-donee1-⑱")).toBe(RRN_JB);
    expect(text(x, "rc-form-s1-donee1-⑲")).toBe("처");
  });
  it("라 ㉕ 사업자번호 · ㉖ 유형 = 대표증여자(강동) 매출처의 값", () => {
    const x = c();
    expect(text(x, "rc-form-s1-㉕")).toBe(BIZ(4));
    expect(text(x, "rc-form-s1-㉖")).toBe("6호");
  });
  it("전 칸 입력이면 「비워 둔 칸」 안내가 없다 · 일부면 남은 종류만 나온다(입력하지 않아)", () => {
    expect(exists(c(), "rc-form-s1-missing-note")).toBe(false);
    const x = deemed(res1(), 0, rcIdentityOf({ ...ID1, fiscalYearStart: "" }));
    const note = text(x, "rc-form-s1-missing-note") ?? "";
    expect(note).toContain("개시일");
    expect(note).not.toContain("관계");
    expect(note).not.toContain("입력하지 않아 비워 두었");
  });
});

describe("RS-5 부표2·3·4 — 번호·관계·특수관계유형", () => {
  const c = () => deemed(res1(), 0, ID1);
  it("부표2 ⑭ 주민번호(주주 key) · 법인 사업자번호(노드 key)", () => {
    const x = c();
    expect(all(x, /^rc-form-s2-\d+-blk\d+-row\d+-⑭$/)).toContain(RRN_KI);
    expect(all(x, /^rc-form-s2-\d+-blk\d+-row\d+-⑭$/)).toContain(RRN_JB);
    expect(all(x, /^rc-form-s2-\d+-blk\d+-⑪-bizno$/).join("|")).toContain(BIZ(3));
  });
  it("부표3 ④ 주민번호 · 법인 사업자번호 · ㉔ 관계(첫 줄 「지배주주」 고정, 둘째 줄부터 입력)", () => {
    const x = c();
    expect(all(x, /^rc-form-s3-\d+-blk\d+-row\d+-④$/)).toEqual(expect.arrayContaining([RRN_KI, RRN_JB]));
    expect(all(x, /^rc-form-s3-\d+-blk\d+-①-bizno$/).join("|")).toContain(BIZ(3));
    const rel = all(x, /^rc-form-s3-\d+-sum\d+-㉔$/);
    expect(rel).toContain("지배주주");
    expect(rel).toContain("처");
  });
  it("부표4 ② 사업자번호 · ③ 특수관계유형은 매출처 key로(강남=6호 · 강동=6호 · 강서=7호) · ⑭ 대표증여자(강동) 번호", () => {
    const x = c();
    expect(text(x, "rc-form-s4-0-row0-②")).toBe(BIZ(5));
    expect(text(x, "rc-form-s4-0-row0-③")).toBe("6호");
    expect(text(x, "rc-form-s4-0-row1-②")).toBe(BIZ(4));
    expect(text(x, "rc-form-s4-0-row1-③")).toBe("6호");
    expect(text(x, "rc-form-s4-0-row2-②")).toBe(BIZ(6));
    expect(text(x, "rc-form-s4-0-row2-③")).toBe("7호");
    expect(text(x, "rc-form-s4-0-14")).toBe(BIZ(4));
  });
  it("사례 2: 순천만 입력 — 입력 없는 매출처 칸은 비어 있다(특수관계유형 자동 도출 없음)", () => {
    const x = deemed(res2(), 0, ID2);
    const rows = all(x, /^rc-form-s4-0-row\d+-③$/);
    expect(rows.filter(Boolean)).toEqual(["7호"]);
  });
});

describe("RS-6 부표5 가 ①②④⑤ Q-13 — 채우고, 맞지 않으면 안내만", () => {
  const stmt = (s: Partial<RelatedCorpIdentity["statement"]>) =>
    rcIdentityOf({ ...ID2, statement: { operatingIncome: "", adjustPlus: "", adjustMinus: "", taxComputed: "", taxCredits: "", ...s } });
  const three = 25_600_000_000;
  const six = 4_360_000_000;
  it("입력이 없으면 ①②④⑤ 빈칸 + 「입력하지 않아」 안내", () => {
    const x = deemed(res2(), 0);
    expect(text(x, "rc-form-s5-0-①")).toBe("");
    expect(text(x, "rc-form-s5-note")).toContain("입력하지 않아");
  });
  it("맞는 입력은 칸만 채운다 · 안내 없음 · ③⑥은 엔진 입력값 그대로", () => {
    const x = deemed(res2(), 0, stmt({ operatingIncome: String(three - 100), adjustPlus: "150", adjustMinus: "50", taxComputed: String(six + 7), taxCredits: "7" }));
    expect(text(x, "rc-form-s5-0-①")).toBe((three - 100).toLocaleString("ko-KR"));
    expect(text(x, "rc-form-s5-0-②+")).toBe("150");
    expect(text(x, "rc-form-s5-0-②−")).toBe("50");
    expect(text(x, "rc-form-s5-0-④")).toBe((six + 7).toLocaleString("ko-KR"));
    expect(text(x, "rc-form-s5-0-⑤")).toBe("7");
    expect(text(x, "rc-form-s5-0-③")).toBe(three.toLocaleString("ko-KR"));
    expect(text(x, "rc-form-s5-0-⑥")).toBe(six.toLocaleString("ko-KR"));
    expect(exists(x, "rc-form-s5-0-income-mismatch")).toBe(false);
    expect(exists(x, "rc-form-s5-0-tax-mismatch")).toBe(false);
  });
  it("①+②(+)−②(−) ≠ ③ → 차단 없이 안내(기대값·엔진값 표시) — ③ 칸은 그대로", () => {
    const x = deemed(res2(), 0, stmt({ operatingIncome: String(three - 100), adjustPlus: "50", adjustMinus: "150" }));
    const note = text(x, "rc-form-s5-0-income-mismatch") ?? "";
    expect(note).toContain((three - 200).toLocaleString("ko-KR"));
    expect(note).toContain(three.toLocaleString("ko-KR"));
    expect(text(x, "rc-form-s5-0-③")).toBe(three.toLocaleString("ko-KR"));
    expect(exists(x, "rc-form-s5-0-tax-mismatch")).toBe(false);
  });
  it("④−⑤ ≠ ⑥ → 안내", () => {
    const x = deemed(res2(), 0, stmt({ taxComputed: String(six + 10), taxCredits: "3" }));
    const note = text(x, "rc-form-s5-0-tax-mismatch") ?? "";
    expect(note).toContain((six + 7).toLocaleString("ko-KR"));
    expect(note).toContain(six.toLocaleString("ko-KR"));
    expect(exists(x, "rc-form-s5-0-income-mismatch")).toBe(false);
  });
  it("일부만 입력(① 만)이면 판정하지 않는다 — ③을 ①로 역산하지 않는다", () => {
    const x = deemed(res2(), 0, stmt({ operatingIncome: "123" }));
    expect(text(x, "rc-form-s5-0-①")).toBe("123");
    expect(exists(x, "rc-form-s5-0-income-mismatch")).toBe(false);
    expect(text(x, "rc-form-s5-0-③")).toBe(three.toLocaleString("ko-KR"));
  });
  it("영업손실(음수 ①)·0 입력 보존", () => {
    const x = deemed(res2(), 0, stmt({ operatingIncome: "-5000", adjustPlus: "0", adjustMinus: "0" }));
    expect(text(x, "rc-form-s5-0-①")).toBe("-5,000");
    expect(text(x, "rc-form-s5-0-②+")).toBe("0");
  });
  it("시트가 여럿(사례 2는 3장)이어도 같은 값", () => {
    const x = deemed(res2(), 0, stmt({ operatingIncome: "10", adjustPlus: "0", adjustMinus: "0" }));
    expect(all(x, /^rc-form-s5-\d+-①$/)).toEqual(["10", "10", "10"]);
  });
});

describe("RS-7 동명 수증자 ambiguous — ③④⑤ 빈칸 + 안내", () => {
  it("수증자 이름이 같은 후보가 둘이면 어느 주주 항목인지 정할 수 없어 비운다", () => {
    const input = bookCase1();
    const dup = calcRelatedCorpGift({ ...input, shareholders: input.shareholders.map((s) => (s.id === "jb" ? { ...s, name: "김일감" } : s)) }) as DeemedGiftResult;
    const x = deemed(dup, 0, ID1);
    expect(text(x, "rc-form-main-③")).toBe("");
    expect(text(x, "rc-form-main-④")).toBe("");
    expect(text(x, "rc-form-main-⑤")).toBe("");
    expect(text(x, "rc-form-main-note-donee-ambiguous")).toContain("같은 이름");
    // 동명이 아니면 안내가 없다
    expect(exists(deemed(res1(), 0, ID1), "rc-form-main-note-donee-ambiguous")).toBe(false);
  });
});

describe("RS-8 연결 — 증여의제 결과는 form.rcIdentity, 증여세 결과는 item.relatedCorpIdentity", () => {
  it("DeemedGiftResultView에 rcIdentity를 주면 서식 카드가 채워진다(없으면 PR-3 화면)", () => {
    const r = res1();
    const withId = render(<DeemedGiftResultView result={r} onToGiftTax={() => {}} selectedDoneeIndex={0} onSelectDonee={() => {}} rcIdentity={ID1} />).container;
    expect(text(withId, "rc-form-main-③")).toBe(RRN_KI);
    cleanup();
    const without = render(<DeemedGiftResultView result={r} onToGiftTax={() => {}} selectedDoneeIndex={0} onSelectDonee={() => {}} />).container;
    expect(text(without, "rc-form-main-③")).toBe("");
  });
  it("증여세 결과: 이관 항목의 relatedCorpIdentity가 서식을 채우고, 세액 칸(㉓~㉝)·Q-6 가드는 불변", () => {
    const item = carried(res1(), 0, ID1);
    expect(item.relatedCorpIdentity).toBeTruthy();
    const x = gift(item);
    expect(text(x, "rc-form-main-③")).toBe(RRN_KI);
    expect(text(x, "rc-form-main-⑨")).toBe("㈜서울");
    expect(text(x, "rc-form-s1-④")).toBe("2025.01.01. ~ 2025.12.31.");
    expect(text(x, "rc-form-main-㉚")).toBe("2,828,520");
    // Q-6: 이관 금액을 바꾸면 세액 칸 빈칸 + 안내 — 인적사항은 그대로
    const changed = { ...item, marketValue: 30_000_000 };
    const y = gift(changed);
    expect(text(y, "rc-form-main-㉚")).toBe("");
    expect(text(y, "rc-form-main-notes")).toContain("금액을 바꿔");
    expect(text(y, "rc-form-main-③")).toBe(RRN_KI);
  });
  it("옛 이관 항목(relatedCorpIdentity 없음)은 PR-3 화면 그대로", () => {
    const item = carried(res1(), 0);
    expect(item.relatedCorpIdentity).toBeUndefined();
    expect(text(gift(item), "rc-form-main-③")).toBe("");
  });
  it("JSON 왕복(이력·sessionStorage 이관)을 거친 identity도 같은 화면", () => {
    const rt = JSON.parse(JSON.stringify(ID1)) as RelatedCorpIdentity;
    expect(deemed(res1(), 0, rt).innerHTML).toBe(deemed(res1(), 0, ID1).innerHTML);
  });
});
