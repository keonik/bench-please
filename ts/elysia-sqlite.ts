import { serve } from "./bun-elysia.ts";
import { openStore } from "./store-bun-sqlite.ts";

serve(openStore(process.env.SQLITE_FILE ?? "/data/shop.db"), Number(process.env.PORT ?? "8080"));
