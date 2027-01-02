/**
 * 가드 — 함께 양도 자산(⑫ `companionAssetSchema`)의 **모든 키**는 셋 중 하나다:
 *   ⑭ 매핑(`bundled-*.ts`의 `c.<key>`·`housing.<key>` 또는 공용 leaf `toEngineSec163_9Inputs`의 `src.<key>`) ·
 *   값이 있으면 400(거부) · 근거 있는 무효과.
 *
 * ## 왜 필요한가 (2026-12-06 리뷰)
 *
 * 컴파일 타임 가드(`bundled-split-helpers.ts` `_companionKeyCoverageGuards`)는 **⑫∩엔진 input 키**만 본다.
 * ⑫에만 있고 ⑭가 **변환해서** 넘기는 키(예: `inheritedHouseValuation` → 취득가액)는 그 가드 밖이라,
 * 그런 키를 ⑫에 추가하고 ⑭를 잊으면 Zod를 통과한 값이 조용히 버려진다 — 과거 A12·A05·F13·F15와 같은 형태다.
 * 다건 route의 같은 가드: `transfer.route.multi-key-coverage-f12.test.ts`.
 *
 * 매핑 판정은 원문 정적 스캔이다 — 키 참조가 남는 한 통과한다(값이 옳은지는 anchor가 본다).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { companionAssetSchema } from "@/lib/api/transfer-tax-schema-companion";
import { RELATED_PARTY_PRICE_BODY_KEYS } from "@/lib/calc/related-party-price-scope";

const DIR = "app/api/calc/transfer/";
// `general-building-route-actual.ts`·`mixed-use-part-cards.ts`의 `c`는 카드라 스캔하지 않는다.
const bundledSrc = readdirSync(DIR)
  .filter((f) => /^bundled-.*\.ts$/.test(f))
  .map((f) => readFileSync(DIR + f, "utf8"))
  .join("\n");
const leafSrc = readFileSync(DIR + "route-inherited-acquisition.ts", "utf8"); // ⑭가 `toEngineSec163_9Inputs(c, …)`로 부른다
const mapped = new Set([
  ...[...bundledSrc.matchAll(/\b(?:c|housing)\.([A-Za-z0-9_]+)/g)].map((m) => m[1]),
  ...[...leafSrc.matchAll(/\bsrc\.([A-Za-z0-9_]+)/g)].map((m) => m[1]),
]);

const keys = Object.keys(companionAssetSchema.shape);

/**
 * 값이 있으면 400 — 컴패니언이 받지 않는 축. 아래 「거부」 테스트가 실제로 막히는지 본다.
 * 값은 각 키가 활성으로 읽히는 값이다.
 */
const REJECTED: Record<string, unknown> = {
  // 특수관계인 가격 조정(법 §96③·영 §163⑩) — 일괄양도는 v1 범위 밖(`refineRelatedPartyPrice`)
  rpSaleCounterparty: "related_person",
  rpSaleMarketValue: 500_000_000,
  rpSaleJustifiableReason: "exists",
  rpSaleCorpDisposition: "yes",
  rpAcqCounterparty: "related_person",
  rpAcqMarketValue: 500_000_000,
  rpAcqJustifiableReason: "exists",
  rpAcqGiftTaxed: "yes",
  rpAcqCorpDisposition: "yes",
  rpAcqCorpDispositionAmount: 1_000_000,
  // 주택 split 파트 이월과세 — 컴패니언 병용은 별도 작업(bundled-companion-types.ts `CompanionContextOnlyKeys`)
  carryoverGiftEvent: {},
  landCarryoverPart: {},
  buildingCarryoverPart: {},
  // 구주택 멸실·신축 통산(해석 (5)) — `refineLandRebuild` host.supported:false
  landRebuildPriorHouse: {},
  // 건물 증여 전 동일세대 거주(서면-2025-법규재산-4289) — split-land-residence leaf가 거부
  landPartDonorSameHousehold: true,
  landPartPriorHouseholdResidenceMonths: 12,
};

