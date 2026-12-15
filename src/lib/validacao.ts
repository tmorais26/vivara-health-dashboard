import { useCallback, useState } from "react";

// Erros de validação por campo: cada erro aparece junto do campo a que diz respeito (nunca numa
// mensagem solta no fundo do formulário). Os erros que não são de um campo (sem rede, o servidor
// recusou, sobreposição na agenda) continuam numa mensagem geral junto aos botões.
export type ErrosCampo = Record<string, string | undefined>;

export function useErrosCampo() {
  const [erros, setErros] = useState<ErrosCampo>({});

  const limpar = useCallback((campo?: string) => {
    setErros((e) => {
      if (!campo) return Object.keys(e).length ? {} : e;
      if (!e[campo]) return e;
      const n = { ...e };
      delete n[campo];
      return n;
    });
  }, []);

  /** Mostra os erros e leva o cursor ao primeiro campo com erro. Devolve true se houver algum. */
  const mostrar = useCallback((novos: ErrosCampo) => {
    const so = Object.fromEntries(Object.entries(novos).filter(([, v]) => !!v));
    setErros(so);
    if (!Object.keys(so).length) return false;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        '[data-erro-campo="true"] input, [data-erro-campo="true"] select, [data-erro-campo="true"] textarea',
      );
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    return true;
  }, []);

  /** Propriedades para <Field>: o erro do campo e a limpeza quando a pessoa o corrige. */
  const campo = useCallback(
    (nome: string) => ({ error: erros[nome], onEditar: () => limpar(nome) }),
    [erros, limpar],
  );

  return { erros, mostrar, limpar, campo };
}
