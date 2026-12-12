/**
 * anchor(④⑫⑬⑭ 배선) — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) 사실이 폼 → 변환(④) → Zod(⑫) → route 매핑(⑭) → 엔진까지 닿는다.
 *
 * 엔진 단독 anchor(`crisis-origin-bar.anchor.test.ts`)는 `HouseInfo`·`TransferTaxInput`을 직접 만들어 배선을 증명하지 못한다 — 이 파일이 배선을 닫는다.
 *  · 새 필드: `giftDonorHouseholdAtGift`(AssetForm·본문 최상위·양도 행 houseSchema·HouseInfo 같은 이름) · `originalMemberApprovalDate`(직접 API 양도 행 — 계산기 UI는 보내지 않는다)
 *  · ⑫⑭는 침묵 strip이 위험한 칸이다 — Zod가 떨구거나 route가 매핑하지 않으면 엔진은 「키 없음 = 현행 유지」로 읽어 특례가 조용히 남는다.
 */
import { describe, it, expect } from "vitest";
import "@/lib/api/transfer-tax-schema"; // 스키마 모듈 순환 import 순서(메인이 먼저)
import { buildCalcGiftHouseholdPayload, giftDonorHouseholdAtGiftOf } from "@/lib/calc/gift-household-payload";
import { buildHousesPayload } from "@/lib/calc/transfer-tax-api-houses";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { houseSchema } from "@/lib/api/transfer-tax-schema-sub";
import { mapHousesToEngine } from "@/lib/api/transfer-route-multi-house";
import { crisisOriginFactsOfHouse, resolveCrisisOriginBar } from "@/lib/tax-engine/multi-house-surcharge-crisis-origin";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

const gift = (over: Partial<AssetForm> = {}): AssetForm =>
  ({ ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "gift", acquisitionDate: "2010-06-01", donorAcquisitionDate: "2000-01-01",
    giftDonorRelation: "other", giftSameHousehold: "no", ...over }) as AssetForm;

describe("④ 증여 당시 증여자 세대 — 한 술어(`giftDonorHouseholdAtGiftOf`)", () => {
  it("[B-1] 「계속 같은 세대 = 예」는 same으로 파생 · 아니오는 답한 3택을 그대로 · 미답은 싣지 않는다", () => {
    expect(giftDonorHouseholdAtGiftOf(gift({ giftSameHousehold: "yes" }))).toBe("same");
    expect(giftDonorHouseholdAtGiftOf(gift({ giftSameHousehold: "yes", giftDonorDeceased: true }))).toBeUndefined();
    expect(giftDonorHouseholdAtGiftOf(gift({ giftDonorHouseholdAtGift: "same" }))).toBe("same");
    expect(giftDonorHouseholdAtGiftOf(gift({ giftDonorHouseholdAtGift: "separate" }))).toBe("separate");
    expect(giftDonorHouseholdAtGiftOf(gift({ giftDonorHouseholdAtGift: "unknown" }))).toBe("unknown");
    expect(giftDonorHouseholdAtGiftOf(gift({ giftDonorHouseholdAtGift: "" }))).toBeUndefined();
  });
  it("[B-2] 증여가 아닌 취득(매매·상속)에 남은 낡은 값은 싣지 않는다", () => {
    expect(giftDonorHouseholdAtGiftOf(gift({ acquisitionCause: "purchase", giftDonorHouseholdAtGift: "same" }))).toBeUndefined();
    expect(giftDonorHouseholdAtGiftOf(gift({ acquisitionCause: "inheritance", giftDonorHouseholdAtGift: "same" }))).toBeUndefined();
  });
  it("[B-3] 이월과세 원인은 폼의 donorSameHousehold = 예일 때만 same(결정 Q-7) — 사망이면 싣지 않는다", () => {
    const base = { acquisitionCause: "carryover_gift" as const, giftDonorHouseholdAtGift: "same" as const };
    const carry = (donorSameHousehold: string, donorDeceased = false) => ({ ...base, carryover: { donorSameHousehold, donorDeceased } as AssetForm["carryover"] });
    expect(giftDonorHouseholdAtGiftOf(gift(carry("yes")))).toBe("same");
    expect(giftDonorHouseholdAtGiftOf(gift(carry("no")))).toBeUndefined(); // 자산 칸의 same은 이월과세에서 읽지 않는다
    expect(giftDonorHouseholdAtGiftOf(gift(carry("yes", true)))).toBeUndefined();
  });
});

