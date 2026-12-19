// Quem pode fazer o quê. ADMIN pode tudo.
// saude.* = anamnese, fotos e termos (dados sensíveis pela LGPD)
export const PERMISSOES = {
  ADMIN: ['*'],
  PROFISSIONAL: ['clientes.ver', 'clientes.editar', 'saude.ver', 'saude.editar', 'parceiros.ver'],
  VENDEDORA: ['clientes.ver', 'clientes.editar', 'parceiros.ver'],
  // Salão parceiro: só cadastra e vê as próprias indicações
  PARCEIRO: ['clientes.indicar'],
};

export function pode(perfil, permissao) {
  const lista = PERMISSOES[perfil] || [];
  return lista.includes('*') || lista.includes(permissao);
}
