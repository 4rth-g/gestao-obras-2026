import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ErrosDeCampo } from "../../../compartilhado/erros-de-campo.ts";
import type { ConsultaPanorama } from "../../control/obra-aplicacao.ts";
import type { DadosCadastroObra } from "../../entity/esquema-obra.ts";
import { enviarDadosGerais } from "./cliente-obras.ts";
import { FormularioObra } from "./FormularioObra.tsx";
import { MENSAGENS_DADOS_GERAIS } from "./mensagens-dados-gerais.ts";
import { useVersaoLida } from "./versao-lida.ts";

/** UC-OBR-04 Alterar dados gerais: o formulário da obra (T-OBR-2) preenchido com os dados atuais. */
export function AlteracaoDadosGerais({
  obra,
  aoConcluir,
}: {
  obra: ConsultaPanorama;
  aoConcluir: (mensagem: string) => void;
}) {
  const clienteQuery = useQueryClient();
  const versao = useVersaoLida(obra.versao); // RF-OBR-20
  const [aviso, setAviso] = useState<string | null>(null);

  async function enviar(dados: DadosCadastroObra): Promise<ErrosDeCampo | undefined> {
    const resultado = await enviarDadosGerais(obra.codigo, dados, versao.versaoLida).catch(() => {
      setAviso("Não foi possível falar com o servidor. Tente novamente.");
      return undefined;
    });
    if (!resultado) return undefined;
    await clienteQuery.invalidateQueries({ queryKey: [obra.codigo] });
    switch (resultado.tipo) {
      case "DadosAlterados":
        aoConcluir(MENSAGENS_DADOS_GERAIS.DadosAlterados);
        return undefined;
      case "CamposInvalidos":
        return resultado.erros;
      case "NomeEmUso":
        return { nome: MENSAGENS_DADOS_GERAIS.NomeEmUso };
      case "ProprietarioNaoEncontrado":
        return { proprietarioId: MENSAGENS_DADOS_GERAIS.ProprietarioNaoEncontrado };
      default:
        setAviso(MENSAGENS_DADOS_GERAIS[resultado.tipo]);
        return undefined;
    }
  }

  return (
    <section aria-labelledby="titulo-dados-gerais">
      <h2 id="titulo-dados-gerais">Alterar dados gerais</h2>
      {aviso && <p role="alert">{aviso}</p>}
      {versao.alteradaPorOutro && (
        <p role="alert">
          A obra foi alterada por outro usuário. Feche e abra de novo para ver os dados atuais.
        </p>
      )}
      <FormularioObra
        rotulo="Salvar alterações"
        aoEnviar={enviar}
        inicial={{
          nome: obra.nome,
          tipo: obra.tipo,
          cidade: obra.cidade,
          uf: obra.uf,
          inicioPrevisto: obra.inicioPrevisto,
          terminoPrevisto: obra.terminoPrevisto,
          ...(obra.descricao ? { descricao: obra.descricao } : {}),
          ...obra.endereco,
          ...(obra.proprietario ? { proprietarioId: obra.proprietario.id } : {}),
        }}
        {...(obra.proprietario ? { proprietarioAtual: obra.proprietario } : {})}
      />
    </section>
  );
}
