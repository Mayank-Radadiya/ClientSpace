import { createElement } from "react";

export function MessageText({ body }: { body: string }) {
  return createElement(
    "p",
    { className: "whitespace-pre-wrap wrap-anywhere" },
    body,
  );
}
