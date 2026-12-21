/**
 * 「판정 메뉴에서 넘겨받은 사실」 카드 머리말 — 줄의 **출처**를 말한다(2026-12-21).
 *
 * 판정 메뉴를 거치지 않았어도 보유주택 명부에서 일시적 2주택이 도출되면 이 카드가 뜬다(OH-36 — ④가 보내 세액을 바꾸는 값).
 * 그때 「판정 메뉴에서 입력한 값 — 이 화면에서는 수정할 수 없습니다」는 사실이 아니다: 같은 화면 아래 목록에서 고친다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ImportedOneHouseFactsCard, type ImportedSpecialsSlice } from "@/components/calc/transfer/ImportedOneHouseFactsCard";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { OneHouseJudgmentExtraFields } from "@/lib/stores/one-house-extra-fields.types";

afterEach(cleanup);

const specials = (over: Partial<ImportedSpecialsSlice> = {}): ImportedSpecialsSlice => ({
  ...(createDefaultTransferFormData() as unknown as ImportedSpecialsSlice),
  ...over,
});
const ROSTER = { previousAcquisitionDate: "1999-11-23", newAcquisitionDate: "2015-01-01", source: "roster" as const };

describe("ImportedOneHouseFactsCard 머리말 — 줄 출처", () => {
  it("명부 도출 줄만 있으면 「보유주택 명부에서 도출한 사실」 — 판정 메뉴·수정 불가 문구가 없다", () => {
    render(<ImportedOneHouseFactsCard facts={undefined} specials={specials()} temporaryTwoHouse={ROSTER} />);
    expect(screen.getByText("보유주택 명부에서 도출한 사실")).toBeTruthy();
    expect(screen.getByTestId("imported-one-house-facts-roster-only")).toBeTruthy();
    expect(screen.queryByText("판정 메뉴에서 넘겨받은 사실")).toBeNull();
    expect(screen.queryByText(/이 화면에서는 수정할 수/)).toBeNull();
    expect(screen.getByText("보유주택 명부에서 도출")).toBeTruthy();
  });

  it("명부 도출 + 판정 메뉴 선언이 섞이면 판정 메뉴 머리말 + 명부 줄 안내", () => {
    render(
      <ImportedOneHouseFactsCard
        facts={undefined}
        specials={specials({ disposalDelayReason: "auction" } as Partial<ImportedSpecialsSlice>)}
        temporaryTwoHouse={ROSTER}
      />,
    );
    expect(screen.getByText("판정 메뉴에서 넘겨받은 사실")).toBeTruthy();
    expect(screen.getByTestId("imported-one-house-facts-roster-note")).toBeTruthy();
  });

  it("판정 메뉴에서 넘겨받은 값(facts)이 있으면 종전 머리말 그대로", () => {
    render(<ImportedOneHouseFactsCard facts={{} as OneHouseJudgmentExtraFields} specials={specials()} temporaryTwoHouse={ROSTER} />);
    expect(screen.getByText("판정 메뉴에서 넘겨받은 사실")).toBeTruthy();
    expect(screen.queryByTestId("imported-one-house-facts-roster-only")).toBeNull();
  });

  it("선언 경로(source=declared)는 명부 안내를 붙이지 않는다", () => {
    render(
      <ImportedOneHouseFactsCard facts={undefined} specials={specials()} temporaryTwoHouse={{ ...ROSTER, source: "declared" }} />,
    );
    expect(screen.getByText("판정 메뉴에서 넘겨받은 사실")).toBeTruthy();
    expect(screen.queryByTestId("imported-one-house-facts-roster-note")).toBeNull();
  });
});
