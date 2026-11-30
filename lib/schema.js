// Estrutura do banco (Postgres / Neon).
// Para mudar a estrutura: acrescente comandos idempotentes ao final e suba SCHEMA_VERSION.
//
// Segurança: toda tabela de dados tem user_id e Row Level Security (RLS) forçada.
// A API abre uma transação por requisição, define app.user_id e troca para o papel
// cp_app (sem acesso às tabelas de autenticação). Mesmo que uma consulta esqueça
// o filtro por usuário, o Postgres só devolve as linhas do usuário logado.
export const SCHEMA_VERSION = 4;

export const CATEGORIAS_PADRAO = ['Moradia', 'Alimentação', 'Mercado', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Assinaturas', 'Compras', 'Contas', 'Salário', 'Outros'];

const UID = `uuid not null default (current_setting('app.user_id', true))::uuid references usuarios(id) on delete cascade`;

export const TABELAS_DADOS = ['config', 'categorias', 'recorrentes', 'pagos', 'lancamentos', 'cartoes', 'compras_cartao', 'faturas_pagas', 'regras_categoria', 'objetivos', 'aportes', 'metas_gasto'];

export const SCHEMA = [
  // ----- sistema (sem RLS, acessado só pelo servidor) -----
  `create table if not exists _meta (chave text primary key, valor text)`,
  `create table if not exists usuarios (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    nome text not null,
    senha_hash text not null,
    papel text not null default 'usuario' check (papel in ('usuario','admin')),
    aceitou_termos_em timestamptz not null default now(),
    criado_em timestamptz not null default now(),
    ultimo_login_em timestamptz
  )`,
  `create table if not exists sessoes (
    token_hash text primary key,
    user_id uuid not null references usuarios(id) on delete cascade,
    criado_em timestamptz not null default now(),
    expira_em timestamptz not null,
    ip text,
    user_agent text
  )`,
  `create index if not exists sessoes_user_idx on sessoes (user_id)`,
  `create index if not exists sessoes_exp_idx on sessoes (expira_em)`,
  `create table if not exists rate_limits (
    chave text not null,
    janela timestamptz not null,
    n int not null default 1,
    primary key (chave, janela)
  )`,
  `create table if not exists erros (
    id bigint generated always as identity primary key,
    criado_em timestamptz not null default now(),
    origem text not null,
    nivel text not null default 'erro',
    mensagem text not null,
    detalhe jsonb,
    user_id uuid,
    rota text,
    request_id text
  )`,
  `create index if not exists erros_data_idx on erros (criado_em desc)`,

  // ----- dados do usuário (com RLS) -----
  `create table if not exists config (
    user_id ${UID},
    chave text not null,
    valor jsonb,
    primary key (user_id, chave)
  )`,
  `create table if not exists categorias (
    user_id ${UID},
    nome text not null,
    ordem int not null default 0,
    primary key (user_id, nome)
  )`,
  `create table if not exists recorrentes (
    id text primary key,
    user_id ${UID},
    tipo text not null check (tipo in ('receita','despesa')),
    descricao text not null,
    valor numeric(12,2) not null,
    categoria text,
    dia int not null default 1,
    inicio char(7) not null,
    fim char(7),
    criado_em timestamptz not null default now()
  )`,
  `create index if not exists recorrentes_user_idx on recorrentes (user_id)`,
  `create table if not exists pagos (
    user_id ${UID},
    mes char(7) not null,
    recorrente_id text not null references recorrentes(id) on delete cascade,
    primary key (user_id, mes, recorrente_id)
  )`,
  `create table if not exists lancamentos (
    id text primary key,
    user_id ${UID},
    tipo text not null check (tipo in ('receita','despesa')),
    descricao text not null,
    valor numeric(12,2) not null,
    categoria text,
    data date not null,
    origem text not null default 'manual',
    hash text,
    criado_em timestamptz not null default now(),
    unique (user_id, hash)
  )`,
  `create index if not exists lancamentos_user_data_idx on lancamentos (user_id, data desc)`,
  `create table if not exists cartoes (
    id text primary key,
    user_id ${UID},
    nome text not null,
    limite numeric(12,2),
    dia_fechamento int not null check (dia_fechamento between 1 and 31),
    dia_vencimento int not null check (dia_vencimento between 1 and 31),
    criado_em timestamptz not null default now()
  )`,
  `create index if not exists cartoes_user_idx on cartoes (user_id)`,
  `create table if not exists compras_cartao (
    id text primary key,
    user_id ${UID},
    cartao_id text not null references cartoes(id) on delete cascade,
    descricao text not null,
    valor_total numeric(12,2) not null,
    parcelas int not null default 1 check (parcelas between 1 and 72),
    data date not null,
    primeira_fatura char(7) not null,
    categoria text,
    origem text not null default 'manual',
    hash text,
    criado_em timestamptz not null default now(),
    unique (user_id, hash)
  )`,
  `create index if not exists compras_user_fatura_idx on compras_cartao (user_id, cartao_id, primeira_fatura)`,
  `create table if not exists faturas_pagas (
    user_id ${UID},
    cartao_id text not null references cartoes(id) on delete cascade,
    mes char(7) not null,
    valor numeric(12,2),
    pago_em date not null default current_date,
    primary key (cartao_id, mes)
  )`,
  `create table if not exists regras_categoria (
    user_id ${UID},
    termo text not null,
    categoria text not null,
    criado_em timestamptz not null default now(),
    primary key (user_id, termo)
  )`,

  // ----- v3: objetivos (guardar dinheiro / comprar algo) e metas de gasto -----
  `create table if not exists objetivos (
    id text primary key,
    user_id ${UID},
    tipo text not null check (tipo in ('reserva','compra')),
    nome text not null,
    valor_alvo numeric(12,2) not null check (valor_alvo > 0),
    valor_inicial numeric(12,2) not null default 0,
    aporte_mensal numeric(12,2),
    prazo char(7),
    inicio char(7) not null,
    preco_ref jsonb,
    concluido_em date,
    criado_em timestamptz not null default now()
  )`,
  `create index if not exists objetivos_user_idx on objetivos (user_id)`,
  `create table if not exists aportes (
    user_id ${UID},
    objetivo_id text not null references objetivos(id) on delete cascade,
    mes char(7) not null,
    valor numeric(12,2) not null,
    criado_em timestamptz not null default now(),
    primary key (objetivo_id, mes)
  )`,
  `create table if not exists metas_gasto (
    id text primary key,
    user_id ${UID},
    nome text not null,
    valor numeric(12,2) not null check (valor > 0),
    categoria text,
    palavras text,
    criado_em timestamptz not null default now()
  )`,
  `create index if not exists metas_gasto_user_idx on metas_gasto (user_id)`,

  // ----- v4: data em que a conta fixa foi marcada como paga -----
  `alter table pagos add column if not exists pago_em date not null default current_date`,

  // RLS forçada (vale também para o dono das tabelas)
  ...TABELAS_DADOS.flatMap(t => [
    `alter table ${t} enable row level security`,
    `alter table ${t} force row level security`,
    `drop policy if exists dono on ${t}`,
    `create policy dono on ${t} using (user_id = (current_setting('app.user_id', true))::uuid) with check (user_id = (current_setting('app.user_id', true))::uuid)`,
  ]),
];

// Papel restrito usado nas consultas do usuário. Se o banco não permitir criar o
// papel, a RLS forçada continua valendo para o dono das tabelas.
export const SCHEMA_PAPEL = [
  `do $$ begin
     if not exists (select 1 from pg_roles where rolname = 'cp_app') then create role cp_app nologin; end if;
   end $$`,
  `grant cp_app to current_user with set true`,
  `grant usage on schema public to cp_app`,
  `grant select, insert, update, delete on ${TABELAS_DADOS.join(', ')} to cp_app`,
  `grant references (id) on usuarios to cp_app`,
];
