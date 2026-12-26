import {
  canonicalSigningSnapshot,
  contractPdfTextRuns,
} from "@/lib/contracts/contract-document";
import { readDocumentSnapshot } from "@/lib/contracts/signing-hash";
import { expect, it } from "vitest";

import {
  renderTemplate as render,
  prepareLibraryHtml,
} from "./merge-variables";

it("escapes client and project text through preview, signing and PDF", () => {
  const company = '<img src=x onerror="bad()"> & Company';
  const project = "<script>bad()</script>";
  const result = render("<p>{{client.company}} / {{project.name}}</p>", {
    "client.company": company,
    "project.name": project,
  });
  expect(result.html).toContain("&lt;img");
  expect(result.html).toContain("&lt;script&gt;");
  expect(result.html).not.toMatch(/<(script|img)\b/);
  const snapshot = readDocumentSnapshot(
    canonicalSigningSnapshot({
      title: "Agreement",
      bodyHtml: result.html,
    }),
  );
  expect(snapshot.bodyPlainText).toBe(company + " / " + project);
  expect(
    contractPdfTextRuns(snapshot.bodyHtml)
      .map((run) => run.text)
      .join("")
      .trim(),
  ).toBe(company + " / " + project);
});

it("leaves unknown, prototype-like and unfilled names visible", () => {
  const result = render(
    "<p>{{client.company}} {{__proto__.x}} {{other}} {{total}}</p>",
    { total: "0.00" },
  );
  expect(result.warnings).toEqual([
    { key: "client.company", reason: "missing" },
    { key: "__proto__.x", reason: "unknown" },
    { key: "other", reason: "unknown" },
  ]);
  expect(result.html).toContain("<strong>{{client.company}}</strong>");
  expect(result.html).toContain("<strong>{{__proto__.x}}</strong>");
  expect(result.html).toContain("<strong>{{other}}</strong>");
  expect(result.html).toContain("0.00");
  expect(result.variables).toEqual(["client.company", "total"]);
});

it("never interpolates URL attributes and warns about unsupported placement", () => {
  const result = render(
    '<a href="{{client.email}}">Contact</a> <p>{{client.email}}</p>',
    {
      "client.email": "javascript:alert(1)",
    },
  );
  expect(result.html).toBe("<a>Contact</a> <p>javascript:alert(1)</p>");
  expect(result.warnings).toEqual([
    { key: "client.email", reason: "attribute" },
  ]);
});

it("warns when formatting splits a placeholder within a line of text", () => {
  const result = render(
    "<p>{{client.<em>company</em>}}</p><p>{{project.</p><p>name}}</p>",
    { "client.company": "<img src=x onerror=bad()>" },
  );
  expect(result.warnings).toEqual([{ key: "client.company", reason: "split" }]);
  expect(result.html).toBe(
    "<p>{{client.<em>company</em>}}</p><p>{{project.</p><p>name}}</p>",
  );
});

it("keeps literal braces from being interpreted again by signing", () => {
  const result = render("<p>{{client.company}} / {{agency_name}}</p>", {
    "client.company": "{{agency_name}} {{project.name}}",
  });
  const snapshot = readDocumentSnapshot(
    canonicalSigningSnapshot({
      title: "Agreement",
      bodyHtml: result.html,
      organization: { name: "Unexpected substitution" },
    }),
  );
  expect(snapshot.bodyPlainText).toBe(
    "{{agency_name}} {{project.name}} / {{agency_name}}",
  );
  expect(snapshot.bodyHtml).not.toContain("Unexpected substitution");
});

it("drops unsupported markup before storing or rendering library HTML", () => {
  const result = prepareLibraryHtml(
    '<p onclick="bad()">Hello {{client.contact}}</p><script>bad()</script><img src=x>',
  );
  expect(result).toEqual({
    html: "<p>Hello {{client.contact}}</p>",
    variables: ["client.contact"],
  });
});

it("keeps a value with a leading brace literal beside source text", () => {
  const result = render("<p>{{{client.company}}</p>", {
    "client.company": "{agency_name}}",
  });
  const snapshot = readDocumentSnapshot(
    canonicalSigningSnapshot({
      title: "Agreement",
      bodyHtml: result.html,
      organization: { name: "Unexpected substitution" },
    }),
  );
  expect(snapshot.bodyPlainText).toBe("{{agency_name}}");
});
