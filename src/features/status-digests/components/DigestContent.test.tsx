import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DigestContent } from "./DigestContent";

it("renders model and edited content as literal text", () => {
  const html = renderToStaticMarkup(
    <DigestContent
      summaryMarkdown={'<img src=x onerror="alert(1)">'}
      changeOrders={["[Run](javascript:alert(1))", "<script>alert(1)</script>"]}
    />,
  );

  expect(html).toContain("&lt;img");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("[Run](javascript:alert(1))");
  expect(html).not.toMatch(/<(img|script|a)\b/);
});
