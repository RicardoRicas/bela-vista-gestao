# Estética Bela Vista · Gestão de clientes

Sistema de gestão da clínica Estética Bela Vista (Santo André/SP): agenda, pacotes e sessões, financeiro e comissões, cadastro de clientes, anamnese, fotos de antes e depois, termos de consentimento com assinatura digital, salões parceiros e controle de acessos.

Funciona no navegador, no celular e no computador. Roda no servidor da Ricas com Docker.

## Fases do projeto

| Fase | Conteúdo | Situação |
|---|---|---|
| 1 | Clientes, anamnese, fotos, termos, equipe, parceiros, auditoria LGPD | ✅ pronta |
| 2 | Agenda, profissionais, salas, procedimentos, feriados e bloqueios | ✅ pronta |
| 3 | Pacotes, sessões (com produto/lote) e lista de retornos | ✅ pronta |
| 4 | Financeiro: vendas, pagamentos, caixa, a receber e comissões | ✅ pronta |
| 5 | Agendamento pelo site (Vercel) e lembretes por WhatsApp (Evolution API) | a fazer |

## Perfis de acesso

| Perfil | Quem | O que pode |
|---|---|---|
| Administradora | Jacqueline | Tudo, inclusive equipe, parceiros, modelos de termo e registro de acessos |
| Profissional | Biomédicas | Agenda, clientes, anamnese, fotos e termos. Pode ter **acesso temporário** (ex.: só no dia da campanha) |
| Vendedora | Vendedora | Agenda, clientes, venda de pacotes e cobrança; vê **só as próprias comissões**. **Não vê** anamnese, fotos, termos nem o caixa |
| Salão parceiro | Os dois salões | Só cadastra indicações e vê nome/telefone das clientes que **o próprio salão** indicou |

## Agenda

- Horário de funcionamento: seg–sex 9h às 19h, sáb 9h às 13h (alterável em *Config. agenda*).
- Colunas por profissional; cada uma com sua cor. Em *Equipe*, marque **Atende na agenda** para quem faz atendimento.
- O banco **impede encaixe duplo** da mesma profissional ou da mesma sala. Sem sala escolhida, o sistema usa a primeira livre.
- Procedimentos com duração padrão; a lista de horários livres já considera agenda, salas, feriados e bloqueios.
- Feriados/folgas bloqueiam a clínica toda, uma profissional ou uma sala, e avisam quem já estava marcado.
- Status: agendado → confirmado → chegou → atendido (ou faltou / cancelado, com motivo). Remarcar volta para *agendado*.
- Botão **Pedir confirmação no WhatsApp** abre a conversa com a mensagem pronta (o envio automático vem na fase 5).
- Só a administradora pode forçar **encaixe fora do horário**.

## Pacotes e sessões

- Pacotes da clínica já cadastrados: **Tratamento Capilar, Vasinhos, Botox a cada 6 meses e Microagulhamento**. Sessões, intervalo, validade e preço iniciais são **estimativas**: ajuste em *Pacotes → Pacotes à venda*.
- Ao vender, o pacote guarda as condições do dia (mudar o modelo depois não altera o que já foi vendido).
- No agendamento, escolha **Usar pacote**: ao marcar **Atendido**, a sessão é registrada e descontada sozinha; voltar o status devolve a sessão. Não deixa agendar mais sessões do que o pacote tem. *Atendido/Chegou/Faltou* só podem ser marcados no dia.
- Cada sessão pode ter **produto, lote, quantidade e região** (rastreabilidade de toxina e preenchedores). Esses dados só aparecem para quem vê saúde (não para a vendedora).
- **Retornos**: lista quem tem sessão prevista (última sessão + intervalo) e ainda não marcou horário, inclusive o Botox de 6 meses, e os pacotes perto de vencer, com botão de WhatsApp e mensagem pronta.
- Sessões avulsas (fora de pacote) também podem ser registradas.

## Financeiro

- Formas de pagamento: **Pix, cartão de crédito (até 12x), débito e dinheiro** (com cálculo de troco).
- Venda de pacote já pode registrar o pagamento na hora; atendimentos avulsos são cobrados pelo botão **Cobrar atendimento** na agenda ou na aba *Financeiro* da cliente.
- Permite pagamento parcial (sinal + restante) e dividir entre formas. Não aceita receber mais que o saldo.
- **Comissão da vendedora**: padrão de **15%** (no cadastro dela), gravada em cada venda e **ajustável à mão** pela administradora, venda a venda.
- **Comissão do salão parceiro**: sobre **tudo que a cliente indicada comprar**, com a % do cadastro do salão (também ajustável por venda).
- Comissão calculada sobre o valor da venda no período; a tela mostra base, comissão, já pago e a pagar, e registra o pagamento da comissão.
- Painel *Financeiro* (só administradora): vendido × recebido, **caixa do dia por forma de pagamento**, dinheiro na gaveta, total a receber e vendas em aberto.
- Estorno de pagamento e cancelamento de venda só pela administradora, com motivo registrado no *Registro de acessos*.

