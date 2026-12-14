/**
 * 문구 미확인 31건 중 가업상속 7건 — 「자동 복귀」 안내 3 · 중견기업 200% 한도 4 · 배우자 간주 1
 * (#4308·#4310이 바꾼 문장이 실제 화면에 뜨는지 상태를 만들어 확인)
 */
import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { expectRendered, clickAllButtons, bodyText } from "./_helpers";

const INIT: FamilyBusinessInheritanceInput = {
  businessType: "corporate",
  operatingYears: 12,
  enterpriseSize: "medium",
  isEligibleIndustry: true,
  decedentCEORequirementMet: false,
  heirIsAdult: false,
  heirTwoYearEngagement: false,
  heirOfficerByFilingDeadline: false,
  heirCEOWithinTwoYears: false,
  unrelatedAssetsAcknowledged: false,
  postManagementAcknowledged: false,
};

function Harness() {
  const [fb, setFb] = useState<FamilyBusinessInheritanceInput | undefined>(INIT);
  return (
    <FamilyBusinessEligibilitySection
      familyBusiness={fb}
      onChange={setFb}
      deathDate="2025-03-01"
      heirs={[]}
    />
  );
}

afterEach(cleanup);

describe("가업상속 — 미확인 문구 렌더", () => {
  it("중견기업 선택 시 200% 한도 문구(화면 노출 2건 + 라디오 설명은 비노출)", () => {
    render(<Harness />);
    // 8번: inline 라디오는 description을 그리지 않는다(법령 배지 추출에만 사용) — 화면에 안 뜨는 문구
    expect(bodyText()).not.toContain("평균매출 5천억 미만 + 200% 한도 적용");
    expectRendered("§18의2② 200% 한도 산정 (중견기업 한정)");
    expectRendered(
      "가업상속인의 가업외 상속재산(채무 차감)이 납부세액의 200%를 초과하면 공제 배제됩니다. 미입력 시 200% 한도를 계산하지 않습니다 (적용 여부 불명확).",
    );
  });

  it("피상속인 수동 보정 펼침 → 「자동 복귀」 안내 2건", () => {
    render(<Harness />);
    const n = clickAllButtons((el) => fireEvent.click(el), /수동 보정/);
    if (n === 0) throw new Error("수동 보정 버튼 없음");
    expectRendered("계속 보유 확인 후 수동 보정. 「자동 복귀」를 누르면 자동판정으로 돌아갑니다.");
    expectRendered(
      "2호(10년 승계 계속재직) 해당 또는 자동과 다른 경우. 「자동 복귀」를 누르면 자동판정으로 돌아갑니다.",
    );
  });

  it("상속인 수동 보정 펼침 → 「자동 복귀」 안내 + 배우자 간주 설명", () => {
    render(<Harness />);
    clickAllButtons((el) => fireEvent.click(el), /수동 보정/);
    // 같은 문장이 피상속인 쪽에도 2번 있다 — 상속인 쪽 1번까지 합쳐 정확히 3번이어야 한다(문장이 바뀌면 줄어든다)
    const sentence = "「자동 복귀」를 누르면 자동판정으로 돌아갑니다.";
    expect(bodyText().split(sentence).length - 1).toBe(3);
    expectRendered("충족 시 상속인 본인의 4종 요건 평가 생략 (상증령 §15③2호 후단 간주)");
  });
});
