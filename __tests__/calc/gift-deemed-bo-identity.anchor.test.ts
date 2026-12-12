/**
 * §45의4 별지 제10호의4서식 인적사항 — 표시 전용 값의 흐름·경계.
 *   폼 상태(boIdentity) → 증여세 마법사 이관 항목(businessOpportunityIdentity) → 증여세 계산 API 몸체(떼어 냄) → 별지 화면·PDF.
 * 핵심 불변: ① 계산 입력(buildDeemedGiftInput·이관 payload의 deemedSource.input)에는 인적사항이 없다 ② 증여세 API 몸체에도 없다
 * (주민등록번호가 서버로 가지 않는다) ③ 옛 저장 폼(boIdentity 없음)·빈 인적사항은 항목에 아무것도 싣지 않는다.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import {
  boCorpKindText,
  boIdNo,
  boIdNoRows,
  boIdentityCarry,
  boMainIdentityGroups,
  resolveBoDonee,
  withoutBoIdentity,
} from "@/lib/calc/gift-deemed-bo-identity";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-prefill";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { EMPTY_BO_IDENTITY, boCorpKindLabel, boIdentityOf, isBoIdentityEmpty } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const RRN = "800101-1234567";
const FULL: BusinessOpportunityIdentity = {
  ...EMPTY_BO_IDENTITY,
  doneeName: "김일감",
  doneeResidentNumber: RRN,
  doneeEmail: "kim@example.test",
  doneeAddress: "서울 중구",
  doneePhone: "02-000-0000",
  providerName: "㈜제공 외 1",
  providerBizNo: "111-11-11111",
  providerAddress: "서울 종로구",
  providerPhone: "02-111-1111",
  beneficiaryName: "㈜수혜",
  beneficiaryBizNo: "222-22-22222",
  beneficiaryAddress: "경기 성남시",
  beneficiaryKind: "midsize",
  agentName: "세무법인 가나",
  agentBizNo: "333-33-33333",
  agentMgmtNo: "M-1",
  agentBirthDate: "1970-01-01",
  agentPhone: "02-333-3333",
  rosterIdNos: { kim: RRN, banpo: "444-44-44444" },
};

/** 국세청 2026 신고안내 사례 1 — 직접 입력(김일감 44%) */
const BASE: DeemedFormState = {
  ...INITIAL_DEEMED,
  type: "business_opportunity",
  giftDate: "2025-12-31",
  boProviderRelated: true,
  boProvisionMethodMet: true,
  boDivisionProfit: "2850000000",
  boCorpTaxComputed: "350000000",
  boCorpTaxCredits: "10000000",
  boCorpIncome: "2200000000",
  boShowDividend: true,
  boDividendIncome: "205650000",
  boDistributableProfit: "2000000000",
  boDoneeRatioPct: "44",
  boGroupRatioPct: "78",
};

function resultOf(form: DeemedFormState): DeemedGiftResult {
  return calcDeemedGift(JSON.parse(JSON.stringify(buildDeemedGiftInput(form)))) as DeemedGiftResult;
}