/** 근거 있는 무효과 — ⑭가 읽지 않아도 세액이 같다 */
const IGNORED: Record<string, string> = {
  // 신축 취득시기 4시점(영 §162①4호) — ④가 가장 이른 날을 `acquisitionDate`로 접어 보낸다. 단건 ⑭도 매핑하지 않는다(multi-refines `MULTI_IGNORED_KEYS`).
  occupancyApprovalDate: "acquisitionDate로 반영",
  approvalCertificateDate: "acquisitionDate로 반영",
  temporaryApprovalDate: "acquisitionDate로 반영",
  actualUseDate: "acquisitionDate로 반영",
  noResidenceDeclared: "⑫ 확인값(PR-12 거주 0개월) — 계산에 쓰지 않는다",
};

const rejected = new Set(Object.keys(REJECTED));
const ignored = new Set(Object.keys(IGNORED));

/** 주 자산(토지) + 컴패니언 1건 — 정상 본문(`related-party-price-scope-grid` 패턴) */
const BASE = {
  propertyType: "land", transferPrice: 1_000_000_000, transferDate: "2026-06-01", acquisitionPrice: 100_000_000, acquisitionDate: "2018-06-01",
  expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
  isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false, residencePeriodMonths: 0, annualBasicDeductionUsed: 0,
};
const COMPANION = { assetId: "c1", assetLabel: "A", assetKind: "land", transferPrice: 100_000_000, acquisitionPrice: 10_000_000, acquisitionDate: "2018-06-01" };
/** 컴패니언 경로의 이슈(경로 :: 문구). 본문의 다른 필수값 누락 이슈는 기준선(baseline)에 함께 있어 차집합에서 빠진다. */
const companionIssues = (extra: Record<string, unknown>) => {
  const r = propertySchema.safeParse({ ...BASE, companionAssets: [{ ...COMPANION, ...extra }] });
  return r.success
    ? []
    : r.error.issues.filter((i) => i.path[0] === "companionAssets").map((i) => `${i.path.join(".")} :: ${i.message}`);
};
const baseline = new Set(companionIssues({}));

describe("함께 양도 자산 키 분류", () => {
  it("가드 자체의 구별력 — 스키마 키가 스캔되고, 매핑 스캔이 알려진 키를 찾는다", () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(mapped.has("acquisitionDate")).toBe(true);
    expect(mapped.has("inheritedHouseValuation")).toBe(true); // 공용 leaf 경유
    expect(mapped.has("buildingFootprintArea")).toBe(true); // 형제 주택 컨텍스트(`housing.`) 경유
  });

  it("모든 키가 매핑·거부·무효과 중 하나", () => {
    expect(keys.filter((k) => !mapped.has(k) && !rejected.has(k) && !ignored.has(k))).toEqual([]);
  });

  it("거부·무효과 목록은 매핑과 겹치지 않고, 스키마에 없는 키가 없다", () => {
    expect([...rejected, ...ignored].filter((k) => mapped.has(k))).toEqual([]);
    expect([...rejected].filter((k) => ignored.has(k))).toEqual([]);
    const known = new Set(keys);
    expect([...rejected, ...ignored].filter((k) => !known.has(k))).toEqual([]);
  });

  it("특수관계인 키는 단일 소스 목록과 일치한다", () => {
    expect([...rejected].filter((k) => k.startsWith("rp")).sort()).toEqual([...RELATED_PARTY_PRICE_BODY_KEYS].sort());
  });

  // 이슈가 그 키가 아니라 짝 키 경로에 걸리기도 한다(예: 거주개월 → `landPartDonorSameHousehold`) — 400이면 충분하다.
  it.each(Object.entries(REJECTED))("거부 — %s 값이 있으면 기준선에 없던 컴패니언 이슈가 생긴다(침묵 strip 아님)", (k, v) => {
    expect(companionIssues({ [k]: v }).filter((i) => !baseline.has(i))).not.toEqual([]);
  });

  it("무효과 키는 값이 있어도 새 이슈를 만들지 않는다(거부로 잘못 분류 방지)", () => {
    for (const k of ignored) expect(companionIssues({ [k]: k === "noResidenceDeclared" ? true : "2020-01-01" }).filter((i) => !baseline.has(i)), k).toEqual([]);
  });
});
