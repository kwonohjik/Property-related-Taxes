/**
 * 납세담보제공서 문안·줄 정의 — 화면·PDF 공유. 항목명은 서식 원문을 그대로 적는다.
 */
import type { CollateralFormData } from "@/lib/calc/collateral-form-data";
import type { Bfb1Cell, Bfb1Block } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";

const won = (n: number | null) => (n === null ? "" : n.toLocaleString("ko-KR"));

export const CF = {
  subtitle: "[국세징수법 시행규칙 별지 제20호서식] (2024. 3. 22. 개정)",
  title: "납세담보제공서",
  date: "년    월    일",
  signer: "제공인                    (서명 또는 인)",
  office: "세무서장  귀하",
  attachLabel: "첨부서류",
  attach: ["1. 등기필증 등 납세담보 제공에 필요한 서류", "2. 담보제공 금액에 대한 증명서류"],
  cautionLabel: "유의사항",
  caution:
    "※ 납세담보로 제공하는 토지, 건물, 공장재단, 광업재단, 선박, 항공기 또는 건설기계에 대해 관계 법령상 요건 미충족 등의 사유로 저당권 설정을 위한 등기ㆍ등록을 할 수 없는 경우에는 다른 담보의 제공을 요구받을 수 있습니다.",
  footer: "210㎜×297㎜[백상지(80g/㎡) 또는 중질지(80g/㎡)]",
} as const;

export const collateralStatement = (d: CollateralFormData) =>
  `「국세징수법」 제20조에 따라 ${d.amount === null ? "              " : won(d.amount)}원에 대한 납세담보로 제공합니다.`;

export function collateralBlocks(d: CollateralFormData): Bfb1Block[] {
  const c = (text: string, w: number, kind: Bfb1Cell["kind"] = "label"): Bfb1Cell => ({ text, w, kind });
  const person = (key: string, role: string, name: string, no: string) => [
    { key: `${key}-1`, cells: [c(role, 12, "head"), c("성 명 (상 호)", 15), c(name, 30), c("주민등록번호 (사업자등록번호)", 20), c(no, 23)] },
    { key: `${key}-2`, cells: [c("", 12, "head"), c("주 소 (사업장)", 15), c("", 30), c("전화번호", 20), c("", 23)] },
  ];
  const tax = (key: string, cells: string[]) => ({
    key,
    cells: cells.map((t, i) => c(t, i < 2 ? 14 : 18, i < 2 ? "head" : "amount")),
  });
  return [
    { title: "", rows: [...person("provider", "제공인", "", ""), ...person("payer", "납세자", d.taxpayerName, d.taxpayerResidentNumber)] },
    {
      title: "담보제공에 관련된 국세의 내용",
      rows: [
        { key: "tax-head", cells: ["세목", "연도기분", "국 세", "가산금", "강제징수비", "계"].map((t, i) => c(t, i < 2 ? 14 : 18, "head")) },
        tax("tax-1", ["상속세", d.taxYear, won(d.nationalTax), won(d.surcharge), "", won(d.total)]),
        tax("tax-2", ["", "", "", "", "", ""]),
        { key: "reason", cells: [c("담보제공 사유", 18, "head"), c("상속세 연부연납", 82)] },
        { key: "kind", cells: [c("담보의 명세 · 종류", 18, "head"), c(d.kind, 32), c("수량 또는 면적", 18, "head"), c(d.quantity, 32)] },
        { key: "amount", cells: [c("제공 금액", 18, "head"), c(won(d.amount), 32, "amount"), c("제공 금액 산정 방법", 18, "head"), c(d.method, 32)] },
        { key: "location", cells: [c("소재지", 18, "head"), c(d.location, 82)] },
      ],
    },
  ];
}
