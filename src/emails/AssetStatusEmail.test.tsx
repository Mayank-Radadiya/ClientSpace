import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AssetStatusEmail } from "./AssetStatusEmail";

it("renders the status message as escaped text", () => {
  const html = renderToStaticMarkup(
    <AssetStatusEmail
      status="approved"
      actorName="Reviewer"
      projectName="Project"
      assetName="Artwork"
      actionUrl="https://app.example.test/project"
      bodyText="<b>Review complete</b>"
    />,
  );
  expect(html).toContain("&lt;b&gt;Review complete&lt;/b&gt;");
});
