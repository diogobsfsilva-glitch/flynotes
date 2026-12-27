// Reconhecimento de texto em imagens (OCR) para tornar fotos e digitalizações pesquisáveis.
// O Tesseract.js é carregado a pedido a partir de CDN, apenas quando é necessário.
let worker: Promise<any> | null = null;

async function loadTesseract(): Promise<any> {
  if ((window as any).Tesseract) return (window as any).Tesseract;
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Não foi possível carregar o OCR'));
    document.head.appendChild(s);
  });
  return (window as any).Tesseract;
}

export async function ocrImage(blob: Blob): Promise<string> {
  // Um só motor partilhado (cada um ocupa ~100 MB); se falhar a carregar, tenta de novo na próxima imagem
  worker ??= loadTesseract().then((T) => T.createWorker(['por', 'eng'])).catch((e) => { worker = null; throw e; });
  const { data } = await (await worker).recognize(blob);
  return data.text || '';
}
