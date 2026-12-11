# Pedido para o chat da app do utente: entregar o PDF guardado das declarações

## Contexto

O portal passou a guardar o PDF de cada documento emitido (declarações, atestados, relatórios)
exatamente como foi entregue. O PDF leva a vinheta, a assinatura em imagem do profissional e um QR
de verificação (`/verificar/<código>` no portal).

Na base de dados, `documentos_emitidos` tem três colunas novas:

| Coluna | Conteúdo |
|---|---|
| `pdf_path` | caminho no bucket privado `documentos-emitidos` (`<espaco>/<utente>/<id>.pdf`); `null` nos documentos antigos |
| `pdf_sha256` | SHA-256 do ficheiro (hex) |
| `verificacao_token` | código impresso no QR |

## Pedido

Em `descarregarDocumentoClinico` (`src/lib/clinic.functions.ts`), para `documentos_emitidos`:

1. Ler também `pdf_path` (com o mesmo filtro de hoje: fichas ligadas à conta e tipos permitidos).
2. Se `pdf_path` existir, descarregar o ficheiro com a chave de serviço
   (`supabaseAdmin.storage.from("documentos-emitidos").download(pdf_path)`) e devolvê-lo tal e qual
   (base64), sem o voltar a gerar.
3. Se não existir (documentos antigos), manter o comportamento atual (`buildClinicPdf`).

Não alterar mais nada: a auditoria (`documento_descarregado_app`) e os filtros ficam iguais.
O ficheiro não pode ser modificado, senão deixa de coincidir com o SHA-256 da página de verificação.
