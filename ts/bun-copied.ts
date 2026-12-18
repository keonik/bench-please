import { serve } from "./bun-http.ts";
import { openStore } from "./store-bun-copied.ts";

serve(openStore(process.env.DATABASE_URL ?? "", Number(process.env.POOL ?? "10")), Number(process.env.PORT ?? "8080"));
