# AVM

Aplicativo desktop de música para Windows. Um quarto cyberpunk 3D num andar muito alto, renderizado com estética de PlayStation 1 (filtro permanente), e um sistema musical que aprende seus gostos **somente** a partir das músicas que você curtiu no YouTube e do que você ouve dentro do AVM.

- Arquitetura: [docs/ARQUITETURA.md](docs/ARQUITETURA.md)
- Integrações (YouTube, Google OAuth, MusicBrainz) e configuração da conta: [docs/INTEGRACOES.md](docs/INTEGRACOES.md)
- Algoritmo de afinidade: [docs/AFINIDADE.md](docs/AFINIDADE.md)

## Desenvolvimento

Requisitos: Node 22, Rust estável, e no Windows o WebView2 (já incluso no Windows 11).

```bash
npm ci
npm test            # motor musical, identificação, ciclo do dia (Vitest)
npm run test:rust   # banco, sincronização, OAuth, YouTube, MusicBrainz (cargo test)
npx tauri dev       # app em modo desenvolvimento
npx tauri build     # instaladores NSIS (.exe) e MSI
```

O GitHub Actions (`.github/workflows/build.yml`) roda todos os testes e gera, num runner Windows, o instalador NSIS, o MSI e a versão portátil (.zip).

## Capturas da cena

`capture.html` + `tools/capture.ts` renderizam a cena em horários fixos (dia, anoitecer, noite) para capturas e testes visuais.
