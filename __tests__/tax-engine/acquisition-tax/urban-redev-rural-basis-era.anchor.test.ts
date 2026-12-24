/**
 * 주거환경개선·재개발 감면분 농어촌특별세 비과세 근거 — 적용 조문 × 시기 (취득세 감면 후속 리뷰 §8 범위 밖 발견 · 종전 §74 농특세 근거)
 *
 * KoreanLaw 실독(2026-12-22) — 농어촌특별세법 시행령 §4:
 * - 2022.2.18. 시행본(MST 240651): ③(법 §4 8호 목록) 「… 제73조제3항, 제74조제4항ㆍ제5항, 제92조 …」 · ⑥5호(법 §4 12호 목록) 「… 제73조의2, 제74조제1항ㆍ제3항, 제76조제1항 …」
 *   (영 제30355호 부칙 제5조② — 2020.1.15. 「"제74조제3항"을 "제74조제4항ㆍ제5항"으로 … "제74조제1항"을 "제74조제1항ㆍ제3항"으로 한다」)
 * - 2023.3.14. 시행본(MST 248735 · 2024.2.28.까지): ④ 같은 8호 목록 · ⑦5호 「… 제73조의2, 제74조제1항ㆍ제3항, 제76조제1항 …」
 * - 2024.2.29. 시행본(영 제34275호 · MST 260985): ⑦5호 「… 제73조제1항, 제73조의2, 제74조제3항, 제74조의2제1항 …」(「제74조제1항」 빠짐)
 *   부칙 제2조① 「제4조제7항제5호의 개정규정은 이 영 시행 이후 지방세를 감면받는 경우부터 적용한다」 · ② 「법률 제19232호 지방세특례제한법 일부개정법률
 *   부칙 제11조제1항에 따라 종전의 「지방세특례제한법」 … 제74조제1항에 따라 취득세를 면제받는 경우에는 제4조제7항제5호의 개정규정에도 불구하고 종전의 규정에 따른다」
 * - 농어촌특별세법 §4 9호 「대통령령으로 정하는 서민주택에 대한 취득세 또는 등록에 대한 등록면허세의 감면」(현행)
 *
 * 종전 §74① 면제분 = 12호 목록(⑥5호/⑦5호) · 현행 ④⑤·종전 ③·종전 ⑤3호 경감분 = 8호 목록(③/④) — 감면분 농특세 0원.
 * 2024.2.29. 이후 부칙 §11① 밖 종전 ① 면제(Q-1)는 국민주택 규모 이하 주택이면 §4 9호(0원), 그 밖은 비과세 근거가 없어
 * 농어촌특별세법 §5①1호 감면세액 × 100분의 20 과세(Q-1 세액 수정 — 수정 전 0원이라 실패 확인).
 * 2024.2.28. 이전 취득은 취득일(납세의무 성립 — 국세기본법 §21②9호·농어촌특별세법 §2②1호·지방세기본법 §34①1호, 국세기본법 §18② 소급과세 금지와 정합) 기준으로 비과세 계산하고,
 * 부칙 제2조① 「감면받는 경우」를 신고·결정 시점으로 읽을지는 직접 해석례가 없어(확인 필요) 그 한계만 고지한다.
 */
import { describe, it, expect } from "vitest";
import { RD_OWNER, urbanBuild, urbanBuy } from "../_helpers/urban-redev";
import { replBuy } from "../_helpers/replacement";

