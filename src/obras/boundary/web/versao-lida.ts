import { useState } from "react";

/**
 * RF-OBR-20 na tela: a versão enviada é a do estado que o usuário viu, e só muda por ação dele
 * (operação própria bem-sucedida ou "Recarregar"). Se o panorama trouxer versão maior por
 * alteração de outro usuário, a tela avisa em vez de adotá-la em silêncio.
 */
export function useVersaoLida(versaoAtual: number | undefined) {
  const [versaoLida, setVersaoLida] = useState(versaoAtual);
  if (versaoLida === undefined && versaoAtual !== undefined) setVersaoLida(versaoAtual); // 1ª carga
  return {
    versaoLida: versaoLida ?? 0,
    alteradaPorOutro: versaoLida !== undefined && (versaoAtual ?? versaoLida) > versaoLida,
    /** Após operação própria gravada: o servidor avança a versão em 1. */
    avancar: () => setVersaoLida((versao) => (versao ?? 0) + 1),
    recarregar: () => setVersaoLida(versaoAtual),
  };
}
