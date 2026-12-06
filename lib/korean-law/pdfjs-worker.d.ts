// pdfjs-dist는 worker 모듈의 타입 선언을 배포하지 않는다 — 부작용(globalThis.pdfjsWorker 등록)만 쓰므로 빈 모듈로 선언.
declare module "pdfjs-dist/legacy/build/pdf.worker.mjs";
