import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// `app/globals.css`의 전용 글자 크기를 알려 준다 — 모르면 색으로 보고 같은 줄의 글자색을 지운다.
const twMerge = extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["caption", "micro"] }] } } })

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
