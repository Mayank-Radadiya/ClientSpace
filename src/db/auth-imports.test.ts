import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../", import.meta.url));
const compilerOptions = {
  baseUrl: root,
  paths: { "@/*": ["src/*"] },
  moduleResolution: ts.ModuleResolutionKind.Bundler,
};

it("keeps the database factory and auth session dependencies acyclic", () => {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(file: string) {
    expect(visiting.has(file), [...visiting, file].join(" -> ")).toBe(false);
    if (visited.has(file)) return;

    visiting.add(file);
    const { importedFiles } = ts.preProcessFile(
      readFileSync(file, "utf8"),
      true,
      true,
    );
    for (const { fileName } of importedFiles) {
      if (!fileName.startsWith(".") && !fileName.startsWith("@/")) continue;
      const target = ts.resolveModuleName(
        fileName,
        file,
        compilerOptions,
        ts.sys,
      ).resolvedModule?.resolvedFileName;
      if (target?.startsWith(`${root}src/`)) visit(target);
    }
    visiting.delete(file);
    visited.add(file);
  }

  const factory = `${root}src/db/createDrizzleClient.ts`;
  expect(readFileSync(factory, "utf8")).not.toContain("@/lib/auth/session");
  visit(factory);
  expect(visited).toContain(`${root}src/lib/auth/session.ts`);
  expect(visited).toContain(`${root}src/lib/auth/getOrgMemberships.ts`);
});
