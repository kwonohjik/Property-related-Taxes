"use client";

/**
 * 별지 제10호의3서식(본표) 재현 — §45의3 특수관계법인과의 거래를 통한 증여의제이익 신고용.
 * 서식 원문: 상증칙 [별지 제10호의3서식] 〈개정 2025. 3. 21.〉(KoreanLaw MCP 2026-12-13 조회). 칸 번호·testid는 **현행 원문** 번호
 * (⑫~⑯ 세무대리인, ⑰ 증여일, ⑱~㉒, ㉓~㉝) — 국세청 책자 본표의 구 번호(⑫ 증여일 …)와 다르다(계획서 F-2).
 * 인적사항 ③~⑤·⑦⑧·⑨⑩·⑪·⑫~⑯은 표시 전용 입력(`RelatedCorpIdentity`, PR-4)이 있을 때만 `model.identity`로 채운다 — 입력이 없으면 빈칸이다(칸 번호·라벨은 그린다).
 * ② 성명은 선택 수증자 이름을 결과에서 채운다. ⑥ 법인명은 엔진이 정한 대표증여자(입력으로 바꾸지 않는다).
 * ⑥ 증여자 법인명은 부표4 ⑪ 대표증여자(⑨ 조정후 매출액 최대 법인)에 「외 ○」(⑨가 있는 다른 법인 수)를 붙여 적는다(작성방법 2 · 계획서 Q-7).
 * 파생값은 `lib/calc/gift-deemed-rc-besshi.ts`(`RcBesshiModel`)만 읽는다 — 화면이 세액·이익을 다시 계산하지 않는다.
 */

import type { RcBesshiModel, RcMainLine } from "@/lib/calc/gift-deemed-rc-besshi";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { boCorpKindText } from "@/lib/calc/gift-deemed-bo-identity";
import { rcCorpKindText, rcDateText, rcFracTitle, rcMainOwnershipText, rcPctText } from "@/lib/calc/gift-deemed-rc-form";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black space-y-2";

const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));
/** 가산세·연부연납·분납처럼 없으면 서식에 적지 않는 칸 — 0이면 빈칸(책자 기재례) */
const wonOrBlank = (n: number | undefined) => (n ? n.toLocaleString("ko-KR") : "");
const tid = (cell: string) => `rc-form-main-${cell}`;

/** 대표증여자 ⑦⑧ — 한 곳이면 값만, 동액이라 여럿이면 「이름 값」으로 이어 적는다(어느 법인의 값인지 섞이지 않게). 값이 없으면 undefined */
export function providerValue(provider: { name: string; bizNo?: string; address?: string; phone?: string }[], pick: "bizNo" | "address" | "phone"): string | undefined {
  const rows = provider.filter((p) => p[pick]);
  if (rows.length === 0) return undefined;
  return provider.length === 1 ? rows[0][pick] : rows.map((p) => `${p.name} ${p[pick]}`).join(" / ");
}

/** 인적사항 행 — 칸 번호·라벨만 그리고 값은 비운다. `value`가 있으면 채운다. 번호 없는 칸(전화번호)은 `testKey`로 testid를 정한다 */
function IdCell({ no, label, value, testKey }: { no: string; label: string; value?: string; testKey?: string }) {
  return (
    <span>
      {no} {label}{" "}
      <span className="inline-block min-w-12 border-b border-black px-1 text-center" data-testid={tid(testKey ?? no)}>
        {value || " "}
      </span>
    </span>
  );
}

function IdRow({ role, children }: { role: string; children: React.ReactNode }) {
  return (
    <tr>
      <td className={`${TH} w-1/6`}>{role}</td>
      <td className={CELL}>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{children}</div>
      </td>
    </tr>
  );
}

/** ⑱~㉒ 직접·간접 한 줄 — 줄이 없으면(서식 공란) 칸만 비워 둔다 */
function LineCells({ kind, line }: { kind: "direct" | "indirect"; line?: RcMainLine }) {
  const cell = (n: string) => tid(`${n}-${kind}`);
  return (
    <>
      <td className={NUM} data-testid={cell("⑱")}>{won(line?.profit)}</td>
      <td className={NUM} data-testid={cell("⑲")} title={rcFracTitle(line?.tradeOver)}>{rcPctText(line?.tradeOver)}</td>
      <td className={NUM} data-testid={cell("⑳")} title={rcFracTitle(line?.ownershipOver)}>{rcMainOwnershipText(line?.ownershipOver)}</td>
      <td className={NUM} data-testid={cell("㉑")}>{line && line.dividendDeduction > 0 ? won(line.dividendDeduction) : ""}</td>
      <td className={NUM} data-testid={cell("㉒")}>{won(line?.value)}</td>
    </>
  );
}

