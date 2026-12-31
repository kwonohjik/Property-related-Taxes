/**
 * filing-form-9-data anchor — 별지 제9호서식 데이터 어댑터 (FF9-1~18)
 *
 * 종합사례 fixture(comprehensive-case-pdf)로 calcInheritanceTax 실행 → 이미지1·2 값 재현.
 * Plan §8 · Design §9. 단일 진실(buildSummaryTable + result) 검증.
 */

import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  buildFilingForm9Data,
  buildDecedentAddressText,
} from "@/lib/calc/filing-form-9-data";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business-autoderive";
import {
  EXAMPLE_HEIRS,
  EXAMPLE_INPUT,
} from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";

const DEATH_DATE = "2023-03-05"; // 이미지1 상속개시일

describe("별지 제9호서식 데이터 어댑터 (FF9-1~18)", () => {
  const result = calcInheritanceTax(EXAMPLE_INPUT);
  const data = buildFilingForm9Data(result, EXAMPLE_HEIRS, DEATH_DATE);
  const v = data.values;

  it("FF9-1: ⑱ 상속세과세가액 = 8,775,000,000", () => {
    expect(v["⑱"]).toBe(8_775_000_000);
  });
  it("FF9-2: ⑲ 상속공제액 = 4,600,000,000", () => {
    expect(v["⑲"]).toBe(4_600_000_000);
  });
  it("FF9-3: ㉑ 과세표준 = 4,175,000,000", () => {
    expect(v["㉑"]).toBe(4_175_000_000);
  });
  it("FF9-4: ㉒ 세율 = 0.5 (50%)", () => {
    expect(v["㉒"]).toBe(0.5);
  });
  it("FF9-5: ㉓ 산출세액 = 1,627,500,000", () => {
    expect(v["㉓"]).toBe(1_627_500_000);
  });
  it("FF9-6: ㉔ 세대생략가산액 = 30,232,198", () => {
    expect(v["㉔"]).toBe(30_232_198);
  });
  it("FF9-7: ㉕ 산출세액(㉓+㉔) = 1,657,732,198", () => {
    expect(v["㉕"]).toBe(1_657_732_198);
  });
  it("FF9-8: ㉚ §28 증여세액공제 = 592,000,000 (⑩c + ⑫c)", () => {
    expect(v["㉚"]).toBe(592_000_000);
  });
  it("FF9-9: ㉞ §69 신고세액공제 = 31,971,966", () => {
    expect(v["㉞"]).toBe(31_971_966);
  });
  it("FF9-10: ㉘ 계 = 623,971,966 (㉙ + ㉞) — 사용자 확정값", () => {
    expect(v["㉘"]).toBe(623_971_966);
  });
  it("FF9-11: ㊶ 납부할세액 = 1,033,760,232", () => {
    expect(v["㊶"]).toBe(1_033_760_232);
  });

  // ── 자기일관성 ──
  it("FF9-12: 자기일관성 ㉕ − ㉘ === ㊶ (V-3·V-2 정합)", () => {
    expect(v["㉕"] - v["㉘"]).toBe(v["㊶"]);
  });
  it("FF9-18: 자기일관성 ⑱ − ⑲ − ⑳ === ㉑ (과세표준 산식)", () => {
    expect(v["⑱"] - v["⑲"] - v["⑳"]).toBe(v["㉑"]);
  });
  it("FF9-자기일관: ㉘ === ㉚ + ㉞ (㉜㉝㉟=0)", () => {
    expect(v["㉘"]).toBe(v["㉚"] + v["㉞"]);
  });
  it("FF9-자기일관: ㉕ === ㉓ + ㉔", () => {
    expect(v["㉕"]).toBe(v["㉓"] + v["㉔"]);
  });

  // ── V-2 해소: ㉟ 그 밖의 공제 = 0 (사전증여 영리법인은 ㉚ §28, 이중계상 0) ──
  it("FF9-16: ㊱ 면제분 납부세액 = 0 (사전증여 영리법인만 — 면제는 ㉚ §28에 포함)", () => {
    expect(v["㊱"]).toBe(0);
  });
  it("FF9-17: ㊱ 미중복 → ㉕ − ㉘ + ㊱ === ㊶ (㊱=0이므로 ㉕−㉘과 동일)", () => {
    expect(v["㉕"] - v["㉘"] + v["㊱"]).toBe(v["㊶"]);
  });

  // ── 2026.3.20. 개정 신설 칸 ──
  it("FF9-2026-1: ㊲ 공제·면제 후 납부할 세액 = ㉕ + ㉖ − ㉗ − ㉘ + ㊱", () => {
    expect(v["㊲"]).toBe(v["㉕"] + v["㉖"] - v["㉗"] - v["㉘"] + v["㊱"]);
    expect(v["㊲"]).toBe(1_033_760_232);
  });
  it("FF9-2026-2: ㊳ 가업상속 납부유예 세액 = 0 (엔진 미지원) · dash", () => {
    expect(v["㊳"]).toBe(0);
    expect(data.rightRows.find((r) => r.number === "㊳")?.display).toBe("dash");
  });
  it("FF9-2026-3: ㊶ 납부할 세액(합계액) = ㊲ − ㊳ + ㊴ + ㊵", () => {
    expect(v["㊶"]).toBe(v["㊲"] - v["㊳"] + v["㊴"] + v["㊵"]);
  });
  it("FF9-2026-4: 우측 칸 순서 = ㊱ ㊲ ㊳ ㊴ ㊵ ㊶ ㊷ ㊸ ㊹ ㊺", () => {
    expect(data.rightRows.map((r) => r.number).filter(Boolean)).toEqual([
      "㊱", "㊲", "㊳", "㊴", "㊵", "㊶", "㊷", "㊸", "㊹", "㊺",
    ]);
  });

  // ── 도출 (식별정보·날짜) ──
  it("FF9-13: 신고기한 도출(말일+6개월, §67①) = 2023-09-30", () => {
    expect(data.filingDueDate).toBe("2023-09-30");
  });
  it("FF9-14: 분납기한 도출(+2개월, §70②) = 2023-11-30", () => {
    expect(data.installmentDueDate).toBe("2023-11-30");
  });
  it("FF9-15: 대표상속인(sortHeirs[0]) 관계 라벨 도출 — 비어있지 않음", () => {
    expect(data.declarant).not.toBeNull();
    expect(data.declarant?.relationLabel.length).toBeGreaterThan(0);
  });
  it("FF9-15b: ⑬ 상속개시일 = 2023-03-05", () => {
    expect(data.deathDate).toBe("2023-03-05");
  });
  it("FF9-15c: ⑧⑨ 피상속인 인적사항 Step1 입력 pass-through", () => {
    const d2 = buildFilingForm9Data(result, EXAMPLE_HEIRS, DEATH_DATE, "홍 피상", "350505-1234567");
    expect(d2.decedentName).toBe("홍 피상");
    expect(d2.decedentResidentNumber).toBe("350505-1234567");
  });
  it("FF9-15d: 피상속인 미입력 시 빈 문자열", () => {
    expect(data.decedentName).toBe("");
    expect(data.decedentResidentNumber).toBe("");
  });

  // ── 행 빌드 구조 ──
  it("leftRows 18개(⑱~㉟) · rightRows 영리법인면제·납부방법 헤더 포함", () => {
    expect(data.leftRows.length).toBe(18);
    expect(data.leftRows.every((r) => r.column === "left")).toBe(true);
    expect(data.rightRows.some((r) => r.display === "header")).toBe(true);
    expect(data.rightRows.every((r) => r.column === "right")).toBe(true);
  });
  it("㉒ 행은 display='rate' formula='50%'", () => {
    const r21 = data.leftRows.find((r) => r.number === "㉒");
    expect(r21?.display).toBe("rate");
    expect(r21?.formula).toBe("50%");
  });
});

