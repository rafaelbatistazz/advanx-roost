# Customizações Advanx sobre msrbuilds/roost

Regra: a lógica nossa fica em arquivos novos; nos arquivos do original entram só ganchos curtos.
Banco: só migrações aditivas em `migrations/` (o `schema.sql` do original não é alterado).
Sincronizar: `git fetch upstream && git merge upstream/main` num branch, rodar `npm run build` e `npm run build:server`, revisar e só então PR.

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

Conflito previsto com a etapa 1 (branch `t197-r2-video-source`, PR #1):
- `CUSTOMIZACOES.md`: os dois branches criam o arquivo (add/add). Resolver mantendo o cabeçalho uma vez e as duas seções.
- `server/src/index.ts`: ganchos em linhas diferentes (import vizinho a `site-settings`), merge automático esperado.
- Após a etapa 1 entrar em main: aceitar `video_platform = 'r2'` em `POST/PATCH /recordings` e criar `POST /api/v1/manage/videos/upload-url` reaproveitando o cliente S3/R2 de `server/src/routes/r2-video.ts` (ver `docs/API-GESTAO.md`, seção Vídeo).
