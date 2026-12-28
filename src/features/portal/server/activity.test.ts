import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { portalActivityQuery } from "./activity";

describe("client activity query", () => {
  it("allows only known events and fields for the authenticated client's projects", () => {
    const { sql, params } = new PgDialect().sqlToQuery(
      portalActivityQuery({ orgId: "org", userId: "user", clientId: "client" }),
    );
    expect(sql).toContain("select a.id, a.event_type");
    expect(sql).not.toMatch(/metadata|actor_id|select \*/);
    expect(sql).toContain("c.org_id = a.org_id");
    expect(sql).toContain("c.user_id =");
    expect(sql).toContain("c.id =");
    expect(sql).toContain("c.status = 'active'");
    expect(params).toEqual(
      expect.arrayContaining(["org", "user", "client", "file_uploaded"]),
    );
    expect(params).not.toContain("invoice_created");
  });
});
