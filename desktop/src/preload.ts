// Ponte mínima entre a aplicação (página) e o programa de computador.
// Só expõe ações fixas; a página não tem acesso a Node nem ao sistema de ficheiros.
import { contextBridge, ipcRenderer } from 'electron';

type Action = 'updates' | 'dataFolder' | 'phone' | 'guide';

contextBridge.exposeInMainWorld('flynotesDesktop', {
  run: (action: Action) => ipcRenderer.invoke('fn:action', action),
  info: () => ipcRenderer.invoke('fn:info') as Promise<{ version: string; lan: boolean }>,
});
