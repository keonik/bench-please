import { serve } from "./node-http.ts";
import { openStore } from "./store-better-sqlite.ts";

serve(openStore(process.env.SQLITE_FILE ?? "/data/shop.db"), Number(process.env.PORT ?? "8080"));
