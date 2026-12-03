# Procedimentos — rascunho

## 1. Conservação (proposta, a validar)

| Dados | Prazo proposto | Nota |
|---|---|---|
| Conta e perfil | enquanto ativa; apagar no fim da janela de exportação após encerramento | já existe `purge_closed_accounts` (diário) |
| Consentimentos | 5 anos após o fim da conta | prova do consentimento; confirmar prazo |
| Orientação nutricional e auditoria | enquanto a conta existir | apagar com a conta |
| Análises carregadas | até o utente apagar | no telemóvel e, se a cópia estiver ligada, na conta (UE); desligar a cópia apaga-a da conta |
| Diário, sintomas, condições | até o utente apagar | só no telemóvel |
| Dados clínicos do portal (consultas, documentos, requisições) | **decidido pela clínica** (responsável) | a app não apaga o processo clínico da clínica ao encerrar a conta: só desliga a conta da ficha |
| Logs técnicos | 30 dias (proposta) | configurar na Vercel/Supabase |

## 2. Direitos dos titulares

| Direito | Como se exerce hoje | Falta |
|---|---|---|
| Acesso / portabilidade | Exportar dados (Perfil → Privacidade); análises exportáveis | incluir dados do portal na exportação ou encaminhar para a clínica |
| Retificação | Os meus dados (NIF, SNS, seguro); restantes via clínica | — |
| Apagamento | Perfil → Privacidade → Apagar conta e dados; «Apagar já» ou esperar 90 dias para exportar; apaga também os dados do telemóvel | o processo clínico fica na clínica (a app diz isto ao utente) |
| Retirar consentimento | wearables, IA, marketing na app | — |
| Oposição / reclamação | email de contacto do DPO; CNPD | publicar contacto do DPO |

Prazo de resposta: 1 mês (prorrogável em casos complexos).

## 3. Violação de dados (art. 33/34)

1. Quem deteta avisa de imediato o responsável técnico e o DPO (contactos a definir).
2. Conter: revogar chaves, bloquear contas afetadas, preservar registos.
3. Avaliar em < 24 h: que dados, quantos titulares, risco.
4. Notificar a **CNPD em 72 h** se houver risco; se for **alto**, avisar também os titulares.
5. Se os dados forem de uma clínica (Vivara subcontratante): avisar a clínica **sem demora**, para ela notificar.
6. Registar tudo (mesmo as que não se notificam).
