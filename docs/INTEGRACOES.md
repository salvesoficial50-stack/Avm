# Integrações do AVM

## 1. YouTube Data API v3 (somente leitura)

**Escopo OAuth único:** `https://www.googleapis.com/auth/youtube.readonly`. O AVM nunca altera nem remove likes.

| Uso | Método | Custo de cota |
|---|---|---:|
| ID da playlist de curtidas | `channels.list?mine=true&part=contentDetails` → `relatedPlaylists.likes` | 1 |
| Ler as curtidas (50 por página) | `playlistItems.list` | 1 por página |
| Metadados (50 por chamada) | `videos.list?part=snippet,contentDetails,topicDetails,status` | 1 por chamada |
| Pesquisa geral | `search.list?type=video&videoEmbeddable=true` (opcional `videoCategoryId=10`) | 100 (balde próprio desde jun/2026) |

Uma sincronização de 2 000 curtidas custa ~81 unidades (cota padrão: 10 000/dia). A pesquisa fica limitada a ~100 buscas novas por dia; resultados repetidos vêm do cache local (6 h).

### Sincronização
Cada sincronização lê a playlist de curtidas inteira e aplica um retrato completo: insere novas, atualiza metadados, marca como não curtidas as que sumiram (sem apagar histórico), devolve as que voltaram a ser curtidas e nunca duplica. Roda ao abrir o app (se a última tiver mais de 30 min) e a cada 30 min.

### Limitações conhecidas
- A API não diz se o like foi dado no YouTube ou no YouTube Music: a playlist de curtidas é a mesma.
- Vídeos privados ou removidos continuam na playlist mas não voltam em `videos.list`: o AVM os marca como **indisponíveis**.
- Contas sem canal do YouTube não expõem a playlist de curtidas pela API (o AVM avisa).
- Não há notificação de mudanças: a detecção é por sincronização periódica.

## 2. Música × vídeo
Sinais usados (`src/music/classify.ts`): descrição "Provided to YouTube by" (faixa oficial automática, com álbum e data), canal "Artista - Topic", canal VEVO, categoria 10 (Música), tópicos musicais (`topicDetails`), formato "Artista - Música", marcadores ("Official Video", "Lyric"…), duração, confirmação no MusicBrainz; sinais negativos: podcast, entrevista, gameplay, react, tutorial, categorias Jogos/Notícias/Educação, duração > 30 min sem padrão de álbum.

Classes: **música (alta confiança)** ≥ 85%, **música provável** ≥ 60%, **não musical** ≤ 25% com evidência negativa, **não identificado** no resto. Só a primeira entra automaticamente na base de recomendações; as outras ficam em "Curtidas para revisar", onde você confirma manualmente.

## 3. Reprodução: player oficial do YouTube (IFrame Player API)
Regras seguidas (YouTube API Services, *Required Minimum Functionality*):
- Player sempre visível, com pelo menos 200×200 px, sem nada sobreposto e sem modificar o player.
- Áudio e vídeo não são separados; nada toca com o player escondido.
- O cliente se identifica com `Referer` HTTPS: o AVM roda em `https://tauri.localhost` (`useHttpsScheme`) e passa `origin` ao player.
- Vídeos cujo dono proíbe incorporação (erros 101/150/152) mostram o aviso "O dono do vídeo não permite reprodução fora do YouTube" e o AVM pula para a próxima.

**A validar no Windows:** o erro 153 (Referer ausente) aparece em alguns WebViews. Se ocorrer no WebView2, o próximo passo é definir o `Referer` explicitamente nas requisições do player.

## 4. MusicBrainz
Base aberta e colaborativa (https://musicbrainz.org). Uso: busca de gravação por artista + título, só aceita resultado com pontuação ≥ 90, artista e título coincidentes; depois lê artistas (principal/convidado), álbum original (prefere lançamento oficial do tipo Álbum, sem coletânea/ao vivo), ano do primeiro lançamento e gêneros votados pela comunidade. Sem gêneros na gravação, usa os do artista com confiança menor. Respeita 1 requisição/s e envia User-Agent do aplicativo.

Cada atributo é salvo com **valor, origem, confiança e estado de validação**.

## 5. Login com o Google: configuração da sua conta (uma vez)

O AVM é um app pessoal; o login usa um cliente OAuth **seu**, no seu projeto do Google Cloud.

1. Acesse https://console.cloud.google.com/ e crie um projeto (ex.: "AVM").
2. Em **APIs e serviços → Biblioteca**, ative a **YouTube Data API v3**.
3. Em **Google Auth Platform → Branding**, preencha nome do app ("AVM"), e-mail de suporte e e-mail de contato. Tipo de público: **Externo**.
4. Em **Google Auth Platform → Público-alvo**, adicione o seu e-mail como **usuário de teste**.
5. Em **Google Auth Platform → Acesso a dados**, adicione o escopo `.../auth/youtube.readonly`.
6. Em **Google Auth Platform → Clientes → Criar cliente**, escolha **App para computador**. Copie o **Client ID** e o **Client secret**.
7. No AVM: **Configurações → Conta do YouTube**, cole os dois valores e clique em **Conectar**. O navegador abrirá a autorização do Google; como o app não é verificado, o Google mostra um aviso, que é esperado para um app pessoal.

**Modo Teste × Em produção:** com o app em modo **Teste**, o Google expira o login a cada **7 dias** e o AVM pede "Reconectar". Para evitar isso, em **Público-alvo** clique em **Publicar app** (fica "Em produção", sem verificação, usado só por você). Há relatos de o botão exigir que os campos de site e política de privacidade estejam preenchidos.

### Segurança
- Refresh token e client secret: só no Cofre de Credenciais do Windows.
- Access token: só em memória.
- Nenhum token em logs, no banco ou na interface. "Desconectar" revoga o token no Google e apaga o cofre.
