import { describe, expect, it } from "@jest/globals";
import { esquemaAlteracaoFornecedor, esquemaCadastroFornecedor } from "./esquema-fornecedor.ts";

describe("esquemaCadastroFornecedor", () => {
  it("aceita fornecedor pessoa jurídica com CNPJ mascarado e normaliza para dígitos", () => {
    const resultado = esquemaCadastroFornecedor.safeParse({
      nome: "  Cimento Sergipe Ltda  ",
      tipoPessoa: "JURIDICA",
      documento: "11.222.333/0001-81",
      telefone: "(79) 99999-0000",
      email: "vendas@cimentose.com.br",
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.nome).toBe("Cimento Sergipe Ltda");
      expect(resultado.data.documento).toBe("11222333000181");
    }
  });

  it("aceita fornecedor pessoa física com CPF válido e sem campos de contato", () => {
    const resultado = esquemaCadastroFornecedor.safeParse({
      nome: "José Carlos Pedreiro",
      tipoPessoa: "FISICA",
      documento: "529.982.247-25",
      telefone: "   ",
      email: "",
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.documento).toBe("52998224725");
      expect(resultado.data.telefone).toBeUndefined();
      expect(resultado.data.email).toBeUndefined();
    }
  });

  it("rejeita CPF com dígitos verificadores inválidos ou repetidos", () => {
    const invalido = esquemaCadastroFornecedor.safeParse({
      nome: "Maria Silva",
      tipoPessoa: "FISICA",
      documento: "111.111.111-11",
    });

    expect(invalido.success).toBe(false);
    if (!invalido.success) {
      expect(invalido.error.issues.some((i) => i.path.includes("documento"))).toBe(true);
    }
  });

  it("rejeita CNPJ quando tipoPessoa for FISICA", () => {
    const resultado = esquemaCadastroFornecedor.safeParse({
      nome: "Fornecedor Misto",
      tipoPessoa: "FISICA",
      documento: "11222333000181",
    });

    expect(resultado.success).toBe(false);
  });

  it("rejeita nome com menos de 3 caracteres e e-mail inválido", () => {
    const resultado = esquemaCadastroFornecedor.safeParse({
      nome: "AB",
      tipoPessoa: "JURIDICA",
      documento: "11222333000181",
      email: "email-invalido",
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      const campos = resultado.error.issues.map((i) => i.path[0]);
      expect(campos).toContain("nome");
      expect(campos).toContain("email");
    }
  });
});

describe("esquemaAlteracaoFornecedor", () => {
  it("permite alterar dados cadastrais e inativar fornecedor", () => {
    const resultado = esquemaAlteracaoFornecedor.safeParse({
      nome: "Cimento Sergipe S.A.",
      telefone: "(79) 3211-0000",
      email: "contato@cimentose.com.br",
      ativo: false,
    });

    expect(resultado.success).toBe(true);
  });
});
