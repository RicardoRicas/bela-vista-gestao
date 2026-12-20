// Quem pode fazer o quê. ADMIN pode tudo.
// Só ADMIN: agenda.configurar, pacotes.configurar, pacotes.cancelar, sessoes.excluir,
//           financeiro.ver (painel, caixa, comissões de todos), financeiro.gerenciar (ajustes, estornos, pagar comissão)
// saude.* = anamnese, fotos e termos (dados sensíveis pela LGPD)
export const PERMISSOES = {
  ADMIN: ['*'],
  PROFISSIONAL: ['clientes.ver', 'clientes.editar', 'saude.ver', 'saude.editar', 'parceiros.ver', 'agenda.ver', 'agenda.editar',
    'pacotes.ver', 'pacotes.vender', 'sessoes.registrar'],
  VENDEDORA: ['clientes.ver', 'clientes.editar', 'parceiros.ver', 'agenda.ver', 'agenda.editar', 'pacotes.ver', 'pacotes.vender',
    'vendas.registrar', 'comissoes.proprias'],
  // Salão parceiro: só cadastra e vê as próprias indicações
  PARCEIRO: ['clientes.indicar'],
};

export function pode(perfil, permissao) {
  const lista = PERMISSOES[perfil] || [];
  return lista.includes('*') || lista.includes(permissao);
}
