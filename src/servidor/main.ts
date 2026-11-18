import { criarApp } from "./app.ts";
import { conectarBanco } from "./banco.ts";
import { lerAmbiente } from "./config.ts";

const ambiente = lerAmbiente();
const app = criarApp(conectarBanco(ambiente.DATABASE_URL));

await app.listen({ port: ambiente.PORTA_API, host: "127.0.0.1" });
