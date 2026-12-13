/**
 * 영 §168의6 기간기준 — 양도일 **산입**(초일불산입·말일산입) anchor.
 *
 * 근거: 집행기준 104의3-168의6-2 「일수 계산, 초일불산입 말일산입」 · 국세기본법 §4(세법의 기간 계산은 민법에 따른다) · 민법 §157(초일 불산입).
 * 법령·해석례·재결례에는 양도일 산입 여부를 직접 정한 것이 없다(KoreanLaw MCP 2026-12-14 조회) — 집행기준 문구를 따르는 것은 사용자 결정(2026-12-14).
 *
 * 규약: 소유기간 = (취득일, 양도일] — 취득일 다음날부터 양도일까지 양 끝 포함. 직전 N년 창 = [양도일+1 − N년, 양도일+1) (민법 §160② 역 계산).
 * 호출자가 「양도일까지」 사용한 구간은 `end === 양도일`로 넘기며, 이 날짜는 양도일 당일을 포함한 구간으로 읽는다.
 */

import { describe, it, expect } from "vitest";
import { meetsPeriodCriteria } from "@/lib/tax-engine/non-business-land/period-criteria";
import { DEFAULT_NON_BUSINESS_LAND_RULES } from "@/lib/tax-engine/non-business-land/types";

const DAY = 86_400_000;
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const add = (x: Date, n: number) => new Date(x.getTime() + n * DAY);
const R = DEFAULT_NON_BUSINESS_LAND_RULES;

describe("§168의6 — 양도일 산입 경계", () => {
  it("D-1 비사업용이 양도일까지 이어짐 — 한도 정확히(730일) = 사업용, 양도일 포함 731일 = 비사업용", () => {
    const transfer = d("2025-12-31");
    const acq = add(transfer, -1826); // 소유 1,826일(취득일 다음날~양도일)
    const own = add(acq, 1);
    // 비사업 꼬리 = 730일(양도일 포함) → 사업 구간은 [소유개시, 양도일+1−730)
    const at730 = meetsPeriodCriteria([{ start: own, end: add(transfer, 1 - 730) }], acq, transfer, "other_land", R);
    expect(at730.totalOwnershipDays).toBe(1826);
    expect(at730.nonBizTotal).toBe(730);
    expect(at730.meets).toBe(true); // 730 > 730 아님(가목) · 40% 한도 floor(730.4)=730 초과 아님(다목)
    const at731 = meetsPeriodCriteria([{ start: own, end: add(transfer, 1 - 731) }], acq, transfer, "other_land", R);
    expect(at731.nonBizTotal).toBe(731);
    expect(at731.nonBizInWindow5).toBe(731);
    expect(at731.meets).toBe(false); // 가·나·다 모두 초과
  });

  it("D-2 사업용이 양도일까지 이어짐(end === 양도일) — 양도일이 사업용 일수에 든다", () => {
    const transfer = d("2025-12-31");
    const acq = add(transfer, -728); // 소유 728일(소유 2년 미만 — 3호 단서, 가목 미적용)
    const r = meetsPeriodCriteria([{ start: add(transfer, -436), end: transfer }], acq, transfer, "other_land", R);
    expect(r.totalOwnershipDays).toBe(728);
    expect(r.effectiveBusinessDays).toBe(437); // 436일 + 양도일
    expect(r.nonBizTotal).toBe(291);
    expect(r.limitDa).toBe(291); // floor(728 × 40%)
    expect(r.meets).toBe(true); // 291 > 291 아님
  });

  it("D-3 집행기준 104의3-168의6-2 사례 — 1991.1.1.~2008.12.31. · 사업용 구간 ~2006.1.1. → 사업용", () => {
    const r = meetsPeriodCriteria(
      [{ start: d("1991-01-02"), end: d("2006-01-01") }],
      d("1991-01-01"),
      d("2008-12-31"),
      "other_land",
      R,
    );
    expect(r.totalOwnershipDays).toBe(6574); // 집행기준은 18×365=6,570으로 단순화
    expect(r.nonBizTotal).toBe(1096); // 2006.1.1.~2008.12.31.(윤년 2008 포함)
    expect(r.nonBizInWindow5).toBe(1096);
    expect(r.nonBizInWindow3).toBe(1096);
    expect(r.meets).toBe(true); // 가·나 충족, 다(40%) 미충족
  });

  it("D-4 직전 5년 창은 민법 §160② 역 계산 — 양도일 2024.2.29.이면 2019.3.1.~2024.2.29.(윤일 2개 포함 1,827일)", () => {
    const r = meetsPeriodCriteria([], d("2000-01-01"), d("2024-02-29"), "other_land", R);
    expect(r.window5Days).toBe(1827); // 5×365 + 2020.2.29. + 2024.2.29.
    expect(r.window3Days).toBe(1096); // 2021.3.1.~2024.2.29. = 3×365 + 2024.2.29.
  });

  it("D-5 양도일 이전에 끝난 구간은 그대로 — 사용 종료일(배타) 해석은 이 변경 범위 밖", () => {
    const transfer = d("2025-12-31");
    const acq = add(transfer, -1826);
    const own = add(acq, 1);
    const cut = add(transfer, -1000);
    const r = meetsPeriodCriteria([{ start: own, end: cut }], acq, transfer, "other_land", R);
    expect(r.effectiveBusinessDays).toBe(825); // [소유개시 = 양도일−1,825, 양도일−1,000)
    expect(r.nonBizTotal).toBe(1001); // 1,826 − 825 — 양도일 당일 포함
  });
});
