/**
 * 별지 제11호서식·부표의 화면 지면 — 줄 정의(besshi-11-table)를 그대로 그린다.
 */
import type { Besshi11Data } from "@/lib/calc/besshi-11-installment-data";
import type { Bfb1Block, Bfb1Cell } from "../besshi-1-buppyo-1/besshi-1-buppyo-1-table";
import { B11, B11_SUB, b11AttachmentBlocks, b11Blocks } from "./besshi-11-table";

const CELL: Record<Bfb1Cell["kind"], string> = {
  label: "text-left",
  head: "justify-center text-center",
  amount: "justify-end whitespace-nowrap text-right font-mono tabular-nums tracking-tighter",
};

export function Blocks({ blocks, prefix = "b11" }: { blocks: Bfb1Block[]; prefix?: string }) {
  return blocks.map((block, b) => (
    <div key={b} className="mt-2">
      {block.title && <p className="mb-1 text-caption font-bold">{block.title}</p>}
      <div role="table" className="border-l border-t border-black text-micro">
        {block.rows.map((r) => (
          <div key={r.key} role="row" data-testid={`${prefix}-${r.key}`} className="flex">
            {r.cells.map((c, i) => (
              <div
                key={i}
                role="cell"
                style={{ width: `${c.w}%` }}
                className={`flex min-h-6 min-w-0 items-center break-all border-b border-r border-black px-0.5 py-1 print:py-0.5 ${CELL[c.kind]}`}
              >
                {c.text}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  ));
}

export function Besshi11Sheets({ data }: { data: Besshi11Data }) {
  return (
    <>
      <div className="print-new-page-after-selection bg-white p-3 text-black dark:bg-white print:p-0" data-testid="b11-sheet">
        <p className="text-micro">{B11.subtitle}</p>
        <h4 className="my-1 text-center text-base font-bold">{B11.title}</h4>
        <Blocks blocks={b11Blocks(data)} />
        <p className="mt-2 text-caption">{B11.statement}</p>
        <div className="text-right text-caption">
          <p>{B11.date}</p>
          {(data.signers.length > 0 ? data.signers : [""]).map((name, i) => (
            <p key={i}>{`${B11.signer}  ${name}  ${B11.sign}`}</p>
          ))}
          <p>{`${B11.agent}  ${B11.sign}`}</p>
        </div>
        <div className="mt-1 border-t border-black pt-1 text-micro">
          <p className="text-center font-bold">{B11.consentTitle}</p>
          <p>{B11.consent}</p>
          <p className="text-right">{`${B11.date}  ${B11.signer}  ${B11.sign}`}</p>
        </div>
        <p className="text-caption font-bold">{B11.office}</p>
        <div className="mt-1 border-y border-black py-1 text-micro">
          <p>{`${B11.attachLabel}: ${B11.attach.join(" ")}`}</p>
          <p>{`${B11.officerLabel}: ${B11.officer.join(" ")}`}</p>
        </div>
        <div className="mt-1 text-micro">
          <p className="text-center font-bold">{B11.infoTitle}</p>
          <p>{B11.info}</p>
          <p className="text-right">{`${B11.signer}  ${B11.sign}`}</p>
        </div>
        <p className="text-right text-micro">{B11.footer}</p>
      </div>
      {data.attachment && (
        <div className="bg-white p-3 text-black dark:bg-white print:break-before-page print:p-0" data-testid="b11-attachment">
          <p className="text-micro">{B11_SUB.subtitle}</p>
          <h4 className="my-1 text-center text-base font-bold">{B11_SUB.title}</h4>
          <Blocks blocks={b11AttachmentBlocks(data.attachment)} />
          <div className="mt-2 border-y border-black py-1 text-micro">
            <p className="font-bold">{B11_SUB.attachLabel}</p>
            {B11_SUB.attach.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <p className="mt-1 text-right text-micro">{B11_SUB.footer}</p>
        </div>
      )}
    </>
  );
}