describe("④ 단건 본문 — buildCalcGiftHouseholdPayload", () => {
  it("[B-4] 명시 답은 싣고 · 「예」에서 파생되는 same은 본문이 giftSameHouseholdContinuous로 이미 싣는다(중복 없음)", () => {
    const sep = buildCalcGiftHouseholdPayload(gift({ giftDonorHouseholdAtGift: "same" }));
    expect(sep.giftSameHouseholdContinuous).toBe(false);
    expect(sep.giftDonorHouseholdAtGift).toBe("same");
    const yes = buildCalcGiftHouseholdPayload(gift({ giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "2001-01-01", giftDonorHouseholdAtGift: "same" }));
    expect(yes.giftSameHouseholdContinuous).toBe(true);
    expect(yes.giftDonorHouseholdAtGift).toBeUndefined();
    expect(buildCalcGiftHouseholdPayload(gift({ giftDonorHouseholdAtGift: "" })).giftDonorHouseholdAtGift).toBeUndefined();
  });
});

describe("④⑫⑭ 양도 행 — 같은 이름으로 엔진 HouseInfo까지", () => {
  const transferDate = "2026-06-01";
  // 상가 원조합원 명부 행 — 엔진은 양도 행만 위기 취득을 판정하므로 ④는 인가일·증여 사실을 「다른 보유 주택」 행에 싣지 않는다(후속 과제: 양도 주택의 상가 출자 갈래).
  const roster: HouseEntry = {
    ...createHouseEntry("r1"),
    acquisitionDate: "2011-05-01",
    acquisitionOrigin: "original_member_non_house",
    rightAcquisitionDate: "2009-03-15", // 관리처분계획 인가일
  };
  const primary = gift({ giftDonorHouseholdAtGift: "same" });
  const rows = (entries: HouseEntry[], open = true) =>
    buildHousesPayload(primary, entries, 0, undefined, transferDate, { originQuestionOpen: () => open }) as Record<string, unknown>[];

  it("[B-5] ④ — 양도 행에 증여 당시 증여자 세대를 싣고, 상가 원조합원 명부 행은 기존 표지만 싣는다(인가일·증여 칸 없음)", () => {
    const payload = rows([roster]);
    expect(payload.find((h) => h.id === "selling")!.giftDonorHouseholdAtGift).toBe("same");
    const row = payload.find((h) => h.id === "r1")!;
    expect(row.originalMemberNonHouse).toBe(true);
    expect(row.originalMemberApprovalDate).toBeUndefined();
    expect(row.giftDonorHouseholdAtGift).toBeUndefined();
  });

  it("[B-6] ④ — 경위 질문이 닫힌 행은 표지도 싣지 않는다(긍정 짝: 열리면 싣는다) · 증여 칸이 비면 양도 행도 싣지 않는다", () => {
    expect(rows([roster], false).find((h) => h.id === "r1")!.originalMemberNonHouse).toBeUndefined();
    expect(rows([roster], true).find((h) => h.id === "r1")!.originalMemberNonHouse).toBe(true);
    const blank = buildHousesPayload(gift({ giftDonorHouseholdAtGift: "" }), [roster], 0, undefined, transferDate, { originQuestionOpen: () => true }) as Record<string, unknown>[];
    expect(blank.find((h) => h.id === "selling")!.giftDonorHouseholdAtGift).toBeUndefined();
  });

  it("[B-7] ⑫⑭ — 양도 행의 증여 사실이 Zod를 통과해 HouseInfo에 닿고 술어가 읽는다", () => {
    const parsed = rows([roster]).map((h) => houseSchema.parse(h));
    const selling = mapHousesToEngine(parsed, transferDate)!.find((h) => h.id === "selling")!;
    expect(selling.giftDonorHouseholdAtGift).toBe("same"); // 침묵 strip 방어 — ⑫가 떨구면 undefined
    expect(resolveCrisisOriginBar(crisisOriginFactsOfHouse(selling))).toEqual({ kind: "same_household_gift", confirmed: true });
  });

  it("[B-7b] 직접 API 계약 — 양도 행에 상가 원조합원 표지 + 인가일(문자열)을 보내면 Date로 닿아 확정 배제로 읽힌다", () => {
    const direct = houseSchema.parse({ id: "selling", region: "capital", acquisitionDate: "2011-05-01", officialPrice: 0, isInherited: false, isLongTermRental: false, originalMemberNonHouse: true, originalMemberApprovalDate: "2009-03-15" });
    const info = mapHousesToEngine([direct], transferDate)![0];
    expect(info.originalMemberApprovalDate).toBeInstanceOf(Date);
    expect(info.originalMemberApprovalDate!.toISOString().slice(0, 10)).toBe("2009-03-15");
    expect(resolveCrisisOriginBar(crisisOriginFactsOfHouse(info))).toEqual({ kind: "original_member_shop", confirmed: true });
  });

  it("[B-8] ⑫ — enum 밖 값은 400이다(조용히 통과시키지 않는다)", () => {
    const bad = { id: "x", region: "capital", acquisitionDate: "2010-06-01", officialPrice: 0, isInherited: false, giftDonorHouseholdAtGift: "maybe" };
    expect(houseSchema.safeParse(bad).success).toBe(false);
  });
});