const L3 = "농어촌특별세법 시행령 §4③";
const L4 = "농어촌특별세법 시행령 §4④";
const L65 = "농어촌특별세법 시행령 §4⑥5호";
const L75 = "농어촌특별세법 시행령 §4⑦5호";
const SEOMIN = "농어촌특별세법 §4 9호";
const rural = (b: readonly string[]) => b.filter((s) => s.startsWith("농어촌특별세법 시행령 §4") || s === SEOMIN);
/** Q-1 고지(감면분 농특세 과세 · 납부세액에 더함) — 다른 경로에 붙지 않는지 안전망으로도 쓴다 */
const Q1 = "감면세액의 100분의 20";
/** 2024.2.28. 이전 취득 · Q-1 사실관계 — 취득일(납세의무 성립일) 기준 비과세 계산 + 부칙 제2조① 「감면받는 경우」 해석례 없음 확인 필요 고지 */
const PRE = "부칙 제2조①";
const RURAL_ON = "농어촌특별세법 §5①1호";

const P0 = { minTaxSameOwnerPriorTax: 0 } as const;
/** ⓒ 재개발 원조합원 · 2020~2022 취득(관리처분 인가일 불요) */
const BC = { ...RD_OWNER, urbanRedevMgmtPlanDate: undefined, urbanRedevIsSuccessor: false, ...P0 } as const;
/** ⓑ 관리처분 인가 2022-12-30 · 2023 이후 취득 */
const B = { ...RD_OWNER, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: false, ...P0 } as const;
/** ⓐ 사업시행인가 2019-12-31 · 대상 유형 아님 → 종전 ① 소유자 면제분 · 관리처분 인가 2023-05-01(부칙 §11① 밖) */
const A = { ...RD_OWNER, urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: false, urbanRedevIsSuccessor: false, ...P0 } as const;
/** ⓐ 재개발 시행자 체비지·보류지(종전 ①) */
const RES = { urbanRedevProject: "redevelopment", urbanRedevClause: "developer_reserved", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevMgmtPlanDate: undefined, ...P0 } as const;

type R = ReturnType<typeof urbanBuild>;
const tax = (r: R) => [r.reductionAmount, r.localEducationTaxReduction ?? 0, r.ruralSpecialTaxReduction ?? 0, r.ruralSpecialTaxOnReduction ?? 0, r.totalTaxAfterReduction];
const EXEMPT_ALL = [11_900_000, 680_000, 0, 0, 2_220_000];
const EXEMPT_RELIEF = [11_620_000, 664_000, 0, 0, 2_516_000];
const EXEMPT_90 = [9_520_000, 544_000, 680_000, 0, 5_056_000];

