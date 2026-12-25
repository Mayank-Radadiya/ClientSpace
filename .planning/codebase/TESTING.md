---
last_mapped_commit: c512800545c7e143957c7a3fc40b875ef12cd5a3
last_mapped_at: 2026-12-25
---
# Testing Patterns

**Analysis Date:** 2026-12-25

## Test Framework

**Runner:**
- Vitest `^4.1.7`, configured through package scripts; no explicit `vitest.config.*` file was detected.
- Existing automated test: `src/lib/auth/getCachedUser.test.ts`.

**Assertion Library:**
- Vitest's built-in `expect`.

**Run Commands:**
```bash
npm test              # Run the test suite once (vitest run)
npm run test:watch    # Watch mode (vitest)
npm run test:ui       # Vitest UI
npm run lint          # Next/ESLint static checks
```

## Test File Organization

**Location:**
- Tests are co-located with the implementation, currently `src/lib/auth/getCachedUser.test.ts` beside `src/lib/auth/getCachedUser.ts`.

**Naming:**
- Use `<module>.test.ts` or `<module>.test.tsx`; no separate test directory convention was detected.

**Structure:**
```text
src/<layer>/<feature>/<module>.ts
src/<layer>/<feature>/<module>.test.ts
```

## Test Structure

**Suite Organization:**
```typescript
describe("getCachedUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return cached user ...", async () => {
    const result = await getCachedUser(mockJwt);
    expect(result).toEqual(mockUser);
  });
});
```

**Patterns:**
- Group one module under `describe`, reset mocks in `beforeEach`, and write behavior-oriented `it` names.
- Prefer async tests for server/data code and assert both returned values and collaborator calls.
- Cover happy paths and failure/fallback behavior; the existing suite covers warm cache, cache miss, and Redis failure.

## Mocking

**Framework:** Vitest `vi` mocks and spies.

**Patterns:**
```typescript
vi.mock("@/lib/redis", () => ({
  redis: { get: vi.fn(), setex: vi.fn() },
}));

vi.mocked(redis.get).mockResolvedValue(null);
expect(redis.setex).toHaveBeenCalledWith(key, 55, JSON.stringify(user));
```

**What to Mock:**
- Mock external infrastructure such as Redis and Supabase in unit tests, as shown in `src/lib/auth/getCachedUser.test.ts`; control resolved and rejected promises explicitly.

**What NOT to Mock:**
- Do not mock the function under test or simple deterministic transformations. No integration or browser E2E mock convention is established.

## Fixtures and Factories

**Test Data:**
- Small fixtures are declared inside the suite (`mockJwt`, `mockUser`, and `expectedKey` in `src/lib/auth/getCachedUser.test.ts`).

**Location:**
- No shared fixture/factory directory was detected. Keep small, test-specific data local; extract shared factories only when repetition becomes material.

## Coverage

**Requirements:** No coverage threshold or coverage script was detected.

**View Coverage:**
```bash
npx vitest run --coverage  # Supported only if a coverage provider is installed/configured
```

## Test Types

**Unit Tests:**
- Vitest unit tests co-located with modules; isolate provider dependencies through `vi.mock`.

**Integration Tests:**
- Not detected. Database, Supabase, Redis, Stripe, and email integrations should not be exercised by default `npm test` without explicit safe test configuration.

**E2E Tests:**
- Not detected; no Playwright/Cypress configuration or test files were found.

## Common Patterns

**Async Testing:**
```typescript
const result = await getCachedUser(mockJwt);
expect(result).toEqual(mockUser);
```

**Error Testing:**
```typescript
vi.mocked(redis.get).mockRejectedValue(new Error("Redis connection timed out"));
const result = await getCachedUser(mockJwt);
expect(mockSupabaseClient.auth.getUser).toHaveBeenCalledWith(mockJwt);
expect(result).toEqual(mockUser);
```

---

*Testing analysis: 2026-12-25*
