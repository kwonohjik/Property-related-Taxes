"use client";

/** §45의3 별지 제10호의3서식 PDF 공용 조각 — 쪽 머리·각주. 페이지 컴포넌트를 참조하지 않는다(순환 방지). */

import React from "react";
import { Text } from "@react-pdf/renderer";
import { s } from "./besshi-pdf-styles";

/** 쪽 머리 — 서식 표기와 제목 */
export function RcPageHead({ form, title, sub }: { form: string; title: string; sub?: string }) {
  return (
    <>
      <Text style={s.subtitle}>{form}</Text>
      <Text style={s.title}>{title}</Text>
      {sub ? <Text style={{ fontSize: 8, textAlign: "center", marginBottom: 4 }}>{sub}</Text> : null}
    </>
  );
}

/** 각주 — 줄마다 Text 하나(화면의 각주 문구와 같은 문자열을 그대로 싣는다) */
export function RcNotes({ items }: { items: string[] }) {
  return (
    <>
      {items.map((t, i) => (
        <Text key={i} style={{ fontSize: 7, marginTop: 3 }}>{`※ ${t}`}</Text>
      ))}
    </>
  );
}
