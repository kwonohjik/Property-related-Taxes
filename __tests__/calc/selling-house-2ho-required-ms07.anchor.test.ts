/**
 * MHS2612-MS-07 anchor — 양도 주택 장기임대(2호) 선언 ⑧ 필수 검사(명부 행과 같은 leaf) + ⑫ 양도 행 제외 제거(⑧⑫ 거울).
 *
 * 종전: ⑧ `collectSellingHouseSurchargeIssues`는 2호 선언에 날짜 역전만 보았다. 임대개시(또는 취득) 당시 공시가격·등록일을
 * 비워도 ⑧ 0건·⑫ 통과였고, 엔진이 빈 값을 양도 당시 기준시가(`rentalStartOfficialPrice ?? officialPrice`)·신청일로 대신 읽어
 * 결론이 양방향으로 뒤집혔다(P07-vA-C11-01-A/B). 「소득세법 시행령」 §167의3①2호 가·다·마목의 가액 기준일은 「임대개시일 당시」다.
 *
 * ⑫ 거울은 `transfer.route.zod-required-2-oh-m2.anchor.test.ts`가 짝으로 지킨다(양도 행 가격 비움 → 400, 명부 행 단언 유지).
 * 계획 §5 #6(등록일 2018-04-10/2018-03-30 → 엔진 결론 불변)은 엔진 쪽 `registered-date-v3.anchor.test.ts`·
 * `rental-registered-date-v3-pipeline.anchor.test.ts`가 맡는다 — ⑧은 양도 당시 기준시가·양도일을 보지 않아 이 파일에 그 변수는 없다.
 */
import { describe, it, expect } from "vitest";
import { collectSellingHouseSurchargeIssues, houseRowSurchargeAxisIssue } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { createDefaultTransferFormData, type RentalDeclaration, type TransferFormData } from "@/lib/stores/calc-wizard-store";

const REG: RentalDeclaration = {
  isLongTermRental: true,
  isRegisteredRental: true,
  rentalRegistrationDate: "2014-12-01",
  rentalRegisteredDate: "2014-12-10",
  businessRegistrationDate: "2014-12-10",
  rentalStartDate: "2015-02-01",
};

function form(ltr: RentalDeclaration, se: Partial<NonNullable<TransferFormData["sellingHouseExclusion"]>> = {}): TransferFormData {
  return { ...createDefaultTransferFormData(), sellingHouseExclusion: { ...se, longTermRental: ltr } } as TransferFormData;
}
const msgs = (f: TransferFormData) => collectSellingHouseSurchargeIssues(f).map((i) => i.message);
const ltrMsgs = (f: TransferFormData) => msgs(f).filter((m) => m.startsWith("양도 주택 장기임대"));

