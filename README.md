# Pipoca · Buscador de filmes e séries

App web responsivo (PWA) com visual de streaming: destaque principal, fileiras horizontais, Top 10 numerado e detalhes em janela.

## O que ele faz
- **Busca instantânea** de filmes e séries (em português, com filtro Tudo / Filmes / Séries).
- **Tendências**: Top 10 do dia, em alta na semana, nos cinemas e "no ar esta semana".
- **Do momento por categoria**: escolha Filmes ou Séries e toque num gênero (Ação, Comédia, Terror, Novela, Reality…) para ver Top 10 do gênero agora, tendência da semana, lançamentos e mais bem avaliados.
- **Detalhes**: sinopse, nota, duração/temporadas, elenco, trailer, onde assistir no Brasil, títulos parecidos, links TMDB/IMDb.
- **Ver no TurboTV**: copia o título e abre https://turbotv.app/vods/ para você colar na busca de lá (com o seu login).
- **Minha lista**: salva títulos no próprio aparelho.
- Funciona no Windows, Android e iPhone; dá para instalar como app na tela inicial.

## Primeiro uso (2 minutos)
1. Crie uma conta grátis em https://www.themoviedb.org/signup
2. Em https://www.themoviedb.org/settings/api peça uma chave (uso pessoal) e copie a "Chave da API".
3. Abra o app e cole a chave quando ele pedir. Ela fica salva só no seu aparelho.

## Como abrir
- **No Windows, para testar já**: dê dois cliques em `index.html`.
- **No celular**: o app precisa estar num endereço https. Opção grátis e rápida: arraste esta pasta para https://app.netlify.com/drop e abra o link gerado no celular.
  - Android (Chrome): menu ⋮ › "Instalar app".
  - iPhone (Safari): botão Compartilhar › "Adicionar à Tela de Início".

## Arquivos
- `index.html`: o app inteiro
- `manifest.webmanifest`, `sw.js`, `icons/`: instalação como app e cache offline

Dados e imagens: TMDB. Este app usa a API do TMDB, mas não é endossado nem certificado por ele.
