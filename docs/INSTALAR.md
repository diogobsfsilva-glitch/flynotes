# Guia de instalação da FlyNotes

Este guia explica, passo a passo, como ter a sua própria FlyNotes a funcionar e como a instalar no computador e no telemóvel. Não é preciso saber programar.

**Índice**

1. [Escolher a forma de instalar](#1-escolher-a-forma-de-instalar)
2. [Opção A — Na nuvem (computador e telemóvel)](#2-opção-a--na-nuvem-computador-e-telemóvel)
3. [Opção B — Só no computador](#3-opção-b--só-no-computador)
4. [Instalar como aplicação no telemóvel](#4-instalar-como-aplicação-no-telemóvel)
5. [Instalar como aplicação no computador](#5-instalar-como-aplicação-no-computador)
6. [Primeiros passos](#6-primeiros-passos)
7. [Web Clipper (Chrome e Edge)](#7-web-clipper-chrome-e-edge)
8. [Opcional: notificações e lembretes ao minuto](#8-opcional-notificações-e-lembretes-ao-minuto)
   - [Opcional: anexos no Cloudflare R2 (10 GB grátis)](#opcional-anexos-no-cloudflare-r2-10-gb-grátis)
9. [Atualizar para uma versão nova](#9-atualizar-para-uma-versão-nova)
10. [Cópias de segurança](#10-cópias-de-segurança)
11. [Resolução de problemas](#11-resolução-de-problemas)

---

## 1. Escolher a forma de instalar

A FlyNotes é para **uma pessoa**: cada utilizador cria a sua própria instalação, com os seus dados.

- **Opção A — Na nuvem.** A aplicação fica num endereço na internet só seu. Funciona no computador e no telemóvel, em qualquer lugar, e pode ser instalada como app. É gratuita dentro dos planos gratuitos da Vercel (alojamento) e da Neon (base de dados), que chegam largamente para uso pessoal. **É a opção recomendada.**
- **Opção B — Só no computador.** Descarrega um instalador para Windows ou Mac e a FlyNotes funciona como qualquer outro programa, com os dados guardados nesse computador. É a forma mais rápida de começar, e serve para quem não quer nada na internet. O telemóvel só consegue aceder quando está na mesma rede Wi-Fi e o computador está ligado, e sem as funções de app (instalação, offline, notificações).

Pode começar pela opção B e passar mais tarde para a A: na aplicação de computador, use **Ajuda → Ligar à minha FlyNotes na nuvem…**, que leva para lá as notas que já tiver ([como fazer](#ligar-a-aplicação-de-computador-à-nuvem)).

---

## 2. Opção A — Na nuvem (computador e telemóvel)

### O que precisa
- Uma conta no [GitHub](https://github.com/signup) (gratuita).
- Uma conta na [Vercel](https://vercel.com/signup) — pode entrar com a conta do GitHub.

### Passos

1. **Abra a ligação de instalação:**
   [![Instalar na Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdiogobsfsilva-glitch%2Fflynotes&project-name=flynotes&repository-name=flynotes&env=FLYNOTES_PASSWORD%2CSESSION_SECRET&envDescription=FLYNOTES_PASSWORD%3A%20a%20password%20para%20entrar%20na%20aplica%C3%A7%C3%A3o.%20SESSION_SECRET%3A%20um%20texto%20aleat%C3%B3rio%20longo%20%2840%20ou%20mais%20caracteres%29.&envLink=https%3A%2F%2Fgithub.com%2Fdiogobsfsilva-glitch%2Fflynotes%2Fblob%2Fmain%2Fdocs%2FINSTALAR.md&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%2C%22protocol%22%3A%22storage%22%7D%2C%7B%22type%22%3A%22blob%22%2C%22access%22%3A%22private%22%7D%5D)

2. **Crie o repositório.** A Vercel propõe copiar a FlyNotes para a sua conta do GitHub. Deixe o nome `flynotes` e clique em **Create**. Pode deixar o repositório privado.

3. **Adicione o armazenamento.** Aparecem dois pedidos; aceite ambos com as opções predefinidas e o plano gratuito:
   - **Neon** — a base de dados onde ficam as notas;
   - **Blob** — onde ficam os anexos (deixe o acesso em *Private*).

4. **Preencha as variáveis:**
   - `FLYNOTES_PASSWORD` — a password para entrar. Use pelo menos 10 caracteres.
   - `SESSION_SECRET` — um texto aleatório com 40 ou mais caracteres. Não precisa de o decorar; pode escrever ao acaso.

5. Clique em **Deploy** e aguarde cerca de um minuto.

6. No fim, a Vercel mostra o endereço da sua FlyNotes (por exemplo `https://flynotes-abc123.vercel.app`). **Guarde-o nos favoritos.** Abra-o e entre com a password.

> **Se a página de entrada disser que falta a base de dados ou a password:** veja a [resolução de problemas](#11-resolução-de-problemas).

---

## 3. Opção B — Só no computador

### Com o instalador (recomendado)

Não precisa de instalar mais nada.

| Sistema | Descarregar |
|---|---|
| **Windows** 10 e 11 | [FlyNotes-Setup.exe](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Setup.exe) |
| **Mac** com chip Apple (M1, M2, M3, M4…) | [FlyNotes-Mac-arm64.dmg](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-arm64.dmg) |
| **Mac** com processador Intel | [FlyNotes-Mac-x64.dmg](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Mac-x64.dmg) |
| **Linux** | [FlyNotes-Linux.AppImage](https://github.com/diogobsfsilva-glitch/flynotes/releases/latest/download/FlyNotes-Linux.AppImage) |

Não sabe qual é o seu Mac? Menu  → **Acerca deste Mac**: se aparecer "Chip Apple M…", escolha o primeiro; se aparecer "Processador Intel", o segundo.

**Windows**

1. Abra o ficheiro `FlyNotes-Setup.exe` que descarregou.
2. Se aparecer **"O Windows protegeu o seu PC"**, clique em **Mais informações** → **Executar mesmo assim**.
3. A instalação demora alguns segundos e cria um atalho no ambiente de trabalho e no menu Iniciar.

**Mac**

1. Abra o ficheiro `.dmg` e arraste a **FlyNotes** para a pasta **Aplicações**.
2. Abra a FlyNotes a partir das Aplicações. Na primeira vez o Mac diz que não consegue verificar a aplicação: clique em **OK** (ou **Concluído**).
3. Vá a **Definições do Sistema → Privacidade e segurança**, desça até ao fim e clique em **Abrir mesmo assim** junto à FlyNotes. Confirme com a sua password do Mac.
4. Se o Mac disser que a aplicação **"está danificada"**, abra a app **Terminal**, escreva o comando abaixo e carregue em Enter. Depois abra a FlyNotes de novo.

   ```bash
   xattr -cr /Applications/FlyNotes.app
   ```

Os avisos do Windows e do Mac aparecem porque a FlyNotes é gratuita e não tem um certificado pago da Microsoft ou da Apple. Não significam que haja um problema.

**No dia a dia**

- A FlyNotes abre já com sessão iniciada; não precisa de password no computador.
- Na primeira vez mostra a **password criada para si**, que só é precisa para entrar a partir do telemóvel. Pode mudá-la em **Definições → Password**.
- **As notas ficam no computador.** Para ver a pasta: menu **Ajuda → Abrir a pasta dos dados**. Inclua-a nas suas cópias de segurança.
- Quando houver uma versão nova, a FlyNotes avisa. Também pode verificar em **Ajuda → Procurar atualizações**. Para atualizar, descarregue e instale por cima; as notas mantêm-se.

**Usar no telemóvel (na mesma rede Wi-Fi)**

1. No computador, menu **Telemóvel → Permitir acesso a partir do telemóvel**. A FlyNotes reinicia.
2. Menu **Telemóvel → Como ligar o telemóvel** mostra o endereço (por exemplo `http://192.168.1.20:47615`) e a password.
3. No telemóvel, ligado ao mesmo Wi-Fi, abra esse endereço no navegador e entre com a password.

O computador tem de estar ligado com a FlyNotes aberta. Se o Windows perguntar se permite o acesso à rede, escolha **Redes privadas**. Para usar o telemóvel em qualquer lugar, escolha a opção A.

### Ligar a aplicação de computador à nuvem

Se tem a FlyNotes na nuvem (opção A), a aplicação do Windows, Mac ou Linux pode mostrar as mesmas notas.

1. Menu **Ajuda → Ligar à minha FlyNotes na nuvem…**
2. Escreva o endereço que abre no navegador e a password da nuvem.
3. Se houver notas neste computador, escolha **Juntar às da nuvem** ou **Não juntar**.
4. Clique em **Reiniciar e abrir**.

- Juntar só acrescenta: nada da nuvem é alterado, as notas iguais não se repetem e as deste computador não são apagadas. As definições que ficam são as da nuvem. O bloco de rascunho entra como uma nota.
- Se a ligação falhar a meio, repita: o que já foi enviado não se repete.
- Depois da primeira sincronização, a aplicação também abre sem internet.
- Em instalações com o Vercel Blob (sem Cloudflare R2), os anexos com mais de 4 MB não são enviados; a aplicação diz quais são.
- Para voltar às notas deste computador: **Ajuda → Usar só neste computador…**

### Sem instalador (com Node.js)

Para quem prefere correr diretamente o código.

- Instale o [Node.js](https://nodejs.org) versão 22 ou superior. No site, descarregue a versão **LTS** e instale com as opções predefinidas.

**Windows**

1. Nesta página do GitHub, clique no botão verde **Code** → **Download ZIP**.
2. Na pasta **Transferências**, clique com o botão direito no ficheiro → **Extrair tudo**.
3. Mova a pasta extraída para um sítio definitivo, por exemplo **Documentos**.
4. Abra a pasta e faça duplo clique em **`iniciar.bat`**.
   - Se o Windows mostrar "O Windows protegeu o seu PC", clique em **Mais informações** → **Executar mesmo assim**.
5. Abre-se uma janela preta. Na primeira vez a instalação demora alguns minutos. Quando terminar, o navegador abre em `http://localhost:5173`.
6. A janela preta mostra a linha **"Foi criada uma password para si"**. Use-a para entrar.

**Mac**

1. Descarregue o ZIP como acima e faça duplo clique para extrair. Mova a pasta para **Documentos**.
2. Faça duplo clique em **`iniciar.command`**.
   - Se o macOS disser que o ficheiro não pode ser aberto: clique com o botão direito → **Abrir** → **Abrir**. Se continuar a recusar, abra a app **Terminal**, escreva `chmod +x ` (com o espaço), arraste o ficheiro para a janela e carregue em Enter; depois repita o duplo clique.
3. O resto é igual ao Windows.

**Usar no dia a dia (sem instalador)**

- A FlyNotes só funciona enquanto essa janela estiver aberta. Para a voltar a usar, faça de novo duplo clique no ficheiro `iniciar`.
- A password está no ficheiro `.env` dentro da pasta (é um ficheiro oculto). Pode mudá-la na aplicação, em **Definições → Password**.
- **As suas notas estão na pasta `.data`.** Não a apague, e inclua-a nas suas cópias de segurança.
- No telemóvel, ligado ao mesmo Wi-Fi, abra o endereço que a janela mostra em "Na mesma rede Wi-Fi" (por exemplo `http://192.168.1.20:5173`).

---

## 4. Instalar como aplicação no telemóvel

*Requer a opção A (endereço `https://`).*

### iPhone e iPad
1. Abra o endereço da sua FlyNotes no **Safari** (tem de ser o Safari).
2. Toque no botão **Partilhar** (o quadrado com a seta para cima).
3. Escolha **Adicionar ao ecrã principal** → **Adicionar**.
4. Abra a FlyNotes pelo novo ícone e entre com a password.

### Android
1. Abra o endereço no **Chrome**.
2. Toque nos três pontos **⋮** → **Instalar aplicação** (ou **Adicionar ao ecrã principal**).
3. Abra a FlyNotes pelo novo ícone.

### Entrar sem password no telemóvel
Depois de entrar, vá a **Mais → Definições → Entrar com Face ID / impressão digital** e registe o dispositivo. A partir daí entra com o rosto ou o dedo.

### Guardar a partir de outras aplicações
No Android, depois de instalada, a FlyNotes aparece no menu **Partilhar** de outras apps (ligações e texto). No iPhone, copie a ligação e use **+ → Recortar web**.

---

## 5. Instalar como aplicação no computador

Opcional, mas dá-lhe a FlyNotes numa janela própria, com ícone no ambiente de trabalho.

- **Chrome / Edge (Windows e Mac):** abra o endereço, clique no ícone de instalar na barra de endereço (um ecrã com uma seta) → **Instalar**. Ou menu **⋮ → Transmitir, guardar e partilhar → Instalar página como aplicação**.
- **Safari (Mac):** menu **Ficheiro → Adicionar à Dock**.

---

## 6. Primeiros passos

- **Criar uma nota:** botão verde **+ Nota** (no telemóvel, o **+** ao centro).
- **Organizar:** crie cadernos em **Cadernos → Nova stack / novo caderno**; arraste notas para um caderno ou para o Lixo. No telemóvel, faça um toque prolongado na nota e arraste-a até ao destino.
- **Importar do Evernote:** no Evernote, clique com o botão direito num caderno → **Exportar** → formato `.enex`. Na FlyNotes: **Ficheiro → Importar notas do Evernote (.enex)**.
- **Mudar as cores:** **Definições → Aspeto**.
- **Atalhos úteis:** `Ctrl+Alt+N` nova nota · `Ctrl+K` pesquisar · `Ctrl+P` ir para qualquer nota ou comando.

---

## 7. Web Clipper (Chrome e Edge)

Um botão no navegador para guardar páginas nas suas notas.

1. Na FlyNotes, abra **Definições → Web Clipper** e clique em **Descarregar a extensão**. Extraia o ZIP para uma pasta definitiva.
2. No navegador, abra `chrome://extensions` (no Edge: `edge://extensions`), ligue o **Modo de programador** e clique em **Carregar expandida** (ou *Load unpacked*). Escolha a pasta extraída — a que contém o ficheiro `manifest.json`.
3. De volta às Definições da FlyNotes, clique em **Gerar código de ligação** e copie-o.
4. Clique no ícone da extensão, cole o código e escolha **Ligar**.

Para guardar uma página: clique no ícone (ou `Alt+Shift+F`), escolha **Artigo**, **Página**, **Seleção**, **Marcador** ou **Captura**, o caderno e as etiquetas.

### Opcional: ligar ao Claude e ao Cursor

Permite fazer perguntas sobre as suas notas, tarefas e agenda. Estas aplicações só podem ler.

1. Na FlyNotes, abra **Definições → Claude e Cursor**, escolha a aplicação e clique em **Gerar código**.
2. Siga os passos que aparecem. O código só é mostrado uma vez.
3. Para desligar, clique em **Revogar** ao lado do código: deixa de funcionar de imediato.

O Claude (site e aplicação) só se liga a uma FlyNotes publicada na internet. Use a sua conta pessoal: num plano Team ou Enterprise, o conector ficaria disponível para toda a organização. Das notas encriptadas só se vê o título, nunca o conteúdo.

---

## 8. Opcional: notificações e lembretes ao minuto

*Só na opção A.*

**Notificações com a aplicação fechada**
1. Num computador com Node.js, corra `npx web-push generate-vapid-keys`. Obtém uma chave pública e uma privada.
2. Na Vercel: o seu projeto → **Settings → Environment Variables**. Acrescente `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (com o valor `mailto:` seguido do seu email).
3. Em **Deployments**, abra o menu **⋯** da publicação mais recente → **Redeploy**.
4. Na FlyNotes de cada dispositivo: **Definições → Notificações → Ativar**. No iPhone, só funciona na app instalada no ecrã principal.

**Lembretes à hora exata**
O plano gratuito da Vercel só permite uma tarefa automática por dia (faz a cópia de segurança e envia o resumo da manhã). Para os lembretes chegarem ao minuto:
1. Acrescente a variável `CRON_SECRET` (um texto aleatório) e faça *Redeploy*.
2. Num serviço gratuito como o [cron-job.org](https://cron-job.org), crie uma tarefa que abra, de minuto a minuto, o endereço
   `https://O-SEU-ENDEREÇO/api/cron?job=tick&key=O-SEU-CRON_SECRET`.

### Opcional: anexos no Cloudflare R2 (10 GB grátis)

*Só para a opção A (nuvem).* O armazenamento de ficheiros gratuito da Vercel (Blob) tem limites mensais baixos. Com muitas imagens e PDF (por exemplo, depois de importar notas do Evernote), a Vercel pode suspender o armazenamento e os anexos deixam de abrir. O Cloudflare R2 tem 10 GB gratuitos e não cobra as transferências.

1. **Crie uma conta** em [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) (gratuita).
2. No menu da esquerda, abra **R2 Object Storage** e ative o serviço. A Cloudflare pede um cartão ou PayPal, mas não cobra nada dentro do plano gratuito (10 GB de espaço e milhões de operações por mês).
3. Clique em **Create bucket**, dê o nome `flynotes` e deixe a localização automática. Clique em **Create bucket**.
4. **Permita os envios a partir da sua FlyNotes:** no bucket, abra **Settings → CORS Policy → Add CORS policy**, apague o que lá estiver e cole o texto abaixo, trocando o endereço pelo da sua FlyNotes. Guarde.

   ```json
   [
     {
       "AllowedOrigins": ["https://flynotes-xxxx.vercel.app"],
       "AllowedMethods": ["PUT", "GET"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. **Crie as chaves de acesso:** volte à página **R2 Object Storage** e clique em **Manage API tokens** (ou **API → Manage API tokens**) → **Create API token**.
   - Permissions: **Object Read & Write**.
   - Specify bucket(s): **Apply to specific buckets only** → `flynotes`.
   - Clique em **Create API Token**. Aparecem o **Access Key ID** e o **Secret Access Key**: copie-os já, porque o segundo só é mostrado uma vez.
6. Copie também o **Account ID**, que aparece na página **R2 Object Storage**, do lado direito.
7. Na Vercel, abra o projeto da FlyNotes → **Settings → Environment Variables** e acrescente quatro variáveis (ambiente *Production*, *Preview* e *Development*):

   | Nome | Valor |
   |---|---|
   | `R2_ACCOUNT_ID` | o Account ID |
   | `R2_ACCESS_KEY_ID` | o Access Key ID |
   | `R2_SECRET_ACCESS_KEY` | o Secret Access Key (marque **Sensitive**) |
   | `R2_BUCKET` | `flynotes` |

   **Não apague** a variável `BLOB_READ_WRITE_TOKEN`: é com ela que a FlyNotes vai buscar os anexos antigos ao Blob.
8. Em **Deployments**, abra o mais recente → **⋯ → Redeploy**.

A partir daí, os anexos novos vão para o R2. Os antigos são copiados do Blob para o R2 automaticamente, à medida que são abertos. Para copiar todos de uma vez, use **Definições → Imagens e anexos → Verificar → Copiar todos agora**. Se a Vercel tiver suspendido o Blob, a cópia só é possível quando os limites mensais voltarem a zero (o painel da Vercel mostra a data em **Storage → Usage**). Quando estiverem todos copiados, pode apagar o armazenamento Blob na Vercel.

---

## 9. Atualizar para uma versão nova

**Opção A (nuvem).** O botão de instalação cria no seu GitHub uma *cópia* do projeto, que não se atualiza sozinha. Para trazer uma versão nova, num computador com o [Git](https://git-scm.com) instalado:

```bash
git clone https://github.com/O-SEU-UTILIZADOR/flynotes.git
cd flynotes
git pull https://github.com/diogobsfsilva-glitch/flynotes.git main
git push
```

A Vercel publica a versão nova sozinha, cerca de um minuto depois do `git push`. Os seus dados não são afetados: estão na base de dados, não no código.

> **Quer atualizações com um clique?** Em vez do botão de instalação, faça **Fork** deste repositório no GitHub e importe o seu *fork* na Vercel (**Add New → Project**). Depois crie a base de dados e o armazenamento em **Storage** (Neon e Blob, privado), defina as duas variáveis e publique. Nessa modalidade, o GitHub mostra o botão **Sync fork → Update branch** sempre que houver novidades.

**Opção B (computador).** Descarregue o ZIP novo e extraia-o. Copie para a pasta nova a pasta **`.data`** e o ficheiro **`.env`** da instalação antiga. Depois faça duplo clique em `iniciar`.

Em ambos os casos, na aplicação já aberta recarregue a página **duas vezes** para passar a usar a versão nova.

---

## 10. Cópias de segurança

- **Opção A:** todos os dias de manhã é feita uma cópia automática das notas, cadernos, tarefas e eventos; ficam guardadas as 30 mais recentes. Veja e restaure em **Definições → Cópias de segurança**.
- **Opção B:** copie regularmente a pasta `.data` para outro disco.
- **Em qualquer caso:** **Ficheiro → Exportar todas as notas (.zip)** cria um ficheiro com tudo, incluindo anexos, que pode guardar onde quiser.

---

## 11. Resolução de problemas

**"Base de dados não configurada"** — Na Vercel, abra o projeto → **Storage** → **Create Database** → **Neon** → ligue-a ao projeto. Depois **Deployments → ⋯ → Redeploy**.

**"A instalação ainda não tem password"** — Em **Settings → Environment Variables**, acrescente `FLYNOTES_PASSWORD` e faça *Redeploy*.

**"Password incorreta" e sei que está certa** — Se mudou a password dentro da aplicação, a da variável `FLYNOTES_PASSWORD` deixou de valer. Após 5 erros o acesso fica bloqueado 15 minutos.

**Esqueci-me da password**
- *Opção A:* a password inicial está na Vercel, em **Settings → Environment Variables → `FLYNOTES_PASSWORD`**, onde a pode ver e alterar (faça *Redeploy* depois de alterar). Se a mudou dentro da aplicação, essa variável deixou de valer: abra o painel da Neon (a partir de **Storage**, na Vercel), entre no **SQL Editor** e corra `delete from app_meta where key = 'password_hash';`. A partir daí volta a valer a password da variável.
- *Opção B:* feche a janela da FlyNotes, abra um terminal na pasta da aplicação e corra `npm run reset-password`. O comando repõe a password do ficheiro `.env` e mostra-a. As notas não são alteradas.

**Os anexos não carregam (opção A)** — Falta o armazenamento Blob: **Storage → Create → Blob**, acesso *Private*, ligado ao projeto, e *Redeploy*.

**No iPhone não aparece "Adicionar ao ecrã principal"** — Só existe no Safari. Noutros navegadores, abra primeiro a página no Safari.

**A janela do `iniciar.bat` fecha logo** — O Node.js não está instalado ou é anterior à versão 22. Instale a versão LTS em [nodejs.org](https://nodejs.org) e tente de novo.

**Erro `EADDRINUSE` (porta 5173 em uso)** — Outra cópia da FlyNotes já está aberta. Feche a outra janela, ou acrescente a linha `PORT=5180` ao ficheiro `.env`.

**Não vejo as alterações depois de atualizar** — Recarregue duas vezes. Se usa a app instalada, feche-a por completo e volte a abrir.

Se encontrar um erro que não está aqui, abra um *issue* no GitHub com a descrição do que fez e a mensagem que apareceu.
