# API de gestão do Roost (`/api/v1/manage`)

API servidor-a-servidor para gerir cursos/grupos, módulos, aulas, membros e acesso da comunidade Advanx.
Ela usa a service role do Supabase no backend, então **ignora RLS**: a chave só pode existir em servidor (n8n, scripts), nunca no navegador.

## Configuração

| Env (backend) | Obrigatória | Uso |
|---|---|---|
| `ROOST_MANAGE_API_KEY` | sim | Chave da API, mínimo 32 caracteres. Sem ela (ou curta), todas as rotas respondem `503`. |
| `ROOST_MANAGE_ACTOR_ID` | para criar | UUID de um perfil admin. Vira `groups.created_by`, `modules.created_by` e `recordings.published_by`. Sem ela, criar responde `503`. |

Gerar a chave: `openssl rand -hex 32`.

## Autenticação, limites e erros

- Header: `Authorization: Bearer <ROOST_MANAGE_API_KEY>`. Comparação em tempo constante.
- Limite: 60 requisições por minuto por IP nesta API (além do limite geral de `/api/`, 300 a cada 15 min por IP).
- Corpo JSON até 1 MB. Campos desconhecidos são recusados.
- Erros: `400` entrada inválida (`details` lista campo e motivo), `401` chave errada/ausente, `404` item não existe, `409` conflito (slug repetido, admin protegido), `429` limite, `503` API não configurada, `500`/`502` falha no banco ou no Auth.

```bash
export ROOST=https://comunidade.advanx.com.br   # ou a URL pública do backend
export KEY=...                                   # ROOST_MANAGE_API_KEY
H=(-H "Authorization: Bearer $KEY" -H "Content-Type: application/json")
```

## Regra de exclusão

Nada é apagado sem `DELETE` explícito do próprio item. Não há exclusão em lote nem exclusão de grupo ou módulo pela API.
Único efeito em cascata, feito pelo banco (`ON DELETE CASCADE` em `schema.sql`): apagar uma aula apaga também os comentários e as conclusões (`lesson_completions`) **daquela aula**.
"Remover membro" não apaga a conta: suspende o acesso (`profiles.is_banned`) e é reversível.

## Cursos / grupos (`groups`)

Curso é um grupo com `layout_mode: "learn"`.

| Método | Rota | Corpo |
|---|---|---|
| GET | `/groups` | — |
| POST | `/groups` | `name` (2–100), `slug?` (`^[a-z0-9-]+$`, gerado do nome se faltar), `description?`, `avatar_url?`, `cover_url?`, `is_private?`, `is_premium?`, `layout_mode?` (`default`, `sidebar`, `learn`) |
| PATCH | `/groups/:groupId` | os mesmos campos, todos opcionais |

```bash
curl -s "${H[@]}" $ROOST/api/v1/manage/groups
curl -s "${H[@]}" -X POST $ROOST/api/v1/manage/groups -d '{"name":"Tráfego para Advogados","slug":"trafego-advogados","layout_mode":"learn","is_private":true}'
curl -s "${H[@]}" -X PATCH $ROOST/api/v1/manage/groups/<groupId> -d '{"description":"Turma 2027"}'
```

O banco põe o `ROOST_MANAGE_ACTOR_ID` como admin do grupo criado (gatilho `add_creator_as_admin`).

## Módulos (`modules`)

| Método | Rota | Corpo |
|---|---|---|
| GET | `/groups/:groupId/modules` | — |
| POST | `/modules` | `group_id`, `title` (1–200), `description?`, `thumbnail_url?`, `display_order?` (inteiro ≥ 0) |
| PATCH | `/modules/:moduleId` | `title?`, `description?`, `thumbnail_url?`, `display_order?` (não troca de grupo) |

```bash
curl -s "${H[@]}" $ROOST/api/v1/manage/groups/<groupId>/modules
curl -s "${H[@]}" -X POST $ROOST/api/v1/manage/modules -d '{"group_id":"<groupId>","title":"Módulo 1","display_order":1}'
curl -s "${H[@]}" -X PATCH $ROOST/api/v1/manage/modules/<moduleId> -d '{"title":"Módulo 1 — Base"}'
```

## Aulas / gravações (`recordings`)

