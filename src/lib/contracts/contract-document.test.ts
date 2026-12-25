import { expect, it } from "vitest";
import {
  canonicalSigningSnapshot,
  contractPdfTextRuns,
} from "./contract-document";
import { readDocumentSnapshot } from "./signing-hash";

it.each(["s", "del", "strike"])(
  "preserves a fee amendment in <%s> for PDF and plain-text readers",
  (tag) => {
    const snapshot = readDocumentSnapshot(
      canonicalSigningSnapshot({
        title: "Fee amendment",
        bodyHtml: `<p>Fee: <${tag}><strong>$100</strong></${tag}> $150</p>`,
      }),
    );
    expect(snapshot.bodyHtml).toContain(
      `<${tag}><strong>$100</strong></${tag}>`,
    );
    expect(snapshot.bodyPlainText).toBe("Fee: [removed: $100] $150");
    expect(contractPdfTextRuns(snapshot.bodyHtml)).toEqual([
      { text: "Fee: ", struck: false },
      { text: "$100", struck: true },
      { text: " $150\n", struck: false },
    ]);
  },
);
