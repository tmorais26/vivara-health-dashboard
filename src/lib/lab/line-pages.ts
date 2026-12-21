// Página de cada linha lida de um documento. As linhas de um PDF ou de um OCR
// vêm num único array; esta tabela, ligada a esse array, diz de que página
// veio cada uma (1 = primeira). Serve para mostrar «PDF p.2» ao lado do valor.
const pages = new WeakMap<string[], number[]>();

export const setLinePages = (lines: string[], pageOfLine: number[]) => {
  pages.set(lines, pageOfLine);
};
export const linePage = (lines: string[], index: number): number | undefined =>
  pages.get(lines)?.[index];