describe("§45의4 인적사항 — 값 헬퍼", () => {
  it("ID-1 boIdentityOf — 옛 저장분(undefined)·부분 값을 빈 값으로 채우고 rosterIdNos를 복사한다", () => {
    expect(boIdentityOf(undefined)).toEqual(EMPTY_BO_IDENTITY);
    const a = boIdentityOf({ doneeName: "가" });
    expect(a.doneeName).toBe("가");
    expect(a.agentName).toBe("");
    a.rosterIdNos.x = "1"; // 원본을 오염시키지 않는다
    expect(EMPTY_BO_IDENTITY.rosterIdNos).toEqual({});
  });

  it("ID-2 isBoIdentityEmpty — 공백만이면 빈 것, 주민번호 칸 하나라도 있으면 빈 것이 아니다", () => {
    expect(isBoIdentityEmpty(undefined)).toBe(true);
    expect(isBoIdentityEmpty({ ...EMPTY_BO_IDENTITY, doneeName: "  " })).toBe(true);
    expect(isBoIdentityEmpty({ ...EMPTY_BO_IDENTITY, rosterIdNos: { a: " " } })).toBe(true);
    expect(isBoIdentityEmpty({ ...EMPTY_BO_IDENTITY, rosterIdNos: { a: "1" } })).toBe(false);
    expect(isBoIdentityEmpty({ ...EMPTY_BO_IDENTITY, beneficiaryKind: "sme" })).toBe(false);
  });

  it("ID-3 ⑪ 법인구분 — 서식 원문 형태에 고른 것만 ○, 라벨은 한글", () => {
    expect(boCorpKindText("midsize")).toBe("1.상호[ ], 2.일반[ ], 3.중견[○], 4.중소[ ]");
    expect(boCorpKindText("")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
    expect(boCorpKindLabel("sme")).toBe("중소");
    expect(boCorpKindLabel("")).toBe("");
  });

  it("ID-4 resolveBoDonee — 직접 입력이면 입력값, 명부면 명부의 수증자 행(성명)과 그 행의 주민번호", () => {
    expect(resolveBoDonee(FULL, undefined)).toEqual({ name: "김일감", residentNumber: RRN });
    const roster = { holders: [{ id: "kim", name: " 명부김 " }], doneeId: "kim" };
    // 명부 모드에서는 identity.doneeName·doneeResidentNumber를 쓰지 않는다(입력칸을 숨기므로 옛 값이 남아 있어도 무시)
    expect(resolveBoDonee({ ...FULL, doneeName: "무시" }, roster)).toEqual({ name: "명부김", residentNumber: RRN });
    expect(resolveBoDonee(EMPTY_BO_IDENTITY, roster)).toEqual({ name: "명부김", residentNumber: "" });
  });

  it("ID-5 boMainIdentityGroups — 칸 번호 ②~⑯ 4군, 값은 공백을 뗀다", () => {
    const g = boMainIdentityGroups({ ...FULL, providerName: "  ㈜제공 외 1  " }, undefined);
    expect(g.map((x) => x.role)).toEqual(["수증자", "증여자", "수혜법인", "세무대리인"]);
    const flat = g.flatMap((x) => x.cells.map((c) => `${c.no}${c.label}=${c.value}`));
    expect(flat).toContain("②성명=김일감");
    expect(flat).toContain("③주민등록번호=" + RRN);
    expect(flat).toContain("⑥법인명=㈜제공 외 1");
    expect(flat).toContain("⑪법인구분=1.상호[ ], 2.일반[ ], 3.중견[○], 4.중소[ ]");
    expect(flat).toContain("⑯전화번호=02-333-3333");
    const nos = g.flatMap((x) => x.cells.map((c) => c.no)).filter(Boolean);
    expect(nos).toEqual(["②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫", "⑬", "⑭", "⑮", "⑯"]);
  });

  it("ID-6 boIdNoRows·boIdNo — 직접 주주 전원 + 상위 전용 법인만 번호 칸을 받는다", () => {
    const rows = boIdNoRows({
      boRosterHolders: [
        { id: "kim", name: "김일감", relation: "self", directRatioPctStr: "40", isCorporate: false, dividendFromBeneficiaryStr: "" },
        { id: "banpo", name: "㈜반포", relation: "other", directRatioPctStr: "10", isCorporate: true, dividendFromBeneficiaryStr: "" },
      ],
      boRosterCorps: [
        { id: "n1", corpShareholderId: "banpo", stakeInBeneficiaryPctStr: "10", distributableProfitStr: "", owners: [] },
        { id: "up1", corpShareholderId: "up1", stakeInBeneficiaryPctStr: "", distributableProfitStr: "", owners: [], upperOnly: true, name: "지주㈜" },
      ],
    });
    expect(rows).toEqual([
      { id: "kim", label: "김일감", corporate: false },
      { id: "banpo", label: "㈜반포", corporate: true },
      { id: "up1", label: "지주㈜", corporate: true },
    ]);
    expect(boIdNo(FULL, "banpo")).toBe("444-44-44444");
    expect(boIdNo(FULL, "none")).toBe("");
    expect(boIdNo(FULL, undefined)).toBe("");
  });
});

describe("§45의4 인적사항 — 이관·API 경계 (주민등록번호가 서버로 가지 않는다)", () => {
  it("ID-7 buildDeemedGiftInput(계산 요청)에는 인적사항이 없다 — 값을 넣어도 요청 본문 문자열이 같다", () => {
    const withId = JSON.stringify(buildDeemedGiftInput({ ...BASE, boIdentity: FULL }));
    expect(withId).toBe(JSON.stringify(buildDeemedGiftInput(BASE)));
    expect(withId).not.toContain(RRN);
    expect(withId).not.toContain("김일감");
  });

  it("ID-8 이관 payload — 입력했으면 항목에 businessOpportunityIdentity를 싣고, deemedSource.input에는 없다", () => {
    const form = { ...BASE, boIdentity: FULL };
    const r = resultOf(form);
    const prefill = buildGiftWizardPrefill(form, r as never);
    const item = prefill.giftItems?.[0] as EstateItem & { deemedSource?: { input: unknown } };
    expect(item.businessOpportunityDetail?.form).toBeTruthy();
    expect(item.businessOpportunityIdentity).toEqual(FULL);
    expect(JSON.stringify(item.deemedSource)).not.toContain(RRN);
  });

  it("ID-9 빈 인적사항·옛 저장 폼(boIdentity 없음)은 항목에 아무것도 싣지 않는다", () => {
    for (const form of [BASE, { ...BASE, boIdentity: { ...EMPTY_BO_IDENTITY } }, { ...BASE, boIdentity: undefined as never }]) {
      const item = buildGiftWizardPrefill(form, resultOf(form) as never).giftItems?.[0] as EstateItem;
      expect("businessOpportunityIdentity" in item).toBe(false);
      expect(item.businessOpportunityDetail?.form).toBeTruthy();
    }
    expect(boIdentityCarry({})).toEqual({});
  });

  it("ID-10 증여세 계산 API 몸체(buildGiftTaxInput)에서 인적사항을 떼고 나머지는 그대로다", () => {
    const form = { ...BASE, boIdentity: FULL };
    const item = buildGiftWizardPrefill(form, resultOf(form) as never).giftItems?.[0] as EstateItem;
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 1_000_000 } as EstateItem;
    const wiz = { ...INITIAL_FORM, giftDate: "2025-12-31", donor: "father", giftItems: [item, cash] } as FormState;
    const body = buildGiftTaxInput(wiz);
    const text = JSON.stringify(body);
    expect(text).not.toContain(RRN);
    expect(text).not.toContain("businessOpportunityIdentity");
    // 표시 전용 echo 자체는 종전대로 간다 — 이 PR이 바꾸지 않는다
    expect(body.giftItems[0].businessOpportunityDetail).toBeTruthy();
    expect(body.giftItems[0].marketValue).toBe(item.marketValue);
    expect(body.giftItems[1]).toEqual(cash);
  });

  it("ID-11 withoutBoIdentity — 인적사항 없는 항목은 같은 참조를 돌려주고, 원본을 바꾸지 않는다", () => {
    const plain = { id: "x", businessOpportunityDetail: undefined } as unknown as EstateItem;
    expect(withoutBoIdentity(plain)).toBe(plain);
    const carried = { ...plain, businessOpportunityIdentity: FULL } as EstateItem;
    const stripped = withoutBoIdentity(carried);
    expect("businessOpportunityIdentity" in stripped).toBe(false);
    expect(carried.businessOpportunityIdentity).toBe(FULL);
  });
});
