# Customizações Advanx sobre msrbuilds/roost

Regra: a lógica nossa fica em arquivos novos; nos arquivos do original entram só ganchos curtos.
Banco: só migrações aditivas em `migrations/` (o `schema.sql` do original não é alterado).
Sincronizar: `git fetch upstream && git merge upstream/main` num branch, rodar `npm run build` e `npm run build:server`, revisar e só então PR.

## T197 etapa 1 — Cloudflare R2 como origem extra de vídeo das aulas

Arquivos novos (nossos):
- `server/src/routes/r2-video.ts` — URL pré-assinada de envio (PUT direto ao R2) e de leitura (30 min, após RLS).
- `src/services/r2-video.ts` (+ `r2-video.test.ts`) — chamadas do navegador ao backend e PUT com progresso.
- `src/components/groups/R2RecordingModal.tsx` — formulário da aula com origem "Cloudflare R2" e o seletor de origem.
- `src/components/groups/R2VideoPlayer.tsx` — player `<video>` com URL assinada (renova a cada expiração; desiste se a URL nova falhar logo).
- `migrations/20261214_recordings_r2_platform.sql` — amplia o CHECK de `recordings.video_platform` para aceitar `'r2'`.

Arquivos do original tocados (ganchos):
| Arquivo | Mudança | Motivo |
|---|---|---|
| `server/src/index.ts` | import + `app.use('/api/r2-video', adminLimiter, ...)` | montar a rota R2 com o mesmo limitador das rotas admin |
| `src/components/groups/AddRecordingModal.tsx` | import, tipo `'r2'`, estado `pickedSource`, seletor de origem, desvio para `R2RecordingModal` | quem cria a aula escolhe a origem |
| `src/components/groups/VideoPlayerModal.tsx` | prop `recordingId`, tipo `'r2'`, ternário iframe/`R2VideoPlayer` | tocar aula R2 na lista de gravações |
| `src/components/groups/learn/LessonPlayer.tsx` | import + ramo `video_platform === 'r2'` | tocar aula R2 no modo curso |
| `src/components/groups/RecordingCard.tsx` | passa `recordingId` ao modal | idem |
| `src/db/interfaces/types.ts` | `VideoPlatform` inclui `'r2'` | tipagem |

Env novas (backend, opcionais; sem elas as rotas R2 respondem 503 e o resto segue igual):
`R2_ROOST_BUCKET`, `R2_ROOST_ENDPOINT`, `R2_ROOST_ACCESS_KEY_ID`, `R2_ROOST_SECRET_ACCESS_KEY`.
As env S3 atuais (`AWS_S3_BUCKET`, `S3_ENDPOINT`, chaves AWS) não mudam.

CORS do bucket R2 (painel Cloudflare > R2 > roost-advanx > Settings > CORS), necessário para o envio pelo navegador:
```json
[{"AllowedOrigins":["https://comunidade.advanx.com.br"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["Content-Type"],"MaxAgeSeconds":3600}]
```

## T197 etapa 3 — API de gestão (`/api/v1/manage`)

Documentação e exemplos: `docs/API-GESTAO.md`.

Arquivos novos (nossos):
- `server/src/routes/manage/index.ts` — rotas de cursos/grupos, módulos, aulas, membros e acesso a grupo (service role).
- `server/src/routes/manage/auth.ts` — chave `Bearer` própria (`ROOST_MANAGE_API_KEY`, `timingSafeEqual`, 503 sem a env).
- `server/src/routes/manage/schemas.ts` — validação zod da entrada e leitura do link YouTube/Vimeo.
- `server/src/routes/manage/manage.test.ts` — testes de autenticação e validação (`cd server && npx tsx --test src/routes/manage/manage.test.ts`).
- `docs/API-GESTAO.md` — referência da API com curl.

Arquivos do original tocados (ganchos):
| Arquivo | Mudança | Motivo |
|---|---|---|
| `server/src/index.ts` | import + `app.use('/api/v1/manage', manageRouter)` logo após `express.json` | a rota usa chave própria e precisa vir antes do `enforceAccountStatus`, que trataria a chave como JWT e devolveria 401 |

Banco: nenhuma migração nesta etapa.

Env novas (backend, opcionais; sem `ROOST_MANAGE_API_KEY` todas as rotas respondem 503):
- `ROOST_MANAGE_API_KEY` — chave da API, mínimo 32 caracteres (ex.: `openssl rand -hex 32`). Só no servidor.
- `ROOST_MANAGE_ACTOR_ID` — UUID do perfil admin que fica como `created_by`/`published_by` do que a API cria. Sem ela, as rotas de criação respondem 503; o resto funciona.

