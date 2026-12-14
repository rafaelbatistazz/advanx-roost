# Customizações do fork (Advanx)

Lista do que este fork muda em relação ao original `msrbuilds/roost`, para facilitar merges futuros.

## Interface em pt-BR (i18n) — T197 etapa 4

- Biblioteca: `i18next` + `react-i18next`.
- Configuração: `src/i18n/index.ts`. Exporta `t`, `locale()` (para `toLocale*`/`Intl`), `dateLocale()` (para `date-fns`) e `setLocale()`.
- Textos: `src/i18n/locales/en.json` e `src/i18n/locales/pt-BR.json`, com as mesmas chaves.
  - Chave = caminho do arquivo em `src/` com pontos + nome curto do texto. Ex.: `pages.Login.signIn`.
  - Plural usa sufixos `_one` / `_other` com `{ count }`.
  - `src/i18n/locales.test.ts` falha se um idioma tiver chave ou variável `{{...}}` que o outro não tem.
- Idioma: `localStorage.locale` > `VITE_DEFAULT_LOCALE` > `pt-BR`. Fallback: `en`. Trocar idioma recarrega a página.
- Componentes: só troca de texto fixo por `t('...')` (em 4 arquivos, `tr`, porque `t` já era nome local). Datas e números passam a usar o idioma ativo.
- Testes: `vitest.config.ts` força `VITE_DEFAULT_LOCALE=en`, porque os testes do original conferem texto em inglês.
- Para adicionar texto novo: criar a chave nos dois JSON e usar `t('chave')`.

## Marca

- Nada de "Advanx" no código. O nome vem de `site_settings` (painel admin) ou de `VITE_APP_NAME` / `VITE_APP_TAGLINE` / `VITE_APP_DESCRIPTION`.
- Sem configuração, o padrão agora é "Comunidade" (pt-BR) / "Community" (en), e não "Roost". Vale para `src/config/app.ts`, `SiteSettingsContext`, `index.html` e `public/site.webmanifest`.
- Fica igual ao original: e-mails do servidor (`server/`, remetente `SMTP_FROM_NAME`) e o fallback do manifesto do servidor. Configurar `SMTP_FROM_NAME` e `site_settings` no deploy.

## Pode ir para o original

O i18n não depende de nada da Advanx e pode ser oferecido ao `msrbuilds/roost` como PR.
