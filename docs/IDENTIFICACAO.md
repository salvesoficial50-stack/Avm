# Identificação musical — diagnóstico, mudanças e avaliação (etapa 2)

## Comparação com o Sulco

**Não foi feita.** O código do Sulco não estava disponível no ambiente de desenvolvimento.
Também não apareceu no GitHub acessível nem nas pastas Desktop e Documentos do PC.
Nada neste documento descreve ou compara o funcionamento do Sulco.
Quando o caminho do código for informado, a auditoria (somente leitura) será feita e este documento será atualizado.

## Diagnóstico do classificador anterior (v1, versão 0.1)

Os problemas abaixo foram encontrados lendo o código da v1 e medidos no conjunto de exemplo (mais abaixo).

| Problema | Efeito |
| --- | --- |
| O artista só era lido do formato `Artista - Música`. | Títulos como `Música \| Artista` (rap geek), `Música - Artista`, `Artista「Música」`, `Artista: Música (Live)`, covers e "type beats" ficavam sem artista ou com o artista errado. Isso deixava a dimensão de maior peso (artista, 40%) vazia. |
| A v1 não tinha tipo de conteúdo. | Não distinguia videoclipe, ao vivo, remix, cover, trilha, entrevista ou podcast. Uma entrevista no canal VEVO de um artista podia virar "música". |
| Coletâneas e "full album" podiam ser aceitos automaticamente. | Um álbum completo de 43 min entrava na base como se fosse uma faixa. |
| O estilo vinha só dos tópicos do YouTube e de "gêneros" curados do MusicBrainz para a gravação. | Os tópicos do YouTube são grossos ("Hip hop music"). Os gêneros por gravação são raros no MusicBrainz. As tags da comunidade (onde aparecem "rap geek", "boom bap", "brazilian hip hop") eram ignoradas, e o álbum (release group) não era consultado. |
| A busca no MusicBrainz era exigente demais. | Ela só aceitava o artista se o nome creditado coincidisse. Nomes alternativos (outra grafia, outro alfabeto) não eram considerados. Quando não havia artista no título, a faixa nem era buscada. |
| Faltavam vários estilos na taxonomia, e havia alias errado. | Faltavam trilha de games, trilha de anime, trilha de cinema, instrumental, gospel, forró, trap nacional e outros. A tag "anime" virava J-pop, o que estava errado para rap geek brasileiro. "funk" virava sempre o funk norte-americano. |
| Faixas sem estilo ficavam sem estilo mesmo quando o mesmo artista tinha estilos confirmados em outras curtidas. | Isso aumentava o número de faixas sem estilo. |

## O que mudou (v2)

- **Tipo de conteúdo explicável.** Cada vídeo recebe um destes tipos: faixa de álbum, videoclipe, áudio oficial, vídeo com letra, ao vivo, remix, cover, trilha sonora, música, podcast, entrevista, gameplay, vídeo comum ou não identificado.
  - Entrevista, podcast, gameplay, react, aula, bastidores, trailer e vlog declarados no título tornam o vídeo **vídeo comum**, mesmo no canal do artista. Só uma faixa oficial automática ou uma gravação confirmada no MusicBrainz desfazem isso.
  - Trechos, shorts, mix, álbum completo e transmissões **nunca entram automaticamente**.
- **Títulos.** A v2 lê `Música | Artista`, `Música - Artista` (quando o lado direito é o canal), aspas 「」 e "", `Ft.` entre barras, `Cover by X` (o artista é quem canta), `Type Beat` (o artista é o produtor) e `Jogo OST - Música`.
  - Duplas cujo nome é o próprio canal ("Henrique e Juliano") não são divididas.
- **Artista pelo canal.** Quando o título não traz artista e o vídeo é musical, o canal vira um artista de **confiança baixa** (origem `youtube_channel`), que o MusicBrainz confirma ou não.
- **Estilos do YouTube.**
  - Tags e hashtags do autor contam só quando a taxonomia as reconhece como estilo (origem `youtube_tags`, confiança 0,45).
  - O padrão "Rap do …" / "Trap da …" indica rap ou trap com certeza (0,6) e rap geek como provável (0,45).
  - "funk" com sinais brasileiros (MC, KondZilla, GR6, baile) vira funk brasileiro.
