# Leonida — progresso do GTA 6

App (PWA) para acompanhar o caminho até a platina no GTA 6: mapa de Leonida, checklists,
database, comparador, tier list e garagem. Cada amigo entra com a conta Google ou com email e senha, e tem o
próprio progresso. Não depende de nenhum outro sistema.

```
gta6/
├─ web/              app React + Vite (front) + regras do Firestore + config do Firebase
└─ gta6-extractor/   baixa os dados do MetaForge e gera web/public/gta6/*.json
```

> Os dados do jogo (`gta6-extractor/data/` e `web/public/gta6/*.json`) não ficam no
> repositório: são extraídos do MetaForge para uso pessoal. Gere-os antes de rodar o app
> (veja "Atualizar os dados do jogo"). Chaves do Firebase ficam só em `web/.env.local`.

## Rodar no computador

```bash
cd gta6-extractor && npm install && npm run extract && npm run build:web && cd ..
cd web
npm install
npm run emulators                       # Auth + Firestore locais (terminal 1)
npm run dev                             # app em http://localhost:5173 (terminal 2)
```

Sem `.env.local` o app usa os emuladores. No emulador o "Entrar com Google" abre uma
tela de conta falsa, então dá para testar com várias contas.

## Colocar no ar (uma vez)

1. Crie um projeto em https://console.firebase.google.com (plano gratuito Spark basta).
2. **Authentication** → Sign-in method → ative **Google**.
3. **Firestore Database** → criar (modo produção, região `southamerica-east1`).
4. **Configurações do projeto** → Seus apps → adicionar app **Web** → copie os valores
   para `web/.env.local` (modelo em `web/.env.example`).
5. Copie `web/.firebaserc.example` para `web/.firebaserc` e troque `demo-gta6` pelo id do projeto.
6. Publicar:
   ```bash
   cd web
   npx firebase login
   npm run deploy
   ```
   Importante: deixe `VITE_FIREBASE_AUTH_DOMAIN` igual ao endereço onde o app abre
   (ex.: `seu-projeto.web.app` ou o domínio próprio). No app instalado no iPhone o login
   é por redirecionamento, e ele só funciona com o app e o login no mesmo domínio.
7. Domínio próprio (opcional): Hosting → Adicionar domínio personalizado (ex.: `gta.seudominio.com`)
   e, depois, inclua esse domínio em Authentication → Settings → Authorized domains.

## Trazer o progresso antigo

No Fin: GTA 6 → Progresso → **Exportar progresso (backup)** (fim da página). No app novo,
foto da conta → **Importar progresso**. Importar soma ao que já está marcado.

## Atualizar os dados do jogo

```bash
cd gta6-extractor
npm install
npm run extract && npm run build:web
cd ../web && npm run deploy
```

## Pendente

- Avisos automáticos de patch: o app lê `meta/gta6_feed` no Firestore, mas ainda não há
  um vigia gravando esse documento (antes era uma Cloud Function agendada do Fin).
