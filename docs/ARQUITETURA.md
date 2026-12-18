# Arquitetura do AVM

**Tauri 2** (núcleo em Rust + WebView2) com interface em **React + TypeScript** e cena em **Three.js**. Persistência em **SQLite** (modo WAL). Segredos no **Cofre de Credenciais do Windows**.

Por que Tauri e não Electron: executável e instalador muito menores (usa o WebView2 do sistema), Rust para o que precisa ser seguro (OAuth, tokens, banco, rede) e o mesmo build gera instalador NSIS, MSI e versão portátil.

## Módulos

| Camada | Caminho | Responsabilidade |
|---|---|---|
| Rust | `src-tauri/src/db/` | SQLite, migrações versionadas (`PRAGMA user_version`), backup diário rotativo (7) e recuperação automática de banco corrompido |
| Rust | `src-tauri/src/secrets.rs` | Cofre de credenciais do sistema (refresh token, client secret) |
| Rust | `src-tauri/src/auth.rs` | OAuth 2.0 para apps desktop: navegador do sistema, redirect loopback, PKCE S256, `state` |
| Rust | `src-tauri/src/youtube.rs` | YouTube Data API v3 (somente leitura), retry com backoff, erros de cota |
| Rust | `src-tauri/src/sync.rs` | Sincronização completa da playlist de curtidas, registro de execuções e de cota |
| Rust | `src-tauri/src/enrich.rs` | MusicBrainz (1 req/s): gravação, artistas, álbum original, ano, gêneros votados |
| TS puro | `src/music/weights.ts` | **Único** lugar com os pesos de afinidade |
| TS puro | `src/music/affinity.ts` | Afinidade entre duas faixas |
| TS puro | `src/music/genres.ts` | Taxonomia de estilos (grafo) e similaridade entre estilos |
| TS puro | `src/music/queue.ts` | Escolha da próxima música (afinidade + histórico + diversidade) |
| TS puro | `src/music/classify.ts` | Música × vídeo, com confiança |
| TS puro | `src/music/identify.ts` | Atributos do YouTube e união das fontes em `TrackFeatures` |
| TS puro | `src/music/quickpicks.ts` | Escolhas Rápidas a partir do uso real |
| TS | `src/player/youtube.ts` | Player oficial (IFrame API): estado real e comandos |
| TS | `src/app/` | Estado da biblioteca, conta/sincronização e reprodução (sem lógica visual) |
| TS | `src/scene/ps1/` | Pipeline gráfico PS1 (materiais e pós-processamento) |
| TS | `src/scene/world/` | Quarto, cidade, céu, texturas procedurais |
| TS | `src/scene/lighting.ts`, `daycycle.ts` | Estados Dia / Anoitecer / Noite pela hora real |
| React | `src/ui/` | Navegação, painel, player, telas |

Os módulos de `src/music/` não importam React nem Three.js: são testados isoladamente.

## Persistência

Tabelas: `tracks` (curtidas e metadados do YouTube, classificação, revisão manual), `track_attributes` (valor, origem, confiança, validação; vários estilos por faixa), `plays` (histórico; `from_liked` é decidido pelo banco), `settings`, `queue_state`, `sync_runs`, `search_cache`.

