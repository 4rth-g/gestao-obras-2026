import { expect, it, jest } from "@jest/globals";
import { cadastrarObra } from "./cadastrar-obra.ts";
import { ObraAplicacao } from "./obra-aplicacao.ts";
import { repositorioObrasEmMemoria, diretorioEmMemoria } from "./repositorio-obras-em-memoria.ts";
const usuario = {
  id: "USR-1",
  nome: "Administrador",
  email: null,
  perfis: ["administrador" as const],
};
async function ambiente() {
  const repo = repositorioObrasEmMemoria();
  const proprietarioId = (await repo.cadastrarProprietario({
    tipoPessoa: "Física",
    nome: "Proprietária de teste",
    documento: "52998224725",
  }))!;
  const dados = {
    nome: "Café de teste",
    tipo: "residencial" as const,
    cidade: "Aracaju",
    uf: "SE" as const,
    inicioPrevisto: "2027-01-10",
    terminoPrevisto: "2027-12-20",
    logradouro: "Rua de teste",
    numero: "1",
    bairro: "Centro",
    cep: "49000000",
    proprietarioId,
  };
  const app = new ObraAplicacao(
    repo,
    diretorioEmMemoria([
      { id: usuario.id, nome: usuario.nome, ativo: true, perfis: ["administrador"] },
    ]),
  );
  return { repo, dados, app };
}
it("cadastros simultâneos com nomes equivalentes gravam uma Obra, um vínculo e um histórico", async () => {
  const { repo, dados } = await ambiente();
  const r = await Promise.all([
    cadastrarObra(repo, usuario, dados),
    cadastrarObra(repo, usuario, { ...dados, nome: " CAFE   DE TESTE " }),
  ]);
  expect(r.map((x) => x.tipo).sort()).toEqual(["Cadastrada", "NomeEmUso"]);
  expect(await repo.listar(usuario)).toHaveLength(1);
  expect(repo.vinculos).toHaveLength(1);
  expect(repo.historico).toHaveLength(1);
});
it("disputa detectada no momento da gravação retorna NomeEmUso, sem histórico ou versão parcial", async () => {
  const { repo, dados, app } = await ambiente();
  await repo.cadastrar(dados, usuario.id);
  await repo.cadastrar({ ...dados, nome: "Outro nome" }, usuario.id);
  repo.existeAtivaComNome = async () => false; // A prévia pode ter sido lida antes de outro commit.
  expect(
    await app.alterarDadosGerais(usuario, "OBR-2", { ...dados, nome: "CAFE DE TESTE" }, 0),
  ).toEqual({ tipo: "NomeEmUso", nome: "CAFE DE TESTE" });
  expect((await repo.obterPanorama("OBR-2"))?.versao).toBe(0);
  expect((await repo.obterPanorama("OBR-2"))?.nome).toBe("Outro nome");
  expect(repo.historico).toHaveLength(2);
});
it.each(["nao-e-uuid", "", "123"])(
  "recusa proprietário malformado (%s) antes de consultar repositório",
  async (id) => {
    const { repo, dados } = await ambiente();
    const consulta = jest.spyOn(repo, "obterProprietario");
    expect(await cadastrarObra(repo, usuario, { ...dados, proprietarioId: id })).toMatchObject({
      tipo: "CamposInvalidos",
      erros: { proprietarioId: expect.any(String) },
    });
    expect(consulta).not.toHaveBeenCalled();
  },
);
it("edição também recusa UUID malformado antes de consultar proprietário", async () => {
  const { repo, dados, app } = await ambiente();
  await repo.cadastrar(dados, usuario.id);
  const consulta = jest.spyOn(repo, "obterProprietario");
  expect(
    await app.alterarDadosGerais(usuario, "OBR-1", { ...dados, proprietarioId: "invalido" }, 0),
  ).toMatchObject({ tipo: "CamposInvalidos", erros: { proprietarioId: expect.any(String) } });
  expect(consulta).not.toHaveBeenCalled();
  expect(repo.historico).toHaveLength(1);
});
it("erro técnico na consulta de proprietário vira FalhaAoGravar", async () => {
  const { repo, dados } = await ambiente();
  repo.obterProprietario = async () => {
    throw new Error("banco indisponível");
  };
  expect(await cadastrarObra(repo, usuario, dados)).toEqual({ tipo: "FalhaAoGravar" });
});
