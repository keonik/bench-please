import { serve } from "./deno-http.ts";
import { openStore } from "./store-node-sqlite.ts";

serve(openStore(process.env.SQLITE_FILE ?? "/data/shop.db"), Number(process.env.PORT ?? "8080"));
