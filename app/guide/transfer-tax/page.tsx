/**
 * 양도소득세 가이드 페이지 (T-11)
 * URL: /guide/transfer-tax
 *
 * 공제율·중과 가산율·유예 종료일은 계산 엔진의 상수에서 읽는다(손으로 적은 숫자가 엔진과 갈렸다 — 계획서 transfer-2027-amendment FX-3).
 */

import Link from "next/link";
import { HomeButton } from "@/components/calc/shared/HomeButton";
import { GuideTableOfContents, type TocItem } from "@/components/guide/GuideTableOfContents";
import { CARRYOVER_PERIOD_YEARS } from "@/lib/tax-engine/data/carryover-scope-era";
import { table1RateAt } from "@/lib/tax-engine/data/lthd-table1-era";
import { table2HoldingRateAt, table2ResidencePct } from "@/lib/tax-engine/data/lthd-table2-era";
import { resolveSurchargeAddonRate, resolveSurchargeReliefRate } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW, SURCHARGE_TRANSITION } from "@/lib/tax-engine/legal-codes";

/** 이 가이드가 설명하는 세법의 기준일(양도일) — 2027년. 2026년 양도와 다른 곳은 표와 상단 안내에 함께 적는다 */
const BASIS_DATE = new Date("2027-01-01");
const DESCRIPTION =
  "양도소득세 계산 구조, 1세대1주택 비과세 요건, 세율표, 장기보유특별공제, 다주택 중과세율, 양도 전 확인할 점까지 — 2027년 1월 현행 세법 기준";

const dot = (ymd: string) => `${ymd.split("-").map(Number).join(".")}.`;
const dayAfter = (ymd: string) => new Date(Date.parse(ymd) + 86_400_000).toISOString().slice(0, 10);
const addonPct = (type: "multi_house_2" | "multi_house_3plus") => Math.round((resolveSurchargeAddonRate(BASIS_DATE, type, undefined) ?? 0) * 100);
const reliefPct = (type: "multi_house_2" | "multi_house_3plus") => Math.round((resolveSurchargeReliefRate(BASIS_DATE, type) ?? 0) * 100);
const holdingPct = (years: number) => Math.round(table2HoldingRateAt(BASIS_DATE, years) * 100);

/** 표1 — 보유 3년부터 15년(한도)까지 */
const TABLE1_ROWS = Array.from({ length: 13 }, (_, i) => i + 3).map((y) => [
  y === 15 ? "15년 이상" : `${y}년 이상 ~ ${y + 1}년 미만`,
  `${Math.round(table1RateAt(y, BASIS_DATE) * 100)}%`,
]);
/** 표2 — [보유, 거주] 예시 */
const TABLE2_ROWS = [[3, 2], [3, 3], [5, 5], [8, 8], [10, 5], [10, 10]].map(([hold, reside]) => [
  hold === 10 ? "10년 이상" : `${hold}년`,
  `${holdingPct(hold)}%`,
  reside === 10 ? "10년 이상" : `${reside}년`,
  `${table2ResidencePct(reside, BASIS_DATE)}%`,
  `${holdingPct(hold) + table2ResidencePct(reside, BASIS_DATE)}%`,
]);

export const metadata = {
  title: "양도소득세 계산 방법 완전 가이드",
  description: DESCRIPTION,
  openGraph: {
    title: "양도소득세 계산 방법 완전 가이드",
    description: DESCRIPTION,
    type: "article",
  },
};

const TOC_ITEMS: TocItem[] = [
  { id: "intro",      label: "1. 양도소득세란?" },
  { id: "structure",  label: "2. 계산 구조" },
  { id: "exemption",  label: "3. 1세대1주택 비과세" },
  { id: "rates",      label: "4. 세율" },
  { id: "surcharge",  label: "5. 중과세율" },
  { id: "long-term",  label: "6. 장기보유특별공제" },
  { id: "tax-tips",   label: "7. 양도 전 확인할 점" },
  { id: "faq",        label: "8. 자주 묻는 질문" },
];

