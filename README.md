# Pipoca · Buscador de filmes e séries

App web responsivo (PWA) com visual de streaming: destaque principal, fileiras horizontais, Top 10 numerado e detalhes em janela.

## O que ele faz
- Mostra **só filmes e séries que existem no TurboTV**: uma tarefa automática no GitHub confere o catálogo todo dia às 6h (horário de Brasília).
- **Tendências por categoria**: Top 10 do dia, em alta na semana, lançamentos e "do momento" por gênero, sempre filtrados pelo catálogo do TurboTV.
- **Busca instantânea** dentro do catálogo verificado, com atalho para buscar direto no TurboTV quando o título não aparece.
- **Minha lista** salva no aparelho. Funciona no Windows, Android e iPhone, e instala como app.

## Como funciona
- `scripts/build-catalog.mjs` pega as tendências no TMDB e consulta cada título na API pública do TurboTV.
- O resultado vai para `data/catalog.json`, que o site lê. **As chaves nunca vão para o site**: ficam nos segredos do repositório (`TMDB_KEY` e `TURBOTV_KEY`).
- A tarefa fica em `.github/workflows/catalogo.yml`. Para rodar na hora, use Actions › "Atualizar catálogo TurboTV" › Run workflow.

Dados de tendência e imagens: TMDB. Este app usa a API do TMDB, mas não é endossado nem certificado por ele.
