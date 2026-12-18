import { serve } from "./deno-http.ts";
import { openStore } from "./store-pg.ts";

serve(await openStore(process.env.DATABASE_URL ?? "", Number(process.env.POOL ?? "10")), Number(process.env.PORT ?? "8080"));
