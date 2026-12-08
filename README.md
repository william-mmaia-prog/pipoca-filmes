# Cine Família Maia · Buscador de filmes e séries

App web responsivo (PWA) com visual de streaming: destaque principal, fileiras horizontais, Top 10 numerado e detalhes em janela.

## O que ele faz
- Mostra **só filmes e séries que existem no TurboTV**: uma tarefa automática no GitHub confere o catálogo todo dia às 6h (horário de Brasília).
- **Tendências por categoria**: Top 10 do dia, em alta na semana, lançamentos e "do momento" por gênero, sempre filtrados pelo catálogo do TurboTV.
- **Busca instantânea** dentro do catálogo verificado, com atalho para buscar direto no TurboTV quando o título não aparece.
- **Minha lista** salva no aparelho. Funciona no Windows, Android e iPhone, e instala como app.

## Na Vercel (busca ao vivo)
Hospedado na Vercel, o app ganha a busca ao vivo: `api/search.js` pesquisa qualquer título no TMDB e confere na hora no TurboTV, devolvendo só o que existe lá. Configure em Settings › Environment Variables:
- `TMDB_KEY`: chave do TMDB
- `TURBOTV_KEY`: chave da API pública do TurboTV

No GitHub Pages o app continua funcionando, só que a busca fica limitada ao catálogo diário.

## Formas de buscar
- **Título** (português ou original), com resultados do catálogo na hora e busca ao vivo no TurboTV.
- **Ator, atriz ou diretor**: a busca mostra as pessoas. Ao tocar, aparece tudo o que ela fez e que existe no TurboTV. No detalhe de um título, o elenco e a direção também são clicáveis.
- **Ano**: digite um ano (ex.: 2019) ou toque no ano de um título.
- **Explorar**: filtre por tipo, ano de estreia, década, gênero, nota mínima, ordem e produções brasileiras. Tem também o "Surpreenda-me".
- **Sagas**: franquias com os filmes em ordem (ex.: Homem-Aranha 1, 2, 3…), marcando o que está no TurboTV, o que falta e o que vem por aí. A lista é montada no catálogo diário; qualquer saga também pode ser buscada ao vivo (`api/collection`). Cada filme que faz parte de uma saga mostra o atalho "ver os filmes em ordem".

## Como funciona
- `scripts/build-catalog.mjs` pega as tendências no TMDB e consulta cada título na API pública do TurboTV.
- O resultado vai para `data/catalog.json`, que o site lê. **As chaves nunca vão para o site**: ficam nos segredos do repositório (`TMDB_KEY` e `TURBOTV_KEY`).
- A tarefa fica em `.github/workflows/catalogo.yml`. Para rodar na hora, use Actions › "Atualizar catálogo TurboTV" › Run workflow.

Dados de tendência e imagens: TMDB. Este app usa a API do TMDB, mas não é endossado nem certificado por ele.