/**
 * L-10 anchor — §67① 신고기한 edge 케이스 (2026-06-04)
 *
 * 산식: 상속개시월 말일 다음날부터 6개월 = 만료 월의 말일 (국세기본법 §4 → 민법 §157·§160①).
 * 기존 anchor(FB-07~09, family-business-autoderive.test.ts)의 일반 케이스를 보완하는
 * edge 케이스 — 특히 2/29 윤년과 월말 사망 케이스.
 *
 * 법령 근거: 상증법 §67① "상속개시일이 속하는 달의 말일부터 6개월 이내"
 *   국세기본법 §4 → 민법 §157(초일 불산입 원칙, 단서: 오전 0시 시작 시 산입)
 *   민법 §160②③(역에 의한 계산) 준용.
 *   종전 endOfMonth + addMonths 는 30·28일 달에서 1~3일 짧았다(2026-12-07 정정).
 */
describe("L-10 — §67① 신고기한 edge 케이스 (deriveDueDates / calcInheritanceFilingDeadline)", () => {
  // 일반 케이스 — 기존 FB-07~09와 일치 확인 (회귀 방어)
  it("DUE-01: 3/15 사망 → 3월 말일+6M = 9/30 (일반 케이스)", () => {
    expect(calcInheritanceFilingDeadline("2024-03-15")).toBe("2024-09-30");
  });
  it("DUE-02: 8/31 사망 → 8월 말일+6M = 2025-02-28 (2월 말일 보정, §160③)", () => {
    expect(calcInheritanceFilingDeadline("2024-08-31")).toBe("2025-02-28");
  });
  it("DUE-03: 12/31 사망 → 12월 말일+6M = 6/30 (6월 말일 보정, §160③)", () => {
    expect(calcInheritanceFilingDeadline("2024-12-31")).toBe("2025-06-30");
  });

  // 말일이 28·29·30일인 달 — 2026-12-07 정정(종전 L-10 「실무 표준 8/29」는 근거 없는 추정이었다).
  // 「속하는 달의 말일부터 6개월」: 말일은 초일불산입(민법 §157) → 다음 달 1일부터 역으로(§160①)
  // → 만료 월의 말일. 국세청 증여세 안내 「증여일 2021.4.10. → 신고기한 2021.7.31.」와 같은 계산.
  // calcInheritanceFilingDeadline 은 국세기본법 §5① 연장까지 반영한다(사후관리 이자 기산)
  it("DUE-04: 2024-02-29(윤년 말일) 사망 → 3/1부터 6개월 = 2024-08-31(토) → 9/2", () => {
    expect(calcInheritanceFilingDeadline("2024-02-29")).toBe("2024-09-02");
  });
  it("DUE-05: 2024-02-15 사망 → 2월 말일(2/29)부터 6개월 = 8/31(토) → 9/2", () => {
    expect(calcInheritanceFilingDeadline("2024-02-15")).toBe("2024-09-02");
  });
  it("DUE-06: 2025-02-28(비윤년 말일) 사망 → 2025-08-31(일) → 9/1", () => {
    expect(calcInheritanceFilingDeadline("2025-02-28")).toBe("2025-09-01");
  });
  it("DUE-08: 30일로 끝나는 달 — 2025-04-10 사망 → 2025-10-31 · 11월 사망 → 다음 해 5/31", () => {
    expect(calcInheritanceFilingDeadline("2025-04-10")).toBe("2025-10-31");
    expect(calcInheritanceFilingDeadline("2026-11-15")).toBe("2027-05-31");
  });

  // buildFilingForm9Data를 통한 통합 확인
  it("DUE-07: buildFilingForm9Data — 2023-03-05 사망 → filingDueDate = 2023-09-30", () => {
    const result = calcInheritanceTax(EXAMPLE_INPUT);
    const data = buildFilingForm9Data(result, EXAMPLE_HEIRS, "2023-03-05");
    expect(data.filingDueDate).toBe("2023-09-30");
    expect(data.installmentDueDate).toBe("2023-11-30");
  });
});

