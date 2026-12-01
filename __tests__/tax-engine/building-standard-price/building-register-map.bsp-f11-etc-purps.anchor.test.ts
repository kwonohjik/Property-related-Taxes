/**
 * Pre-Do anchor(리뷰 2026-11-30 F-11 잔여) — 공동주택(02xxx)의 하위 구분을 대장 기타용도(etcPurps)로 읽는다.
 *
 * 실 API 실측(2026-12-01, getBrTitleInfo, 서울 관악구 신림동(300건)·봉천동(800건)·동대문구 신설동(601건)·종로구 청운동 등(31건)
 *   표제부 1,732건 중 공동주택 150건):
 *   공동주택 주용도는 전부 `mainPurpsCd` "02000"·`mainPurpsCdNm` "공동주택" 하나다 — 02001~02004 같은 세부코드는 한 건도 없다.
 *   하위 구분(연립·다세대·아파트)은 `etcPurps`(기타용도 자유 텍스트)에만 있다:
 *     봉천동 「다세대주택」 20건 · 「연립주택」 7건 · 신설동 「공동주택(아파트)」 · 「도시형생활주택(단지형다세대)」(지상 6층) ·
 *     「공동주택」(미구분) 등. 서울대 관악캠퍼스의 기숙사(915~917동)는 공동주택이 아니라 교육연구시설 `10000` 으로 등록돼 있다.
 *   ⚠️ 기숙사: 이번 표본에는 `02000` + etcPurps 「기숙사」 실례가 0건이다. 「기숙사」 문구는 고시 #2 라벨과 건축법 시행령 별표1 용어에
 *      기댄 것이고 대장의 실제 표기(「기숙사」·「공동주택(기숙사)」 등)는 확인 필요 — 표기가 달라도 이 규칙은 해당 문구가 있을 때만 작동한다.
 *   그래서 종전 설계(세부코드 override·층수 derive만)로는 기숙사·연립·다세대를 가르지 못했고,
 *   `grndFlrCnt`(필로티 포함 전체 지상층수) ≥ 5 이면 모두 #1(아파트 110)로 채워졌다.
 *
 * 고시: 국세청 고시 제2025-39호 제8조 용도지수표 — #1 아파트 110 / #2 「다중주택·다가구주택·연립주택·다세대주택·기숙사」 100.
 *   #2의 기숙사에는 층수 조건이 없다. 연립·다세대는 건축법 시행령 별표1 제2호가 「4개 층 이하」로 정의한다
 *   (아파트=5개 층 이상, 1층 전부 필로티 주차장이면 그 층 제외 — 「2026년 건물 기준시가 계산방법 해설」 20쪽).
 *
 * 처방: etcPurps 에 기숙사 → #2 high(층수 무관) · 연립·다세대 → #2(지상 4층 이하·층수 미상 high / 5층 이상은 정의와 어긋나므로 medium)
 *   · 아파트와 섞이면 신호로 쓰지 않고 층수 derive + medium · 신호 없음(「공동주택」 등)은 종전대로.
 *   02 이외 대분류(예: 대학 기숙사가 등록되는 교육연구시설 10000)에는 적용하지 않는다.
 */
import { describe, it, expect } from "vitest";
import { mapUsage } from "@/lib/tax-engine/data/building-standard-price/building-register-map";

describe("F-11 잔여 — etcPurps 로 기숙사·연립·다세대 구분", () => {
  it("기숙사 → #2 high, 층수와 무관(고시 #2에 기숙사 포함·층수 조건 없음)", () => {
    expect(mapUsage("02000", 9, undefined, 2026, "기숙사")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 6, undefined, 2026, "공동주택(기숙사)")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", undefined, undefined, 2026, "기숙사")).toEqual({ usageNo: 2, confidence: "high" });
  });

  it("연립·다세대 → #2, 4층 이하·층수 미상은 high", () => {
    expect(mapUsage("02000", 4, undefined, 2026, "연립주택")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 3, undefined, 2026, "다세대주택(6세대)")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 2, undefined, 2026, "연립주택,근린생활시설")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", undefined, undefined, 2026, "다세대주택")).toEqual({ usageNo: 2, confidence: "high" });
  });

  it("연립·다세대인데 지상 5층 이상(필로티·등록 오류 가능) → #2 이되 medium(확인 권장)", () => {
    expect(mapUsage("02000", 6, undefined, 2026, "다세대주택")).toEqual({ usageNo: 2, confidence: "medium" });
    expect(mapUsage("02000", 5, undefined, 2026, "연립주택")).toEqual({ usageNo: 2, confidence: "medium" });
    // 실측 예: 신설동 도시형생활주택(단지형다세대) 지상 6층 — 종전에는 #1(110) high
    expect(mapUsage("02000", 6, undefined, 2026, "도시형생활주택(단지형다세대)")).toEqual({
      usageNo: 2,
      confidence: "medium",
    });
    // 실측 예: 다세대주택 + 오피스텔 + 근생 지상 7층
    expect(mapUsage("02000", 7, undefined, 2026, "다세대주택, 오피스텔, 제2종근린생활시설")).toEqual({
      usageNo: 2,
      confidence: "medium",
    });
  });

  it("공백이 섞여도 같다", () => {
    expect(mapUsage("02000", 3, undefined, 2026, "연립 주택")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", 9, undefined, 2026, " 기 숙 사 ")).toEqual({ usageNo: 2, confidence: "high" });
  });

  it("아파트와 섞이면 신호로 쓰지 않는다 — 층수 derive + medium", () => {
    expect(mapUsage("02000", 9, undefined, 2026, "아파트, 기숙사")).toEqual({ usageNo: 1, confidence: "medium" });
    expect(mapUsage("02000", 3, undefined, 2026, "다세대주택, 아파트")).toEqual({ usageNo: 2, confidence: "medium" });
  });

  it("대조군 — 신호 없음(공동주택·공동주택(아파트)·주택 외)은 종전 층수 derive 그대로", () => {
    expect(mapUsage("02000", 14, undefined, 2026, "공동주택")).toEqual({ usageNo: 1, confidence: "high" });
    expect(mapUsage("02000", 20, undefined, 2026, "공동주택(아파트)")).toEqual({ usageNo: 1, confidence: "high" });
    expect(mapUsage("02000", 5, undefined, 2026, "공동주택 외1")).toEqual({ usageNo: 1, confidence: "medium" });
    expect(mapUsage("02000", 4, undefined, 2026, "공동주택")).toEqual({ usageNo: 2, confidence: "high" });
    expect(mapUsage("02000", undefined, undefined, 2026, "공동주택")).toBeNull();
    // etcPurps 미전달(종전 호출) — 동일
    expect(mapUsage("02000", 14, undefined, 2026)).toEqual({ usageNo: 1, confidence: "high" });
  });

  it("대조군 — 02 이외 대분류에는 적용하지 않는다(대학 기숙사는 교육연구시설 10000 로 등록)", () => {
    const base = mapUsage("10000", 9, undefined, 2026);
    expect(mapUsage("10000", 9, undefined, 2026, "교육연구시설 외 기숙사")).toEqual(base);
    expect(mapUsage("14000", 9, undefined, 2026, "기숙사")).toEqual(mapUsage("14000", 9, undefined, 2026));
  });
});