describe("MHS2612-MS-07 양도 주택 2호 ⑧ 필수 칸", () => {
  it("#1 가목 A · 임대개시 당시 공시가격 비움(양도 당시 5억 상황) → ⑧ 1건", () => {
    expect(ltrMsgs(form({ ...REG, rentalType: "A" }))).toEqual(["양도 주택 장기임대: 임대개시 당시 공시가격을 입력하세요."]);
  });
  it("#2 같은 비움(양도 당시 7억 상황) → ⑧ 1건 — 양도 당시 기준시가는 ⑧ 입력이 아니라 결론이 같다", () => {
    expect(ltrMsgs(form({ ...REG, rentalType: "A", rentalStartOfficialPrice: "" }))).toEqual(["양도 주택 장기임대: 임대개시 당시 공시가격을 입력하세요."]);
  });
  it("#3·#4 가격을 입력하면 ⑧ 0건(양도 당시 기준시가와 무관)", () => {
    expect(ltrMsgs(form({ ...REG, rentalType: "A", rentalStartOfficialPrice: "700000000" }))).toEqual([]);
    expect(ltrMsgs(form({ ...REG, rentalType: "A", rentalStartOfficialPrice: "500000000" }))).toEqual([]);
  });
  it("#5 등록일(등록증) 비움 · 신청일 2018-03-28(양도 2026-06-01) → ⑧ 1건 — 신청일로 대신 읽지 않는다", () => {
    const f = form({ ...REG, rentalRegistrationDate: "2018-03-28", rentalRegisteredDate: undefined, rentalType: "A", rentalStartOfficialPrice: "500000000" });
    expect(ltrMsgs(f)).toEqual(["양도 주택 장기임대: 임대사업자 등록일(등록증의 등록일)을 입력하세요."]);
  });
  it("#5b 신청일·사업자 등록일·임대개시일 비움 · 등록일이 신청일보다 앞 — 명부 행과 같은 순서·문구", () => {
    const base = { ...REG, rentalType: "A", rentalStartOfficialPrice: "500000000" } as RentalDeclaration;
    expect(ltrMsgs(form({ ...base, rentalRegistrationDate: undefined }))).toEqual(["양도 주택 장기임대: 임대사업자 등록 신청일을 입력하세요."]);
    expect(ltrMsgs(form({ ...base, rentalRegisteredDate: "2014-11-01" }))).toEqual([
      "양도 주택 장기임대: 임대사업자 등록일은 등록 신청일(2014-12-01) 이후여야 합니다.",
    ]);
    expect(ltrMsgs(form({ ...base, businessRegistrationDate: undefined }))).toEqual(["양도 주택 장기임대: 사업자 등록일을 입력하세요."]);
    expect(ltrMsgs(form({ ...base, rentalStartDate: undefined }))).toEqual(["양도 주택 장기임대: 임대개시일을 입력하세요."]);
  });
  it("#5c 정식 등록 토글이 꺼져 있으면 등록 칸을 요구하지 않는다(명부 행과 같다 — 미완비 경고만)", () => {
    expect(ltrMsgs(form({ isLongTermRental: true, isRegisteredRental: false, rentalType: "A", rentalStartOfficialPrice: "1" }))).toEqual([]);
  });
  it("#7 나목 B · 장기임대 칸 비움 · 부득이 칸 3억 → 같은 칸 유효값이라 ⑧ 0건 / 둘 다 비면 1건", () => {
    const ltr = { ...REG, rentalType: "B" } as RentalDeclaration;
    expect(ltrMsgs(form(ltr, { isUnavoidableReason: true, acquisitionOfficialPrice: "300000000", unavoidableResidenceYears: "2" }))).toEqual([]);
    expect(ltrMsgs(form(ltr))).toEqual(["양도 주택 장기임대: 취득 당시 공시가격을 입력하세요."]);
  });
  it("#7b 부득이 토글 OFF면 남은 부득이 칸 값은 유효값이 아니다(④ 미전송과 같은 결론 — 안 그러면 ⑧ 통과·⑫ 400 막다른 길)", () => {
    const ltr = { ...REG, rentalType: "B" } as RentalDeclaration;
    expect(ltrMsgs(form(ltr, { isUnavoidableReason: false, acquisitionOfficialPrice: "300000000" }))).toEqual([
      "양도 주택 장기임대: 취득 당시 공시가격을 입력하세요.",
    ]);
  });
  it("#9 명부 행 가목 A · 가격 비움 → 양도 행과 같은 leaf·같은 문구(라벨만 다르다)", () => {
    const h = { ...createHouseEntry("h1"), ...REG, rentalType: "A" } as ReturnType<typeof createHouseEntry>;
    expect(houseRowSurchargeAxisIssue(h, "보유 주택 1", "2026-06-01", undefined)).toBe("보유 주택 1: 임대개시 당시 공시가격을 입력하세요.");
  });
  it("#10 2호 미선언이면 어떤 칸도 요구하지 않는다", () => {
    expect(ltrMsgs(form({ isLongTermRental: false, rentalType: "A" }))).toEqual([]);
  });
});
