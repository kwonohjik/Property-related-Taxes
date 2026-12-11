/**
 * 상속세 사전증여 이력 불러오기 — 피상속인 성별 배선·안내 화면 (RO2612 별건 4 단계 2, 2026-12-10)
 *
 * 상증법 §13①은 「피상속인이」 증여한 재산만 가산한다. 이력의 donor는 수증자 기준 관계라 부 = 남성 증여자, 모 = 여성 증여자다.
 * 단계 1(mediator)이 `filterInheritancePriorGiftCandidates(…, decedentGender)`로 반대편 부모 이력을 제외 목록으로 옮겼고,
 * 이 파일은 화면을 고정한다.
 *   - 4-1 배선: Step3가 1단계 주민등록번호 → parseResidentNumber 성별을 PriorGiftInput → 모달로 넘긴다(새 입력 칸 없음).
 *     모달 effect deps에 decedentGender가 있어야 열린 채 성별이 바뀌어도 다시 거른다(open 재진입 경로도 함께).
 *   - 필터 요약 두 갈래(메인 판단): 성별을 알면 「증여자 필터는 적용되지 않습니다」를 쓰지 않고 제외 건수를 따로 적는다.
 *     모르면 종전 「전수 조회」 문구 + 주민등록번호 안내. 종전 「전수 조회」 단언(ig-ui-g8 Q-1)은 성별 미입력 갈래로 남는다.
 *   - 4-2 상속 모드 카드 확인 안내(조부모 별도). 4-3 카드 머리말 = 수증자 기준(증여·상속 공통).
 *   - 4-4 이미 표에 들어간 반대편 부모 행 안내(막지 않음) — 이력 불러오기 donor 복사 경로 포함.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { useState } from "react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { candidateDonorHeader } from "@/components/calc/gift/PriorGiftHistoryModal";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { OPPOSITE_PARENT_ROW_NOTICE } from "@/components/calc/prior-gift/PriorGiftTableView";
import { PriorGiftTableView } from "@/components/calc/prior-gift/PriorGiftTableView";
import { Step3 } from "@/components/calc/inheritance/steps";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import type { DecedentGender } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => {
  listMock.mockReset();
  listMock.mockResolvedValue(RECORDS);
});

const EOK = 100_000_000;
const DEATH = "2025-06-01";
const MALE_RRN = "5001011234567"; // 7번째 자리 1 → 남성
const FEMALE_RRN = "5001012234567"; // 7번째 자리 2 → 여성

function rec(id: string, donor: GiftDonorRelation, donorRelation: DonorRelation, giftDate: string): CalculationRecord {
  return {
    id,
    userId: "local",
    taxType: "gift",
    title: id,
    inputData: { donor, donorRelation, giftDate, priorGifts: [] },
    resultData: { grossGiftValue: 1 * EOK, exemptAmount: 0, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_850_000 },
    taxLawVersion: "",
    linkedCalculationId: null,
    clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}

const R_F = rec("R_F", "father", "lineal_ascendant_adult", "2021-03-01");
const R_M = rec("R_M", "mother", "lineal_ascendant_minor", "2020-03-01");
const R_G = rec("R_G", "grandparent", "lineal_ascendant_adult", "2019-03-01");
const R_SIB = rec("R_SIB", "sibling", "other_relative", "2023-03-01");
const RECORDS = [R_F, R_M, R_G, R_SIB];

const OPPOSITE_SUMMARY = (gender: DecedentGender, n: number) =>
  `피상속인 주민등록번호상 ${gender === "male" ? "남성" : "여성"} — ${gender === "male" ? "모" : "부"} 증여 이력 ${n}건은 제외 목록으로 옮겼습니다. 나머지도 피상속인의 증여분인지 직접 확인하세요.`;
const UNKNOWN_HINT = "피상속인 주민등록번호를 입력하면 다른 부모의 증여 이력을 자동으로 제외합니다";

function modal(opts: { mode?: "gift" | "inheritance"; gender?: DecedentGender; open?: boolean } = {}) {
  return (
    <PriorGiftHistoryModal
      open={opts.open ?? true}
      onOpenChange={() => {}}
      currentGiftDate={opts.mode === "gift" ? "2024-01-01" : DEATH}
      currentDonor="father"
      currentClientId={null}
      excludeCalculationIds={EXCLUDE}
      onSelect={() => {}}
      mode={opts.mode ?? "inheritance"}
      decedentGender={opts.gender}
    />
  );
}
const EXCLUDE: string[] = [];
const cardOf = (id: string) => screen.queryByTestId(`prior-gift-candidate-${id}`);
const waitCards = () => screen.findAllByTestId(/^prior-gift-candidate-R_/);

// ============================================================
// 4-3 카드 머리말 — 수증자 기준 (증여·상속 공통)
// ============================================================

describe("[DG-H] 4-3 카드 머리말 = 수증자 기준", () => {
  const DONORS: Array<[GiftDonorRelation, string]> = [
    ["father", "부"],
    ["mother", "모"],
    ["grandparent", "조부모"],
    ["spouse", "배우자"],
    ["lineal_descendant", "직계비속"],
    ["sibling", "형제자매"],
    ["other_relative", "기타친족"],
    ["other", "기타"],
  ];
  // 성년 정보는 직계존속 두 값에만 있다. 나머지 값·값 없음(옛 이력)은 덧붙이지 않는다.
  const RELATIONS: Array<[DonorRelation | undefined, string]> = [
    ["lineal_ascendant_adult", " · 수증자 성년"],
    ["lineal_ascendant_minor", " · 수증자 미성년"],
    ["spouse", ""],
    ["lineal_descendant", ""],
    ["other_relative", ""],
    ["none", ""],
    [undefined, ""],
  ];
  for (const [donor, label] of DONORS) {
    for (const [rel, suffix] of RELATIONS) {
      it(`${donor} × ${rel ?? "값 없음"} → 「증여자(수증자 기준): ${label}${suffix}」`, () => {
        const text = candidateDonorHeader(donor, rel);
        expect(text).toBe(`증여자(수증자 기준): ${label}${suffix}`);
        // 종전 「→ 직계존속(성인)」류(수증자가 그 관계인 것처럼 읽힘)가 남지 않는다
        expect(text).not.toContain("→");
        expect(text).not.toContain("직계존속(");
        expect(text).not.toContain("본인");
      });
    }
  }

  for (const mode of ["gift", "inheritance"] as const) {
    it(`${mode} 모드 카드 머리말에 수증자 기준 문구가 나온다`, async () => {
      render(modal({ mode }));
      await waitCards();
      const f = cardOf("R_F")!;
      expect(f.textContent).toContain("2021-03-01 · 증여자(수증자 기준): 부 · 수증자 성년");
      expect(f.textContent).not.toContain("증여 →");
      expect(f.textContent).not.toContain("직계존속(성인)");
      expect(cardOf("R_SIB")!.textContent).toContain("2023-03-01 · 증여자(수증자 기준): 형제자매");
      expect(cardOf("R_SIB")!.textContent).not.toContain("기타친족");
    });
  }
});

// ============================================================
// 4-2 상속 모드 카드 확인 안내
// ============================================================

describe("[DG-C] 4-2 상속 모드 카드 안내", () => {
  it("부·모·형제자매 카드 = 「피상속인이 이 증여자일 때만」 · 조부모 카드 = 「네 분 중」", async () => {
    render(modal());
    await waitCards();
    const notice = (id: string) => within(cardOf(id)!).getByTestId("prior-gift-candidate-decedent-check").textContent;
    expect(notice("R_F")).toBe("• 피상속인이 이 증여자일 때만 선택하세요");
    expect(notice("R_M")).toBe("• 피상속인이 이 증여자일 때만 선택하세요");
    expect(notice("R_SIB")).toBe("• 피상속인이 이 증여자일 때만 선택하세요");
    expect(notice("R_G")).toBe("• 조부모 네 분 중 피상속인이 증여한 경우에만 선택하세요");
  });

  it("쌍둥이 — 증여 모드 카드에는 없다", async () => {
    render(modal({ mode: "gift" }));
    await waitCards();
    expect(screen.queryAllByTestId("prior-gift-candidate-decedent-check")).toHaveLength(0);
  });
});

// ============================================================
// 필터 요약 두 갈래 + 제외 목록
// ============================================================

describe("[DG-S] 상속 모드 필터 요약 — 성별을 알 때와 모를 때", () => {
  it("성별 모름 = 종전 「전수 조회」 + 주민등록번호 안내 · 부·모 모두 후보", async () => {
    render(modal());
    await waitCards();
    const summary = screen.getByTestId("prior-gift-filter-summary").textContent!;
    expect(summary).toContain("전수 조회");
    expect(summary).toContain("수증자·증여자 필터는 적용되지 않습니다");
    expect(summary).toContain(UNKNOWN_HINT);
    expect(screen.queryByTestId("prior-gift-filter-opposite-parent")).toBeNull();
    expect(cardOf("R_F")).not.toBeNull();
    expect(cardOf("R_M")).not.toBeNull();
  });

  for (const gender of ["male", "female"] as const) {
    const kept = gender === "male" ? "R_F" : "R_M";
    const dropped = gender === "male" ? "R_M" : "R_F";
    it(`🔴 ${gender} — 「증여자 필터는 적용되지 않습니다」 없음 · 제외 건수 · ${dropped}만 제외 목록`, async () => {
      render(modal({ gender }));
      await waitCards();
      const summary = screen.getByTestId("prior-gift-filter-summary").textContent!;
      // 반대 단언 — 성별을 알면 증여자(반대편 부모)를 거르므로 「전수 조회」·「증여자 필터는 적용되지 않습니다」는 거짓이다
      expect(summary).not.toContain("전수 조회");
      expect(summary).not.toContain("증여자 필터는 적용되지 않습니다");
      expect(summary).not.toContain(UNKNOWN_HINT);
      expect(summary).toContain("수증자 필터는 적용되지 않습니다");
      expect(screen.getByTestId("prior-gift-filter-opposite-parent").textContent).toBe(OPPOSITE_SUMMARY(gender, 1));
      expect(cardOf(kept)).not.toBeNull();
      expect(cardOf(dropped)).toBeNull();
      expect(cardOf("R_G")).not.toBeNull();
      expect(cardOf("R_SIB")).not.toBeNull();
      fireEvent.click(screen.getByText(/제외된 이력 1건/));
      const donorLabel = gender === "male" ? "모" : "부";
      expect(
        screen.getByText(
          `• ${dropped}: ${donorLabel} 증여 이력 — 이력의 증여자 관계(${donorLabel})가 피상속인 성별(주민등록번호상 ${gender === "male" ? "남성" : "여성"})과 맞지 않아 제외했습니다. 실제로 피상속인이 증여했다면 「직접 입력하기」로 넣으세요.`,
        ),
      ).toBeTruthy();
    });
  }

  it("제외 건수는 반대편 부모 사유만 센다(이미 추가·다른 사유 제외)", async () => {
    const R_M2 = rec("R_M2", "mother", "lineal_ascendant_adult", "2022-03-01");
    const R_OLD = rec("R_OLD", "father", "lineal_ascendant_adult", "2010-03-01"); // 10년 초과
    listMock.mockResolvedValue([...RECORDS, R_M2, R_OLD]);
    render(modal({ gender: "male" }));
    await waitCards();
    expect(screen.getByTestId("prior-gift-filter-opposite-parent").textContent).toBe(OPPOSITE_SUMMARY("male", 2));
    expect(screen.getByText(/제외된 이력 3건/)).toBeTruthy();
  });
});

// ============================================================
// deps — 열린 채 성별이 바뀌면 다시 거른다
// ============================================================

describe("[DG-D] 모달 effect deps에 decedentGender", () => {
  it("🔴 열린 채 모름 → 남성 → 여성: 후보가 그때마다 바뀐다", async () => {
    const { rerender } = render(modal());
    await waitCards();
    expect(cardOf("R_M")).not.toBeNull();
    expect(cardOf("R_F")).not.toBeNull();

    rerender(modal({ gender: "male" }));
    // deps에서 decedentGender가 빠지면 effect가 다시 돌지 않아 R_M 카드가 남는다
    await waitFor(() => expect(cardOf("R_M")).toBeNull());
    expect(cardOf("R_F")).not.toBeNull();

    rerender(modal({ gender: "female" }));
    await waitFor(() => expect(cardOf("R_F")).toBeNull());
    expect(cardOf("R_M")).not.toBeNull();
  });
});

// ============================================================
// 배선 — Step3 → PriorGiftInput → 모달·표 (open 재진입 · 이력 불러오기 donor 복사)
// ============================================================

function Step3Harness({ initialRrn, initialGifts = [] }: { initialRrn: string; initialGifts?: PriorGift[] }) {
  const [form, setForm] = useState<FormState>({
    ...INITIAL_FORM,
    deathDate: DEATH,
    decedentResidentNumber: initialRrn,
    priorGifts: initialGifts,
  });
  return (
    <>
      {/* 1단계 주민등록번호 칸 대역 — Step0 전체를 띄우지 않고 같은 FormState 필드를 바꾼다 */}
      <button type="button" onClick={() => setForm((f) => ({ ...f, decedentResidentNumber: MALE_RRN }))}>
        남성 번호
      </button>
      <button type="button" onClick={() => setForm((f) => ({ ...f, decedentResidentNumber: FEMALE_RRN }))}>
        여성 번호
      </button>
      <button type="button" onClick={() => setForm((f) => ({ ...f, decedentResidentNumber: "" }))}>
        번호 지움
      </button>
      <Step3 form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} />
    </>
  );
}

