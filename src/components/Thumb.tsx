// Imagem de uma lista: mostra a miniatura e, se ainda não existir, cria-a a partir do original.
import { useEffect, useState, type CSSProperties } from 'react';
import { fileIdOf, listSrc, thumbFor } from '../lib/thumbs';

export function Thumb({ src, className, style }: { src: string; className?: string; style?: CSSProperties }) {
  const [url, setUrl] = useState('');
  useEffect(() => setUrl(''), [src]);
  const id = fileIdOf(src);
  return <img className={className} style={style} src={url || listSrc(src)} alt="" loading="lazy" decoding="async"
    onError={() => { if (id && !url) thumbFor(id).then(setUrl); }} />;
}
