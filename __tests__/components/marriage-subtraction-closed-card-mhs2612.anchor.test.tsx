/**
 * MHS2612-MS-55 — 계산기 다주택 중과 카드의 「혼인 배우자 차감 창 닫힘」 사유 줄(`marriage-subtraction-closed`).
 * 엔진이 낸 status를 그대로 카드에 넘겨 설명문과 같은 문장이 그려지는지 고정한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import { marriageSubtractionStatusSentences } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../tax-engine/_helpers/multi-house-mock";

afterEach(() => cleanup());

const d = (s: string) => new Date(s);
const run = (houses: ReturnType<typeof makeHouse>[]) =>
  determineMultiHouseSurcharge(
    makeInput(houses, {
      sellingHouseId: "self",
      transferDate: d("2021-03-02"),
      marriageMerge: { marriageDate: d("2019-06-01"), newAcquisitionSinceMarriage: "no" },
    }),
    defaultRules,
    mockRegulatedHistory,
    suspensionNone,
    true,
  );
const self = () => makeHouse("self", { regionCode: "11680", acquisitionDate: d("2015-03-01") });
const spouse = (id: string, acq: string) => makeHouse(id, { acquisitionDate: d(acq), mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes" });
const detailOf = (r: ReturnType<typeof run>) => ({
  effectiveHouseCount: r.effectiveHouseCount,
  rawHouseCount: r.rawHouseCount,
  excludedHouses: r.excludedHouses,
  exclusionReasons: r.exclusionReasons,
  isRegulatedAtTransfer: r.isRegulatedAtTransfer,
  warnings: r.warnings,
  marriageSubtractionStatus: r.marriageSubtractionStatus,
});

describe("MS-55 계산기 카드 닫힘 사유 줄", () => {
  it("[CARD-1] 닫힘 — 엔진 사유 문장 2건이 줄로 그려진다", () => {
    const r = run([self(), spouse("b", "2013-01-01"), makeHouse("n", { acquisitionDate: d("2020-01-01") })]);
    const { getByTestId } = render(<MultiHouseSurchargeDetailCard detail={detailOf(r)} />);
    const line = getByTestId("marriage-subtraction-closed");
    const sentences = marriageSubtractionStatusSentences(r.marriageSubtractionStatus!);
    expect(sentences).toHaveLength(2);
    for (const t of sentences) expect(line.textContent).toContain(t);
    expect(line.textContent).toContain(MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS);
  });

  it("[CARD-2] 열림 — 줄이 없다", () => {
    const r = run([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01"), mergeOrigin: "seller_side" }), spouse("b", "2013-01-01")]);
    expect(r.marriageSubtractionStatus?.state).toBe("open");
    const { queryByTestId } = render(<MultiHouseSurchargeDetailCard detail={detailOf(r)} />);
    expect(queryByTestId("marriage-subtraction-closed")).toBeNull();
  });
});
