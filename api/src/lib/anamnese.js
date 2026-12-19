// Ficha de anamnese estética. Para mudar perguntas, edite esta lista:
// as respostas antigas continuam guardadas como foram preenchidas.
export const ANAMNESE = [
  { secao: 'Queixa e objetivo', campos: [
    { id: 'queixa_principal', rotulo: 'Queixa principal / o que deseja melhorar', tipo: 'texto_longo', obrigatorio: true },
    { id: 'procedimentos_anteriores', rotulo: 'Procedimentos estéticos anteriores (quais e quando)', tipo: 'texto_longo' },
    { id: 'reacao_anterior', rotulo: 'Teve alguma reação a procedimentos anteriores?', tipo: 'sim_nao_qual' },
  ]},
  { secao: 'Saúde geral', campos: [
    { id: 'alergias', rotulo: 'Alergias (medicamentos, anestésicos, cosméticos, látex)', tipo: 'sim_nao_qual' },
    { id: 'medicamentos', rotulo: 'Usa algum medicamento contínuo?', tipo: 'sim_nao_qual' },
    { id: 'anticoagulante', rotulo: 'Usa anticoagulante, AAS ou anti-inflamatório?', tipo: 'sim_nao' },
    { id: 'isotretinoina', rotulo: 'Usou isotretinoína (Roacutan) nos últimos 6 meses?', tipo: 'sim_nao' },
    { id: 'gestante', rotulo: 'Está gestante ou amamentando?', tipo: 'sim_nao' },
    { id: 'doencas', rotulo: 'Doenças', tipo: 'multipla', opcoes: [
      'Diabetes', 'Hipertensão', 'Cardiopatia', 'Doença autoimune', 'Distúrbio de coagulação',
      'Epilepsia', 'Problema de tireoide', 'Câncer (atual ou anterior)', 'Herpes recorrente', 'Hepatite', 'Nenhuma',
    ]},
    { id: 'doencas_outras', rotulo: 'Outras doenças ou observações de saúde', tipo: 'texto' },
    { id: 'marcapasso_metais', rotulo: 'Tem marca-passo, prótese ou implante metálico?', tipo: 'sim_nao_qual' },
    { id: 'cirurgias', rotulo: 'Cirurgias recentes (últimos 12 meses)', tipo: 'sim_nao_qual' },
    { id: 'queloide', rotulo: 'Tem tendência a queloide ou cicatrização difícil?', tipo: 'sim_nao' },
  ]},
  { secao: 'Pele e hábitos', campos: [
    { id: 'fototipo', rotulo: 'Fototipo (Fitzpatrick)', tipo: 'opcao', opcoes: ['I', 'II', 'III', 'IV', 'V', 'VI'] },
    { id: 'tipo_pele', rotulo: 'Tipo de pele', tipo: 'opcao', opcoes: ['Normal', 'Seca', 'Oleosa', 'Mista', 'Sensível'] },
    { id: 'acidos', rotulo: 'Usa ácidos ou retinoides na pele?', tipo: 'sim_nao_qual' },
    { id: 'exposicao_solar', rotulo: 'Exposição solar frequente?', tipo: 'sim_nao' },
    { id: 'protetor_solar', rotulo: 'Usa protetor solar diariamente?', tipo: 'sim_nao' },
    { id: 'tabagismo', rotulo: 'Fuma?', tipo: 'sim_nao' },
    { id: 'alcool', rotulo: 'Consome bebida alcoólica?', tipo: 'opcao', opcoes: ['Não', 'Socialmente', 'Frequentemente'] },
    { id: 'agua', rotulo: 'Ingestão de água por dia', tipo: 'opcao', opcoes: ['Menos de 1 litro', '1 a 2 litros', 'Mais de 2 litros'] },
    { id: 'atividade_fisica', rotulo: 'Pratica atividade física?', tipo: 'sim_nao_qual' },
  ]},
  { secao: 'Avaliação da profissional', campos: [
    { id: 'avaliacao', rotulo: 'Avaliação e conduta indicada', tipo: 'texto_longo' },
    { id: 'contraindicacao', rotulo: 'Identificou contraindicação?', tipo: 'sim_nao_qual' },
  ]},
];
