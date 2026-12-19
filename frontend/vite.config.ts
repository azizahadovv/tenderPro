import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * GSH'dagi kabi vertikal birlashtirilgan katak ichida gorizontal chiziq bo'lmasligi uchun:
 * glide-data-grid chiziqlarni kataklardan keyin chizadi va uni tashqaridan o'chirib bo'lmaydi.
 * Shu sabab chiziq chizish funksiyasiga kichik qo'shimcha kiritiladi: SheetGrid drawCell paytida
 * ctx.__sgSkip ga yozgan to'rtburchaklar ustiga chiziq chizilmaydi.
 * Kutubxona o'zgarib, qolip topilmasa — yig'ish xato bilan to'xtaydi (jim buzilmasin).
 */
function gridLinePatch(): Plugin {
  let done = false;
  const re = /for \(const span of spans\) \{\s*ctx\.rect\(span\.x \+ 1, span\.y \+ 1, span\.width - 1, span\.height - 1\);\s*\}/;
  const add = ' { const __sk = ctx.__sgSkip; if (__sk && __sk.tick === globalThis.__sgTick) for (const r of __sk.rects) ctx.rect(r[0], r[1], r[2], r[3]); }';
  return {
    name: 'sg-grid-line-patch',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('glide-data-grid') || !code.includes('function drawGridLines')) return null;
      if (!re.test(code)) this.error('glide-data-grid: drawGridLines qolipi topilmadi (kutubxona versiyasi o\'zgarganmi?)');
      done = true;
      return { code: code.replace(re, m => m + add), map: null };
    },
    buildEnd() { if (!done) this.error('glide-data-grid: drawGridLines moduli topilmadi — birlashtirilgan katak chizig\'i tuzatishi qo\'llanmadi'); },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [...(command === 'build' ? [gridLinePatch()] : []), react()],
  define: { global: 'window' },
  // glide-data-grid-cells ichida React 17 nusxasi bor — bitta nusxa ishlatilsin (aks holda tahrirlash oynasi qulaydi)
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8080', '/ws': { target: 'http://localhost:8080', ws: true } } },
  build: { outDir: '../backend/src/main/resources/static', emptyOutDir: true },
}));
