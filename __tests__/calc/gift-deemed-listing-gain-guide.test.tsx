/**
 * §41의3 / §41의5 적용 요건·특례 안내 카드 — 법 본문·국세청 집행기준 원문 문구 고정.
 *
 * 근거: 상증법 §41의3·§41의5 현행 본문(KoreanLaw MCP 조회), 집행기준 41의3-31의3-1~4 ·
 * 41의5-0-1·0-2 · 41의5-31의5-1. 접힌 본문도 DOM에는 있으므로(인쇄 시 노출) 텍스트로 단언한다.
 *
 * 이 카드는 문구만이다 — 5년·코넥스·특수관계 판정은 입력이 없어 하지 않으며, 그 사실을
 * 「이 계산기는 …」 문단으로 분리해 알린다(원문 문구와 섞지 않는다).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { ListingGainGuide } from "../../components/calc/deemed-gift/ListingGainGuide";

afterEach(cleanup);

describe("상장(§41의3) 안내 — 집행기준 41의3-31의3-1~4", () => {
  const text = () => {
    render(<ListingGainGuide eventType="listing" />);
    return screen.getByTestId("lg-guide-listing").textContent ?? "";
  };
  it("[GL-1] 5년 이내·코넥스 제외·상장일(최초 매매거래 개시일) — 31의3-2", () => {
    const t = text();
    expect(t).toContain("5년 이내에 주식 등이 상장(코넥스시장 제외)되어야 합니다");
    expect(t).toContain("최초로 주식의 매매거래를 시작한 날");
  });
  it("[GL-2] 전환증권·신주 인수·배정 포함 — 31의3-1", () => {
    const t = text();
    expect(t).toContain("전환사채 등 전환증권을 최대주주로부터 수증받거나 취득한 경우에도 적용");
    expect(t).toContain("신주를 발행함에 따라 인수하거나 배정받은 신주를 포함");
  });
  it("[GL-3] 증여받은 자금 취득 — 소급 3년·불분명 시 추정·담보차입금 — 31의3-3", () => {
    const t = text();
    expect(t).toContain("소급하여 3년 이내 증여받은 재산을 포함");
    expect(t).toContain("불분명한 경우에는 그 증여받은 재산으로 주식 등을 취득한 것으로 추정");
    expect(t).toContain("담보로 한 차입금으로 취득한 경우에는 증여받은 재산으로 취득한 것으로 봅니다");
  });
  it("[GL-4] 정산기준일 — 상장일+3개월·사망·증여·양도일, 당초 과세가액에 가산해 정산 — 31의3-4·법 §41의3④", () => {
    const t = text();
    expect(t).toContain("상장일부터 3개월이 되는 날");
    expect(t).toContain("사망일, 증여일 또는 양도일이 정산기준일이 됩니다");
    expect(t).toContain("당초의 증여세 과세가액에 가산하여");
  });
  it("[GL-5] 전환사채 정산기준일 미전환 시 전환 간주·만기 미전환 환급 — 법 §41의3⑧", () => {
    const t = text();
    expect(t).toContain("정산기준일에 전환된 것으로 보아");
    expect(t).toContain("만기일까지 전환되지 않으면 정산기준일을 기준으로 과세한 증여세액을 환급");
  });
  it("[GL-6] 계산기 사실 서술은 별도 문단으로 분리되고 관계·경로를 입력한 사실로 판정함을 밝힌다(S2)", () => {
    render(<ListingGainGuide eventType="listing" />);
    const facts = screen.getAllByText(/^※ 이 계산기는/);
    expect(facts.length).toBe(3); // 5년·코넥스·관계 / 자금 증여 경로 / ⑨(S3)
    expect(facts[0].textContent).toContain("입력한 사실로 판정합니다");
    expect(facts[0].textContent).not.toContain("판정하지 않습니다");
    expect(facts[1].textContent).toContain("3년 이내 취득인지 판정");
    expect(facts[2].textContent).toContain("유상으로 취득한 주식에는 적용하지 않고 확인 필요");
  });
  it("[GL-7] 법 본문에 없던 「증여시기는 당초 증여일」 단정은 더 이상 쓰지 않는다", () => {
    expect(text()).not.toContain("증여시기는 당초 증여일");
  });
  it("[GL-8] 합병 전용 문구가 섞이지 않는다", () => {
    const t = text();
    expect(t).not.toContain("합병등기일");
    expect(t).not.toContain("41의5-0");
  });
});

describe("합병(§41의5) 안내 — 집행기준 41의5-0-1·0-2·31의5-1", () => {
  const text = () => {
    render(<ListingGainGuide eventType="merger" />);
    return screen.getByTestId("lg-guide-merger").textContent ?? "";
  };
  it("[GM-1] 적용 요건 — 5년 이내·특수관계 상장법인과 합병·이익(손실)에 대하여 과세(환급) — 41의5-0-1", () => {
    const t = text();
    expect(t).toContain("5년 이내에 그 법인이나 다른 법인이 특수관계에 있는 상장법인과 합병됨에 따라 비상장주식 등이 상장되는 효과가 발생");
    expect(t).toContain("이익(손실)에 상당하는 금액에 대하여 증여세를 과세(환급)");
  });
  it("[GM-2] 4유형 — 증여·양도·자금증여 후 당해 법인 주식·다른 비상장법인 주식 — 41의5-0-2", () => {
    const t = text();
    expect(t).toContain("비상장법인 주식 등의 증여");
    expect(t).toContain("비상장법인 주식 등의 양도");
    expect(t).toContain("당해 법인 주식취득");
    expect(t).toContain("다른 비상장법인 주식취득");
    expect(t).toContain("3년 이내 수증분 포함");
    const items = within(screen.getByTestId("lg-guide-merger")).getAllByRole("listitem");
    expect(items.length).toBeGreaterThan(4);
  });
  it("[GM-3] 주식·주식취득자금 범위는 상장과 동일 — 41의5-31의5-1", () => {
    expect(text()).toContain("상장에 따른 이익의 증여의 범위와 동일");
  });
  it("[GM-4] 정산기준일 — 「상장일」→「합병등기일」 준용(§41의5②)·3개월·예외일", () => {
    const t = text();
    expect(t).toContain("「상장일」을 「합병등기일」로 보아 §41의3③~⑨를 준용");
    expect(t).toContain("합병등기일부터 3개월이 되는 날");
  });
  it("[GM-5] 코넥스·상장일 정의 등 상장 전용 문구는 합병에 쓰지 않는다 (집행기준 41의5에 없음)", () => {
    const t = text();
    expect(t).not.toContain("코넥스");
    expect(t).not.toContain("최초로 주식의 매매거래를 시작한 날");
  });
  it("[GM-6] 합병도 연대납부 면제(§4의2⑥ 단서)·합산배제(§47①) 안내가 있다 — 두 조문 모두 제41조의5 포함", () => {
    const t = text();
    expect(t).toContain("연대납부의무 면제 (§4의2⑥ 단서)");
    expect(t).toContain("합산배제증여재산 (§47①)");
    expect(t).toContain("§41의3⑨ 준용");
  });
  it("[GM-7] 계산기 사실 서술 — 5년·특수관계·합병 상대 판정, 유형을 취득 경로로 판정(S2)", () => {
    render(<ListingGainGuide eventType="merger" />);
    const facts = screen.getAllByText(/^※ 이 계산기는/);
    expect(facts.length).toBe(3); // ⑨ 준용(S3) 포함
    expect(facts[0].textContent).toContain("입력한 사실로 판정합니다");
    expect(facts[1].textContent).toContain("취득 경로로 입력받아 판정");
    expect(facts[2].textContent).toContain("특수관계인의 5년 초과분");
  });
});