describe("종전 §74① 면제분 — 12호 목록(2022.12.31.까지 ⑥5호 · 2023.1.1.부터 ⑦5호) · 세액 그대로", () => {
  it.each([
    ["P3 ⓒ 2022 · 청산금 0", () => urbanBuild(500_000_000, 59, "2022-06-10", { ...BC, urbanRedevLiquidationAmount: 0 }), [L65], EXEMPT_ALL],
    ["P4 ⓒ 2022 · 청산금 1억 · 59㎡(과세분 종전 ⑤3호 경감)", () => urbanBuild(500_000_000, 59, "2022-06-10", { ...BC, urbanRedevLiquidationAmount: 100_000_000 }), [L65, L3], EXEMPT_RELIEF],
    ["P5 ⓑ 2023 · 청산금 0", () => urbanBuild(500_000_000, 59, "2023-06-10", { ...B, urbanRedevLiquidationAmount: 0 }), [L75], EXEMPT_ALL],
    ["P6 ⓑ 2024 · 청산금 1억 · 59㎡ — 영 제34275호 부칙 제2조② 종전 규정", () => urbanBuild(500_000_000, 59, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 }), [L75, L4], EXEMPT_RELIEF],
    ["P7 ⓑ 2024 · 90㎡(과세분 경감 없음 → 8호 몫 없음)", () => urbanBuild(500_000_000, 90, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 }), [L75], EXEMPT_90],
    ["P11 ⓐ 종전 ① 소유자 2022", () => urbanBuild(500_000_000, 90, "2022-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 }), [L65], EXEMPT_90],
    ["P12 ⓐ 종전 ① 소유자 2023", () => urbanBuild(500_000_000, 90, "2023-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 }), [L75], EXEMPT_90],
    ["P12b ⓐ 종전 ① 소유자 2024-02-28", () => urbanBuild(500_000_000, 90, "2024-02-28", { ...A, urbanRedevLiquidationAmount: 100_000_000 }), [L75], EXEMPT_90],
    ["P10b ⓐ 관리처분 2022-12-30(V-10 · 부칙 §11①에도 해당) · 2025", () => urbanBuild(500_000_000, 90, "2025-06-10", { ...A, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevLiquidationAmount: 100_000_000 }), [L75], EXEMPT_90],
    ["P13 ⓐ 재개발 시행자 체비지 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", RES), [L65], EXEMPT_ALL],
  ] as const)("%s", (_, at, basis, taxes) => {
    const r = at();
    expect(r.reductionType).toBe("urban_redev");
    expect(rural(r.legalBasis)).toEqual(basis);
    expect(tax(r)).toEqual(taxes);
    expect(r.urbanRedevDetail?.warnings.join(" ")).not.toContain(Q1);
  });

  it("2024.2.29. 이후 ⓑ(부칙 §11①)는 영 제34275호 부칙 제2조②로 종전 규정을 따른다는 고지", () => {
    const r = urbanBuild(500_000_000, 59, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.urbanRedevDetail?.warnings.join(" ")).toContain("부칙 제2조②");
    const before = urbanBuild(500_000_000, 59, "2024-02-28", { ...B, urbanRedevLiquidationAmount: 100_000_000 });
    expect(before.urbanRedevDetail?.warnings.join(" ")).not.toContain("부칙 제2조②");
  });

  it("S1 순차 적용 1차 ⓒ 매매 2022 + 생애최초 — [⑥5호, §4 9호] · 감면 5,000,000 · 총세액 0", () => {
    const r = urbanBuy(500_000_000, 59, "2022-08-10", { ...BC, urbanRedevLiquidationAmount: 0, isFirstHome: true });
    expect(r.stackedReduction?.type).toBe("first_home");
    expect(rural(r.legalBasis)).toEqual([L65, SEOMIN]);
    expect([r.reductionAmount, r.ruralSpecialTaxOnReduction ?? 0, r.totalTaxAfterReduction]).toEqual([5_000_000, 0, 0]);
  });
});

describe("경계 — 2023.1.1.(12호 목록 ⑥→⑦) · 2024.2.29.(⑦5호에서 「제74조제1항」 삭제)", () => {
  it("ⓑⓒ 청산금 0 — 2022-12-31 ⑥5호 / 2023-01-01 ⑦5호", () => {
    expect(rural(urbanBuild(500_000_000, 59, "2022-12-31", { ...BC, urbanRedevLiquidationAmount: 0 }).legalBasis)).toEqual([L65]);
    expect(rural(urbanBuild(500_000_000, 59, "2023-01-01", { ...B, urbanRedevLiquidationAmount: 0 }).legalBasis)).toEqual([L75]);
  });
  it("ⓐ 체비지 59㎡ 주택 — 2024-02-28 ⑦5호 / 2024-02-29 §4 9호(국민주택 규모) · 세액 그대로", () => {
    const pre = urbanBuild(500_000_000, 59, "2024-02-28", RES);
    const post = urbanBuild(500_000_000, 59, "2024-02-29", RES);
    expect(rural(pre.legalBasis)).toEqual([L75]);
    expect(rural(post.legalBasis)).toEqual([SEOMIN]);
    expect(tax(pre)).toEqual(EXEMPT_ALL);
    expect(tax(post)).toEqual(EXEMPT_ALL);
  });
});

describe("Q-1 — 2024.2.29. 이후 · 부칙 §11① 밖 종전 ① 면제 — 국민주택 규모 이하 주택만 비과세(§4 9호) · 그 밖은 §5①1호 20% 과세", () => {
  it("P13b 체비지 2025 · 59㎡ 주택 → §4 9호 · 확인 필요 고지 없음", () => {
    const r = urbanBuild(500_000_000, 59, "2025-06-10", RES);
    expect(rural(r.legalBasis)).toEqual([SEOMIN]);
    expect(tax(r)).toEqual(EXEMPT_ALL);
    expect(r.urbanRedevDetail?.warnings.join(" ")).not.toContain(Q1);
    expect(r.legalBasis).not.toContain(RURAL_ON);
  });
  it("ⓐ 종전 ① 소유자 2025 · 59㎡ → §4 9호", () => {
    const r = urbanBuild(500_000_000, 59, "2025-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    expect(rural(r.legalBasis)).toEqual([SEOMIN]);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.legalBasis).not.toContain(RURAL_ON);
  });
  it.each([
    // 감면 9,520,000 × 20% = 1,904,000 · 납부 5,056,000 + 1,904,000
    ["P10 ⓐ 관리처분 2023-05-01 · 90㎡ · 2025(면제분·과세분 나눔 경로)", () => urbanBuild(500_000_000, 90, "2025-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 }),
      [9_520_000, 544_000, 680_000, 1_904_000, 6_960_000]],
    // 화면 경로 ⓐ 매매 — 감면 3,400,000 × 20% = 680,000 · 납부 2,080,000 + 680,000
    ["ⓐ 종전 ① 소유자 매매 90㎡ 2025", () => urbanBuy(500_000_000, 90, "2025-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 }),
      [3_400_000, 340_000, 680_000, 680_000, 2_760_000]],
    // 감면 11,900,000 × 20% = 2,380,000 · 납부 2,370,000 + 2,380,000
    ["체비지 2025 · 90㎡ 주택(감면율 경로)", () => urbanBuild(500_000_000, 90, "2025-06-10", RES), [11_900_000, 680_000, 850_000, 2_380_000, 4_750_000]],
    // 감면 17,000,000 × 20% = 3,400,000 · 납부 3,450,000 + 3,400,000
    ["체비지 2025 · 건물(비주택)", () => urbanBuy(500_000_000, 0, "2025-06-10", { ...RES, propertyType: "building", areaSqm: undefined }), [17_000_000, 1_700_000, 850_000, 3_400_000, 6_850_000]],
  ] as const)("%s → 시행령 §4 항 없음 · 감면분 농특세 §5①1호 20% 과세", (_, at, taxes) => {
    const r = at();
    expect(r.reductionType).toBe("urban_redev");
    expect(rural(r.legalBasis)).toEqual([]);
    expect(r.legalBasis).not.toContain(L4);
    expect(r.legalBasis).toContain(RURAL_ON);
    expect(tax(r)).toEqual(taxes);
    const w = r.urbanRedevDetail?.warnings.join(" ") ?? "";
    expect(w).toContain(Q1);
    expect(w).not.toContain("아직 0원");
    // 계산 과정 — 감면분 농어촌특별세 단계
    expect(r.steps.find((s) => s.label === "감면분 농어촌특별세")?.amount).toBe(taxes[3]);
  });
});

describe("Q-1 부칙 제2조① — 2024.2.28. 이전 취득은 취득일(납세의무 성립일) 기준 비과세 · 신고·결정 시점 해석은 확인 필요 고지", () => {
  it("P12b ⓐ 종전 ① 소유자 90㎡ 2024-02-28 — ⑦5호 비과세 · 부칙 제2조① 확인 필요 고지", () => {
    const r = urbanBuild(500_000_000, 90, "2024-02-28", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    const w = r.urbanRedevDetail?.warnings.join(" ") ?? "";
    expect(w).toContain(PRE);
    expect(w).toContain("신고·결정");
    expect(w).toContain("확인 필요");
    expect(w).not.toContain("20%가 과세됩니다");
    expect(w).not.toContain("부칙 제2조②");
  });
  it.each([
    ["국민주택 규모 이하 — 체비지 59㎡ 2024-02-28", () => urbanBuild(500_000_000, 59, "2024-02-28", RES)],
    ["부칙 §11① — ⓑ 90㎡ 2023-06-10", () => urbanBuild(500_000_000, 90, "2023-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 })],
    ["종전 ③4호 — 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", { ...A, urbanRedevOldScopeType: true })],
    ["2024.2.29. 이후 Q-1(과세 고지만)", () => urbanBuild(500_000_000, 90, "2025-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 })],
  ] as const)("안전망 — %s 에는 부칙 제2조① 확인 필요 고지가 붙지 않는다", (_, at) => {
    expect(at().urbanRedevDetail?.warnings.join(" ")).not.toContain(PRE);
  });

  // 반증 리뷰 보완 — 법률 제19232호 부칙 §11①은 「2023년 1월 1일 이후 취득」만이라 2020~2022 취득 ⓒ는 영 제34275호 부칙 제2조② 대상이 아니다
  it.each([
    ["ⓒ 90㎡ 2022 · 청산금 0", () => urbanBuild(500_000_000, 90, "2022-06-10", { ...BC, urbanRedevLiquidationAmount: 0 })],
    ["ⓒ 90㎡ 2022 · 청산금 1억(과세분 경감 없음)", () => urbanBuild(500_000_000, 90, "2022-06-10", { ...BC, urbanRedevLiquidationAmount: 100_000_000 })],
  ] as const)("%s — 부칙 §11① 밖이라 ⓐ와 같이 부칙 제2조① 확인 필요 고지 · 세액 그대로", (_, at) => {
    const r = at();
    expect(rural(r.legalBasis)).toEqual([L65]);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    const w = r.urbanRedevDetail?.warnings.join(" ") ?? "";
    expect(w).toContain(PRE);
    expect(w).toContain("확인 필요");
    expect(w).not.toContain("20%가 과세됩니다");
    expect(w).not.toContain("부칙 제2조②");
  });
  it("안전망 — ⓒ 59㎡ 2022(국민주택 규모 이하)는 부칙 제2조① 고지 없음", () => {
    const r = urbanBuild(500_000_000, 59, "2022-06-10", { ...BC, urbanRedevLiquidationAmount: 0 });
    expect(r.urbanRedevDetail?.warnings.join(" ")).not.toContain(PRE);
  });

  it("2022 취득 고지 — ⑥5호로 계산했다고 적되 2024.2.29. 개정 대상은 ⑦5호(2023.1.1.부터 같은 목록)로 적는다", () => {
    const r = urbanBuild(500_000_000, 90, "2022-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    const w = r.urbanRedevDetail?.warnings.find((s) => s.includes(PRE)) ?? "";
    expect(w).toContain(`${L65} 비과세로 계산했습니다`);
    expect(w).toContain(`같은 목록은 2023.1.1.부터 ${L75}`);
    expect(w).toContain(`${L75}에서 「제74조제1항」이 빠졌`);
    expect(w).not.toContain("이 목록에서");
    // 2023.1.1. 이후 취득은 ⑦5호 그대로 — 항 번호 바뀜 문장 없음
    const r23 = urbanBuild(500_000_000, 90, "2024-02-28", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    const w23 = r23.urbanRedevDetail?.warnings.find((s) => s.includes(PRE)) ?? "";
    expect(w23).toContain(`${L75} 비과세로 계산했습니다`);
    expect(w23).toContain(`${L75}에서 「제74조제1항」이 빠졌`);
    expect(w23).not.toContain("같은 목록은 2023.1.1.부터");
  });
});

describe("§73 뒤 2차 적용 — 종전 §74① 체비지(사업시행인가 2019-12-31) · 2025", () => {
  it("결과 근거에 종전 §74①이 들어가고 8호 목록 §4④는 없다 · 100㎡라 2차 감면분 농특세 과세", () => {
    const r = replBuy(400_000_000, 100_000_000, "2025-06-10", { isUrbanRedevReduction: true, ...RES });
    expect(r.reductionType).toBe("replacement");
    expect(r.stackedReduction?.type).toBe("urban_redev");
    expect(r.legalBasis).toContain("지방세특례제한법 §74①");
    expect(r.legalBasis).not.toContain(L4);
    expect(rural(r.legalBasis)).toEqual([L75]); // §73① 몫
    // 2차 §74 감면 2,550,000 × 20% = 510,000(§73 면제분은 비과세) · 납부 585,000 + 510,000
    expect([r.reductionAmount, r.localEducationTaxReduction, r.ruralSpecialTaxReduction, r.ruralSpecialTaxOnReduction ?? 0, r.totalTaxAfterReduction])
      .toEqual([3_550_000, 355_000, 710_000, 510_000, 1_095_000]);
    expect([r.stackedReduction?.amount, r.stackedReduction?.ruralSpecialTaxOnReduction]).toEqual([2_550_000, 510_000]);
    expect(r.legalBasis).toContain(RURAL_ON);
    expect(r.warnings.join(" ")).toContain(Q1);
  });
});

describe("안전망 — 8호 목록(현행 ④⑤ · 종전 ③) 표기는 그대로", () => {
  it.each([
    ["ⓐ 종전 ③4호 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", { ...A, urbanRedevOldScopeType: true }), [L3], EXEMPT_ALL],
    ["ⓐ 종전 ③4호 2025", () => urbanBuild(500_000_000, 59, "2025-06-10", { ...A, urbanRedevOldScopeType: true }), [L4], EXEMPT_ALL],
    ["주거환경개선 시행자 종전 ③3호 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true,
    }), [L3], [10_500_000, 600_000, 0, 0, 3_700_000]],
    ["현행 ⑤3호 2025", () => urbanBuild(500_000_000, 59, "2025-06-10", { ...RD_OWNER, ...P0 }), [L4], undefined],
    ["현행 ⑤1호 시행자 2022", () => urbanBuy(300_000_000, 0, "2022-06-10", { urbanRedevProject: "redevelopment", urbanRedevClause: "developer_site", propertyType: "land", areaSqm: undefined }), [L3], undefined],
  ] as const)("%s", (_, at, basis, taxes) => {
    const r = at();
    expect(r.reductionType).toBe("urban_redev");
    expect(rural(r.legalBasis)).toEqual(basis);
    if (taxes) expect(tax(r)).toEqual(taxes);
  });
});

/** 반증 리뷰 보완 — 후보(계산 단계·2차 감면 카드) 근거 조문을 판정 경로에 맞춘다 · 종전 ① 경로 detail 근거에서 현행 §74⑤ 제거 */
const S74_1 = "지방세특례제한법 §74①";
const S74_3 = "지방세특례제한법 §74③";
const S74_4 = "지방세특례제한법 §74④";
const S74_5 = "지방세특례제한법 §74⑤";
const stepBasis = (r: R) => r.steps.find((s) => s.label === "주거환경개선·재개발 감면")?.legalBasis;

describe("감면 조문 라벨 — 판정 경로별(종전 ① · 종전 ③ · 현행 ④⑤)", () => {
  it.each([
    ["P11 ⓐ 종전 ① 소유자 2022", () => urbanBuild(500_000_000, 90, "2022-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 }), S74_1],
    ["P13 ⓐ 재개발 시행자 체비지 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", RES), S74_1],
    ["ⓐ 종전 ③4호 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", { ...A, urbanRedevOldScopeType: true }), S74_3],
    ["주거환경개선 시행자 종전 ③3호 2022", () => urbanBuild(500_000_000, 59, "2022-06-10", {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true,
    }), S74_3],
    ["P6 ⓑ 2024 · 종전 ① 면제분 + 종전 ⑤3호 경감", () => urbanBuild(500_000_000, 59, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 }), S74_1],
    ["안전망 — 현행 ⑤3호 2025", () => urbanBuild(500_000_000, 59, "2025-06-10", { ...RD_OWNER, ...P0 }), S74_5],
  ] as const)("%s → 계산 단계 근거 %s", (_, at, basis) => {
    const r = at();
    expect(r.reductionType).toBe("urban_redev");
    expect(stepBasis(r)).toBe(basis);
  });

  it("ⓐ(2020.1.1. 전 사업시행인가) detail 근거에 현행 §74④·⑤가 없다 · ⓑ는 종전 ⑤3호(§74⑤)를 그대로 싣는다", () => {
    const a = urbanBuild(500_000_000, 90, "2022-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    expect(a.urbanRedevDetail?.legalBasis).toContain(S74_1);
    expect(a.urbanRedevDetail?.legalBasis).not.toContain(S74_5);
    expect(a.legalBasis).not.toContain(S74_5);
    const hi = urbanBuild(500_000_000, 59, "2022-06-10", {
      urbanRedevProject: "housing_improvement", urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: true,
    });
    expect(hi.urbanRedevDetail?.legalBasis).toContain(S74_3);
    expect(hi.urbanRedevDetail?.legalBasis).not.toContain(S74_4);
    const b = urbanBuild(500_000_000, 59, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 });
    expect(b.urbanRedevDetail?.legalBasis).toEqual(expect.arrayContaining([S74_1, S74_5]));
  });

  it("§73 뒤 2차 — 종전 §74① 체비지는 2차 감면 카드 근거가 §74①(현행 §74⑤ 아님)", () => {
    const r = replBuy(400_000_000, 100_000_000, "2025-06-10", { isUrbanRedevReduction: true, ...RES });
    expect(r.stackedReduction?.legalBasis).toBe(S74_1);
    expect(r.legalBasis).not.toContain(S74_5);
  });
});

describe("고지 문구 — 실제 상태 그대로", () => {
  it("Q-1(부칙 §11① 밖 · 90㎡ · 2025) — 과세 근거(§5①1호 · 영 §4⑦5호에 「제74조제1항」 없음)와 납부세액 반영을 적는다(「확인 필요」·「아직 0원」 아님)", () => {
    const r = urbanBuild(500_000_000, 90, "2025-06-10", { ...A, urbanRedevLiquidationAmount: 100_000_000 });
    const w = r.urbanRedevDetail?.warnings.find((s) => s.includes("「제74조제1항」이 없고")) ?? "";
    expect(w).toContain("농어촌특별세법 §5①1호");
    expect(w).toContain("농어촌특별세법 §4 9호");
    expect(w).toContain("납부세액에 더했습니다");
    expect(w).not.toContain("0원");
    expect(w).not.toContain("문언상");
    expect(w).not.toContain("확인 필요");
    expect(w).not.toContain("찾지 못했습니다");
  });
  it("V-10 겹침(관리처분 2022-12-30 · 2025) — 계산은 부칙 제16865호 §17(종전 ①)로 했고 부칙 §11① 요건도 갖춰 부칙 제2조②를 적용했다는 고지(확인 필요)", () => {
    const r = urbanBuild(500_000_000, 90, "2025-06-10", { ...A, urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevLiquidationAmount: 100_000_000 });
    const w = r.urbanRedevDetail?.warnings.find((s) => s.includes("부칙 제2조②")) ?? "";
    expect(w).toContain("2020.1.1. 전 사업시행계획 인가 경과조치");
    expect(w).toContain("부칙 제11조제1항 요건도");
    expect(w).toContain("확인 필요");
    // 부칙 §11①만 해당하는 ⓑ에는 V-10 문장이 붙지 않는다
    const b = urbanBuild(500_000_000, 59, "2024-06-10", { ...B, urbanRedevLiquidationAmount: 100_000_000 });
    expect(b.urbanRedevDetail?.warnings.join(" ")).not.toContain("부칙 제11조제1항 요건도");
  });
});
