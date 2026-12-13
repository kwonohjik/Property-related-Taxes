/**
 * §45의3 별지 제10호의3서식(PR-4) — 표시 전용 입력(인적사항·번호·관계 라벨·특수관계유형·법인구분·부표5 ①②④⑤)의 모델·흐름·경계.
 *   폼 상태(rcIdentity) → 이관 항목(EstateItem.relatedCorpIdentity) → 증여세 API 몸체(떼어 냄) → 별지 파생 모델(`deriveRcBesshi(result, idx, identity)`).
 * 핵심 불변
 *   ① 입력이 없으면 PR-3까지의 출력과 byte 동일(회귀 0 — `_fixtures/rc-besshi-pr3-baseline.json`)
 *   ② 입력하면 해당 칸이 채워지고 `schedule1.missingInputs`가 채워진 만큼 줄어든다(빈 칸을 다른 값으로 되메우지 않는다 — 자동 안분 fallback 금지)
 *   ③ 지배주주(㉢)·대표증여자·증여의제이익은 엔진 값 그대로 — 입력으로 덮어쓰지 않는다
 *   ④ 주민등록번호 등은 서버로 가지 않는다(요청 본문·계산 입력 모두) · Zod는 이 키를 모른다(strip — 의도)
 * 14동기화 지점 중 ⑨~⑭(Zod·body spread·Route)는 새 계산 입력이 없어 「해당 없음(의도)」 — ④·⑫는 이 파일이 anchor로 고정한다.
 */
import { describe, it, expect } from "vitest";
import baseline from "./_fixtures/rc-besshi-pr3-baseline.json";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { deriveRcBesshi } from "@/lib/calc/gift-deemed-rc-besshi";
import { hasRcBesshiForm, rcCorpKindText, rcIdentityCarry, withoutRcForm, withoutRcIdentity } from "@/lib/calc/gift-deemed-rc-form";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import {
  EMPTY_RC_IDENTITY,
  isRcIdentityEmpty,
  rcCorpKindOf,
  rcIdentityOf,
  rcSpecialRelationText,
} from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;

const RRN_KI = "800101-1234567";
const RRN_JB = "820202-2345678";
const BIZ = (n: number) => `${n}${n}${n}-11-1111${n}`;
const full = (p: Partial<RelatedCorpIdentity>): RelatedCorpIdentity => rcIdentityOf(p);

/** 책자 사례 1 — 김일감(ki)·정배우(jb)·박기타(pk)·㈜강남(gn)·㈜동작(dj) / 매출처 강남(a)·강동(b)·강서(c)·강북(d) — 모든 칸 입력 */
const ID1: RelatedCorpIdentity = full({
  beneficiaryName: "㈜서울",
  beneficiaryBizNo: BIZ(1),
  beneficiaryAddress: "서울 중구 세종대로",
  fiscalYearStart: "2025-01-01",
  agentName: "세무법인 가나",
  agentBizNo: BIZ(2),
  agentMgmtNo: "M-77",
  agentBirthDate: "1970-01-01",
  agentPhone: "02-000-0000",
  largeCorpKind: "mutual", // 사례 1은 중소 — 무시되어야 한다
  parties: {
    ki: { idNo: RRN_KI, relationLabel: "본인", maxHolder: "yes", email: "kim@example.test", address: "서울 강남구", phone: "010-1111-2222" },
    jb: { idNo: RRN_JB, relationLabel: "처", maxHolder: "yes", email: "", address: "", phone: "" },
    pk: { idNo: "", relationLabel: "", maxHolder: "no", email: "", address: "", phone: "" },
    gn: { idNo: BIZ(3), relationLabel: "특수관계", maxHolder: "yes", email: "", address: "", phone: "" },
    dj: { idNo: "", relationLabel: "", maxHolder: "no", email: "", address: "", phone: "" },
  },
  partners: {
    b: { bizNo: BIZ(4), address: "경기 성남시", phone: "031-111-1111", specialRelation: "6" },
    a: { bizNo: BIZ(5), address: "", phone: "", specialRelation: "6" },
    c: { bizNo: BIZ(6), address: "", phone: "", specialRelation: "7" },
  },
});