Dados em `%APPDATA%\app.avm.player\avm.sqlite`; backups em `backups\`. Um like removido marca a faixa como não curtida (`liked = 0`) sem apagar histórico.

## Pipeline PS1 (sempre ativo)

1. Cena renderizada num alvo de ~240 linhas, com **escala inteira** em relação à janela (pixels uniformes em qualquer resolução).
2. **Vertex snapping** no vertex shader, na grade da resolução interna.
3. **Mapeamento de textura afim** (sem correção de perspectiva); superfícies grandes são subdivididas, como nos jogos da época.
4. Texturas procedurais de 16 a 128 px, filtro *nearest*, sem mipmaps.
5. **Iluminação por vértice** (Gouraud) e neblina por vértice. A luz do sol só entra no quarto se o raio sai por uma face de vidro (teste analítico por vértice).
6. Pós-processamento: cor em **15 bits (5-5-5)** com **dithering Bayer 4×4**.
7. A interface React fica fora do pipeline e continua nítida. O vídeo do YouTube não passa pelo filtro (as regras proíbem modificar o player).

## Ciclo do dia e iluminação

- `daycycle.ts` converte a hora local em pesos dos três estados, que sempre somam 1. Os horários de início são configuráveis (padrão 07:00 / 17:30 / 19:00) e formam um ciclo de 24 h, então um período pode atravessar a meia-noite.
  - Cada estado está completo no seu horário; a rampa (até 45 min) termina nele.
  - No amanhecer entra um toque dos tons do anoitecer.
- **Modo automático ou manual** (Dia, Anoitecer ou Noite fixos). O motor aproxima suavemente os pesos atuais dos pesos-alvo (constante de ~1,4 s), então nenhuma troca dá salto.
- **Interruptor da luz artificial** (`lights`): controla só a luminária, o neon interno, a fita de LED, o brilho da bancada e a parte da luz ambiente que é rebatida das lâmpadas.
  - Céu, sol, cidade e a luz que entra pela janela seguem só o horário.
  - Aparelhos (TV, terminal, LEDs da vitrola) continuam acesos.
- Tudo é persistido nas configurações: `env.mode`, `env.schedule` e `env.lights`.

## TV CRT como tela do player

- Existe **um único** player oficial do YouTube (IFrame API). Ele é criado uma vez e nunca é movido no DOM, porque mover um iframe faz ele recarregar.
- A cena calcula, a cada quadro, o quadrilátero da tela da CRT em pixels. O elemento do player recebe um `matrix3d` (homografia) que leva o retângulo dele exatamente aos 4 cantos da tela em perspectiva. Posição, rotação, perspectiva, dimensões e proporção coincidem.
  - A curvatura do vidro não é reproduzida (CSS não curva um iframe); os cantos são levemente arredondados.
- **Regras do YouTube**: o player precisa de pelo menos 200×200 px visíveis e de nada por cima.
  - A TV ficou maior (fator 1,55, uma CRT de ~25") e a câmera passou a ter dois extremos: o quarto inteiro e perto da TV.
  - `framing.ts` escolhe a menor aproximação em que a tela tem ≥ 212 px no menor lado **e** fica inteira na área livre (fora da navegação, do painel aberto e da barra).
  - Em monitores grandes a câmera fica no quarto inteiro. Em janelas pequenas ela se aproxima só o necessário.
  - O centro óptico da câmera é deslocado para o meio da área livre, para o quarto não ficar escondido atrás do painel.
  - Se nem a aproximação máxima couber (janela minúscula), o player fica no tamanho mínimo, centrado sobre a TV. Ele nunca fica abaixo do exigido.
- O player não passa pelo filtro PS1, não é capturado nem vira textura, e mantém os controles e a marca do YouTube.
- Sem vídeo carregado, o player fica invisível e a TV 3D mostra a tela desligada, com chiado discreto.

## Modo Quarto

- É a mesma aplicação: a cena, o player e a sessão de reprodução continuam os mesmos. A interface (navegação, painel e barra) simplesmente não é renderizada.
- Usa a tela cheia do Tauri, que no Windows é **sem bordas** e cobre a barra de tarefas no monitor da janela (não é "maximizar").
  - O monitor pode ser escolhido nas configurações (`setFullscreenOnMonitor`).
  - Ao sair, a janela volta ao tamanho e à posição anteriores.
- Para sair: Esc, F11/Q, ou duplo clique no quarto (alternativa sem teclado).
  - Depois de um clique no player do YouTube, o foco volta ao AVM, para que os atalhos continuem funcionando.
  - O cursor some quando fica parado.
- O plugin de estado da janela não grava a tela cheia. O app só abre no Modo Quarto se a opção "Abrir já no Modo Quarto" estiver marcada.


