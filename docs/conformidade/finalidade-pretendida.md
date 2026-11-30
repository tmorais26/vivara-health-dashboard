# Finalidade pretendida e dispositivo médico (MDR, UE 2017/745) — rascunho

> Para análise por um especialista em regulamentação (MDR / INFARMED). A classificação depende da **finalidade pretendida** (o que a Vivara declara em app, loja, site, termos e marketing) **e** do que cada função faz. Um aviso «não é dispositivo médico» não muda a classificação se a função fizer o contrário. Referência: MDCG 2019-11 (qualificação de software).

## Funções, uma a uma

| Função | O que faz hoje | Risco de ser dispositivo médico | Proposta |
|---|---|---|---|
| Guardar e mostrar análises, documentos, consultas | arquivo, visualização, partilha com a clínica | baixo (registo/arquivo) | manter |
| Ler o PDF e converter unidades | extrai valores e converte unidades (ex. nmol/L → ng/mL) | baixo a médio: erro de conversão pode induzir decisões | manter com validação humana (já existe ecrã de revisão), testes (existem) e aviso «confirme com o documento original» |
| Comparar com o intervalo de referência do laboratório / estados de cor | mostra se está dentro do intervalo do próprio laboratório | médio | mostrar só o intervalo do laboratório, sem juízos («ótimo», «atenção»); manter «fale com a sua equipa clínica» |
| **Idade biológica** | calcula uma idade a partir de marcadores (PhenoAge) | **alto**: estimativa de estado de saúde a partir de dados individuais | opções: (a) tirar das contas reais; (b) mostrar só como informação educativa geral, sem valor individual; (c) avaliar como dispositivo médico |
| **Orientação nutricional com IA** | alimentos a privilegiar/reduzir ligados a marcadores da pessoa | **alto**: recomendação individual a partir de resultados | já tem: sem doses, sem medicação, sem diagnósticos, bloqueio em valores críticos, condições sensíveis, gravidez e menores, validação opcional por profissional. Mesmo assim, avaliar; alternativa: só gerar quando um profissional a pede/valida |
| Assistente | responde sobre a app, consultas e documentos | baixo se não interpretar resultados (regras já impedem) | manter as regras |
| Consultas, marcação, pagamentos, videoconsulta | logística | não é dispositivo médico | manter |

## Declaração de finalidade (proposta para usar igual em todo o lado)

> A Vivara ajuda-o a guardar e organizar as suas análises, documentos e consultas, a partilhá-los com a sua equipa clínica e a tratar da logística (marcações, pagamentos, videoconsultas). A Vivara não faz diagnósticos, não dá tratamento e não substitui o seu médico. As decisões sobre a sua saúde são tomadas com a sua equipa clínica.

(Se a idade biológica e a orientação nutricional ficarem nas contas reais, esta frase tem de ser revista com o especialista, porque essas funções vão além de «guardar e organizar».)

## Regulamento da IA (UE 2024/1689)

- Se a orientação nutricional for dispositivo médico → sistema de IA de **alto risco** (obrigações pesadas).
- Se não for → deveres de transparência: dizer que é gerado por IA (já existe: «Gerado por AI · não validado por um profissional»).
