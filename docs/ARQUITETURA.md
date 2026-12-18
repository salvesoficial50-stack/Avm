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

## Ciclo do dia

`daycycle.ts` converte a hora local em pesos dos três estados (somam 1, transições suaves de ~45 min). `lighting.ts` mistura céu, neblina, sol, ambiente interno, janelas da cidade, letreiros, ruas, luminária, LEDs e a luz da cidade que entra pela janela.
