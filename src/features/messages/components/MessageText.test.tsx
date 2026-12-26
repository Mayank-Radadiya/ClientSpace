import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { MessageText } from "./MessageText";

it("renders markup-shaped message text literally", () => {
  const html = renderToStaticMarkup(
    <MessageText body={'<img src=x onerror="alert(1)"> & text'} />,
  );
  expect(html).toContain(
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; text",
  );
  expect(html).not.toContain("<img");
});