export function RcBesshiMainForm({
  model,
  recipientName,
  tax,
  notes,
}: {
  model: RcBesshiModel;
  /** ② 수증자 성명 — 선택 수증자(결과에서). 입력 칸이 아니다 */
  recipientName: string;
  /** ㉓~㉝ — 없으면 빈칸 */
  tax?: BoBesshiTaxCells;
  notes?: string[];
}) {
  const main = model.main;
  if (!main) return null;
  const idn = model.identity;
  const rows: [string, string, string | undefined, string, string, string | undefined][] = [
    ["㉓ 증여세과세가액", "㉓", won(tax?.taxableValue), "㉙ 납부지연가산세", "㉙", wonOrBlank(tax?.latePaymentPenalty)],
    ["㉔ 과세표준", "㉔", won(tax?.taxBase), "㉚ 차가감 자진납부할 세액(㉖-㉗+㉘+㉙)", "㉚", won(tax?.payable)],
    ["㉕ 세율", "㉕", tax ? `${tax.ratePct}%` : "", "납부방법 ㉛ 연부연납", "㉛", wonOrBlank(tax?.installment)],
    ["㉖ 산출세액", "㉖", won(tax?.computedTax), "현금 ㉜ 분납", "㉜", wonOrBlank(tax?.split)],
    ["㉗ 신고세액공제(「상속세 및 증여세법」 제69조)", "㉗", won(tax?.filingCredit), "현금 ㉝ 신고납부", "㉝", won(tax?.reportPay)],
    ["㉘ 신고불성실가산세", "㉘", wonOrBlank(tax?.underreportPenalty), "", "", undefined],
  ];
  return (
    <>
    <div className={BOX} data-testid="rc-form-main">
      <div className="space-y-1">
        <div className="flex justify-between text-micro">
          <span>■ 상속세 및 증여세법 시행규칙 [별지 제10호의3서식] 〈개정 2025. 3. 21.〉</span>
          <span>(앞쪽)</span>
        </div>
        <h3 className="text-center text-base font-bold">증여세과세표준신고 및 자진납부계산서</h3>
        <p className="text-center text-xs">(특수관계법인과의 거래를 통한 증여의제이익 신고용)</p>
      </div>
      <p className="text-center text-xs">[ ]확정신고 [ ]수정신고 [ ]기한후신고</p>
      <table className="w-full border-collapse" aria-label="신고인·증여자·수혜법인">
        <tbody>
          <IdRow role="접수번호">
            <IdCell no="①" label="접수번호" />
          </IdRow>
          <IdRow role="수증자">
            <IdCell no="②" label="성명" value={recipientName.trim()} />
            <IdCell no="③" label="주민등록번호" value={idn?.donee.idNo} />
            <IdCell no="④" label="전자우편주소" value={idn?.donee.email} />
            <IdCell no="⑤" label="주소" value={idn?.donee.address} />
            {idn && <IdCell no="" label="전화번호" value={idn.donee.phone} testKey="donee-phone" />}
          </IdRow>
          <IdRow role="증여자">
            <IdCell no="⑥" label="법인명" value={model.donor?.labels.join(" / ")} />
            <IdCell no="⑦" label="사업자등록번호" value={idn && providerValue(idn.provider, "bizNo")} />
            <IdCell no="⑧" label="소재지" value={idn && providerValue(idn.provider, "address")} />
            {idn && <IdCell no="" label="전화번호" value={providerValue(idn.provider, "phone")} testKey="provider-phone" />}
          </IdRow>
          <IdRow role="수혜법인">
            <IdCell no="⑨" label="법인명" value={idn?.beneficiary.name} />
            <IdCell no="⑩" label="사업자등록번호" value={idn?.beneficiary.bizNo} />
            <span>
              ⑪ 법인구분{" "}
              <span data-testid={tid("⑪")}>{idn ? boCorpKindText(idn.corpKind) : rcCorpKindText(model.enterpriseSize)}</span>
            </span>
          </IdRow>
          <IdRow role="세무대리인">
            <IdCell no="⑫" label="성명(상호)" value={idn?.agent.name} />
            <IdCell no="⑬" label="사업자등록번호" value={idn?.agent.bizNo} />
            <IdCell no="⑭" label="관리번호" value={idn?.agent.mgmtNo} />
            <IdCell no="⑮" label="생년월일" value={idn?.agent.birthDate} />
            <IdCell no="⑯" label="전화번호" value={idn?.agent.phone} />
          </IdRow>
        </tbody>
      </table>

      <p className="text-xs font-semibold">증여재산가액</p>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[640px] print:min-w-0 border-collapse" aria-label="증여재산가액">
          <thead>
            <tr>
              <th className={TH}>⑰ 증여일</th>
              <th className={TH}>구분</th>
              <th className={TH}>⑱ 세후영업이익</th>
              <th className={TH}>⑲ 특수관계법인거래비율 –5%(50%, 20%)</th>
              <th className={TH}>⑳ 주식보유비율 -0%(10%, 5%)</th>
              <th className={TH}>㉑ 배당소득공제</th>
              <th className={TH}>㉒ 증여재산가액</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={C} rowSpan={2} data-testid={tid("⑰")}>{rcDateText(model.fiscalYearEnd)}</td>
              <td className={`${C} whitespace-nowrap`}>직접</td>
              <LineCells kind="direct" line={main.direct} />
            </tr>
            <tr>
              <td className={`${C} whitespace-nowrap`}>간접</td>
              <LineCells kind="indirect" line={main.indirect} />
            </tr>
            <tr>
              <td className={TH} colSpan={6}>계</td>
              <td className={NUM} data-testid={tid("㉒-total")}>{won(main.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <table className="w-full border-collapse" aria-label="세액 계산">
        <tbody>
          {rows.map(([l1, n1, v1, l2, n2, v2]) => (
            <tr key={n1}>
              <td className={TH}>{l1}</td>
              <td className={NUM} data-testid={tid(n1)}>{v1}</td>
              <td className={TH}>{l2}</td>
              <td className={NUM} data-testid={n2 ? tid(n2) : undefined}>{v2}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-micro">
        「상속세 및 증여세법」 제68조 및 같은 법 시행령 제65조제1항에 따라 증여세과세표준신고 및 자진납부계산서를 제출합니다. 　년 월 일 　신고인
        (서명 또는 인) 　세무대리인 (서명 또는 인) 　세무서장 귀하
      </p>
      <p className="text-micro">
        제출서류: 1. 수증자 등 및 과세가액 계산명세서 1부 2. 「법인세법 시행규칙」 별지 제15호서식 부표 1 및 같은 서식 부표 2에 따른 과목별 소득금액조정명세서
        1부 3. 과세제외 매출 등 그 밖의 입증서류 4. 지배주주와 특수관계법인과의 관계를 확인할 수 있는 서류 5. 「상속세 및 증여세법 시행령」 제34조의3제3항 각 호의
        요건을 충족하여 사업부문별 과세를 적용하는 경우 수혜법인 및 지배주주의 특수관계법인의 직전 2개 사업연도의 사업부문별 재무제표 · 수수료 없음
      </p>
      <p className="text-right text-micro">210mm×297mm[백상지 80g/㎡]</p>
    </div>
    <FilingNotesFrame>
      <ul className="list-disc pl-4 text-micro" data-testid="rc-form-main-notes">
        <li>
          {idn
            ? "③~⑤·⑦⑧·⑨⑩·⑫~⑯ 인적사항은 입력한 칸만 적었습니다 — 입력하지 않은 칸은 빈칸이니 출력 후 기재하세요. ② 성명은 선택한 수증자입니다."
            : "③~⑤·⑦⑧·⑩·⑫~⑯ 인적사항은 입력하지 않아 비워 두었습니다 — 출력 후 기재하세요. ② 성명은 선택한 수증자입니다."}
        </li>
        {idn?.donee.ambiguous && (
          <li data-testid="rc-form-main-note-donee-ambiguous">
            ③④⑤ 수증자 인적사항: 같은 이름의 수증자가 둘 이상이라 어느 주주 항목인지 정할 수 없어 비워 두었습니다 — 주주 이름을 서로 다르게 하세요.
          </li>
        )}
        {model.donor && (
          <li data-testid="rc-form-main-note-donor">
            ⑥ 증여자는 부표 4 ⑪ 대표증여자(⑨ 조정후 매출액이 가장 많은 법인)에 「외 ○」(⑨ 조정후 매출액이 있는 다른 특수관계법인 수 — 부표 4 작성방법 6)를 붙여 적었습니다.
          </li>
        )}
        {model.donor?.tied && (
          <li data-testid="rc-form-main-note-donor-tied">
            ⑥ 증여자: ⑨ 조정후 매출액이 같은 법인이 둘 이상이라 모두 보였습니다 — 서식에 정한 규칙이 없으니 신고인이 선택하세요.
          </li>
        )}
        {model.donor?.sheetsDisagree && (
          <li data-testid="rc-form-main-note-donor-sheets">
            출자관계 시트마다 대표증여자가 달라 ⑥은 첫 시트(부표 4 [1]) 기준입니다.
          </li>
        )}
        {model.enterpriseSize === "large" && !idn && (
          <li>⑪ 법인구분: 일반 규모 법인은 「상호」(상호출자제한기업집단)와 「일반」을 구분하는 입력이 없어 고르지 않았습니다 — 직접 표시하세요.</li>
        )}
        {model.enterpriseSize === "large" && idn && idn.corpKind === "" && (
          <li>⑪ 법인구분: 일반 규모 법인의 「상호」(상호출자제한기업집단)·「일반」 구분을 입력하지 않아 고르지 않았습니다 — 서식 기재 사항 입력에서 고르거나 직접 표시하세요.</li>
        )}
        {!model.fiscalYearEnd && <li>⑰ 증여일은 수혜법인의 사업연도 종료일입니다 — 입력하지 않아 비워 두었습니다.</li>}
        {(notes ?? []).map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      {main.indirect && (
        <p className="text-micro" data-testid="rc-form-main-note-indirect">
          간접 행의 ⑱·⑲는 출자관계별 값의 단순평균(⑱ 원 미만 절사 · ⑲ 정확 분수 평균 후 소수 둘째 자리 반올림)이고 ⑳·㉑·㉒는 합계입니다 — 출자관계별 단순평균이므로
          ⑱×⑲×⑳은 ㉒와 다를 수 있음(㉒는 부표 5의 출자관계별 금액을 합한 값입니다).
        </p>
      )}
    </FilingNotesFrame>
    </>
  );
}
