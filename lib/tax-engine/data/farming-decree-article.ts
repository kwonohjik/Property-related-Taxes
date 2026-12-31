/**
 * 영농상속 시행령 번호 — 상속개시일에 시행 중이던 상증령 (표시 전용). 법 조문 번호는 `inheritance-deduction-article.ts`.
 *
 * 확인한 본문: MST 171442(2016.1.1.) §16 · MST 229469(2021) §15·§16.
 * - 2016.2.5. 전 §16: ① 영농상속의 정의·재산 ② 피상속인 ③ 상속인 ④ 정당한 사유 ⑥ 직접 영농.
 *   2016.2.5.(대통령령 제26960호) 이후 2022년까지의 §16①~⑥은 현행과 번호가 같다.
 * - 추징 율은 법 §18⑥ 본문이 가업·영농에 공통이라 당시 §15의 기간별추징율 조항이다(영농 5년은 모두 100%).
 *
 * 2023.1.1. 전 상속의 가업 사후관리 시행령 번호는 부칙 §7②로 현행 법 §18의2⑤·⑧이 적용돼 여기서 바꾸지 않는다.
 */
import { INH } from "../legal-codes/inheritance-gift";

const DECREE_2016_02_05 = "2016-02-05";
const DECREE_2018_02_13 = "2018-02-13";
const DECREE_2020_02_11 = "2020-02-11";
const LAW_2023 = "2023-01-01";

/** 현행 번호 → 2016.2.5. 전 번호 */
const PRE_2016_DECREE: Record<string, string> = {
  "§16②1호나·③1호나": "§16②1호·③1호",
  "§16②1호나 단서": "§16②1호가목",
  "§16②1호가": "§16②",
  "§16②1호나": "§16②1호",
  "§16② 단서": "§16②2호 단서",
  "§16③1호가": "§16③",
  "§16③1호나": "§16③1호",
  "§16③2호가": "§16③",
  "§16③2호나": "§16③2호",
  "§16④": "§16⑥",
  "§16⑤바목": "§16①1호바목",
  "§16⑤": "§16①",
  "§16⑥": "§16④",
};

/** 주식 처분의 부득이한 사유(가업 조항 준용) — 2018.2.13. 전에는 §15⑥3호 */
const PRE_2018_DECREE: Record<string, string> = { "§15⑧3호": "§15⑥3호" };

/**
 * 현행 번호로 적은 글에서 영농 시행령 번호를 당시 번호(「구 」)로 바꾼다. 이미 「구 」가 붙은 번호는 건드리지 않는다.
 * 한 번에 바꾼다 — 차례로 바꾸면 §16④ → §16⑥ → §16④처럼 되돌아간다.
 */
export function farmingDecreeText(text: string, deathDate: string | undefined): string {
  if (!deathDate || deathDate >= DECREE_2018_02_13) return text;
  const table = deathDate < DECREE_2016_02_05 ? { ...PRE_2016_DECREE, ...PRE_2018_DECREE } : PRE_2018_DECREE;
  const tokens = Object.keys(table).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(구 )?(?:종전 )?(상속세및증여세법 시행령 |상증령 |시행령 )?(${tokens.join("|")})(?!1호사목)`,
    "g",
  );
  return text.replace(pattern, (match, old: string | undefined, name: string | undefined, token: string) =>
    old ? match : `구 ${name ?? ""}${table[token]}`,
  );
}

export interface FarmingPostMgmtDecree {
  /** 추징 율 */
  rate: string;
  /** 이자상당액 근거(법령명 포함) — 2018.2.13. 전 상속은 영농 이자 조항을 확인하지 못해 비운다 */
  interest?: string;
  /** 정당한 사유 */
  justified: string;
}

export function farmingPostMgmtDecree(deathDate: string | undefined): FarmingPostMgmtDecree {
  if (!deathDate || deathDate >= LAW_2023) return { rate: "§16⑦", interest: INH.FARMING_POSTMGMT_INTEREST, justified: "§16⑥" };
  const rate = deathDate >= DECREE_2020_02_11 ? "구 §15⑮" : deathDate >= DECREE_2018_02_13 ? "구 §15⑬" : "구 §15⑪";
  return {
    rate,
    interest: deathDate >= DECREE_2018_02_13 ? "구 상증령 §16⑦" : undefined,
    justified: deathDate < DECREE_2016_02_05 ? "구 §16④" : "§16⑥",
  };
}
