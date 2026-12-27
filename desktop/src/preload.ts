// Ponte mínima entre a aplicação (página) e o programa de computador.
// Só expõe ações fixas; a página não tem acesso a Node nem ao sistema de ficheiros.
import { contextBridge, ipcRenderer } from 'electron';

type Action = 'updates' | 'dataFolder' | 'phone' | 'guide' | 'cloudOff' | 'restart';

contextBridge.exposeInMainWorld('flynotesDesktop', {
  run: (action: Action) => ipcRenderer.invoke('fn:action', action),
  info: () => ipcRenderer.invoke('fn:info') as Promise<{ version: string; lan: boolean; cloud: string | null }>,
  // Ligar à instalação na nuvem (só disponível enquanto as notas são as deste computador)
  cloudLogin: (url: string, password: string) => ipcRenderer.invoke('fn:cloudLogin', url, password),
  cloudConnect: (merge: boolean) => ipcRenderer.invoke('fn:cloudConnect', merge),
  onProgress: (cb: (text: string) => void) => {
    const h = (_: unknown, text: string) => cb(text);
    ipcRenderer.on('fn:progress', h);
    return () => { ipcRenderer.removeListener('fn:progress', h); };
  },
});
