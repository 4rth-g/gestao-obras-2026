import { Controller, Get } from "@nestjs/common";
import { Publico } from "./autenticacao/decoradores.ts";

@Publico()
@Controller("api/saude")
export class SaudeController {
  @Get()
  verificar() {
    return { situacao: "ok" };
  }
}
