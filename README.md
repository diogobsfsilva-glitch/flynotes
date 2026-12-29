# FlyNotes

**[English](#english)** · **[Português](#o-que-faz)**

**As suas notas, tarefas e documentos em todo o lado — no computador e no telemóvel, mesmo sem internet.**

A FlyNotes é uma aplicação de notas pessoal, de código aberto e **totalmente gratuita**, inspirada no Evernote e pensada para uma só pessoa. Instala-se num servidor seu (também gratuito) e os dados ficam consigo: não há subscrições, versões pagas, publicidade nem contas de terceiros.

![FlyNotes no computador](docs/screenshots/pc-nota.png)

<p align="center">
  <img src="docs/screenshots/telemovel-inicio.png" width="24%" alt="Página inicial no telemóvel">
  <img src="docs/screenshots/telemovel-notas.png" width="24%" alt="Lista de notas no telemóvel">
  <img src="docs/screenshots/telemovel-nota.png" width="24%" alt="Nota com imagem no telemóvel">
  <img src="docs/screenshots/telemovel-tarefas.png" width="24%" alt="Tarefas no telemóvel">
</p>

## O que faz

- **Notas com editor completo** — títulos, listas, caixas de verificação, tabelas, realce, cores, código, ligações entre notas, datas, modelos prontos a usar. Escreva `/` para inserir qualquer coisa sem ir aos menus: caixas de destaque, secções que abrem e fecham, quebras de página. As tabelas largas podem ter colunas fixas e as imagens podem ter texto à volta.
- **Anexos dentro da nota** — imagens, PDF, vídeo, gravações de voz e ficheiros, com tamanho ajustável. O texto de PDF e de imagens digitalizadas fica pesquisável. Pode juntar, separar, reordenar e rodar as páginas dos PDF sem sair da nota. As listas usam miniaturas leves, para abrirem depressa no telemóvel.
- **Anotar imagens e PDF, desenhos à mão** — caneta, marcador, setas, formas, texto, borracha e recorte de imagens. O original fica sempre guardado e as anotações podem ser mudadas mais tarde.
- **Cálculos nas tabelas, fórmulas e índice** — somar, multiplicar ou fazer a média de colunas e linhas, com o resultado a atualizar-se sozinho (e a respeitar o filtro); fórmulas em LaTeX; índice da nota com um toque; emojis ao escrever `:` e uma palavra.
- **Nota diária** — uma nota nova por dia, no caderno e com o modelo que escolher. Também pode escolher o tipo de letra das notas e uma vista compacta.
- **Organização** — cadernos agrupados em stacks, etiquetas com cores e hierarquia (tabela, grupos, filtros e edição em lote), atalhos, notas fixadas, arrastar e largar (também no telemóvel).
- **Pesquisa** — instantânea, sem acentos, com operadores como `tag:`, `notebook:`, `intitle:`, `todo:`, `created:`.
- **Tarefas, lembretes e calendário** — com prazos, prioridades, repetição, eventos repetidos (diários, semanais, mensais e anuais), notificações no telemóvel e ligação a calendários Google/Outlook/iCloud (leitura).
- **Funciona offline** — escreve sem rede e sincroniza quando a ligação voltar; edições em conflito ficam guardadas numa cópia.
- **Claude e Cursor** — pode fazer perguntas ao Claude, ao Claude Code ou ao Cursor sobre as suas notas, tarefas e agenda. Só leitura, com um código que pode revogar a qualquer momento (servidor MCP incluído).
- **Web Clipper** — extensão para Chrome e Edge que guarda artigos, páginas, seleções e capturas de ecrã. As imagens das páginas ficam guardadas na FlyNotes, mesmo que o site as apague.
- **Importação do Evernote** — ficheiros `.enex`, com anexos, etiquetas e datas. Exporta para ENEX, Markdown, HTML e PDF.
- **Segurança** — password, Face ID / impressão digital (passkeys), notas encriptadas com frase-passe, cópias de segurança diárias com restauro.
- **Aspeto** — modo claro e escuro, 13 cores, 4 estilos de barra lateral.

<details>
<summary><b>Mais capturas de ecrã</b></summary>

| Página inicial | Tarefas |
|---|---|
| ![Página inicial](docs/screenshots/pc-inicio.png) | ![Tarefas](docs/screenshots/pc-tarefas.png) |

| Calendário | Pesquisa |
|---|---|
| ![Calendário](docs/screenshots/pc-calendario.png) | ![Pesquisa](docs/screenshots/pc-pesquisa.png) |

| Modo escuro | Modo escuro no telemóvel |
|---|---|
| ![Nota com imagem em modo escuro](docs/screenshots/pc-nota-imagem-escuro.png) | <img src="docs/screenshots/telemovel-escuro.png" width="300" alt="Modo escuro no telemóvel"> |

</details>

## Instalar

Há três formas, todas gratuitas.

| | 1. Instalador (o mais simples) | 2. Na nuvem | 3. Manual |
|---|---|---|---|
| Para quem | Quem quer usar no computador | Quem quer usar no computador **e** no telemóvel | Quem programa |
| Telemóvel | Só na mesma rede Wi-Fi, com o computador ligado | Sim, em qualquer lugar, como app | Só na mesma rede Wi-Fi |
| Precisa de | Nada | Conta no GitHub e na Vercel | Node.js |
| Tempo | ~2 minutos | ~10 minutos | ~5 minutos |

### 1. Instalador para Windows e Mac

| Sistema | Descarregar |
|---|---|
| **Windows** 10 e 11 | [FlyNotes-Setup.exe](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Setup.exe) |
| **Mac** com chip Apple (M1, M2, M3, M4…) | [FlyNotes-Mac-arm64.dmg](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-arm64.dmg) |
| **Mac** com processador Intel | [FlyNotes-Mac-x64.dmg](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-x64.dmg) |
| **Linux** | [FlyNotes-Linux.AppImage](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Linux.AppImage) |

Todas as versões estão na página [Releases](https://github.com/diogobsfsilva-glitch/flynotes/releases).

- **Windows:** abra o ficheiro. Se aparecer "O Windows protegeu o seu PC", clique em **Mais informações → Executar mesmo assim**.
- **Mac:** abra o `.dmg` e arraste a FlyNotes para **Aplicações**. Na primeira vez, o Mac avisa que não consegue verificar a aplicação: vá a **Definições do Sistema → Privacidade e segurança**, desça até à FlyNotes e clique em **Abrir mesmo assim**.

Os avisos aparecem porque a FlyNotes é gratuita e não tem um certificado pago da Microsoft ou da Apple. A aplicação abre já com sessão iniciada e guarda as notas no próprio computador. Se tiver a FlyNotes na nuvem, **Ajuda → Ligar à minha FlyNotes na nuvem…** mostra aqui as mesmas notas.

### 2. Na nuvem, com um clique

[![Instalar na Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdiogobsfsilva-glitch%2Fflynotes&project-name=flynotes&repository-name=flynotes&env=FLYNOTES_PASSWORD%2CSESSION_SECRET&envDescription=FLYNOTES_PASSWORD%3A%20a%20password%20para%20entrar%20na%20aplica%C3%A7%C3%A3o.%20SESSION_SECRET%3A%20um%20texto%20aleat%C3%B3rio%20longo%20%2840%20ou%20mais%20caracteres%29.&envLink=https%3A%2F%2Fgithub.com%2Fdiogobsfsilva-glitch%2Fflynotes%2Fblob%2Fmain%2Fdocs%2FINSTALAR.md&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%2C%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

1. Clique no botão acima e entre com a sua conta do GitHub (crie uma se não tiver).
2. A Vercel pede para criar a **base de dados (Neon)** e o **armazenamento de ficheiros (Blob)** — aceite os dois, no plano gratuito.
3. Preencha as duas variáveis:
   - `FLYNOTES_PASSWORD` — a password com que vai entrar na aplicação;
   - `SESSION_SECRET` — um texto aleatório longo (40 ou mais caracteres; pode bater no teclado ao acaso).
4. Clique em **Deploy**. Passado um minuto tem o seu endereço, do género `https://flynotes-xxxx.vercel.app`.

Depois instale no telemóvel e no computador como se fosse uma app — veja o [guia de instalação](docs/INSTALAR.md), que explica cada passo com mais detalhe, incluindo o iPhone, o Android, o Windows e o Mac.

### 3. Manual (com Node.js)

1. Instale o [Node.js](https://nodejs.org) (versão LTS, 22 ou superior).
2. Descarregue este repositório: botão verde **Code → Download ZIP**, e extraia para uma pasta.
3. Abra a pasta e faça duplo clique em:
   - **Windows:** `iniciar.bat`
   - **Mac:** `iniciar.command`

Na primeira vez a instalação demora alguns minutos. No fim abre-se o navegador em `http://localhost:5173` e a janela preta mostra a **password criada para si**. Os dados ficam na pasta `.data`.

Quem preferir a linha de comandos:

```bash
npm install
npm start
```

## Documentação

- **[Guia de instalação passo a passo](docs/INSTALAR.md)** — nuvem, computador, telemóvel, Web Clipper, atualizações e resolução de problemas.
- [`.env.example`](.env.example) — todas as opções de configuração.

## Como está feita

- **Aplicação:** React, Vite e TipTap. Os dados vivem primeiro no dispositivo (IndexedDB) e sincronizam com o servidor.
- **Servidor:** funções Node em `api/` (Vercel) ou o servidor local em `server/dev.ts`.
- **Dados:** Postgres (Neon na nuvem; PGlite embutido na instalação local). Anexos no Vercel Blob privado ou em ficheiros locais.
- **Um utilizador por instalação.** Cada pessoa cria a sua própria instalação; não há partilha nem trabalho em equipa.

Para desenvolver: `npm run dev` (recarrega ao editar) e `npm run typecheck`.

## Privacidade e segurança

- Os dados ficam na base de dados e no armazenamento da **sua** conta. Ninguém além de si lhes acede.
- A aplicação está protegida por password; 5 tentativas erradas bloqueiam o acesso durante 15 minutos.
- Escolha uma password forte e nunca partilhe o ficheiro `.env` nem as variáveis da Vercel.
- A ligação ao Claude e ao Cursor é opcional e só lê. O que for lido é enviado à empresa dessa aplicação; o conteúdo das notas encriptadas fica de fora.
- As notas encriptadas usam AES-256; se esquecer a frase-passe, o conteúdo não pode ser recuperado.

## Apoiar o projeto

A FlyNotes é gratuita e vai continuar a ser. Se lhe for útil e quiser ajudar a manter o desenvolvimento, pode contribuir com o valor que entender — é totalmente opcional.

[![Apoiar no Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/dfs78035)

## Licença e avisos

Distribuída sob a [licença MIT](LICENSE): pode usar, alterar e redistribuir livremente, sem garantias.

A FlyNotes é um projeto independente. **Não tem qualquer ligação à Evernote Corporation**; "Evernote" é uma marca do respetivo titular, referida apenas para indicar a compatibilidade de importação de ficheiros `.enex`. A extensão inclui o [Readability.js](extension/THIRD-PARTY.md) (licença Apache 2.0). A lista de emojis vem do [Emojibase](https://emojibase.dev) (licença MIT).

---

## English

**FlyNotes is a free, open-source personal note-taking app inspired by Evernote.** It runs on your computer and your phone, works offline, and keeps your data in an account that belongs to you.

**It costs nothing.** There is no subscription, no paid tier, no ads and no tracking. You host your own copy, and the free plans of Vercel (hosting) and Neon (database) are more than enough for personal use — or you can run it entirely on your own computer.

### What it does

- **Rich notes** — headings, lists, checklists, tables, highlights, colours, code blocks, links between notes, dates and 70+ ready-made templates.
- **Attachments inside the note** — images, PDFs, video, voice recordings and files, all resizable. Text inside PDFs and scanned images becomes searchable.
- **Annotate images and PDFs, freehand drawings** — pen, highlighter, arrows, shapes, text, eraser and image cropping. The original is always kept and annotations stay editable.
- **Table calculations, formulas and table of contents** — sum, multiply or average columns and rows with results that update themselves (and respect the filter); LaTeX formulas; an in-note table of contents; emoji by typing `:` and a (Portuguese) word.
- **Daily note** — a new note every day, in the notebook and with the template you choose. Default note font and a compact view too.
- **Organisation** — notebooks grouped into stacks, coloured and nested tags (table, groups, filters and bulk editing), shortcuts, pinned notes, drag and drop (on phones too).
- **Search** — instant, accent-insensitive, with Evernote-style operators such as `tag:`, `notebook:`, `intitle:`, `todo:` and `created:`.
- **Tasks, reminders and calendar** — due dates, priorities, recurrence, push notifications, and read-only Google / Outlook / iCloud calendar feeds.
- **Offline first** — write without a connection and sync later; conflicting edits are kept as a separate copy, never lost.
- **Claude and Cursor** — ask Claude, Claude Code or Cursor about your notes, tasks and agenda. Read-only, with a code you can revoke at any time (built-in MCP server).
- **Web Clipper** — a Chrome and Edge extension that saves articles, full pages, selections, bookmarks and screenshots.
- **Evernote import** — `.enex` files with attachments, tags and dates. Exports to ENEX, Markdown, HTML and PDF.
- **Security** — password, Face ID / fingerprint (passkeys), per-note encryption, daily backups with restore.
- **Look and feel** — light and dark mode, 13 accent colours, 4 sidebar styles.

### Install

| | 1. Installer (simplest) | 2. In the cloud | 3. Manual |
|---|---|---|---|
| Works on your phone | Same Wi-Fi only, computer on | Yes, anywhere, as an app | Same Wi-Fi only |
| You need | Nothing | A GitHub and a Vercel account | Node.js 22+ |

**1. Installer** — download for [Windows](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Setup.exe), [Mac with Apple chip](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-arm64.dmg), [Mac with Intel](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-x64.dmg) or [Linux](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Linux.AppImage). The installers are not code-signed, so Windows shows "Windows protected your PC" (click *More info → Run anyway*) and macOS asks you to allow the app in *System Settings → Privacy & Security → Open Anyway*.

**2. In the cloud** — click the **Instalar na Vercel** button in the [Instalar](#instalar) section above. Accept the Neon database and the private Blob store (both on the free plan), set `FLYNOTES_PASSWORD` (the password you will sign in with) and `SESSION_SECRET` (any long random text), then press **Deploy**. Open your new address on your phone and choose *Add to Home Screen* (Safari on iPhone, Chrome on Android).

**3. Manual** — install [Node.js](https://nodejs.org) (LTS), download this repository (**Code → Download ZIP**), extract it and double-click `iniciar.bat` (Windows) or `iniciar.command` (Mac). The first start prints a password generated for you. From a terminal: `npm install && npm start`.

The interface and the [step-by-step guide](docs/INSTALAR.md) are in Portuguese (Portugal); browser translation handles the guide well.

### Support the project

FlyNotes is free and will stay free. If you find it useful and would like to help keep development going, you can contribute any amount you like — entirely optional.

[![Support on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/dfs78035)

### Good to know

- **One user per installation.** Everyone runs their own copy; there is no sharing or team features.
- **Your data stays yours** — it lives in your own database and storage, and nobody else can read it.
- **Licence:** [MIT](LICENSE) — use, modify and redistribute freely, with no warranty.
- **Not affiliated with Evernote.** FlyNotes is an independent project. "Evernote" is a trademark of its owner and is mentioned only to describe where the idea came from and the `.enex` import format.