Pendente (etapa 1 já em main): `PATCH /recordings` recusa (409) trocar `video_url` de aula `'r2'`; criar aula R2 pela API (`POST /api/v1/manage/videos/upload-url`, reaproveitando o cliente de `server/src/routes/r2-video.ts`) fica para depois (ver `docs/API-GESTAO.md`, seção Vídeo).

## Interface em pt-BR (i18n) — T197 etapa 4

- Biblioteca: `i18next` + `react-i18next`.
- Configuração: `src/i18n/index.ts`. Exporta `t`, `locale()` (para `toLocale*`/`Intl`), `dateLocale()` (para `date-fns`) e `setLocale()`.
- Textos: `src/i18n/locales/en.json` e `src/i18n/locales/pt-BR.json`, com as mesmas chaves.
  - Chave = caminho do arquivo em `src/` com pontos + nome curto do texto. Ex.: `pages.Login.signIn`.
  - Plural usa sufixos `_zero` / `_one` / `_other` com `{ count }`. O `_zero` é obrigatório (o teste cobra): a regra pt-BR põe 0 no singular ("0 gravação").
  - `src/i18n/locales.test.ts` falha se um idioma tiver chave ou variável `{{...}}` que o outro não tem.
- Idioma: `localStorage.locale` > `VITE_DEFAULT_LOCALE` > `pt-BR`. Fallback: `en`. Trocar idioma recarrega a página.
- Componentes: só troca de texto fixo por `t('...')` (em 4 arquivos, `tr`, porque `t` já era nome local). Datas e números passam a usar o idioma ativo.
- Testes: `vitest.config.ts` força `VITE_DEFAULT_LOCALE=en`, porque os testes do original conferem texto em inglês.
- Para adicionar texto novo: criar a chave nos dois JSON e usar `t('chave')`.

### Correções pt-BR do QA (ramo `t197-ptbr-fix`)

Listas fixas do original passam a ler o texto com `t()` no carregamento do módulo (o i18n inicia síncrono e trocar idioma recarrega a página):
| Arquivo | Mudança | Chaves |
|---|---|---|
| `src/components/navigation/items.ts` | import `t` + `name: t(...)` nos 12 itens do menu | `components.navigation.items.*` |
| `src/components/groups/groupTabsConfig.ts` | import `t` + abas Feed/Assets/Recordings | `components.groups.groupTabsConfig.*` |
| `src/types/showcase.ts` | import `t` + categorias e status da Vitrine | `types.showcase.category.*`, `types.showcase.status.*` |
| `src/types/feature-request.ts` | import `t` + status e tipo do Roadmap | `types.featureRequest.*` |
| `src/components/groups/AddRecordingModal.tsx` | placeholder do link de vídeo | `...AddRecordingModal.videoUrlPlaceholder` |
| `src/pages/Home.tsx`, `src/pages/Explore.tsx` | boas-vindas com `{{name}}` (pt-BR "{{name}}: boas-vindas!", sem artigo para não errar gênero/crase); "there" traduzido | `pages.Home.welcome`, `pages.Explore.welcome`, `pages.Home.there` |
| `src/pages/auth/{Login,Signup,ForgotPassword}.tsx` | placeholder de e-mail | `pages.auth.emailPlaceholder` |
| `src/pages/auth/{Login,Signup,ResetPassword}.tsx` | `aria-label` no botão de mostrar/ocultar senha | `pages.auth.showPassword`, `pages.auth.hidePassword` |

Também: texto do estado vazio das gravações cita Cloudflare R2; todos os plurais ganharam `_zero` nos dois idiomas ("0 gravações").

## T197 — apagar aula R2 apaga o arquivo no bucket

- `server/src/routes/r2-video.ts`: `deleteR2LessonVideo(key)` (só chaves `lessons/`, nunca lança; falha só vai ao log) e rota `DELETE /api/r2-video/recordings/:id` (apaga a aula com o JWT do usuário, então o RLS decide, e depois o arquivo). Teste: `cd server && npx tsx --test src/routes/r2-video.test.ts`.
- `src/services/r2-video.ts`: `deleteR2Recording(id)` (+ testes em `r2-video.test.ts`).
- Ganchos: `src/components/groups/RecordingCard.tsx` (aula `'r2'` apaga pelo backend; as outras seguem pelo Supabase direto) e `server/src/routes/manage/index.ts` (`DELETE /recordings/:id` chama `deleteR2LessonVideo` depois de apagar).
- Não coberto: apagar um curso inteiro (cascata no banco) não apaga os arquivos R2 das aulas dele.

## T197 etapa 5 — mensalidade por Cakto, Eduzz e Asaas (além da Stripe)

