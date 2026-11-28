import type { disponibilidadePessoa } from "./alocar-pessoas.ts";
import type { UsuarioAutenticado } from "../../compartilhado/usuario.ts";
export const CONSULTA_DISPONIBILIDADE_PESSOAS = Symbol("ConsultaDisponibilidadePessoas");
export interface ConsultaDisponibilidadePessoas {
  consultar(
    usuario: UsuarioAutenticado,
    obra: string,
    pessoaId: string,
    periodo: unknown,
  ): ReturnType<typeof disponibilidadePessoa>;
}