| Método | Rota | Corpo |
|---|---|---|
| GET | `/groups/:groupId/recordings?module_id=` | — (`module_id` opcional filtra) |
| POST | `/recordings` | `group_id`, `module_id?` (do mesmo grupo), `title` (1–200), `description?`, `video_url` (YouTube ou Vimeo), `thumbnail_url?`, `display_order?` |
| PATCH | `/recordings/:recordingId` | `module_id?`, `title?`, `description?`, `video_url?`, `thumbnail_url?`, `display_order?` |
| DELETE | `/recordings/:recordingId` | — apaga só esta aula (e os comentários/conclusões dela) |

`video_platform` e `video_id` saem do `video_url`, com as mesmas regras do formulário do Roost. Sem `thumbnail_url`, usa a miniatura do YouTube/Vimeo.
Aula com vídeo no R2 (`video_platform = 'r2'`): `PATCH` com `video_url` responde `409` (trocar o link deixaria o arquivo órfão no R2); apague a aula e crie outra. `DELETE` de aula R2 também apaga o arquivo no bucket (se o R2 falhar, a aula some igual e o erro fica só no log do servidor).

```bash
curl -s "${H[@]}" "$ROOST/api/v1/manage/groups/<groupId>/recordings?module_id=<moduleId>"
curl -s "${H[@]}" -X POST $ROOST/api/v1/manage/recordings -d '{"group_id":"<groupId>","module_id":"<moduleId>","title":"Aula 1","video_url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ","display_order":1}'
curl -s "${H[@]}" -X PATCH $ROOST/api/v1/manage/recordings/<recordingId> -d '{"title":"Aula 1 — revisada"}'
curl -s "${H[@]}" -X DELETE $ROOST/api/v1/manage/recordings/<recordingId>
```

## Membros (contas da plataforma)

| Método | Rota | Corpo | Efeito |
|---|---|---|---|
| GET | `/members?page=1&per_page=50` | — | lista contas (e-mail do Auth + perfil); `per_page` até 100 |
| POST | `/members` | `email`, `display_name?` | conta já existe: `200` com `created:false`; senão envia convite do Supabase (`201`, `created:true`), com retorno para `FRONTEND_URL` |
| DELETE | `/members/:userId` | `reason?` (até 500) | suspende o acesso (`is_banned`); não apaga conta nem histórico. Admin da plataforma: `409` |
| POST | `/members/:userId/restore` | — | desfaz a suspensão; devolve `previous_ban_reason` e `previous_banned_by` |

```bash
curl -s "${H[@]}" "$ROOST/api/v1/manage/members?page=1&per_page=50"
curl -s "${H[@]}" -X POST $ROOST/api/v1/manage/members -d '{"email":"aluno@exemplo.com","display_name":"Aluno Exemplo"}'
curl -s "${H[@]}" -X DELETE $ROOST/api/v1/manage/members/<userId> -d '{"reason":"Reembolso"}'
curl -s "${H[@]}" -X POST $ROOST/api/v1/manage/members/<userId>/restore
```

O convite depende do envio de e-mail (SMTP) configurado no Supabase.

## Acesso a grupo / curso (`group_members`)

| Método | Rota | Efeito |
|---|---|---|
| GET | `/groups/:groupId/members` | lista membros do grupo |
| PUT | `/groups/:groupId/members/:userId` | libera acesso (papel `member`). Idempotente: se já é membro, mantém o papel atual |
| DELETE | `/groups/:groupId/members/:userId` | tira o acesso (apaga só esta linha). Admin do grupo: `409` |

```bash
curl -s "${H[@]}" $ROOST/api/v1/manage/groups/<groupId>/members
curl -s "${H[@]}" -X PUT $ROOST/api/v1/manage/groups/<groupId>/members/<userId>
curl -s "${H[@]}" -X DELETE $ROOST/api/v1/manage/groups/<groupId>/members/<userId>
```

Grupo com `is_premium: true` exige também acesso premium do membro (`can_access_group` no banco); ser membro do grupo não basta.

## Vídeo (envio ao R2) — ponto de integração

O serviço R2 da etapa 1 (`server/src/routes/r2-video.ts`) já está em `main`, mas esta API ainda não tem rota de vídeo.
Próximos passos:
1. Exportar de `r2-video.ts` o cliente R2 e a geração da URL pré-assinada de PUT (hoje internos à rota que exige JWT de usuário).
2. Criar `POST /api/v1/manage/videos/upload-url` com `group_id`, `file_name`, `content_type`, `size`, devolvendo `upload_url` e a chave do objeto.
3. Aceitar `video_platform = 'r2'` (com a chave do objeto) em `POST/PATCH /recordings`; o CHECK do banco é ampliado pela migração da etapa 1.

## Testes

```bash
cd server && npx tsx --test src/routes/manage/manage.test.ts
```