const openLookup = async () => {
  fireEvent.click(screen.getByText("📋 이력에서 조회"));
  await waitCards();
};
const closeLookup = async () => {
  fireEvent.click(screen.getByText("닫기"));
  await waitFor(() => expect(screen.queryByTestId("prior-gift-filter-summary")).toBeNull());
};

describe("[DG-W] Step3 배선 — 주민등록번호 → 성별 → 이력 조회", () => {
  it("🔴 여성 번호 → 부 이력 제외 · 닫고 남성 번호로 바꿔 다시 열면 모 이력 제외 · 번호 지우면 둘 다 후보", async () => {
    render(<Step3Harness initialRrn={FEMALE_RRN} />);
    await openLookup();
    expect(cardOf("R_F")).toBeNull();
    expect(cardOf("R_M")).not.toBeNull();
    expect(screen.getByTestId("prior-gift-filter-opposite-parent").textContent).toBe(OPPOSITE_SUMMARY("female", 1));
    await closeLookup();

    fireEvent.click(screen.getByText("남성 번호"));
    await openLookup();
    expect(cardOf("R_M")).toBeNull();
    expect(cardOf("R_F")).not.toBeNull();
    expect(screen.getByTestId("prior-gift-filter-opposite-parent").textContent).toBe(OPPOSITE_SUMMARY("male", 1));
    await closeLookup();

    fireEvent.click(screen.getByText("번호 지움"));
    await openLookup();
    expect(cardOf("R_M")).not.toBeNull();
    expect(cardOf("R_F")).not.toBeNull();
    expect(screen.getByTestId("prior-gift-filter-summary").textContent).toContain(UNKNOWN_HINT);
  });

  it("읽을 수 없는 번호(6자리) = 성별 모름 → 거르지 않는다", async () => {
    render(<Step3Harness initialRrn="500101" />);
    await openLookup();
    expect(cardOf("R_M")).not.toBeNull();
    expect(cardOf("R_F")).not.toBeNull();
    expect(screen.queryByTestId("prior-gift-filter-opposite-parent")).toBeNull();
  });

  it("🔴 4-4 번호 없이 모 이력을 불러온 뒤(donor 복사) 남성 번호를 넣으면 그 행에 안내가 뜬다 · 지우면 사라진다", async () => {
    render(<Step3Harness initialRrn="" />);
    await openLookup();
    fireEvent.click(within(cardOf("R_M")!).getByText("📋 이 회차 선택"));
    // 불러온 직후 편집 대화상자가 열린다 — 닫는다
    await waitFor(() => expect(screen.getByTestId("prior-gift-edit-dialog")).toBeTruthy());
    fireEvent.click(within(screen.getByRole("dialog")).getAllByText("닫기").at(-1)!);
    await waitFor(() => expect(screen.queryByTestId("prior-gift-edit-dialog")).toBeNull());
    expect(screen.getByTestId("prior-gift-table-row-0")).toBeTruthy();
    expect(screen.queryByTestId("prior-gift-table-row-0-opposite-parent")).toBeNull();

    fireEvent.click(screen.getByText("남성 번호"));
    expect(screen.getByTestId("prior-gift-table-row-0-opposite-parent").textContent).toBe(OPPOSITE_PARENT_ROW_NOTICE);

    fireEvent.click(screen.getByText("여성 번호"));
    expect(screen.queryByTestId("prior-gift-table-row-0-opposite-parent")).toBeNull();
  });
});

