import { z } from "zod";

const answer = z.enum(["yes", "no", "unknown"]).optional();

/** 장기거주 1세대1주택 기본공제(「소득세법」 §103① 단서) 요건 답 — 엔진 `LongResidenceFacts` */
export const longResidenceFactsSchema = z.object({ relatedBuyer: answer, nonResident: answer, coOwnerSpouse: answer }).strict();