- **MusicBrainz v2.**
  - O estilo é lido de três níveis: gravação (0,85), álbum/release group (0,8) e artista (0,65).
  - Cada nível usa os gêneros curados e as tags da comunidade, com tags valendo 85% e o peso seguindo os votos.
  - Se a busca por título e artista falhar, busca só pelo título e confere o artista pelos **nomes alternativos** cadastrados.
  - Nomes curtos não casam por substring ("MC" não casa com "MC Kevin").
  - Ao atualizar, todas as curtidas voltam para a fila de identificação, sem apagar nada.
- **Estilos do mesmo artista.** Uma faixa sem estilo confiável herda, com confiança reduzida (origem `library_artist`), os estilos confirmados das outras faixas do mesmo artista na biblioteca.
- **Taxonomia ampliada.** Foram adicionados rap geek (com sinônimos), cloud rap, plugg, trap nacional, hip-hop instrumental, trilha de cinema, música de videogame, música de anime, instrumental, gospel, chiptune, future bass, hardstyle, eurobeat, UK garage, breakbeat, pagode, bossa nova, forró, axé, brega funk, math rock, garage rock, city pop e pop latino.
  - Estilos relacionados continuam **diferentes**: rap, trap e boom bap são irmãos com afinidade parcial, não sinônimos.
- **Pesos 4:3:2:1 intactos.** Nada no módulo de afinidade foi alterado. A melhoria está toda na origem, ou seja, nos dados que a afinidade recebe.

## Avaliação comparativa

### O que foi medido e com quais dados

| Tipo de teste | Dados | Onde |
| --- | --- | --- |
| Avaliação comparativa v1 × v2 | **Dados de exemplo**: 53 vídeos com metadados escritos à mão no formato da YouTube Data API, cobrindo casos comuns e difíceis. Os rótulos são a verdade conhecida das músicas citadas. **Não são a sua biblioteca nem respostas reais da API.** | `src/music/eval/` |
| Testes unitários e de casos difíceis | Dados de exemplo | `src/music/__tests__/` |
| Integração com o MusicBrainz | Respostas no formato real da API, montadas à mão. **A chamada ao vivo não foi testada aqui**, porque a rede do ambiente de desenvolvimento bloqueia musicbrainz.org. | `src-tauri/src/enrich.rs` |
| Qualidade com **dados reais** | A sua biblioteca, calculada no app em Curtidas para revisar > Qualidade. | `src/music/quality.ts` |

**Atenção:** o conjunto de exemplo foi escrito na mesma etapa em que a v2 foi desenvolvida, então ele favorece a v2.
Os números abaixo mostram que os casos difíceis listados passaram a ser tratados. Eles **não** são a precisão real na sua biblioteca.
A precisão real é a do relatório de qualidade do app, principalmente a concordância com as suas revisões.

Os dois classificadores recebem exatamente os mesmos metadados do YouTube, sem MusicBrainz.

### Resultado (dados de exemplo, 53 casos: 35 faixas, 3 conteúdos musicais que não são uma faixa, 14 vídeos comuns e 1 vídeo sem sinais)

| Métrica | v1 | v2 |
| --- | ---: | ---: |
| Faixas aceitas automaticamente (de 35) | 62,9% | 77,1% |
| Precisão do aceite automático | 95,7% | 100% |
| Itens que não são faixa aceitos automaticamente | 1 (álbum completo) | 0 |
| Vídeos comuns marcados como não musicais | 64,3% | 100% |
| Faixas deixadas para revisão | 13 | 8 |
| Faixas rejeitadas como não musicais (erro) | 0 | 0 |
| Tipo de conteúdo correto | não existia | 94,3% |
| Artista principal correto | 60,0% | 97,1% |
| Faixas com estilo identificado | 63,6% | 93,9% |
| Estilo correto (verdadeiro, pai ou filho) | 54,5% | 84,8% |
| Estilo sem relação com o verdadeiro | 1 | 1 |
| Faixas sem estilo | 12 | 2 |

Erros que continuam na v2 (deixados à mostra de propósito):

- `Naruto Shippuden Opening 16 | Silhouette - KANA-BOON` (canal Crunchyroll): o artista não é reconhecido. Nesse formato não há como saber, só pelo YouTube, qual lado é o artista. O MusicBrainz pode resolver.
- `Anitta, Pedro Sampaio - No Chão Novinha`: o estilo sai como pop/funk (norte-americano), porque nada no vídeo indica funk brasileiro. O MusicBrainz pode resolver.
- Oito faixas ficam como "provável", à espera de revisão. Isso é proposital: só alta confiança entra sozinha.

Para reproduzir:

```
AVM_EVAL_REPORT=/tmp/avaliacao.json npx vitest run src/music/eval
```
