import { useEffect, useRef } from "react";
/** Aguarda o item carregado antes de focar um link de revisão. */
export function useFocarItemPlano(dados: unknown, prefixo: string) {
  const ultimo = useRef("");
  useEffect(() => {
    const { hash, search } = window.location;
    const chave = search + hash;
    if (ultimo.current === chave || !hash.startsWith(`#${prefixo}-`)) return;
    const elemento = document.getElementById(hash.slice(1));
    if (elemento) {
      elemento.tabIndex = -1;
      elemento.scrollIntoView?.({ block: "center" });
      elemento.focus({ preventScroll: true });
      ultimo.current = chave;
    }
  }, [dados, prefixo]);
}
