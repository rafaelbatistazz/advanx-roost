# Customizações Advanx sobre msrbuilds/roost

Regra: a lógica nossa fica em arquivos novos; nos arquivos do original entram só ganchos curtos.
Banco: só migrações aditivas em `migrations/` (o `schema.sql` do original não é alterado).
Sincronizar: `git fetch upstream && git merge upstream/main` num branch, rodar `npm run build` e `npm run build:server`, revisar e só então PR.

## T197 etapa 1 — Cloudflare R2 como origem extra de vídeo das aulas

Arquivos novos (nossos):
- `server/src/routes/r2-video.ts` — URL pré-assinada de envio (PUT direto ao R2) e de leitura (curta, após RLS).
- `src/services/r2-video.ts` (+ `r2-video.test.ts`) — chamadas do navegador ao backend e PUT com progresso.
- `src/components/groups/R2RecordingModal.tsx` — formulário da aula com origem "Cloudflare R2" e o seletor de origem.
- `src/components/groups/R2VideoPlayer.tsx` — player `<video>` com URL assinada (renova uma vez se expirar).
- `migrations/20261214_recordings_r2_platform.sql` — amplia o CHECK de `recordings.video_platform` para aceitar `'r2'`.

Arquivos do original tocados (ganchos):
| Arquivo | Mudança | Motivo |
|---|---|---|
| `server/src/index.ts` | import + `app.use('/api/r2-video', ...)` | montar a rota R2 |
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
