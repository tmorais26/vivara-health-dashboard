// «O que é» de cada marcador: uma definição simples e geral, para a pessoa
// perceber o que está a ver. Não interpreta o resultado nem dá conselhos: o que
// um valor significa para cada pessoa explica-o a equipa clínica.
// [Revisão clínica: confirmar os textos com a equipa médica antes de publicar.]

export interface InfoMarcador { pt: string; en: string }

const I = (pt: string, en: string): InfoMarcador => ({ pt, en });

export const INFO_MARCADORES: Record<string, InfoMarcador> = {
  // Hormonas
  "Estradiol": I("A principal hormona sexual feminina (um estrogénio). Também existe nos homens, em menor quantidade. Varia muito ao longo do ciclo menstrual.", "The main female sex hormone (an oestrogen). Men have it too, in smaller amounts. It varies a lot across the menstrual cycle."),
  "FSH": I("Hormona folículo-estimulante, produzida na hipófise (no cérebro). Comanda o funcionamento dos ovários e dos testículos.", "Follicle-stimulating hormone, made by the pituitary gland in the brain. It drives how the ovaries and testes work."),
  "LH": I("Hormona luteinizante, produzida na hipófise. Desencadeia a ovulação e estimula a produção de testosterona.", "Luteinising hormone, made by the pituitary gland. It triggers ovulation and stimulates testosterone production."),
  "Progesterona": I("Hormona produzida sobretudo depois da ovulação. Prepara o útero para uma possível gravidez.", "A hormone made mainly after ovulation. It prepares the womb for a possible pregnancy."),
  "Testosterona total": I("A principal hormona sexual masculina, também presente nas mulheres. «Total» inclui a parte ligada a proteínas e a parte livre.", "The main male sex hormone, also present in women. “Total” includes the part bound to proteins and the free part."),
  "Testosterona livre": I("A parte da testosterona que não está ligada a proteínas do sangue e que o corpo consegue usar diretamente.", "The part of testosterone not bound to blood proteins, which the body can use directly."),
  "SHBG": I("Proteína que transporta as hormonas sexuais no sangue. Influencia quanta testosterona e estradiol ficam livres.", "A protein that carries sex hormones in the blood. It affects how much testosterone and oestradiol are free."),
  "DHEA-S": I("Hormona produzida pelas glândulas suprarrenais, a partir da qual o corpo faz outras hormonas sexuais.", "A hormone made by the adrenal glands, which the body uses to make other sex hormones."),
  "Cortisol matinal": I("A hormona do stress, medida de manhã, quando costuma estar mais alta. Ajuda a regular a energia, o açúcar e a tensão arterial.", "The stress hormone, measured in the morning, when it is usually highest. It helps regulate energy, sugar and blood pressure."),
  "Cortisol salivar 23h": I("Cortisol medido na saliva perto da meia-noite, quando costuma estar mais baixo. Mostra o ritmo diário desta hormona.", "Cortisol measured in saliva near midnight, when it is usually lowest. It shows the daily rhythm of this hormone."),
  "Prolactina": I("Hormona da hipófise conhecida por estimular a produção de leite. Também influencia o ciclo e a fertilidade.", "A pituitary hormone best known for stimulating milk production. It also affects the cycle and fertility."),
  "AMH": I("Hormona anti-mülleriana, produzida nos ovários. Dá uma ideia da reserva de óvulos.", "Anti-Müllerian hormone, made in the ovaries. It gives an idea of the egg reserve."),
  // Lípidos e coração
  "ApoB": I("Proteína presente em cada partícula de colesterol «mau» (LDL e semelhantes). Conta quantas partículas destas circulam no sangue.", "A protein found on each “bad” cholesterol particle (LDL and similar). It counts how many of these particles circulate."),
  "Apo A1": I("A principal proteína das partículas de colesterol HDL, o chamado colesterol «bom».", "The main protein in HDL cholesterol particles, the so-called “good” cholesterol."),
  "Rácio ApoB/ApoA1": I("Compara a ApoB (partículas de colesterol «mau») com a Apo A1 (colesterol «bom»).", "Compares ApoB (“bad” cholesterol particles) with Apo A1 (“good” cholesterol)."),
  "LDL-C": I("Colesterol LDL, o chamado colesterol «mau». Transporta colesterol para os tecidos e pode acumular-se nas artérias.", "LDL cholesterol, the so-called “bad” cholesterol. It carries cholesterol to tissues and can build up in arteries."),
  "HDL-C": I("Colesterol HDL, o chamado colesterol «bom». Ajuda a retirar colesterol das artérias e levá-lo ao fígado.", "HDL cholesterol, the so-called “good” cholesterol. It helps remove cholesterol from arteries and take it to the liver."),
  "Colesterol total": I("A soma de todo o colesterol no sangue: o «bom», o «mau» e outros.", "All the cholesterol in the blood added up: the “good”, the “bad” and others."),
  "Triglicéridos": I("Gorduras do sangue que o corpo usa como energia. Sobem depois das refeições, por isso costumam medir-se em jejum.", "Fats in the blood that the body uses for energy. They rise after meals, so they're usually measured fasting."),
  "Rácio TG/HDL": I("Compara os triglicéridos com o colesterol HDL. É usado como sinal indireto de como o corpo lida com a insulina.", "Compares triglycerides with HDL cholesterol. It's used as an indirect sign of how the body handles insulin."),
  "Lp(a)": I("Lipoproteína (a), um tipo de partícula de colesterol cujo nível é sobretudo herdado e muda pouco ao longo da vida.", "Lipoprotein (a), a type of cholesterol particle whose level is mostly inherited and changes little over life."),
  "NT-proBNP": I("Substância libertada pelo coração quando as suas paredes estão sob maior esforço.", "A substance released by the heart when its walls are under more strain."),
  // Açúcar
  "HbA1c": I("Hemoglobina glicada: mostra a média do açúcar no sangue nos últimos 2 a 3 meses.", "Glycated haemoglobin: shows your average blood sugar over the last 2 to 3 months."),
  "Glicose": I("O açúcar no sangue no momento da colheita, normalmente medido em jejum. É a principal fonte de energia do corpo.", "Blood sugar at the time of the sample, usually measured fasting. It's the body's main source of energy."),
  "Insulina": I("Hormona do pâncreas que ajuda o açúcar a entrar nas células.", "A pancreas hormone that helps sugar get into cells."),
  "Insulina pós-prandial": I("Insulina medida depois de uma refeição, para ver como o corpo responde ao açúcar da comida.", "Insulin measured after a meal, to see how the body responds to sugar from food."),
  "HOMA-IR": I("Cálculo feito com a glicose e a insulina em jejum. Estima a resistência à insulina.", "A calculation from fasting glucose and insulin. It estimates insulin resistance."),
  "Peptídeo C": I("Substância libertada pelo pâncreas ao mesmo tempo que a insulina. Mostra quanta insulina o corpo produz.", "Released by the pancreas together with insulin. It shows how much insulin the body makes."),
  "Frutosamina": I("Mostra a média do açúcar no sangue nas últimas 2 a 3 semanas.", "Shows your average blood sugar over the last 2 to 3 weeks."),
  // Tiroide
  "TSH": I("Hormona da hipófise que comanda a tiroide. É o primeiro valor que se costuma ver para saber como a tiroide está a trabalhar.", "A pituitary hormone that drives the thyroid. It's usually the first value checked to see how the thyroid is working."),
  "T4 livre": I("A principal hormona produzida pela tiroide, na parte livre (a que o corpo usa).", "The main hormone made by the thyroid, in its free form (the part the body uses)."),
  "T3 livre": I("A forma ativa da hormona da tiroide, que regula o metabolismo e a energia.", "The active form of thyroid hormone, which regulates metabolism and energy."),
  "Anti-TPO": I("Anticorpos contra uma enzima da tiroide. Mostram se o sistema imunitário está a reagir contra a tiroide.", "Antibodies against a thyroid enzyme. They show whether the immune system is reacting against the thyroid."),
  "Anti-tiroglobulina": I("Anticorpos contra uma proteína da tiroide. Também mostram reação do sistema imunitário contra a tiroide.", "Antibodies against a thyroid protein. They also show an immune reaction against the thyroid."),
  // Inflamação
  "PCR-us": I("Proteína C reativa de alta sensibilidade: mede pequenas quantidades de inflamação no corpo.", "High-sensitivity C-reactive protein: measures small amounts of inflammation in the body."),
  "Homocisteína": I("Aminoácido do sangue que depende das vitaminas B12, B6 e do folato para ser transformado.", "An amino acid in the blood that relies on vitamins B12, B6 and folate to be broken down."),
  "Fibrinogénio": I("Proteína que ajuda o sangue a coagular. Também sobe com a inflamação.", "A protein that helps blood clot. It also rises with inflammation."),
  "Velocidade de sedim.": I("Velocidade de sedimentação: a rapidez com que os glóbulos vermelhos assentam num tubo. É um sinal geral de inflamação.", "Erythrocyte sedimentation rate: how fast red cells settle in a tube. A general sign of inflammation."),
  "IL-6": I("Interleucina 6, uma substância que o sistema imunitário liberta na inflamação.", "Interleukin 6, a substance the immune system releases during inflammation."),
  "Ácido úrico": I("Resíduo da digestão de algumas substâncias dos alimentos (purinas), eliminado pelos rins.", "A waste product from breaking down some food substances (purines), removed by the kidneys."),
  // Vitaminas e minerais
  "Vitamina D": I("Vitamina produzida na pele com o sol e obtida de alguns alimentos. Importante para os ossos, os músculos e a imunidade.", "A vitamin made in the skin with sunlight and found in some foods. Important for bones, muscles and immunity."),
  "Vitamina B12": I("Vitamina necessária para formar glóbulos vermelhos e para os nervos. Vem sobretudo de alimentos de origem animal.", "A vitamin needed to make red blood cells and for the nerves. It comes mainly from animal foods."),
  "Folato": I("Vitamina B9, necessária para formar células novas, incluindo os glóbulos vermelhos.", "Vitamin B9, needed to make new cells, including red blood cells."),
  "Ferritina": I("Proteína que guarda o ferro no corpo. Dá uma ideia das reservas de ferro. Também sobe com a inflamação.", "A protein that stores iron in the body. It gives an idea of iron reserves. It also rises with inflammation."),
  "Ferro sérico": I("O ferro que circula no sangue no momento da colheita. Varia ao longo do dia.", "The iron circulating in the blood at the time of the sample. It varies through the day."),
  "Transferrina": I("Proteína que transporta o ferro no sangue.", "A protein that carries iron in the blood."),
  "Sat. transferrina": I("Saturação da transferrina: que parte da transferrina está a transportar ferro.", "Transferrin saturation: how much of the transferrin is carrying iron."),
  "Magnésio": I("Mineral necessário para os músculos, os nervos e o ritmo do coração.", "A mineral needed for muscles, nerves and heart rhythm."),
  "Zinco": I("Mineral importante para a imunidade, a pele e a cicatrização.", "A mineral important for immunity, skin and healing."),
  "Selénio": I("Mineral que participa nas defesas antioxidantes e no funcionamento da tiroide.", "A mineral involved in antioxidant defences and thyroid function."),
  "Cobre": I("Mineral necessário para formar glóbulos vermelhos e para várias enzimas.", "A mineral needed to make red blood cells and for several enzymes."),
  "Vitamina A": I("Vitamina importante para a visão, a pele e a imunidade.", "A vitamin important for vision, skin and immunity."),
  "Vitamina E": I("Vitamina com ação antioxidante, que protege as células.", "A vitamin with antioxidant action that protects cells."),
  "Iodo urinário": I("Iodo medido na urina. O iodo é necessário para a tiroide fazer as suas hormonas.", "Iodine measured in urine. The thyroid needs iodine to make its hormones."),
  "Cálcio": I("Mineral dos ossos e dos dentes, também necessário para os músculos e os nervos.", "The mineral in bones and teeth, also needed for muscles and nerves."),
  "PTH": I("Hormona da paratiroide, que regula o cálcio e o fósforo no sangue.", "Parathyroid hormone, which regulates calcium and phosphorus in the blood."),
  "Fósforo": I("Mineral que, com o cálcio, forma os ossos e participa na produção de energia.", "A mineral that, with calcium, builds bones and helps produce energy."),
  "Índice Ómega-3": I("Percentagem de gorduras ómega-3 (EPA e DHA) nas membranas dos glóbulos vermelhos.", "The share of omega-3 fats (EPA and DHA) in red blood cell membranes."),
  // Fígado e rim
  "ALT": I("Enzima sobretudo do fígado. Sobe no sangue quando as células do fígado estão sob esforço.", "An enzyme mainly from the liver. It rises in the blood when liver cells are under strain."),
  "AST": I("Enzima do fígado e também dos músculos e do coração.", "An enzyme from the liver, and also from muscles and the heart."),
  "GGT": I("Enzima do fígado e das vias biliares. É sensível ao álcool e a alguns medicamentos.", "An enzyme from the liver and bile ducts. It's sensitive to alcohol and some medicines."),
  "Fosfatase alcalina": I("Enzima do fígado, das vias biliares e dos ossos.", "An enzyme from the liver, bile ducts and bones."),
  "Bilirrubina total": I("Pigmento amarelo que resulta da renovação dos glóbulos vermelhos e é eliminado pelo fígado.", "A yellow pigment from the turnover of red blood cells, cleared by the liver."),
  "Albumina": I("A proteína mais abundante no sangue, produzida pelo fígado. Ajuda a manter os líquidos dentro dos vasos e transporta substâncias.", "The most abundant protein in the blood, made by the liver. It keeps fluid in the vessels and carries substances."),
  "Proteína total": I("A soma das proteínas do sangue, sobretudo albumina e globulinas.", "All the proteins in the blood added up, mainly albumin and globulins."),
  "Creatinina": I("Resíduo dos músculos eliminado pelos rins. Usa-se para ver como os rins estão a filtrar.", "A waste product from muscles, removed by the kidneys. It's used to see how well the kidneys filter."),
  "TFG estimada": I("Taxa de filtração glomerular estimada: o cálculo de quanto sangue os rins filtram por minuto, feito a partir da creatinina.", "Estimated glomerular filtration rate: a calculation of how much blood the kidneys filter per minute, from creatinine."),
  "Ureia": I("Resíduo da digestão das proteínas, eliminado pelos rins.", "A waste product from breaking down protein, removed by the kidneys."),
  "Cistatina C": I("Proteína filtrada pelos rins, usada como outra forma de ver a filtração renal.", "A protein filtered by the kidneys, used as another way to look at kidney filtration."),
  "Rácio alb./creat.": I("Rácio albumina/creatinina na urina: mede se passa albumina para a urina.", "Urine albumin-to-creatinine ratio: measures whether albumin passes into the urine."),
  // Sangue
  "Hemoglobina": I("Proteína dos glóbulos vermelhos que transporta o oxigénio pelo corpo.", "The protein in red blood cells that carries oxygen around the body."),
  "Hematócrito": I("A percentagem do sangue ocupada pelos glóbulos vermelhos.", "The share of the blood taken up by red blood cells."),
  "Eritrócitos": I("Glóbulos vermelhos: as células que transportam o oxigénio. Aqui conta-se quantos há.", "Red blood cells: the cells that carry oxygen. This counts how many there are."),
  "VGM": I("Volume globular médio: o tamanho médio dos glóbulos vermelhos.", "Mean corpuscular volume: the average size of red blood cells."),
  "HGM": I("Hemoglobina globular média: quanta hemoglobina tem, em média, cada glóbulo vermelho.", "Mean corpuscular haemoglobin: how much haemoglobin each red cell carries on average."),
  "CHGM": I("Concentração de hemoglobina globular média: quão concentrada está a hemoglobina dentro dos glóbulos vermelhos.", "Mean corpuscular haemoglobin concentration: how concentrated the haemoglobin is inside red cells."),
  "RDW": I("Índice de dispersão eritrocitária: quanto varia o tamanho dos glóbulos vermelhos entre si.", "Red cell distribution width: how much red blood cells vary in size."),
  "Leucócitos": I("Glóbulos brancos: as células de defesa do corpo. Aqui conta-se o total.", "White blood cells: the body's defence cells. This is the total count."),
  "Neutrófilos": I("O tipo mais comum de glóbulo branco. São os primeiros a responder às infeções por bactérias.", "The most common type of white blood cell. They respond first to bacterial infections."),
  "Linfócitos": I("Glóbulos brancos que reconhecem vírus e outras ameaças e produzem anticorpos.", "White blood cells that recognise viruses and other threats and make antibodies."),
  "Monócitos": I("Glóbulos brancos que «limpam» células mortas e microrganismos.", "White blood cells that “clean up” dead cells and microbes."),
  "Eosinófilos": I("Glóbulos brancos ligados às alergias e à defesa contra parasitas.", "White blood cells linked to allergies and defence against parasites."),
  "Basófilos": I("Os glóbulos brancos menos comuns, ligados às reações alérgicas.", "The least common white blood cells, linked to allergic reactions."),
  "Rácio neutr./linf.": I("Compara os neutrófilos com os linfócitos. É usado como sinal geral de stress do sistema imunitário.", "Compares neutrophils with lymphocytes. It's used as a general sign of immune system stress."),
  "Plaquetas": I("Pequenas células que ajudam o sangue a coagular quando há uma ferida.", "Small cells that help the blood clot when there's a wound."),
  "Plaquetócrito": I("A percentagem do sangue ocupada pelas plaquetas.", "The share of the blood taken up by platelets."),
  "VPM": I("Volume plaquetário médio: o tamanho médio das plaquetas.", "Mean platelet volume: the average size of platelets."),
  // Imunidade e proteínas
  "IgA": I("Imunoglobulina A: anticorpos que protegem sobretudo as mucosas (boca, intestino, vias respiratórias).", "Immunoglobulin A: antibodies that mainly protect mucous membranes (mouth, gut, airways)."),
  "IgG": I("Imunoglobulina G: os anticorpos mais comuns, que guardam a «memória» de infeções e vacinas.", "Immunoglobulin G: the most common antibodies, which keep a “memory” of infections and vaccines."),
  "IgM": I("Imunoglobulina M: os primeiros anticorpos a aparecer numa infeção nova.", "Immunoglobulin M: the first antibodies to appear in a new infection."),
  "IgE total": I("Imunoglobulina E: anticorpos ligados às alergias.", "Immunoglobulin E: antibodies linked to allergies."),
  "Alfa-1-Globulina": I("Um dos grupos de proteínas do sangue separados na eletroforese das proteínas.", "One of the groups of blood proteins separated in protein electrophoresis."),
  "Alfa-2-Globulina": I("Um dos grupos de proteínas do sangue separados na eletroforese das proteínas.", "One of the groups of blood proteins separated in protein electrophoresis."),
  "Beta-Globulina": I("Um dos grupos de proteínas do sangue separados na eletroforese das proteínas, que inclui proteínas de transporte.", "One of the groups of blood proteins in protein electrophoresis, including carrier proteins."),
  "Gama-Globulina": I("O grupo de proteínas do sangue onde estão os anticorpos.", "The group of blood proteins that contains the antibodies."),
};

/** Definição do marcador, se existir (procura também sem acentos e maiúsculas). */
export function infoMarcador(nome: string): InfoMarcador | null {
  if (INFO_MARCADORES[nome]) return INFO_MARCADORES[nome];
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const alvo = n(nome);
  for (const [k, v] of Object.entries(INFO_MARCADORES)) if (n(k) === alvo) return v;
  return null;
}