// ============================================================
// 피상속인 주소 표시 (별지9호 ⑩칸) — 도로명+상세, 지번 fallback
// E2E가 Vworld 외부 API 의존으로 못 한 핵심 표시 로직을 단위 테스트로 검증
// ============================================================

describe("buildDecedentAddressText — 별지9호 ⑪ 주소 표시", () => {
  const base = { building: "", lng: "", lat: "" };

  it("ADDR-01: undefined → 빈 문자열", () => {
    expect(buildDecedentAddressText(undefined)).toBe("");
  });

  it("ADDR-02: 도로명 + 상세 → '도로명 상세'", () => {
    expect(
      buildDecedentAddressText({
        ...base,
        road: "서울특별시 강남구 테헤란로 123",
        jibun: "서울특별시 강남구 역삼동 100-1",
        detail: "101동 202호",
      }),
    ).toBe("서울특별시 강남구 테헤란로 123 101동 202호");
  });

  it("ADDR-03: 도로명만(상세 없음) → 도로명 단독", () => {
    expect(
      buildDecedentAddressText({
        ...base,
        road: "서울특별시 강남구 테헤란로 123",
        jibun: "",
        detail: "",
      }),
    ).toBe("서울특별시 강남구 테헤란로 123");
  });

  it("ADDR-04: 도로명 없음 → 지번 fallback + 상세", () => {
    expect(
      buildDecedentAddressText({
        ...base,
        road: "",
        jibun: "서울특별시 강남구 역삼동 100-1",
        detail: "202호",
      }),
    ).toBe("서울특별시 강남구 역삼동 100-1 202호");
  });

  it("ADDR-05: 도로명·지번 모두 없음 → 상세 단독", () => {
    expect(
      buildDecedentAddressText({ ...base, road: "", jibun: "", detail: "202호" }),
    ).toBe("202호");
  });

  it("ADDR-06: 전부 빈 값/공백 → 빈 문자열", () => {
    expect(
      buildDecedentAddressText({ ...base, road: "  ", jibun: "", detail: "" }),
    ).toBe("");
  });
});

describe("[H-49] ㉜ 외국납부·㉝ 단기세액공제 서식 노출 (creditDetail 단일진실)", () => {
  it("㉜ = creditDetail.foreignTaxCredit (하드코딩 0 아님) + ㉘ 계에 반영", () => {
    const input = {
      ...EXAMPLE_INPUT,
      creditInput: {
        ...EXAMPLE_INPUT.creditInput,
        foreignTaxPaid: 400_000_000,
        foreignInheritanceTaxBase: 1_000_000_000,
      },
    };
    const r = calcInheritanceTax(input);
    const d = buildFilingForm9Data(r, EXAMPLE_HEIRS, DEATH_DATE);
    expect(r.creditDetail.foreignTaxCredit).toBeGreaterThan(0);
    // 수정 전: ㉛ = 0 (하드코딩) → 엔진 계산 외국납부세액공제 서식 소실
    expect(d.values["㉜"]).toBe(r.creditDetail.foreignTaxCredit);
    expect(d.values["㉝"]).toBe(r.creditDetail.shortTermReinheritCredit);
    // ㉗ 계 = ㉘ + ㉛ + ㉜ + ㉝ 에 외국납부분이 포함
    expect(d.values["㉘"]).toBeGreaterThanOrEqual(r.creditDetail.foreignTaxCredit);
  });
});
