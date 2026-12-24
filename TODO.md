# Roadmap — Cine Vault Hub

- [x] **Fase 0 — Scaffold & Infraestrutura**
  - [x] Estrutura de pastas da vault (`Filmes/`, `Series/`, `Animes/`, `Listas/`, `assets/`)
  - [x] Scaffold TypeScript + React 18 + esbuild + GitHub Actions (BRAT)
  - [x] `i18n` (`pt-BR` / `en`) + multi-moeda + testes de higiene e schema
- [x] **Fase 1 — Núcleo de Dados, Biblioteca & Vitrine (`v0.1.0`)**
  - [x] Indexador do vault (`vaultIndex.ts`) e escritor seguro (`mediaWriter.ts`)
  - [x] Vitrine Storefront (Hero, Em Andamento, Pódio Top 5, Painel Duplo, Descoberta)
  - [x] Biblioteca (Dock 2 níveis, 3 modos de visualização, filtros e ordenação)
  - [x] Ficha Studio (Visualização/Edição, escala dupla de nota, mídia física/gastos, Caderno Vivo)
  - [x] Configurações completas (6 abas + preview ao vivo + backup/exportação)
- [x] **Fase 2 — Importador Letterboxd + TMDB API (`v0.2.0`)**
  - [x] Parser completo dos CSVs/ZIP do Letterboxd com preview e deduplicação
  - [x] Provedor TMDB (busca unificada, pôsteres/backdrops locais, temporadas e streaming BR)
- [x] **Fase 3 — Diário de Rewatches, Séries & Listas Curadas (`v0.3.0`)**
  - [x] Aba Diário cronológico com registro rápido de sessões/rewatches
  - [x] Progresso rápido de episódios (`+1 ep`) e banner de Franquia/Saga
  - [x] Listas Curadas / Prateleiras & Rankings com Drag & Drop
- [x] **Fase 4 — Triagem Rápida, Retrospectiva Anual & Analytics v2 (`v0.4.0`)**
  - [x] Triagem Flashcard (`1`–`9`) + Lote com pilha de Desfazer (`Ctrl+Z`)
  - [x] Retrospectiva Anual (Wrapped) exportável para `.md`
  - [x] Analytics v2 (4 abas clicáveis)
  - [x] Opção de marcar **No Cinema** (ex.: sessão vista no cinema / IMAX / sala) nas obras e no Diário, com badge dedicado e contagem de idas ao cinema
- [x] **Revisão Final — Polimento de Telas & Gráfico de Conexões (`v1.0.0`)**
  - [x] **Analytics v2** (escopo Assistidos/Acervo, histograma 10 barras `½★–5★`, décadas/25 anos, Top Elenco + mini-pôsteres, Marcos e CSS blindado)
  - [x] **Retrospectiva Anual / Wrapped v2** (média decimal + delta histórico, ingresso largo *Na Telona*, 12 meses alinhados, Abertura & Fechamento, 10 barras e Recordes 3×2)
  - [x] **Vitrine (Home)** — revisão visual (Hero cinematográfico, *Em Andamento*, *Pódio Top 5*, painel duplo e descoberta)
  - [x] **Biblioteca** — revisão visual (Dock 2 níveis, filtros estendidos, cards e 3 modos de grade)
  - [x] **Diário** — revisão visual (Bento heatmap, linha do tempo, calendário e mural)
  - [x] **Listas Curadas** — revisão visual (galeria, pódio, prateleira e editorial)
  - [x] **Triagem Rápida** — revisão visual (Flashcard `1`–`9` e tabela em lote)
  - [x] **Ficha Studio (`MediaDetailModal`)** — revisão final de alinhamento e UX
  - [x] **Seletor de Capas e Banners (TMDB Images)** — manter o download padrão ao criar a nota e permitir trocar pôster (`poster`) e banner (`backdrop`) depois pela Ficha Studio via `/{movie|tv}/{id}/images` (filtros de idioma/sem texto, preview em grade e substituição segura no vault)
  - [x] **Pente fino nos Modais Auxiliares & Configurações** — revisão rápida de `AddMediaModal`, `LetterboxdImportModal`, `TmdbSyncPopover` e aba de Configurações (`SettingsTab`), além de opção segura de excluir nota (lixeira) ao editar na Ficha Studio
  - [x] Evoluir o **Gráfico das Conexões** (integração nativa com o Gráfico do Obsidian: geração automática de hubs MOC em `Conexoes/Generos/` e `Conexoes/Franquias/` sem alterar as notas de mídia, paleta de cores em `.obsidian/graph.json`, comando + Configurações → Dados para sincronizar e atalho **Gráfico Local** direto na Ficha Studio)

## Pós-`v1.0.0` — Evoluções Futuras (Backlog)
- [ ] **Sincronização automática do Gráfico do Obsidian** (atualizar hubs em `Conexoes/` automaticamente ao criar/editar obras)
- [ ] **Opção de notas-hub para Estúdios / Décadas** no sincronizador do Gráfico do Obsidian
