import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@/lib/trpc/root";
import { createTRPCContext } from "@/lib/trpc/init";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: async () => {
      const context = await createTRPCContext();
      if (!context) throw new TRPCError({ code: "UNAUTHORIZED" });
      return context;
    },
  });

export { handler as GET, handler as POST };
