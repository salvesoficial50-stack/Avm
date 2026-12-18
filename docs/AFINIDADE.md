# Algoritmo de afinidade e fila automática

## Pesos (fixos, em `src/music/weights.ts`)

| Característica | Peso | Participação |
|---|---:|---:|
| Artista | 4 | 40% |
| Estilo musical | 3 | 30% |
| Álbum | 2 | 20% |
| Data de lançamento | 1 | 10% |

## Similaridade por dimensão

- **Artista**: 1 se as faixas compartilham um artista principal; 0,5 se um é convidado (feat.) na outra; ponderado pela confiança.
- **Estilo**: conjuntos de estilos (vários por faixa). Para cada estilo de A, o melhor par em B pela taxonomia (mesmo = 1, pai/filho = 0,6, irmãos/avô = 0,35, distância 3 = 0,12, famílias diferentes = 0), média ponderada pela confiança, simetrizada.
- **Álbum**: 1 se mesmo álbum (chave normalizada: artista + nome sem "Deluxe/Remastered"), senão 0.
- **Data**: `exp(-|Δanos| / 5)`: mesmo ano 1; 5 anos ≈ 0,37; 15 anos ≈ 0,05. Contínua, não binária.

## Dados ausentes

Uma dimensão só conta se **as duas** faixas têm o dado. Dimensões desconhecidas saem do numerador e do denominador:

`bruta = Σ(peso × sim) / Σ(peso das dimensões conhecidas)`

Para não inflar faixas com poucos dados: `afinidade = bruta × (0,5 + 0,5 × pesoConhecido / 10)`. Sem nenhuma dimensão em comum conhecida, a afinidade é 0.

## Escolha da próxima música (`src/music/queue.ts`)

A cada troca de faixa (e quando a biblioteca muda):

1. Candidatas = curtidas classificadas como música de alta confiança (ou confirmadas por você), menos a atual.
2. Contexto = 75% afinidade com a atual + 25% média com as 2 anteriores curtidas.
3. Recência: `1 − 0,95 × exp(−minutos / 240)`; tocada há 3 min ≈ ×0,06, há 10 h ≈ ×0,92.
4. Variedade: ×0,55 por repetição do artista e ×0,7 por repetição do álbum nas últimas 6 reproduções.
5. Bônus de exploração (+0,04) para faixas nunca tocadas no AVM.
6. Sorteio ponderado (softmax, temperatura 0,07). Nenhuma faixa tem probabilidade zero.

Reproduções vindas da pesquisa (não curtidas) não entram no histórico usado aqui nem no perfil.

## Testes que comprovam (`src/music/__tests__/`)

- Contribuição isolada de cada dimensão na proporção 4:3:2:1, e a ordem inversa ao perder cada dimensão.
- Múltiplos estilos: ordem irrelevante, sobreposição parcial, estilos próximos × famílias diferentes.
- Ausência não é divergência; poucos dados não superam coincidência completa; a hierarquia se mantém com dados faltando.
- Em 20 000 sorteios, a frequência segue a ordem de afinidade; a afinidade média das escolhas é > 1,5× a média do acervo.
- Numa sessão simulada de 400 faixas, o histórico reduz repetições em janelas de 5 a menos da metade e todas as faixas continuam aparecendo.
- Plays da pesquisa não alteram a fila.