Arquivos novos:
- `server/src/routes/pagamentos-br/index.ts`: rotas `POST /api/webhooks/{cakto,eduzz,asaas}`. Log idempotente (`external_webhook_logs`), grava a assinatura (`external_subscriptions`), chama `sync_external_membership` e limpa o cache.
- `server/src/routes/pagamentos-br/{cakto,eduzz,asaas}.ts`: segredo/assinatura, mapa de status e filtro de produto de cada plataforma (código puro). `comum.ts`: tipos e utilitários.
- Teste: `cd server && npx tsx --test src/routes/pagamentos-br/pagamentos-br.test.ts`.
- `migrations/20261215_external_subscriptions.sql` (SQL de volta no fim do arquivo).

Gancho no original: `server/src/index.ts` (import + `app.use('/api/webhooks', express.raw(...), pagamentosBrRouter)` logo após a rota Stripe, para ter o corpo cru da assinatura Eduzz).

Banco (só acrescenta): tabelas `external_subscriptions` e `external_webhook_logs`; funções `has_active_external_subscription` e `sync_external_membership`; gatilhos que ligam a assinatura pendente quando o e-mail se cadastra **e confirma**, e que mantêm `premium` se o webhook Stripe tentar pôr `free` com assinatura externa ativa. `has_active_subscription` e `has_premium_access` ganham "OU assinatura externa ativa". Efeitos: admin não consegue pôr `free` quem tem externa ativa. Coluna `profiles.premium_manual`: premium dado pelo admin não é tirado por nenhum webhook (Stripe ou externo). Cobrança paga atrasada não reativa assinatura cancelada/reembolsada/chargeback; período = vencimento + 1 mês.

Antes de aplicar a migração (backfill marca como manual todo premium sem Stripe ativo/trialing, e isso fica para sempre): rodar `SELECT id FROM profiles p WHERE membership_type='premium' AND NOT EXISTS (SELECT 1 FROM stripe_subscriptions s WHERE s.user_id=p.id AND s.status IN ('active','trialing'))` e o Rafael conferir a lista (quem estiver com Stripe `past_due`/`canceled` sai do backfill à mão).

Runbook Asaas: assinatura reativada com o mesmo id depois de `SUBSCRIPTION_INACTIVATED` tem o pagamento novo ignorado ("late charge"); o cliente paga e fica sem acesso. Raro; resolver dando premium manual no admin.

Compra única (comunidade: R$ 297 = 6 meses, `ACCESS_MONTHS` em `comum.ts`): pedido Cakto sem `subscription`, cobrança Asaas sem assinatura vinda de link em `ASAAS_PAYMENT_LINK_IDS` (parcelas do cartão = uma linha, pelo `installment`) e fatura Eduzz sem contrato viram uma linha em `external_subscriptions` com `external_id` = pedido / cobrança / `invoice-<id>`, `current_period_end` = data do pagamento + 6 meses. Reembolso e chargeback do mesmo pedido tiram o acesso; evento repetido não estica o prazo.

Fim do acesso: `migrations/20261216_external_access_expiry.sql` cria `expire_external_subscriptions()` (marca `expired` quem passou de `current_period_end` + 3 dias e volta o perfil para `free`, exceto Stripe ativo, outra externa ativa ou premium manual). O servidor chama a função na subida e a cada hora (`pagamentos-br/expiry.ts`, gancho em `server/src/index.ts`). Sem isso, `profiles.membership_type='premium'` ficava para sempre e `has_premium_access` seguia `true`.

Env novas (sem segredo + lista de produtos, a rota responde 503):
- Cakto: `CAKTO_WEBHOOK_SECRET`, `CAKTO_PRODUCT_IDS` (id ou short_id, vírgula).
- Eduzz: `EDUZZ_WEBHOOK_SECRET`, `EDUZZ_PRODUCT_IDS` (id do produto ou do plano).
- Asaas: `ASAAS_WEBHOOK_TOKEN` (32+ caracteres), `ASAAS_PAYMENT_LINK_IDS`, `ASAAS_API_KEY` (busca o e-mail do cliente), `ASAAS_ENVIRONMENT` (`sandbox` ou produção).

## Marca

- Nada de "Advanx" no código. O nome vem de `site_settings` (painel admin) ou de `VITE_APP_NAME` / `VITE_APP_TAGLINE` / `VITE_APP_DESCRIPTION`.
- Sem configuração, o padrão agora é "Comunidade" (pt-BR) / "Community" (en), e não "Roost". Vale para `src/config/app.ts`, `SiteSettingsContext`, `index.html` e `public/site.webmanifest`.
- Fica igual ao original: e-mails do servidor (`server/`, remetente `SMTP_FROM_NAME`) e o fallback do manifesto do servidor. Configurar `SMTP_FROM_NAME` e `site_settings` no deploy.

## Pode ir para o original

O i18n não depende de nada da Advanx e pode ser oferecido ao `msrbuilds/roost` como PR.
