// Cria o primeiro administrador e os modelos de termo iniciais.
// Uso: ADMIN_EMAIL=... ADMIN_SENHA=... npm run db:seed
import bcrypt from 'bcryptjs';
import { pool, one } from '../src/lib/db.js';
import { migrate } from './migrate.js';

const TERMOS = [
  {
    titulo: 'Termo de consentimento para procedimento estético',
    conteudo: `Eu, cliente abaixo identificada, declaro que:

1. Fui informada de forma clara sobre o procedimento a ser realizado, sua finalidade, as técnicas e os produtos utilizados.
2. Fui informada sobre os resultados esperados, que podem variar de pessoa para pessoa, e que não há garantia de resultado específico.
3. Fui informada sobre os possíveis efeitos e reações, como vermelhidão, inchaço, hematomas, sensibilidade e, em casos raros, reações alérgicas ou outras complicações.
4. Respondi a ficha de anamnese com informações verdadeiras e completas, e me comprometo a avisar sobre qualquer mudança no meu estado de saúde.
5. Recebi as orientações de cuidados antes e depois do procedimento e me comprometo a segui-las.
6. Tive a oportunidade de tirar todas as minhas dúvidas antes de assinar.

Autorizo a realização do procedimento indicado neste termo pela profissional da Estética Bela Vista.`,
  },
  {
    titulo: 'Autorização de uso de imagem e dados (LGPD)',
    conteudo: `Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), declaro que:

1. Autorizo a Estética Bela Vista a registrar fotografias da área tratada, antes e depois dos procedimentos, para acompanhamento clínico da evolução do tratamento.
2. Autorizo o armazenamento dos meus dados pessoais e de saúde (cadastro, ficha de anamnese, fotografias e termos) exclusivamente para a prestação dos serviços, histórico de atendimento e cumprimento de obrigações legais.
3. Estou ciente de que meus dados são guardados com segurança, com acesso restrito à equipe responsável pelo meu atendimento, e não serão compartilhados com terceiros sem minha autorização.
4. As fotografias NÃO serão usadas em redes sociais, site ou material de divulgação sem uma autorização específica e separada da minha parte.
5. Posso, a qualquer momento, solicitar acesso, correção ou informações sobre o uso dos meus dados, ou revogar esta autorização, respeitados os prazos legais de guarda de registros.`,
  },
  {
    titulo: 'Autorização de uso de imagem para divulgação',
    conteudo: `Autorizo a Estética Bela Vista a utilizar as fotografias de antes e depois do meu tratamento em suas redes sociais, site e materiais de divulgação, de forma gratuita.

Estou ciente de que:
1. Meu nome completo não será divulgado sem minha permissão.
2. Posso revogar esta autorização a qualquer momento, solicitando a retirada das publicações futuras.
3. Esta autorização é opcional e não interfere no meu atendimento.`,
  },
];

async function seed() {
  await migrate();
  const email = process.env.ADMIN_EMAIL;
  const senha = process.env.ADMIN_SENHA;
  const nome = process.env.ADMIN_NOME || 'Administrador';

  if (email && senha) {
    if (senha.length < 8) throw new Error('ADMIN_SENHA precisa ter pelo menos 8 caracteres');
    const existe = await one('SELECT id FROM usuarios WHERE lower(email) = lower($1)', [email]);
    if (existe) {
      console.log(`• administrador ${email} já existe`);
    } else {
      await pool.query(
        "INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, lower($2), $3, 'ADMIN')",
        [nome, email, await bcrypt.hash(senha, 11)]);
      console.log(`✔ administrador criado: ${email}`);
    }
  } else {
    console.log('• ADMIN_EMAIL/ADMIN_SENHA não informados: nenhum administrador criado');
  }

  const { rows } = await pool.query('SELECT count(*)::int AS n FROM termos_modelo');
  if (rows[0].n === 0) {
    for (const t of TERMOS) await pool.query('INSERT INTO termos_modelo (titulo, conteudo) VALUES ($1,$2)', [t.titulo, t.conteudo]);
    console.log(`✔ ${TERMOS.length} modelos de termo criados`);
  }
}

seed().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
