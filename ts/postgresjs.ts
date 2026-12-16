import { serve } from "./node-http.ts";
import { openStore } from "./store-postgres.ts";

serve(openStore(process.env.DATABASE_URL ?? "", Number(process.env.POOL ?? "10")), Number(process.env.PORT ?? "8080"));
