import { protocol } from 'electron';
import { createReadStream, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import { assetPath, getAsset } from './services/assets';

export const MEDIA_SCHEME = 'historiei-media';

export function registerMediaSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } },
  ]);
}

/**
 * Serve mídias da biblioteca ao renderer: historiei-media://asset/<id>
 * - Somente IDs de assets cadastrados (nunca caminhos arbitrários).
 * - Suporte a Range (necessário para busca em vídeo/áudio).
 */
export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'asset') return new Response('Not found', { status: 404 });
      const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
      if (!/^[A-Za-z0-9_]{1,64}$/.test(id)) return new Response('Bad request', { status: 400 });
      const a = getAsset(id);
      const file = assetPath(a);
      const size = statSync(file).size;
      const range = request.headers.get('range');
      const headers: Record<string, string> = { 'Content-Type': a.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        let start = m?.[1] ? Number(m[1]) : 0;
        let end = m?.[2] ? Number(m[2]) : size - 1;
        if (!m?.[1] && m?.[2]) {
          start = Math.max(0, size - Number(m[2]));
          end = size - 1;
        }
        if (start >= size || end >= size || start > end) {
          return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
        }
        const stream = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
        return new Response(stream, {
          status: 206,
          headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
        });
      }
      const stream = Readable.toWeb(createReadStream(file)) as ReadableStream;
      return new Response(stream, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