## Segurança e LGPD

- Senhas com bcrypt; sessão em cookie `httpOnly` + `SameSite=Strict`; login limitado a 10 tentativas a cada 15 min.
- **Fotos criptografadas em disco** (AES-256-GCM). Sem a `FOTO_KEY` ninguém abre os arquivos, nem pelo backup.
- **Anamnese versionada**: cada atualização gera uma nova versão; nada é sobrescrito.
- **Termo assinado guarda a cópia exata do texto** assinado, com data, IP e quem registrou.
- **Registro de acessos**: quem abriu ficha, viu anamnese, viu foto, assinou termo, alterou cadastro.
- Clientes não são apagados, só inativados (prontuário precisa ser guardado).
- Acesso temporário vencido ou usuário desativado é bloqueado **na hora**, mesmo com sessão aberta.

## Estrutura

```
api/        API Node.js (Fastify + PostgreSQL)
  db/migrations/   SQL do banco (aplicado automaticamente ao subir)
  src/lib/anamnese.js   perguntas da ficha de anamnese (edite aqui)
  test/        testes de ponta a ponta
web/        Telas em React (Vite), servidas pelo Caddy
scripts/    backup, restauração e criação do administrador
```

## Instalação no servidor da Ricas

Pré-requisitos: Docker e Docker Compose.

```bash
git clone git@github.com:RicardoRicas/bela-vista-gestao.git /opt/bela-vista-gestao
cd /opt/bela-vista-gestao
cp .env.example .env
# gere os 3 segredos e cole no .env:
openssl rand -hex 16   # DB_SENHA
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # FOTO_KEY  → guarde uma cópia fora do servidor!
docker compose up -d --build
scripts/criar-admin.sh "Jacqueline Teixeira" email-da-jacqueline@...
```

### Domínio com HTTPS

1. No DNS (Microsoft 365), crie um registro **A** `gestao.esteticabelavista.com.br` → IP público da Ricas.
2. Libere/encaminhe as portas **80 e 443** do firewall para o servidor.
3. No `.env`: `DOMINIO=gestao.esteticabelavista.com.br` e `COOKIE_SECURE=true`.
4. `docker compose up -d` — o Caddy emite o certificado sozinho.

Para testar só na rede interna antes: `DOMINIO=:80` e `COOKIE_SECURE=false`, e acesse `http://IP-do-servidor`.

### Backup

```bash
crontab -e
0 2 * * * /opt/bela-vista-gestao/scripts/backup.sh >> /var/log/bela-vista-backup.log 2>&1
```

Gera `backups/banco_*.dump` e `backups/fotos_*.tar.gz` e mantém 30 dias. Sincronize a pasta `backups/` com o Google Drive para ter cópia fora da Ricas. Para restaurar: `scripts/restaurar.sh backups/banco_X.dump backups/fotos_X.tar.gz`.

### Atualizar

```bash
git pull && docker compose up -d --build
```

## Desenvolvimento local

```bash
# banco: um PostgreSQL local com um banco "belavista"
cd api && cp .env.example .env   # ajuste DATABASE_URL, DATA_DIR=./data, COOKIE_SECURE=false e gere os segredos
npm install && npm run db:seed   # use ADMIN_EMAIL=... ADMIN_SENHA=... para criar o admin
npm run dev                      # API em :3000

cd ../web && npm install && npm run dev   # telas em :5173 (redireciona /api para :3000)
```

Testes (use um banco **separado**, eles limpam as tabelas):

```bash
cd api && DATABASE_URL=postgres://.../belavista_teste DATA_DIR=/tmp/bvtest npm test
```

## Personalizar

- **Perguntas da anamnese**: `api/src/lib/anamnese.js`. As respostas antigas continuam como foram preenchidas.
- **Textos dos termos**: pelo próprio sistema, menu *Termos* (administradora). Revise os modelos iniciais com um advogado.
- **Permissões**: `api/src/lib/permissoes.js`.
