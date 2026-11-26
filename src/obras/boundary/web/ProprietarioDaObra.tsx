import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatarDocumento } from "../../entity/documento.ts";
import { TIPOS_PESSOA, type Proprietario } from "../../entity/esquema-obra.ts";
import { buscarProprietarioPorDocumento, enviarProprietario } from "./cliente-obras.ts";

/**
 * UC-OBR-01, passo 2: busca o Proprietário pelo documento completo (RF-OBR-07); se não houver,
 * cadastra com o documento informado (A1, RF-OBR-08). Avisa a escolha por aoEscolher.
 */
export function ProprietarioDaObra({ aoEscolher }: { aoEscolher: (id: string) => void }) {
  const [documento, setDocumento] = useState("");
  const [tipoPessoa, setTipoPessoa] = useState<(typeof TIPOS_PESSOA)[number]>("Física");
  const [nome, setNome] = useState("");
  const [escolhido, setEscolhido] = useState<Pick<Proprietario, "nome" | "documento"> | null>(null);
  const busca = useMutation({
    mutationFn: () => buscarProprietarioPorDocumento(documento),
    onSuccess: (encontrado) => {
      if (encontrado) escolher(encontrado.id, encontrado);
    },
  });
  const cadastro = useMutation({
    mutationFn: () => enviarProprietario({ tipoPessoa, nome, documento }),
    onSuccess: (resultado) => {
      if (resultado.tipo === "ProprietarioCadastrado") {
        escolher(resultado.id, { nome, documento: documento.replace(/\D/g, "") });
      }
    },
  });

  function escolher(id: string, proprietario: Pick<Proprietario, "nome" | "documento">) {
    setEscolhido(proprietario);
    aoEscolher(id);
  }

  if (escolhido) {
    return (
      <p>
        Proprietário: <strong>{escolhido.nome}</strong> ({formatarDocumento(escolhido.documento)}){" "}
        <button type="button" onClick={() => setEscolhido(null)}>
          Trocar
        </button>
      </p>
    );
  }

  return (
    <fieldset>
      <legend>Proprietário</legend>
      <label>
        CPF ou CNPJ do proprietário
        <input value={documento} onChange={(evento) => setDocumento(evento.target.value)} />
      </label>
      <button type="button" onClick={() => busca.mutate()} disabled={!documento.trim()}>
        Buscar proprietário
      </button>

      {busca.isSuccess && !busca.data && (
        <>
          <p>Nenhum proprietário com esse documento. Cadastre-o:</p>
          <label>
            Tipo de pessoa
            <select
              value={tipoPessoa}
              onChange={(evento) => setTipoPessoa(evento.target.value as typeof tipoPessoa)}
            >
              {TIPOS_PESSOA.map((tipo) => (
                <option key={tipo}>{tipo}</option>
              ))}
            </select>
          </label>
          <label>
            Nome (razão social, para pessoa jurídica)
            <input value={nome} onChange={(evento) => setNome(evento.target.value)} />
          </label>
          <button type="button" onClick={() => cadastro.mutate()} disabled={cadastro.isPending}>
            Cadastrar proprietário
          </button>
        </>
      )}
      {cadastro.data && cadastro.data.tipo !== "ProprietarioCadastrado" && (
        <p role="alert">
          {cadastro.data.tipo === "DocumentoEmUso"
            ? "Já existe proprietário com esse documento"
            : cadastro.data.tipo === "CamposInvalidos"
              ? Object.values(cadastro.data.erros).join("; ")
              : "Não foi possível cadastrar o proprietário"}
        </p>
      )}
    </fieldset>
  );
}
