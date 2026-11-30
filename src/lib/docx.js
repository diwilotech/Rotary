// Texto de un documento Word (.docx) en el Worker, sin librerías: el .docx es un ZIP; se busca word/document.xml en el
// directorio central, se descomprime (deflate crudo) y se pasa el XML a texto (párrafos, tabulaciones, filas de tablas).
import { HttpError } from './http.js';

const u16 = (b, i) => b[i] | (b[i + 1] << 8);
const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

async function inflar(datos) {
  const s = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// Archivos del ZIP: { nombre → bytes } solo de los que se piden
async function delZip(buf, quiero) {
  const b = new Uint8Array(buf);
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new HttpError(400, 'El archivo no es un Word (.docx) válido');
  const n = u16(b, e + 10), out = {};
  let p = u32(b, e + 16);
  for (let k = 0; k < n && p + 46 <= b.length; k++) {
    if (u32(b, p) !== 0x02014b50) break;
    const metodo = u16(b, p + 10), comp = u32(b, p + 20), ln = u16(b, p + 28), lx = u16(b, p + 30), lc = u16(b, p + 32), off = u32(b, p + 42);
    const nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + ln));
    if (quiero.includes(nombre)) {
      const ini = off + 30 + u16(b, off + 26) + u16(b, off + 28), datos = b.subarray(ini, ini + comp);
      out[nombre] = metodo === 0 ? datos : metodo === 8 ? await inflar(datos) : null;
    }
    p += 46 + ln + lx + lc;
  }
  return out;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function xmlATexto(xml) {
  return xml
    .replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>\s*<\/w:tc>/g, ' | ').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:tr>/g, '\n').replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, x) => (x[0] === '#' ? String.fromCodePoint(x[1] === 'x' || x[1] === 'X' ? parseInt(x.slice(2), 16) : Number(x.slice(1))) : ENT[x] ?? m))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Texto de un .docx (o de un .txt) ya leído como ArrayBuffer
export async function textoDeDocumento(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const f = await delZip(buf, ['word/document.xml']);
    if (!f['word/document.xml']) throw new HttpError(400, 'No encontré el texto dentro del Word. Guárdalo como .docx e intenta de nuevo.');
    return xmlATexto(new TextDecoder().decode(f['word/document.xml']));
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new HttpError(400, 'Ese es un Word viejo (.doc). Ábrelo y guárdalo como .docx.');
  const t = new TextDecoder('utf-8', { fatal: false }).decode(b);
  if (/[\x00-\x08]/.test(t.slice(0, 2000))) throw new HttpError(400, 'Sube un documento de Word (.docx) o de texto');
  return t.trim();
}