// ============================================================
// 4-4 표 행 안내 — 같은 술어 · 막지 않음
// ============================================================

describe("[DG-T] 4-4 상속 모드 표 — 반대편 부모 행 안내", () => {
  const row = (donor?: GiftDonorRelation, sourceCalculationId?: string): PriorGift => ({
    giftDate: "2020-03-01",
    isHeir: true,
    giftAmount: 1 * EOK,
    giftTaxPaid: 0,
    ...(donor ? { donor } : {}),
    ...(sourceCalculationId ? { sourceCalculationId } : {}),
  });
  // 0 모(이력 배지 없음 — 이력 복원·수정 뒤) · 1 부(이력) · 2 조부모 · 3 donor 없음(직접 입력)
  const GIFTS = [row("mother"), row("father", "R_F"), row("grandparent", "R_G"), row()];
  const notices = () => GIFTS.map((_, i) => screen.queryByTestId(`prior-gift-table-row-${i}-opposite-parent`) !== null);

  it("남성 → 모 행만(sourceCalculationId 유무와 무관)", () => {
    render(<PriorGiftInput gifts={GIFTS} onChange={() => {}} mode="inheritance" heirs={[]} currentDeathDate={DEATH} decedentGender="male" />);
    expect(notices()).toEqual([true, false, false, false]);
    expect(screen.getByTestId("prior-gift-table-row-0-opposite-parent").textContent).toBe(OPPOSITE_PARENT_ROW_NOTICE);
  });

  it("여성 → 부 행만", () => {
    render(<PriorGiftInput gifts={GIFTS} onChange={() => {}} mode="inheritance" heirs={[]} currentDeathDate={DEATH} decedentGender="female" />);
    expect(notices()).toEqual([false, true, false, false]);
  });

  it("성별 모름 → 안내 없음", () => {
    render(<PriorGiftInput gifts={GIFTS} onChange={() => {}} mode="inheritance" heirs={[]} currentDeathDate={DEATH} />);
    expect(notices()).toEqual([false, false, false, false]);
  });

  it("쌍둥이 — 증여 모드는 성별을 넘겨도 안내 없음(표의 모드 가드)", () => {
    render(<PriorGiftInput gifts={GIFTS} onChange={() => {}} mode="gift" currentGiftDate="2024-01-01" currentDonor="father" decedentGender="male" />);
    expect(notices()).toEqual([false, false, false, false]);
    cleanup();
    render(<PriorGiftTableView gifts={GIFTS} selectedIndex={null} onSelect={() => {}} mode="gift" decedentGender="female" />);
    expect(notices()).toEqual([false, false, false, false]);
  });
});
