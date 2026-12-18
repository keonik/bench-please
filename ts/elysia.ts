import { serve } from "./bun-elysia.ts";
import { openStore } from "./store-bun.ts";

serve(openStore(process.env.DATABASE_URL ?? "", Number(process.env.POOL ?? "10")), Number(process.env.PORT ?? "8080"));
