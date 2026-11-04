<template>
  <!-- Fica por cima da sigla "PDF" do quadro; só aparece (com fade) quando a página 1 estiver pronta -->
  <span ref="root" class="pdf-thumb" :class="{ on: !!img }" aria-hidden="true">
    <img v-if="img" :src="img" alt="" draggable="false" />
  </span>
</template>

<script lang="ts">
import api from '@/api/client'

/* ── Compartilhado entre todas as miniaturas da tela ── */
type PdfJs = typeof import('pdfjs-dist')
type Thumb = { src: string; width: number }

let pdfjsReady: Promise<{ lib: PdfJs; worker: InstanceType<PdfJs['PDFWorker']> }> | null = null
/** Miniaturas já feitas, por URL (ficam até recarregar a página: filtrar não renderiza de novo). */
const done = new Map<string, Thumb>()
/** Em andamento, por URL: dois cartões do mesmo PDF esperam a mesma renderização. */
const running = new Map<string, Promise<Thumb | null>>()
/** Já falharam (protegido, corrompido, rede): não tenta de novo nesta visita. */
const failed = new Set<string>()

// No máximo 2 PDFs baixando/renderizando por vez, para não travar o celular.
const MAX_PARALLEL = 2
let active = 0
const waiting: Array<() => void> = []
async function slot() {
  if (active >= MAX_PARALLEL) await new Promise<void>(r => waiting.push(r))
  active++
}
function release() {
  active--
  waiting.shift()?.()
}

/** pdf.js só é baixado quando o primeiro PDF aparece na tela. Um worker só para todos. */
function loadPdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, workerUrl]) => {
      lib.GlobalWorkerOptions.workerSrc = workerUrl.default
      return { lib, worker: new lib.PDFWorker() }
    })
    pdfjsReady.catch(() => { pdfjsReady = null })
  }
  return pdfjsReady
}

async function renderFirstPage(src: string, boxW: number, boxH: number): Promise<Thumb> {
  const { lib, worker } = await loadPdfjs()
  // Endpoint do próprio app (mesma origem, sessão e autorização do projeto):
  // evita CORS do armazenamento S3/Supabase em produção.
  const res = await api.get<ArrayBuffer>(src, { baseURL: '', responseType: 'arraybuffer' })
  const task = lib.getDocument({ data: new Uint8Array(res.data), worker })
  try {
    const doc = await task.promise
    const page = await doc.getPage(1)
    const base = page.getViewport({ scale: 1 })
    // "cover": a página preenche o quadro inteiro (normalmente pela largura),
    // nítida em telas retina, com teto para não estourar a memória do celular.
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cover = Math.max(boxW / base.width, boxH / base.height)
    const scale = Math.min(cover * dpr, 1400 / base.width)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport }).promise
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.85))
    canvas.width = canvas.height = 0 // libera a memória do canvas já (iPhone é sensível)
    if (!blob) throw new Error('canvas vazio')
    return { src: URL.createObjectURL(blob), width: viewport.width }
  } finally {
    void task.destroy()
  }
}

function thumbFor(src: string, boxW: number, boxH: number): Promise<Thumb | null> {
  let p = running.get(src)
  if (!p) {
    p = (async () => {
      await slot()
      try {
        const t = await renderFirstPage(src, boxW, boxH)
        const old = done.get(src)
        if (old) URL.revokeObjectURL(old.src)
        done.set(src, t)
        return t
      } catch {
        failed.add(src)
        return null
      } finally {
        release()
        running.delete(src)
      }
    })()
    running.set(src, p)
  }
  return p
}
</script>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'

const props = withDefaults(defineProps<{
  /** URL do PDF lida pelo próprio app (ex.: attachmentsApi.viewUrl). */
  src: string
  /** Tamanho em bytes: PDFs muito grandes ficam só com a sigla (não vale baixar tudo). */
  size?: number
  maxBytes?: number
}>(), { size: 0, maxBytes: 20 * 1048576 })

const root = ref<HTMLElement | null>(null)
const img = ref('')
let io: IntersectionObserver | null = null
let alive = true

function boxSize() {
  const el = root.value
  return { w: el?.clientWidth || 160, h: el?.clientHeight || 100 }
}

async function start() {
  const { w, h } = boxSize()
  const t = await thumbFor(props.src, w, h)
  if (alive && t) img.value = t.src
}

onMounted(() => {
  if (failed.has(props.src) || (props.size && props.size > props.maxBytes)) return
  const cached = done.get(props.src)
  // Já feita e nítida o bastante para este quadro: usa direto.
  if (cached && cached.width >= boxSize().w * 0.9) { img.value = cached.src; return }
  if (!('IntersectionObserver' in window)) { void start(); return }
  io = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return
    io?.disconnect(); io = null
    void start()
  }, { rootMargin: '200px 0px' })
  if (root.value) io.observe(root.value)
})

onBeforeUnmount(() => {
  alive = false
  io?.disconnect(); io = null
})
</script>

<style scoped>
.pdf-thumb {
  position: absolute; inset: 0; display: block; overflow: hidden; pointer-events: none;
  background: #fff; opacity: 0; transition: opacity 0.4s ease;
}
.pdf-thumb.on { opacity: 1; }
/* Igual a object-fit: cover, mas alinhada pelo topo (mostra o começo da página) */
.pdf-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top center; }
@media (prefers-reduced-motion: reduce) { .pdf-thumb { transition: none; } }
</style>
