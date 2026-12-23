# Controle Pessoal

Controle de gastos pessoais: projeção mensal de quanto você pode gastar, cartões de crédito e faturas, importação de extrato (OFX/CSV) com categorização automática, objetivos de economia (reserva ou compra, com preço médio pesquisado na web), metas de gasto comparadas com o extrato e dicas.

## Estrutura

| Pasta | O que tem |
|---|---|
| `site/` | Frontend: páginas HTML, CSS, JS, imagens. `site/partials/` são trechos reutilizados (cabeçalho, rodapé, cookies, SEO). |
| `api/` | Funções serverless da Vercel (uma por arquivo). |
| `lib/` | Lógica do backend: banco, autenticação, RLS, rate limit, logs, regras de negócio. |
| `scripts/build.mjs` | Gera `dist/`: inclui os trechos, versiona CSS/JS por hash, gera `sitemap.xml` e `robots.txt`. |
| `scripts/dev-server.mjs` | Servidor local que imita a Vercel, com Postgres embutido (PGlite). |

## Rodar localmente

```powershell
npm install
npm run dev
```

`npm test` confere a leitura do lançamento rápido e o fechamento do mês.

Abra http://localhost:3000. Sem `DATABASE_URL`, os dados ficam em `.data/` (Postgres local, PGlite).

Não use o banco de produção para testes. Para testar com a Neon, crie uma branch do banco no painel da Neon e coloque a URL dela em `.env.local` (`DATABASE_URL=...`). Esse arquivo nunca vai para o Git.

## Páginas

`/` landing · `/criar-conta` · `/entrar` · `/obrigado` · `/app` (painel) · `/privacidade` · `/termos` · 404 personalizada.

## API

| Rota | Método | O que faz |
|---|---|---|
| `/api/auth` | GET / POST | Sessão atual; `entrar`, `criar`, `sair`, `trocarSenha`, `excluirConta` |
| `/api/estado` | GET | Todos os dados do usuário (com ETag / 304) |
| `/api/acao` | POST | `{ acao, dados }`: lançamentos, recorrentes, cartões, compras, faturas, importação, objetivos e aportes, metas de gasto, fechamento do mês, backup |
| `/api/preco?q=` | GET | Preço típico de um item (mediana, faixa e ofertas) a partir do Buscapé. 15 buscas a cada 10 min por usuário |
| `/api/admin` | GET | Últimos erros e números gerais (só administrador) |
| `/api/log` | POST | Erros de JavaScript do navegador |
| `/api/saude` | GET | Verificação de funcionamento (banco e região) |

## Segurança

- **Autenticação no Neon:** usuários e sessões ficam em tabelas do Postgres. Senha com hash scrypt; sessão em cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, revogável (sessões apagadas ao trocar senha ou sair).
- **Permissões:** papéis `usuario` e `admin` (o primeiro cadastro vira admin e vê a aba Logs).
- **RLS:** toda tabela de dados tem `user_id` e Row Level Security forçada. Cada requisição roda numa transação com `app.user_id` definido e com o papel restrito `cp_app`, que não acessa as tabelas de autenticação.
- **Rate limit:** guardado no Postgres (vale para todas as instâncias): login 8 tentativas/15 min por e-mail e 20 por IP; cadastro 5/h por IP; API 240/min por usuário; importação 20/h.
- **CSRF:** cookies `SameSite=Lax` + checagem de `Origin` em toda requisição que altera dados.
- **Cabeçalhos:** CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (em `vercel.json`).

## Cache, CDN e escala

- CSS/JS com hash no nome e `Cache-Control: immutable` por 1 ano no CDN da Vercel; HTML sempre revalidado.
- `/api/estado` responde 304 quando nada mudou (ETag).
- Funções na região `gru1` (São Paulo), perto do banco Neon `sa-east-1`. A Vercel escala as funções sozinha e distribui a carga; a Neon usa pooler de conexões e autoscaling.

## Logs e erros

- Logs estruturados em JSON em Vercel → Logs (dá para enviar a Datadog, Axiom etc. via Log Drains).
- Erros do servidor e do navegador também ficam na tabela `erros` (90 dias) e aparecem na aba **Logs** do app para o admin.

## Analytics e cookies

Banner de cookies (LGPD) com "Só essenciais" / "Aceitar todos". O Vercel Web Analytics só é carregado com consentimento. Ative em Vercel → projeto → Analytics.

## Deploy

O projeto da Vercel está ligado a este repositório:

- **push na branch `main`** → publica em produção automaticamente;
- **pull request ou outra branch** → gera uma URL de preview.

O build (`node scripts/build.mjs`) e as rotas estão em `vercel.json`. As tabelas e as regras de RLS são criadas sozinhas na primeira requisição a um banco vazio.

### Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Variável | Onde | Observação |
|---|---|---|
| `DATABASE_URL` | Production, Preview | URL do Neon com `-pooler`. Guardada como **sensível** (não pode ser lida de volta). |
| `SITE_URL` | opcional | Domínio próprio, quando houver. |
| `ALLOW_SIGNUP` | opcional | `false` fecha novos cadastros. |

Para trocar a senha do banco: gere uma nova no painel da Neon (Roles → `neondb_owner` → Reset password), edite `DATABASE_URL` na Vercel e faça um novo deploy.