/** 책자 사례 2 — 김납세(kn)·김자녀(kj)·㈜군산(gs)·㈜남원(nw)·나주(nj) / 매출처 군산(gsP)·남원(nwP)·전주(jjP)·순천(scP)·해남(hnP) */
const ID2: RelatedCorpIdentity = full({
  beneficiaryName: "㈜광주",
  largeCorpKind: "general",
  parties: {
    kn: { idNo: "700101-1000000", relationLabel: "본인", maxHolder: "yes", email: "", address: "", phone: "" },
    kj: { idNo: "000101-3000000", relationLabel: "자", maxHolder: "", email: "", address: "", phone: "" },
  },
  partners: { scP: { bizNo: BIZ(7), address: "전남 순천시", phone: "", specialRelation: "7" } },
});

const m1 = (idx: number, id?: RelatedCorpIdentity | null) => deriveRcBesshi(res1(), idx, id);
const m2 = (idx: number, id?: RelatedCorpIdentity | null) => deriveRcBesshi(res2(), idx, id);

describe("RI-1 입력이 없으면 PR-3까지의 출력과 byte 동일 (회귀 0)", () => {
  const cases: [string, DeemedGiftResult, number][] = [
    ["case1-0", res1(), 0],
    ["case1-1", res1(), 1],
    ["case2-0", res2(), 0],
  ];
  for (const [key, res, idx] of cases) {
    const expected = (baseline as Record<string, unknown>)[key];
    it(`${key}: identity 인자 없음 · null · EMPTY · 빈 부분 객체 모두 PR-3 기준선과 같다`, () => {
      for (const arg of [undefined, null, EMPTY_RC_IDENTITY, rcIdentityOf({}), rcIdentityOf({ parties: { ki: { idNo: "  ", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" } } })]) {
        expect(JSON.parse(JSON.stringify(deriveRcBesshi(res, idx, arg as never)))).toEqual(expected);
      }
    });
  }
  it("기준선은 PR-3 missingInputs 6종을 모두 가진다", () => {
    expect((baseline["case1-0"] as { schedule1: { missingInputs: string[] } }).schedule1.missingInputs).toEqual([
      "max_holder_flag", "relation_label", "corp_identity", "business_number", "fiscal_year_start", "donor_type",
    ]);
  });
});

describe("RI-2 사례 1 전 칸 입력 — 본표", () => {
  it("③④⑤ = 선택 수증자의 주주 항목(수증자를 바꿔도 다른 사람 값이 섞이지 않는다)", () => {
    const a = m1(0, ID1).identity;
    expect(a?.donee).toMatchObject({ key: "ki", idNo: RRN_KI, email: "kim@example.test", address: "서울 강남구", phone: "010-1111-2222" });
    const b = m1(1, ID1).identity;
    expect(b?.donee.key).toBe("jb");
    expect(b?.donee.idNo).toBe(RRN_JB);
    expect(b?.donee.email).toBeUndefined();
    expect(b?.donee.address).toBeUndefined();
  });
  it("⑥ 대표증여자 이름은 엔진 값(㈜강동) — 입력은 ⑦⑧만 채운다", () => {
    const id = m1(0, ID1).identity;
    expect(id?.provider).toEqual([{ name: "강동", bizNo: BIZ(4), address: "경기 성남시", phone: "031-111-1111" }]);
    expect(m1(0, ID1).donor?.representativeNames).toEqual(["강동"]);
  });
  it("⑨⑩ 수혜법인 · ⑫~⑯ 세무대리인", () => {
    const id = m1(0, ID1).identity;
    expect(id?.beneficiary).toEqual({ name: "㈜서울", bizNo: BIZ(1) });
    expect(id?.agent).toEqual({ name: "세무법인 가나", bizNo: BIZ(2), mgmtNo: "M-77", birthDate: "1970-01-01", phone: "02-000-0000" });
  });
  it("⑪ 법인구분 — 중소(small)는 기업규모에서 자동(large 입력 「상호」는 무시)", () => {
    expect(m1(0).enterpriseSize).toBe("small");
    expect(m1(0, ID1).identity?.corpKind).toBe("sme");
    expect(m1(0, ID1).schedule1?.corpKind).toBe("sme");
  });
});

describe("RI-3 법인구분 Q-12 — large는 일반/상호 선택, 비우면 빈칸, 자동 「일반」 금지", () => {
  it("사례 2(large): 일반·상호·빈값", () => {
    expect(m2(0, full({ ...ID2, largeCorpKind: "general" })).identity?.corpKind).toBe("general");
    expect(m2(0, full({ ...ID2, largeCorpKind: "mutual" })).identity?.corpKind).toBe("mutual");
    const blank = m2(0, full({ ...ID2, largeCorpKind: "" }));
    expect(m2(0).enterpriseSize).toBe("large");
    expect(blank.identity?.corpKind).toBe("");
    expect(blank.schedule1?.corpKind).toBeUndefined();
  });
  it("rcCorpKindOf · rcCorpKindText(size, large) — 규모 미상은 빈칸", () => {
    expect(rcCorpKindOf("medium", "mutual")).toBe("midsize");
    expect(rcCorpKindOf("large", "")).toBe("");
    expect(rcCorpKindOf(undefined, "general")).toBe("");
    expect(rcCorpKindText("large")).toContain("2.일반[ ]");
    expect(rcCorpKindText("large", "general")).toContain("2.일반[○]");
    expect(rcCorpKindText("large", "mutual")).toContain("1.상호[○]");
    expect(rcCorpKindText("small", "mutual")).toContain("4.중소[○]");
  });
});

describe("RI-4 부표1 — 채움과 missingInputs 감소", () => {
  const s1 = m1(0, ID1).schedule1!;
  it("①②③④⑤", () => {
    expect(s1.beneficiary).toEqual({ name: "㈜서울", bizNo: BIZ(1), address: "서울 중구 세종대로" });
    expect(s1.fiscalYearStart).toBe("2025-01-01");
    expect(s1.fiscalYearEnd).toBe("2025-12-31");
  });
  it("전 칸 입력이면 missingInputs가 비어 있다", () => {
    expect(s1.missingInputs).toEqual([]);
  });
  it("㉠ 최대주주등 — 전원 응답하면 「포함」 행만, ⑨ 계 = 그 행의 지분율 합(30+10+35 = 75%)", () => {
    expect(s1.maxHolders?.status).toBe("complete");
    expect(s1.maxHolders?.rows.map((r) => r.name)).toEqual(["김일감", "정배우", "강남"]);
    expect(s1.maxHolders?.total?.pct2).toBe("75.00");
    expect(s1.maxHolders?.rows.map((r) => [r.idNo, r.relationLabel])).toEqual([[RRN_KI, "본인"], [RRN_JB, "처"], [BIZ(3), "특수관계"]]);
    // 후보 전체(holders)는 그대로 — 박기타·동작은 「포함 안 함」으로 표 밖
    expect(s1.holders.map((h) => h.name)).toEqual(["김일감", "정배우", "박기타", "강남", "동작"]);
    expect(s1.holders.find((h) => h.name === "박기타")?.included).toBe(false);
  });
  it("㉡ 간접출자법인 사업자번호 · 다 ⑱⑲", () => {
    expect(s1.indirect.corpBizNo).toBe(BIZ(3));
    expect(s1.donees.map((d) => [d.name, d.idNo, d.relationLabel])).toEqual([["김일감", RRN_KI, "본인"], ["정배우", RRN_JB, "처"]]);
  });
  it("㉔㉕㉖ 대표증여자 사업자번호·유형(대표증여자 매출처의 값)", () => {
    expect(s1.donor.names).toEqual(["강동"]);
    expect(s1.donor.partners).toEqual([{ name: "강동", bizNo: BIZ(4), specialRelation: "6" }]);
  });
  it("㉢ 지배주주는 엔진 판정 그대로 — 입력으로 덮어쓰지 않는다(김일감을 「포함 안 함」으로 해도 같다)", () => {
    const flipped = full({ ...ID1, parties: { ...ID1.parties, ki: { ...ID1.parties.ki, maxHolder: "no" } } });
    const base = (baseline["case1-0"] as { schedule1: { controller: unknown } }).schedule1.controller;
    expect(JSON.parse(JSON.stringify(m1(0, flipped).schedule1!.controller))).toEqual(base);
    expect(m1(0, ID1).schedule1!.controller.name).toBe("김일감");
  });
});

describe("RI-5 missingInputs — 칸 하나를 비우면 그 종류만 다시 나온다 (일부만 채우면 줄지 않는다)", () => {
  const without = (patch: (x: RelatedCorpIdentity) => void): string[] => {
    const x = rcIdentityOf(JSON.parse(JSON.stringify(ID1)));
    patch(x);
    return m1(0, x).schedule1!.missingInputs;
  };
  it("개시일 → fiscal_year_start", () => expect(without((x) => { x.fiscalYearStart = ""; })).toEqual(["fiscal_year_start"]));
  it("수혜법인 소재지 → corp_identity", () => expect(without((x) => { x.beneficiaryAddress = ""; })).toEqual(["corp_identity"]));
  it("㉠ 한 명 미응답 → max_holder_flag", () => expect(without((x) => { x.parties.dj.maxHolder = ""; })).toEqual(["max_holder_flag"]));
  it("대표증여자 유형 → donor_type", () => expect(without((x) => { x.partners.b.specialRelation = ""; })).toEqual(["donor_type"]));
  it("㉠ 행 관계 라벨 하나 → relation_label", () => expect(without((x) => { x.parties.jb.relationLabel = ""; })).toEqual(["relation_label"]));
  it("대표증여자 사업자번호 → business_number", () => expect(without((x) => { x.partners.b.bizNo = ""; })).toEqual(["business_number"]));
  it("다 ⑱ 수증자 주민번호 하나 → business_number", () => expect(without((x) => { x.parties.jb.idNo = ""; })).toEqual(["business_number"]));
  it("부분 입력(수혜법인 이름만)은 corp_identity가 그대로 남는다", () => {
    const only = m1(0, full({ beneficiaryName: "㈜서울" })).schedule1!.missingInputs;
    expect(only).toContain("corp_identity");
    expect(only).toHaveLength(6);
  });
});

describe("RI-6 ㉠ 부분 응답이면 ⑨ 계를 만들지 않는다 (부분 합계는 거짓)", () => {
  it("한 명만 「포함」 — status partial · total 없음 · 미응답 인원 수", () => {
    const s1 = m1(0, full({ parties: { ki: { ...ID1.parties.ki } } })).schedule1!;
    expect(s1.maxHolders?.status).toBe("partial");
    expect(s1.maxHolders?.total).toBeUndefined();
    expect(s1.maxHolders?.rows.map((r) => r.name)).toEqual(["김일감"]);
    expect(s1.maxHolders?.undecided).toBe(4);
    expect(s1.missingInputs).toContain("max_holder_flag");
  });
  it("응답이 하나도 없으면 maxHolders 자체가 없다(후보 전체 표시 — PR-3와 같다)", () => {
    expect(m1(0, full({ beneficiaryName: "㈜서울" })).schedule1!.maxHolders).toBeUndefined();
  });
  it("사례 2 — 김납세만 「포함」(partial): 계 없음", () => {
    const s1 = m2(0, ID2).schedule1!;
    expect(s1.maxHolders?.status).toBe("partial");
    expect(s1.maxHolders?.total).toBeUndefined();
  });
});

describe("RI-7 개시일 — 비우면 「~ 종료일」만, 종료일−12개월로 되메우지 않는다", () => {
  it("사례 2 입력(개시일 없음): fiscalYearStart 없음 · fiscalYearEnd 그대로", () => {
    const s1 = m2(0, ID2).schedule1!;
    expect(s1.fiscalYearStart).toBeUndefined();
    expect(s1.fiscalYearEnd).toBe("2025-12-31");
    expect(s1.missingInputs).toContain("fiscal_year_start");
  });
  it("형식이 다른 값(2025/01/01)은 빈칸으로 본다", () => {
    expect(m1(0, full({ ...ID1, fiscalYearStart: "2025/01/01" })).schedule1!.fiscalYearStart).toBeUndefined();
  });
});

describe("RI-8 부표4 — ② 사업자번호·③ 특수관계유형은 매출처 id 키로 매핑", () => {
  const rows = m1(0, ID1).sheets[0].schedule4!.rows;
  it("강남(a)=6호 · 강동(b)=6호 · 강서(c)=7호 — 입력 순서가 아니라 key로 대응", () => {
    expect(rows.map((r) => [r.partnerName, r.bizNo, r.specialRelation])).toEqual([
      ["강남", BIZ(5), "6"],
      ["강동", BIZ(4), "6"],
      ["강서", BIZ(6), "7"],
    ]);
  });
  it("⑭ 대표증여자 사업자번호 = 대표(강동)의 값", () => {
    expect(m1(0, ID1).sheets[0].schedule4!.representative.bizNos).toEqual([BIZ(4)]);
  });
  it("입력이 없는 매출처는 칸이 비어 있다(특수관계유형 자동 도출 없음)", () => {
    const r = m2(0, ID2).sheets[0].schedule4!.rows;
    expect(r.every((x) => x.specialRelation === undefined || x.partnerName === "순천")).toBe(true);
    expect(r.find((x) => x.partnerName === "순천")?.specialRelation).toBe("7");
    expect(r.find((x) => x.partnerName === "군산")?.bizNo).toBeUndefined();
  });
  it("rcSpecialRelationText", () => {
    expect(rcSpecialRelationText("6")).toBe("6호");
    expect(rcSpecialRelationText("")).toBe("");
  });
});

describe("RI-9 부표2·3 번호·관계 라벨 — 노드·주주 key로 매핑", () => {
  it("부표2: 1차 법인(강남) 사업자번호 · 주주 행 주민번호", () => {
    const sh = m1(0, ID1).schedule2!.sheets.find((s) => s.corpName === "강남")!;
    expect(sh.corpBizNo).toBe(BIZ(3));
    expect(sh.blocks[0].rows.map((r) => [r.name, r.idNo])).toEqual([["김일감", RRN_KI], ["정배우", RRN_JB]]);
    // 동작은 번호 미입력 — 빈칸
    expect(m1(0, ID1).schedule2!.sheets.find((s) => s.corpName === "동작")!.corpBizNo).toBeUndefined();
  });
  it("부표3: 주주 행 주민번호 · ㉔ 관계(지배주주 첫 줄은 서식 고정)", () => {
    const sh = m1(0, ID1).schedule3!.sheets.find((s) => s.corpName === "강남")!;
    expect(sh.corpBizNo).toBe(BIZ(3));
    expect(sh.blocks[0].rows.map((r) => r.idNo)).toEqual([RRN_KI, RRN_JB]);
    expect(sh.sums.map((s) => [s.name, s.relationLabel])).toEqual([["김일감", "본인"], ["정배우", "처"]]);
  });
});

describe("RI-10 부표5 ①②④⑤ Q-13 — 채우고, 맞지 않으면 안내만(차단·자동 정정 없음)", () => {
  const sheet = (statement: Partial<RelatedCorpIdentity["statement"]>) => m2(0, full({ ...ID2, statement: { operatingIncome: "", adjustPlus: "", adjustMinus: "", taxComputed: "", taxCredits: "", ...statement } })).sheets[0].schedule5;
  const base = m2(0).sheets[0].schedule5.head; // ③ = operatingIncomeAdjusted · ⑥ = corporateTaxNet
  const three = base.operatingIncomeAdjusted;
  const six = base.corporateTaxNet;

  it("입력이 없으면 statement가 없다", () => {
    expect(m2(0).sheets[0].schedule5.statement).toBeUndefined();
    expect(sheet({}).statement).toBeUndefined();
  });
  it("①+(+)−(−) = ③이고 ④−⑤ = ⑥이면 칸을 채우고 mismatch 없음", () => {
    const st = sheet({ operatingIncome: String(three - 100), adjustPlus: "150", adjustMinus: "50", taxComputed: String(six + 7), taxCredits: "7" }).statement!;
    expect(st).toMatchObject({ operatingIncome: three - 100, adjustPlus: 150, adjustMinus: 50, taxComputed: six + 7, taxCredits: 7 });
    expect(st.incomeMismatch).toBeUndefined();
    expect(st.taxMismatch).toBeUndefined();
  });
  it("① 부호: (+)를 (−)로 바꿔 넣으면 ①±②≠③ — expected는 ①+(+)−(−)", () => {
    const st = sheet({ operatingIncome: String(three - 100), adjustPlus: "50", adjustMinus: "150" }).statement!;
    expect(st.incomeMismatch).toEqual({ expected: three - 200, engine: three });
    expect(st.taxMismatch).toBeUndefined();
  });
  it("④−⑤≠⑥ — engine은 ⑥(엔진 입력값) 그대로", () => {
    const st = sheet({ taxComputed: String(six + 10), taxCredits: "3" }).statement!;
    expect(st.taxMismatch).toEqual({ expected: six + 7, engine: six });
    expect(st.incomeMismatch).toBeUndefined();
  });
  it("③·⑥ 표시값은 엔진 입력 그대로(입력으로 덮어쓰지 않는다)", () => {
    const s = sheet({ operatingIncome: "1", adjustPlus: "0", adjustMinus: "0", taxComputed: "9", taxCredits: "0" });
    expect(s.head.operatingIncomeAdjusted).toBe(three);
    expect(s.head.corporateTaxNet).toBe(six);
  });
  it("일부만 입력하면(① 만, ④ 만) 채우기만 하고 판정하지 않는다 — ①에서 ③을 역산하지 않는다", () => {
    const st = sheet({ operatingIncome: "123", taxComputed: "456" }).statement!;
    expect(st.operatingIncome).toBe(123);
    expect(st.taxComputed).toBe(456);
    expect(st.incomeMismatch).toBeUndefined();
    expect(st.taxMismatch).toBeUndefined();
    expect(st.adjustPlus).toBeUndefined();
  });
  it("영업손실(음수 ①)·0 입력 보존", () => {
    const st = sheet({ operatingIncome: "-5,000", adjustPlus: "0", adjustMinus: "0" }).statement!;
    expect(st.operatingIncome).toBe(-5000);
    expect(st.adjustPlus).toBe(0);
  });
  it("시트가 여럿(사례 2 = 3장)이어도 모든 시트가 같은 statement를 가진다", () => {
    const m = m2(0, full({ ...ID2, statement: { operatingIncome: "10", adjustPlus: "0", adjustMinus: "0", taxComputed: "", taxCredits: "" } }));
    expect(m.sheets).toHaveLength(3);
    expect(new Set(m.sheets.map((s) => JSON.stringify(s.schedule5.statement))).size).toBe(1);
    expect(m.sheets[0].schedule5.statement?.operatingIncome).toBe(10);
  });
});

describe("RI-11 JSON 왕복 — 이력(IndexedDB)·sessionStorage 이관을 거쳐도 같은 모델", () => {
  it("슬림 + identity를 JSON으로 왕복한 뒤 파생이 같다", () => {
    const r = res1();
    const direct = deriveRcBesshi(r, 0, ID1);
    const viaJson = deriveRcBesshi(JSON.parse(JSON.stringify(r)), 0, JSON.parse(JSON.stringify(ID1)));
    expect(JSON.parse(JSON.stringify(viaJson))).toEqual(JSON.parse(JSON.stringify(direct)));
  });
  it("rcIdentityOf — 원본·EMPTY를 오염시키지 않고 부분 party를 보정한다", () => {
    const a = rcIdentityOf(undefined);
    a.parties.x = { idNo: "1", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" };
    a.statement.operatingIncome = "9";
    expect(EMPTY_RC_IDENTITY.parties).toEqual({});
    expect(EMPTY_RC_IDENTITY.statement.operatingIncome).toBe("");
    const b = rcIdentityOf({ parties: { k: { idNo: "z" } as never } });
    expect(b.parties.k).toEqual({ idNo: "z", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" });
  });
  it("isRcIdentityEmpty — 공백·빈 항목만이면 비었다", () => {
    expect(isRcIdentityEmpty(undefined)).toBe(true);
    expect(isRcIdentityEmpty({ beneficiaryName: "  " })).toBe(true);
    expect(isRcIdentityEmpty({ partners: { a: { bizNo: "", address: "", phone: "", specialRelation: "" } } })).toBe(true);
    expect(isRcIdentityEmpty({ statement: { operatingIncome: "0" } as never })).toBe(false);
    expect(isRcIdentityEmpty({ parties: { a: { maxHolder: "no" } as never } })).toBe(false);
  });
});

describe("RI-12 이관·요청 본문 — 주민등록번호는 서버로 가지 않는다", () => {
  const form = (rcIdentity: RelatedCorpIdentity | undefined, rcSelectedDoneeIndex = 0) =>
    ({ ...INITIAL_DEEMED, type: "related_corp" as const, giftDate: "2025-12-31", rcSelectedDoneeIndex, ...(rcIdentity ? { rcIdentity } : {}) }) as typeof INITIAL_DEEMED;
  const wizard = (items: EstateItem[]) => ({ ...INITIAL_FORM, giftDate: "2025-12-31", donor: "other", giftItems: items }) as FormState;
  const itemOf = (result: DeemedGiftResult, f: typeof INITIAL_DEEMED): EstateItem => buildGiftWizardPrefill(f, result as never).giftItems?.[0] as EstateItem;

  it("INITIAL_DEEMED.rcIdentity는 빈 입력 — 매번 새 객체(공유 오염 없음 확인은 rcIdentityOf)", () => {
    expect(isRcIdentityEmpty(INITIAL_DEEMED.rcIdentity)).toBe(true);
  });
  it("rcIdentityCarry — 비었으면 아무것도 싣지 않고, 있으면 정규화해 싣는다", () => {
    expect(rcIdentityCarry({})).toEqual({});
    expect(rcIdentityCarry({ rcIdentity: EMPTY_RC_IDENTITY })).toEqual({});
    expect(rcIdentityCarry({ rcIdentity: { beneficiaryName: "㈜서울" } as never })).toEqual({ relatedCorpIdentity: rcIdentityOf({ beneficiaryName: "㈜서울" }) });
  });
  it("prefill 항목이 선택 수증자 슬림과 identity를 함께 싣는다 · 입력 없으면 옛 항목과 같은 모양", () => {
    const item = itemOf(res1(), form(ID1, 1));
    expect(item.relatedCorpForm?.recipientBreakdown[0].recipientName).toBe("정배우");
    expect(item.relatedCorpIdentity?.parties.jb.idNo).toBe(RRN_JB);
    const plain = itemOf(res1(), form(undefined));
    expect("relatedCorpIdentity" in plain).toBe(false);
    expect(plain.relatedCorpForm).toBeTruthy();
    // 이관 항목으로 서식을 그린다 — 채운 칸이 나온다
    expect(hasRcBesshiForm(item)).toBe(true);
    const model = deriveRcBesshi(item.relatedCorpForm!, 0, item.relatedCorpIdentity);
    expect(model.identity?.donee).toMatchObject({ key: "jb", idNo: RRN_JB });
  });
  it("buildGiftTaxInput — 요청 본문에 주민등록번호·identity 키가 없다 (relatedCorpForm과 같은 위치에서 뗀다)", () => {
    const item = itemOf(res2(), form(ID2));
    expect(item.relatedCorpIdentity).toBeTruthy();
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000 } as EstateItem;
    const body = buildGiftTaxInput(wizard([item, cash]));
    const text = JSON.stringify(body);
    expect(text).not.toContain("relatedCorpIdentity");
    expect(text).not.toContain("relatedCorpForm");
    expect(text).not.toContain("700101-1000000");
    expect(text).not.toContain("전남 순천시");
    expect(body.giftItems[0].marketValue).toBe(item.marketValue);
    expect(body.giftItems[0].isAggregationExcludedGift).toBe(true);
    expect(body.giftItems[1]).toEqual(cash);
  });
  it("withoutRcIdentity — 없는 항목은 같은 참조, 있으면 키만 뗀다(원본 유지) · 옛 항목 throw 없음", () => {
    const plain = { id: "x" } as EstateItem;
    expect(withoutRcIdentity(plain)).toBe(plain);
    const carried = itemOf(res1(), form(ID1));
    const stripped = withoutRcIdentity(carried);
    expect("relatedCorpIdentity" in stripped).toBe(false);
    expect(stripped.relatedCorpForm).toBe(carried.relatedCorpForm); // identity만 뗀다
    expect(carried.relatedCorpIdentity).toBeTruthy();
    expect("relatedCorpForm" in withoutRcForm(carried)).toBe(false);
  });
  it("Zod는 relatedCorpIdentity를 모른다 — safeParse가 키를 strip(계산에 쓰이지 않는 표시 전용 필드임을 고정)", () => {
    const item = itemOf(res1(), form(ID1));
    const parsed = estateItemSchema.safeParse({ ...item, category: "other" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect("relatedCorpIdentity" in parsed.data).toBe(false);
      expect(parsed.data.marketValue).toBe(29_160_000);
    }
  });
  it("증여의제 계산 요청(buildDeemedGiftInput)에도 identity가 없다 — 폼의 rcIdentity는 계산 입력으로 가지 않는다", () => {
    const text = JSON.stringify(buildDeemedGiftInput({ ...INITIAL_DEEMED, type: "related_corp", giftDate: "2025-12-31", rcIdentity: ID1 } as never));
    expect(text).not.toContain(RRN_KI);
    expect(text).not.toContain("rcIdentity");
    expect(text).not.toContain("서울 중구");
  });
  it("옛 이관 항목(identity 없음)으로 모델을 만들어도 throw 없음 — PR-3 출력과 같다", () => {
    const item = itemOf(res1(), form(undefined));
    const model = deriveRcBesshi(item.relatedCorpForm!, 0, item.relatedCorpIdentity);
    expect(model.available).toBe(true);
    expect(model.identity).toBeUndefined();
    expect(model.schedule1?.missingInputs).toHaveLength(6);
  });
});
