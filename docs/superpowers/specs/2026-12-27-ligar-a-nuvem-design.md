# Ligar a aplicação de computador à nuvem

**Objetivo:** abrir a FlyNotes no Windows, Mac ou Linux com as mesmas notas da instalação na nuvem, trazendo para lá as que só existem nesse computador.

## Abordagens
1. **A janela mostra a instalação da nuvem** (escolhida). Um só servidor e uma só base de dados; o funcionamento sem rede é o da aplicação web.
2. Manter a base de dados local e sincronizá-la com a nuvem. Rejeitada: mais uma cópia a poder entrar em conflito, sem vantagem.

## Comportamento
- **Ajuda → Ligar à minha FlyNotes na nuvem…** pede endereço e password (não vêm preenchidos: o código é público).
- Só aceita `https://` (ou `http://` neste próprio computador).
- Se houver notas ou tarefas locais, pergunta se as quer juntar às da nuvem.
- A aplicação reinicia e passa a abrir a nuvem. **Ajuda → Usar só neste computador** volta atrás.
- Sem rede no primeiro arranque: tentar de novo, usar só neste computador ou sair.
- Quem não ligar continua exatamente como antes.

## Regras da junção
- Só acrescenta à nuvem; nunca altera nem apaga o que lá está. As definições da nuvem mantêm-se. O bloco de rascunho local entra como nota.
- Cadernos e etiquetas com o mesmo nome são unidos. Notas, tarefas, eventos, modelos e pesquisas iguais não se repetem.
- A mesma nota alterada nos dois lados: a da nuvem fica e a local entra como «(deste computador)».
- Uma nota já enviada e depois apagada na nuvem não volta a aparecer.
- Repetir depois de uma falha não cria cópias. `cloud-merge.json` guarda, por endereço, o que já foi enviado.
- Os dados locais não são alterados.
- Anexos que faltem ou sejam recusados não param a junção; são indicados no fim.
- Limite: em instalações com Vercel Blob (sem R2), anexos com mais de 4 MB são indicados como não enviados.

## Plano
1. `desktop/src/merge.ts`: `planMerge(local, cloud, sent)` (sem rede) e `runMerge(local, cloud, sent, progresso)`. Testes: `tests/merge.test.ts`.
2. `desktop/src/main.ts`, `preload.ts`: arranque na nuvem, login, junção, voltar atrás, falha de rede.
3. `src/components/CloudDialog.tsx` e menu Ajuda.
4. Teste na aplicação Electron com dois servidores; guia; versão 1.3.0.
