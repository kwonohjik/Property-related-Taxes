/**
 * @vitest-environment jsdom
 *
 * 상속인 생년월일 소실 — 주민번호에서 다시 채운다 (사용자 결정 2026-12-16).
 *
 * 결함: 관계를 배우자·기타로 바꾸면 changeHeirRelation이 생년월일만 지우고 주민번호는 남겼다. 되돌려도 복구되지 않았고, 화면은
 * 주민번호 파싱값으로 「생년월일 자동 도출」을 보여 주며 직접 입력칸을 숨겼고, ⑧·⑫는 주민번호만 있어도 통과시켰다. 엔진은 birthDate만
 * 읽어 미성년자·연로자·장애인 공제가 조용히 0원이 됐다(실측: 2015생 자녀 미성년자공제 9천만 → 0, 장애인 배우자 → 0).
 * 함께: 배우자·기타는 주민번호가 없을 때 ⑧이 생년월일 직접 입력을 요구하는데 칸이 없었다(막다른 길) · 지워진 채 저장된 이력 복원 healing.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { changeHeirRelation, HeirEditor } from "@/components/calc/HeirEditor";
import { healHeirBirthDatesFromResidentNumber, INITIAL_FORM, pruneOrphanHeirReferences } from "@/components/calc/inheritance/shared";
import { withResidentNumberBirthDate } from "@/lib/calc/heir-birth-date";
import { calcPersonalDeductions } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2025-06-01";
// 2015-03-10생 남성(7번째 자리 3 = 2000년대 남성)
const child: Heir = { id: "c", name: "자녀", relation: "child", residentNumber: "1503103123456", birthDate: "2015-03-10", gender: "male" };

describe("관계 변경 — 주민번호 생년월일은 지워지지 않는다", () => {
  it("자녀 → 배우자 → 자녀: 생년월일 유지 → 미성년자공제 9천만(종전 0)", () => {
    const back = changeHeirRelation(changeHeirRelation(child, "spouse"), "child");
    expect(back.birthDate).toBe("2015-03-10");
    expect(calcPersonalDeductions([back], DEATH).minorDeduction).toBe(90_000_000);
  });

  it("자녀 → 기타 → 자녀, 수유자 → 배우자 → 수유자도 같다", () => {
    expect(changeHeirRelation(changeHeirRelation(child, "other"), "child").birthDate).toBe("2015-03-10");
    const legatee = { ...child, relation: "legatee" as const };
    expect(changeHeirRelation(changeHeirRelation(legatee, "spouse"), "legatee").birthDate).toBe("2015-03-10");
  });

  it("장애인 자녀 → 배우자(한 번만): 배우자 장애인공제가 생년월일로 계산된다(종전 0)", () => {
    const disabled: Heir = { id: "d", name: "장애인", relation: "child", residentNumber: "7001012123456", birthDate: "1970-01-01", gender: "female", isDisabled: true };
    const spouse = changeHeirRelation(disabled, "spouse");
    expect(spouse.birthDate).toBe("1970-01-01");
    expect(calcPersonalDeductions([spouse], DEATH).disabledDeduction).toBeGreaterThan(0);
  });

  it("주민번호 없이 직접 입력한 생년월일은 종전대로 배우자에서 정리 · 법인은 모두 지움", () => {
    const direct: Heir = { id: "x", name: "직접", relation: "child", birthDate: "2015-03-10" };
    expect(changeHeirRelation(direct, "spouse").birthDate).toBeUndefined();
    const corp = changeHeirRelation(child, "corporate");
    expect(corp.birthDate).toBeUndefined();
    expect(corp.residentNumber).toBeUndefined();
  });
});

describe("헬퍼 withResidentNumberBirthDate", () => {
  it("빈 생년월일만 채우고, 있는 값·해석 안 되는 주민번호·법인은 그대로", () => {
    expect(withResidentNumberBirthDate({ relation: "spouse", residentNumber: "1503103123456" }).birthDate).toBe("2015-03-10");
    expect(withResidentNumberBirthDate({ relation: "child", residentNumber: "1503103123456", birthDate: "2000-01-01" }).birthDate).toBe("2000-01-01");
    expect(withResidentNumberBirthDate({ relation: "child", residentNumber: "1513103123456" }).birthDate).toBeUndefined(); // 13월
    expect(withResidentNumberBirthDate({ relation: "corporate", residentNumber: "1503103123456" }).birthDate).toBeUndefined();
  });
});

describe("저장된 이력 복원 healing", () => {
  const lost: Heir = { ...child, birthDate: undefined };

  it("생년월일이 지워진 채 저장된 상속인을 주민번호로 채운다 · 바뀐 것 없으면 같은 객체", () => {
    const healed = healHeirBirthDatesFromResidentNumber({ heirs: [lost] });
    expect(healed.heirs![0].birthDate).toBe("2015-03-10");
    const intact = { heirs: [child] };
    expect(healHeirBirthDatesFromResidentNumber(intact)).toBe(intact);
  });

  it("채운 생년월일로 사전증여 자동 기납부도 다시 계산(2020 3천만 — 성년 0 → 미성년 1,000,000)", () => {
    const gift: PriorGift = {
      giftDate: "2020-06-01",
      giftAmount: 30_000_000,
      giftTaxPaid: 0,
      isHeir: true,
      doneeId: "c",
      beneficiaryType: "heir",
      doneeRelation: "lineal_descendant",
      priorGiftTaxSource: "auto",
    };
    const saved = { heirs: [lost], priorGifts: [gift] };
    const healed = healHeirBirthDatesFromResidentNumber(saved);
    const form = pruneOrphanHeirReferences({ ...INITIAL_FORM, deathDate: DEATH, ...healed }, saved.heirs);
    expect(form.priorGifts[0].giftTaxPaid).toBe(1_000_000);
  });
});

describe("배우자·기타 — 주민번호가 해석되지 않으면 생년월일 입력칸(종전 칸 없음 → ⑧ 막다른 길)", () => {
  const renderHeir = (heir: Heir) =>
    render(<HeirEditor heir={heir} index={0} deathDate={DEATH} allHeirs={[heir]} onUpdate={() => {}} onRemove={() => {}} />);

  it("배우자(주민번호 없음): 「장애인공제 기대여명 판별용」 칸", () => {
    renderHeir({ id: "s", name: "배우자", relation: "spouse" });
    expect(screen.getByText("(장애인공제 기대여명 판별용)")).toBeTruthy();
  });

  it("기타(주민번호 없음): 「미성년자·연로자·장애인 공제 판별용」 칸", () => {
    renderHeir({ id: "o", name: "기타", relation: "other" });
    expect(screen.getByText("(미성년자·연로자·장애인 공제 판별용)")).toBeTruthy();
  });

  it("주민번호가 해석되면 칸 없음(자동 도출 표시)", () => {
    renderHeir({ id: "s", name: "배우자", relation: "spouse", residentNumber: "7001012123456", birthDate: "1970-01-01" });
    expect(screen.queryByText("(장애인공제 기대여명 판별용)")).toBeNull();
  });
});