// ── 공통 스타일 ──
const sectionCls = "scroll-mt-20 space-y-4";
const h2Cls = "text-xl font-bold border-b pb-2";
const h3Cls = "text-base font-semibold text-primary";
const pCls = "text-sm text-muted-foreground leading-relaxed";
const tableCls = "w-full text-sm border-collapse";
const thCls = "border border-border bg-muted px-3 py-2 text-left font-semibold";
const tdCls = "border border-border px-3 py-2";
const calloutCls =
  "rounded-lg border-l-4 border-primary bg-primary/5 px-4 py-3 text-sm";
const warnCls =
  "rounded-lg border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-300";

export default function TransferTaxGuidePage() {
  return (
    <div className="lg:grid lg:grid-cols-[220px_1fr] gap-10">
      {/* ── 목차 사이드바 ── */}
      <GuideTableOfContents items={TOC_ITEMS} />

      {/* ── 본문 ── */}
      <article className="space-y-12 min-w-0">

        {/* 페이지 헤더 */}
        {/* 홈 이동은 레이아웃 breadcrumb의 HomeButton 하나로 족하다 — 바로 위에 있다.
            종전에는 breadcrumb 홈 링크 + 이 pill + 하단 pill로 **셋**이 겹쳤다(RU-3). */}
        <header className="space-y-2 pb-4 border-b">
          <p className="text-xs text-muted-foreground">세금 가이드</p>
          <h1 className="text-2xl font-bold">양도소득세 계산 방법 완전 가이드</h1>
          <p className={pCls}>
            부동산을 팔 때 내야 하는 세금, 양도소득세. 계산 구조부터 비과세 요건·세율·공제까지
            2027년 1월 현행 세법 기준으로 정리했습니다.
          </p>
          <div className={warnCls}>
            <strong>2026년 양도와 2027년 양도가 다른 점</strong> — 2026.12.22. 공포된 개정 소득세법에 따라 2027년 양도분부터 대통령령으로 정하는 다주택 중과
            주택의 가산율이 한시적으로 낮아지고, 10년 이상 거주하고 양도가액이 30억원 이하인 1세대1주택의 기본공제가 연 2,500만원이 됩니다(소득세법 §103①
            단서 — 2026년까지의 양도는 연 250만원). 2026.5.10.~12.31.에 양도한 다주택 중과 주택도 2027.1.1. 이후 예정신고 또는 확정신고를 하면 낮아진
            가산율이 적용될 수 있습니다. 2028년 양도분부터는 주택의 장기보유특별공제와 비사업용 토지의 세율·공제가 바뀝니다. 계산기에 양도일을 넣으면 그 양도에
            해당하는 개정 사항을 알려 줍니다.
          </div>
        </header>

        {/* ────────────────────────────────── */}
        {/* 섹션 1. 양도소득세란? */}
        {/* ────────────────────────────────── */}
        <section id="intro" className={sectionCls}>
          <h2 className={h2Cls}>1. 양도소득세란?</h2>
          <p className={pCls}>
            <strong>양도소득세</strong>는 토지·건물 등 부동산을 양도(매도·교환·현물출자)할 때
            발생하는 차익(양도가액 − 취득가액)에 부과하는 국세입니다.
            소득세법 제94조~제104조에 근거하며, 지방소득세가 별도로 부과됩니다(지방세법 §103의3 세율 — 중과 가산율이 소득세와 같으면 소득세의 10%와 같음).
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-lg border bg-card p-4 space-y-1">
              <p className={h3Cls}>납세 시기</p>
              <p className={pCls}>
                부동산은 양도일이 속하는 달의 말일부터 <strong>2개월 이내</strong> 예정신고·납부
                (소득세법 §105 — 부담부증여는 3개월, 국내주식은 양도일이 속하는 반기의 말일부터 2개월)
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4 space-y-1">
              <p className={h3Cls}>과세 대상</p>
              <p className={pCls}>
                토지·건물·부동산에 관한 권리(분양권·조합원입주권 포함),
                비사업용 토지, 주식(상장주식 대주주 양도분·장외 양도분, 비상장주식 등)
              </p>
            </div>
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 2. 계산 구조 */}
        {/* ────────────────────────────────── */}
        <section id="structure" className={sectionCls}>
          <h2 className={h2Cls}>2. 계산 구조</h2>
          <p className={pCls}>양도소득세는 아래 순서대로 단계별로 계산합니다.</p>
          <div className="rounded-lg border bg-muted/30 p-5 font-mono text-sm space-y-1 leading-relaxed">
            <p className="font-semibold text-foreground">양도가액</p>
            <p className="text-muted-foreground pl-4">- 취득가액 (취득 당시 실거래가 또는 환산취득가액)</p>
            <p className="text-muted-foreground pl-4">- 필요경비 (취득세·중개수수료·자본적지출 등)</p>
            <p className="border-t pt-1 font-semibold text-foreground">= 양도차익</p>
            <p className="text-muted-foreground pl-4">- 장기보유특별공제 (최대 80%)</p>
            <p className="border-t pt-1 font-semibold text-foreground">= 양도소득금액</p>
            <p className="text-muted-foreground pl-4">- 기본공제 (연 250만 원 · 2027년부터 요건을 갖춘 장기거주 1세대1주택은 연 2,500만 원)</p>
            <p className="border-t pt-1 font-semibold text-foreground">= 과세표준</p>
            <p className="text-muted-foreground pl-4">× 세율 (6%~45%, 다주택 중과 시 +{addonPct("multi_house_2")}~{addonPct("multi_house_3plus")}%p)</p>
            <p className="border-t pt-1 font-semibold text-foreground">= 산출세액</p>
            <p className="text-muted-foreground pl-4">- 세액공제·감면</p>
            <p className="border-t pt-1 font-bold text-primary">= 결정세액 + 지방소득세</p>
          </div>
          <div className={calloutCls}>
            <strong>환산취득가액</strong>이란 취득 당시 실거래가를 알 수 없을 때
            &quot;양도가액 × (취득 당시 기준시가 ÷ 양도 당시 기준시가)&quot;로 계산하는 방법입니다.
            필요경비로 <strong>취득 당시 기준시가 × 3%</strong>가 인정됩니다.
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 3. 1세대1주택 비과세 */}
        {/* ────────────────────────────────── */}
        <section id="exemption" className={sectionCls}>
          <h2 className={h2Cls}>3. 1세대1주택 비과세</h2>
          <p className={pCls}>
            1세대가 국내에 주택 1채를 보유하고 요건을 충족하면 양도소득세가 면제됩니다
            (소득세법 §89①3호, 시행령 §154).
          </p>

          <h3 className={h3Cls}>기본 요건</h3>
          <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
            <li>
              <strong>보유 기간 2년 이상</strong> — 취득일부터 양도일까지(취득한 날도 넣어 계산)
            </li>
            <li>
              <strong>조정대상지역 내 취득 주택</strong> (2017.8.3. 이후 취득분): 보유 2년 + <strong>거주 2년</strong> 추가 요건
            </li>
            <li>
              양도가액 <strong>12억 원 이하</strong> — 초과분은 비율 안분하여 과세 (고가주택)
            </li>
            <li>
              양도일 현재 <strong>1주택</strong> 보유 (일시적 2주택 특례 제외)
            </li>
          </ul>

          <h3 className={h3Cls}>일시적 2주택 특례 (시행령 §155①)</h3>
          <p className={pCls}>
            1주택을 보유한 1세대가 종전 주택을 취득한 날부터 <strong>1년 이상이 지난 후</strong> 신규 주택을 취득해
            일시적으로 2주택이 된 경우, 신규 주택을 취득한 날부터 아래 기한 이내에 종전 주택을 양도하면
            1세대1주택으로 봅니다(1년 요건은 수용 등 일부 예외가 있습니다). 종전·신규 주택 중 한쪽이라도 비조정대상지역이면 취득 시기와
            무관하게 <strong>3년 이내</strong>입니다. 조정대상지역 → 조정대상지역인 경우의 기한은
            신규 주택 취득 시기·양도 시기에 따라 아래와 같이 바뀌어 왔습니다.
          </p>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>조정대상지역 → 조정대상지역 — 신규 주택 취득·양도 시기</th>
                  <th className={thCls}>종전 주택 양도기한</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["2018.9.13. 이전 취득", "3년 이내"],
                  ["2018.9.14.~2019.12.16. 취득 (양도 2018.10.23. 이후)", "2년 이내"],
                  [
                    "2019.12.17. 이후 취득 (양도 2020.2.11.~2022.5.9.)",
                    "1년 이내 세대전원 이사·전입 + 1년 이내 종전 주택 양도",
                  ],
                  ["양도 2022.5.10.~2023.1.11.", "2년 이내 (이사·전입 요건 삭제)"],
                  ["양도 2023.1.12.~2026.9.30.", "3년 이내"],
                  [
                    "2026.8.4. 이후 취득(매매계약 체결·계약금 지급 포함) + 양도 2026.10.1. 이후",
                    "2년 이내",
                  ],
                ].map(([period, deadline]) => (
                  <tr key={period}>
                    <td className={tdCls}>{period}</td>
                    <td className={tdCls}>{deadline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={pCls}>
            조정대상지역 공고가 있은 날 이전에 신규 주택을 취득했거나, 신규 주택을 취득하기 위해
            매매계약을 체결하고 계약금을 지급한 사실이 증명서류로 확인되면 위 표의 단축 기한이
            아니라 <strong>3년 이내</strong>가 적용됩니다. 2019.12.17. 이후 취득분의 이사·전입
            기한은, 신규 주택 취득일 현재 기존 임차인이 거주 중인 사실이 임대차계약서 등으로
            확인되고 그 임대차기간이 취득일부터 1년 후에 끝나면, 전 소유자와 임차인 간 임대차계약
            종료일까지(신규 주택 취득일부터 <strong>최대 2년</strong> 한도)로 늘어납니다.
          </p>
          <div className={calloutCls}>
            <strong>2026.9.30. 개정(대통령령 제36737호, 2026.10.1. 시행)</strong> — 조정대상지역 간
            일시적 2주택의 양도기한이 2년으로 다시 단축됐습니다. 신규 주택을 2026.8.3. 이전에
            취득했거나, 그 전에 매매계약을 체결하고 계약금을 지급한 사실이 확인되는 경우에는 종전
            규정(3년 이내)이 그대로 적용됩니다.
          </div>

          <h3 className={h3Cls}>고가주택 — 12억 원 초과분 과세 계산</h3>
          <div className="rounded-lg border bg-muted/30 p-4 font-mono text-sm">
            과세 양도차익 = 전체 양도차익 × (양도가액 − 12억) ÷ 양도가액
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 4. 세율 */}
        {/* ────────────────────────────────── */}
        <section id="rates" className={sectionCls}>
          <h2 className={h2Cls}>4. 세율 (소득세법 §104)</h2>

          <h3 className={h3Cls}>기본세율 — 보유 2년 이상 (일반과세, 분양권 제외)</h3>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>과세표준</th>
                  <th className={thCls}>세율</th>
                  <th className={thCls}>누진공제액</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["1,400만원 이하", "6%", "—"],
                  ["1,400만원 초과 ~ 5,000만원 이하", "15%", "126만원"],
                  ["5,000만원 초과 ~ 8,800만원 이하", "24%", "576만원"],
                  ["8,800만원 초과 ~ 1.5억원 이하", "35%", "1,544만원"],
                  ["1.5억원 초과 ~ 3억원 이하", "38%", "1,994만원"],
                  ["3억원 초과 ~ 5억원 이하", "40%", "2,594만원"],
                  ["5억원 초과 ~ 10억원 이하", "42%", "3,594만원"],
                  ["10억원 초과", "45%", "6,594만원"],
                ].map(([range, rate, deduction]) => (
                  <tr key={range} className="hover:bg-muted/20">
                    <td className={tdCls}>{range}</td>
                    <td className={`${tdCls} font-semibold text-primary`}>{rate}</td>
                    <td className={tdCls}>{deduction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className={h3Cls}>단기 세율</h3>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>보유 기간</th>
                  <th className={thCls}>주택·조합원입주권·분양권</th>
                  <th className={thCls}>토지·건물 (주택 외)</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["1년 미만", "70%", "50%"],
                  ["1년 이상 ~ 2년 미만", "60%", "40%"],
                  ["2년 이상", "기본세율 (분양권은 60%)", "기본세율"],
                ].map(([period, housing, other]) => (
                  <tr key={period} className="hover:bg-muted/20">
                    <td className={tdCls}>{period}</td>
                    <td className={`${tdCls} font-semibold text-destructive`}>{housing}</td>
                    <td className={`${tdCls} font-semibold text-destructive`}>{other}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 5. 중과세율 */}
        {/* ────────────────────────────────── */}
        <section id="surcharge" className={sectionCls}>
          <h2 className={h2Cls}>5. 중과세율</h2>
          <div className={warnCls}>
            보유 2년 이상인 주택을 {dot(SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.start)}~{dot(SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end)}에
            양도한 경우 다주택 중과를 <strong>한시 배제</strong>했습니다({SURCHARGE_TRANSITION.BASIS_A}).{" "}
            <strong>{dot(dayAfter(SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end))} 이후 양도분에는 아래 중과세율이 적용됩니다.</strong>{" "}
            다만 {dot(SURCHARGE_TRANSITION.DEADLINE)}까지 매매계약을 체결해 계약금을 받았거나 토지거래허가를 신청한 경우에는, 계약일부터{" "}
            {SURCHARGE_TRANSITION.MONTHS_DEFAULT}개월(일부 지역 {SURCHARGE_TRANSITION.MONTHS_TABLE_REGION}개월) 이내로서 늦어도{" "}
            {dot(SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_4M)}(일부 지역 {dot(SURCHARGE_TRANSITION.ABSOLUTE_DEADLINE_6M)})까지 양도하는 등 요건을 갖춘
            양도분도 배제했습니다. 2026.5.10.~12.31. 양도분도 2027.1.1. 이후 신고하면 대통령령으로 정하는 주택은 낮아진 가산율을 적용합니다(대상 주택을 정하는
            시행령은 아직 공포되지 않았습니다). 개인지방소득세의 가산율도 같은 비율로 낮아집니다(지방세법 §103의3⑪).
          </div>

          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>대상</th>
                  <th className={thCls}>2026년 양도</th>
                  <th className={thCls}>2027년 양도</th>
                  <th className={thCls}>장기보유특별공제</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["조정대상지역 2주택 (개인)", `기본세율 + ${addonPct("multi_house_2")}%p`, `기본세율 + ${addonPct("multi_house_2")}%p (완화 대상 주택 +${reliefPct("multi_house_2")}%p)`, "배제"],
                  ["조정대상지역 3주택 이상 (개인)", `기본세율 + ${addonPct("multi_house_3plus")}%p`, `기본세율 + ${addonPct("multi_house_3plus")}%p (완화 대상 주택 +${reliefPct("multi_house_3plus")}%p)`, "배제"],
                  ["비사업용 토지", "기본세율 + 10%p", "기본세율 + 10%p", "적용 (일반 공제율) — 2028.1.1. 이후 양도분은 +20%p · 공제 배제"],
                  ["분양권 (1년 미만)", "70%", "70%", "—"],
                  ["분양권 (1년 이상)", "60%", "60%", "—"],
                ].map(([target, rate, rate2027, deduction]) => (
                  <tr key={target} className="hover:bg-muted/20">
                    <td className={tdCls}>{target}</td>
                    <td className={`${tdCls} font-semibold text-destructive`}>{rate}</td>
                    <td className={`${tdCls} font-semibold text-destructive`}>{rate2027}</td>
                    <td className={tdCls}>{deduction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 6. 장기보유특별공제 */}
        {/* ────────────────────────────────── */}
        <section id="long-term" className={sectionCls}>
          <h2 className={h2Cls}>6. 장기보유특별공제 (소득세법 §95)</h2>
          <p className={pCls}>
            부동산을 <strong>3년 이상</strong> 보유하면 양도차익에서 최대 30%(일반) 또는
            80%(1세대1주택)까지 공제받을 수 있습니다.
          </p>

          <h3 className={h3Cls}>일반 공제율 (토지·건물·주택 공통)</h3>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>보유 기간</th>
                  <th className={thCls}>공제율</th>
                </tr>
              </thead>
              <tbody>
                {TABLE1_ROWS.map(([period, rate]) => (
                  <tr key={period} className="hover:bg-muted/20">
                    <td className={tdCls}>{period}</td>
                    <td className={`${tdCls} font-semibold`}>{rate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className={h3Cls}>1세대1주택 공제율 (보유+거주 연수 합산)</h3>
          <p className="text-xs text-muted-foreground -mt-2">
            보유 연 4%(3년 이상, 최대 40%) + 거주 연 4%(2년 이상, 최대 40%) = 최대 80%. 보유 기간 중 거주 기간이 2년 이상이어야 하며, 2년 미만이면 위 일반
            공제율을 적용합니다.
          </p>
          <div className="overflow-x-auto">
            <table className={tableCls}>
              <thead>
                <tr>
                  <th className={thCls}>보유 기간</th>
                  <th className={thCls}>보유 공제 (연 4%)</th>
                  <th className={thCls}>거주 기간</th>
                  <th className={thCls}>거주 공제 (연 4%)</th>
                  <th className={thCls}>합계</th>
                </tr>
              </thead>
              <tbody>
                {TABLE2_ROWS.map(([hold, holdRate, reside, resideRate, total]) => (
                  <tr key={`${hold}-${reside}`} className="hover:bg-muted/20">
                    <td className={tdCls}>{hold}</td>
                    <td className={tdCls}>{holdRate}</td>
                    <td className={tdCls}>{reside}</td>
                    <td className={tdCls}>{resideRate}</td>
                    <td className={`${tdCls} font-semibold text-primary`}>{total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={calloutCls}>
            1세대1주택 장기보유특별공제는 <strong>12억원 초과 고가주택</strong>에만 적용되며,
            12억원 이하는 비과세이므로 공제 적용 불필요.
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 7. 양도 전 확인할 점 */}
        {/* ────────────────────────────────── */}
        <section id="tax-tips" className={sectionCls}>
          <h2 className={h2Cls}>7. 양도 전에 확인할 점 3가지</h2>

          <div className="space-y-4">
            {[
              {
                num: "01",
                title: "보유 기간 2년 기산 시점 확인",
                body: `취득일(잔금 지급일 또는 등기 접수일 중 빠른 날)부터 양도일까지 계산하며, 취득한 날도 넣습니다.
예: 2022.3.31. 취득한 주택은 2024.3.30. 양도분부터 보유 2년 이상입니다.
2023.3.30.~2024.3.29.에 양도하면 1년 이상 2년 미만이라 60%, 그 전에 양도하면 70% 세율을 적용합니다.`,
              },
              {
                num: "02",
                title: "조정대상지역 지정·해제 시점 확인",
                body: `비과세(1세대1주택 거주 요건)는 취득일 당시 조정대상지역 여부로 판단하고,
다주택 중과세는 양도일 당시 조정대상지역 여부로 판단합니다.
지역 해제 후 양도하면 중과 적용 제외 — 해제 시점을 반드시 확인하세요.`,
              },
              {
                num: "03",
                title: "가족에게 증여받은 부동산의 이월과세",
                body: `배우자 또는 직계존비속에게 증여받은 부동산을 ${CARRYOVER_PERIOD_YEARS.realEstate}년 이내(2022.12.31. 이전 증여분은 5년)에 양도하면
증여한 사람의 취득가액으로 양도차익을 계산합니다 (소득세법 §97의2 이월과세).
다만 이월과세로 계산한 세액이 적용하지 않은 세액보다 적은 경우, 이월과세를 적용하면 1세대1주택 양도에
해당하게 되는 경우, 사업인정고시일부터 2년 이전에 증여받아 수용된 경우는 적용하지 않습니다 (같은 조 ②).`,
              },
            ].map((tip) => (
              <div key={tip.num} className="rounded-lg border bg-card p-5 flex gap-4">
                <span className="text-2xl font-black text-primary/20 leading-none mt-0.5 shrink-0">
                  {tip.num}
                </span>
                <div className="space-y-1">
                  <p className="font-semibold text-sm">{tip.title}</p>
                  <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                    {tip.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* 섹션 8. FAQ */}
        {/* ────────────────────────────────── */}
        <section id="faq" className={sectionCls}>
          <h2 className={h2Cls}>8. 자주 묻는 질문</h2>

          <div className="space-y-4">
            {[
              {
                q: "상속받은 주택의 취득일은 언제인가요?",
                a: `상속에 의한 취득은 \`피상속인의 사망일(상속개시일)\`이 취득일입니다.
1세대1주택 비과세의 보유·거주 기간은 상속개시일부터 계산하되, 상속개시 당시 피상속인과 같은 세대였다면
같은 세대로서 피상속인과 함께 보유·거주한 기간을 더합니다 (소득세법 시행령 §154⑧3호).
단기 양도 세율을 정하는 보유 기간은 피상속인이 취득한 날부터 계산합니다 (소득세법 §104②1호).`,
              },
              {
                q: "다가구주택과 다세대주택의 세금 차이는?",
                a: `다가구주택은 \`단독주택\` 유형으로 건물 전체를 1채로 봅니다.
다만 호실별로 나누지 않고 하나의 매매단위로 양도하는 경우입니다 (소득세법 시행령 §155⑮).
다세대주택은 \`공동주택\` 유형으로 각 호실이 개별 주택으로 인정됩니다.
다세대를 다가구로 오인하는 실수에 주의하세요.`,
              },
              {
                q: "거주 이전 후 양도해도 비과세가 가능한가요?",
                a: `가능합니다. 조정대상지역 취득 주택도 \`거주 요건 2년\`을 채운 후에는
다른 곳으로 이사해도 비과세 적용됩니다.
즉, 양도일에 거주 중일 필요는 없고, \`과거 거주 이력\`이 2년 이상이면 됩니다.
단, 거주 기간 계산 시 일시적 단절(직장·취학 사유)은 계속 거주로 인정되는 경우가 있습니다.`,
              },
              {
                q: "부부가 공동명의로 보유한 주택은 주택 수 산정 시 어떻게 되나요?",
                a: `주택 수는 세대 단위로 셉니다. 같은 세대인 부부가 1채를 공동명의로 보유하면 1세대 1주택이고,
부부가 각자 다른 주택을 보유하면 합산합니다 (소득세법 §88 "1세대" 정의).
세대가 다른 사람과 공동으로 소유한 주택은 공동 소유자 각자가 그 주택을 소유한 것으로 봅니다 (소득세법 시행령 §154의2).`,
              },
            ].map((faq, i) => (
              <details key={i} className="group border rounded-lg">
                <summary className="flex items-center justify-between px-4 py-3 cursor-pointer list-none select-none">
                  <span className="text-sm font-medium">{faq.q}</span>
                  <span className="text-muted-foreground text-lg leading-none group-open:rotate-45 transition-transform">
                    +
                  </span>
                </summary>
                <div className="px-4 pb-4 pt-1">
                  <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                    {faq.a}
                  </p>
                </div>
              </details>
            ))}
          </div>
        </section>

        {/* ────────────────────────────────── */}
        {/* CTA */}
        {/* ────────────────────────────────── */}
        <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-6 text-center space-y-3">
          <p className="font-semibold text-lg">직접 계산해 보세요</p>
          <p className={pCls}>
            위 가이드를 바탕으로 양도소득세를 자동 계산해 드립니다.
            1세대1주택 비과세, 다주택 중과, 장기보유특별공제까지 자동 반영됩니다.
          </p>
          <Link
            href="/calc/transfer-tax"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            양도소득세 계산기 바로가기 →
          </Link>
        </div>

        {/* 면책 안내 */}
        <p className="text-xs text-muted-foreground border-t pt-4">
          본 가이드는 일반적인 세법 정보를 제공하며, 개인별 상황에 따라 세금이 달라질 수 있습니다.
          정확한 세금 계산은 세무사 상담을 권장합니다. (기준: 2026.12.23. 현행 소득세법)
        </p>
        <div className="pt-2">
          <HomeButton />
        </div>
      </article>
    </div>
  );
}
