<template>
  <div ref="rootEl" class="cp-root">
    <!-- Cabeçalho -->
    <header class="cp-head">
      <div class="min-w-0">
        <h1 class="font-display text-2xl font-extrabold tracking-tight text-strong">{{ business ? 'Conversa da equipe' : 'Conversa do grupo' }}</h1>
        <p class="cp-sub">
          <span v-if="projectName" class="truncate">{{ projectName }}</span>
          <span v-if="projectName && peopleCount" aria-hidden="true">·</span>
          <span v-if="peopleCount">{{ peopleCount }} {{ peopleCount === 1 ? 'pessoa' : 'pessoas' }}</span>
          <span v-if="live" class="cp-live" title="As mensagens chegam na hora"><i />ao vivo</span>
        </p>
      </div>
    </header>

    <!-- Mensagens -->
    <section class="cp-list" role="log" aria-live="polite" :aria-label="business ? 'Mensagens da equipe' : 'Mensagens do grupo'">
      <div v-if="loadingOlder" class="cp-older">
        <span class="cp-spin" />Carregando mensagens anteriores
      </div>
      <p v-else-if="loaded && !hasMore && messages.length" class="cp-start">Começo da conversa</p>

      <!-- Carregando pela primeira vez -->
      <div v-if="!loaded" class="cp-skeleton" aria-hidden="true">
        <span v-for="n in 5" :key="n" class="cp-sk" :class="{ me: n % 2 === 0 }" :style="{ width: `${38 + (n * 13) % 34}%` }" />
      </div>

      <!-- Ninguém falou ainda -->
      <div v-else-if="!messages.length && !pending.length" class="cp-empty">
        <span class="cp-empty-art" aria-hidden="true">
          <svg viewBox="0 0 48 48"><path d="M8 12a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6H22l-8 7v-7a6 6 0 0 1-6-6z" /><path d="M17 17h14M17 22.5h9" /></svg>
          <i /><i /><i />
        </span>
        <p class="font-display text-lg font-extrabold text-strong">Ninguém falou ainda.</p>
        <p class="text-sm text-dark-400">{{ business ? 'Comece a conversa da equipe.' : 'Comece a conversa do grupo.' }}</p>
        <p class="cp-empty-tip">Dica: digite <kbd>#</kbd> para citar uma tarefa do projeto.</p>
      </div>

      <template v-for="row in rows" :key="row.key">
        <div v-if="row.kind === 'day'" class="cp-day"><span>{{ row.label }}</span></div>
        <div v-else class="cp-row" :class="{ me: row.m.mine, first: row.first, fresh: freshIds.has(row.m.id) }">
          <div class="cp-bubble" :class="{ media: isMediaOnly(row.m) }">
            <small v-if="row.first && !row.m.mine" class="cp-name" :style="{ color: nameColor(row.m.user?.id) }">
              {{ row.m.user ? firstName(row.m.user.name) : 'Ex-membro' }}
            </small>

            <!-- Foto: miniatura que abre em tela cheia -->
            <button
              v-if="row.m.attachment?.is_image" type="button" class="cp-img"
              :aria-label="`Ver a foto ${row.m.attachment.name}`" @click="openViewer(row.m.attachment)"
            >
              <img :src="row.m.attachment.url" :alt="row.m.attachment.name" loading="lazy" decoding="async" @load="onMediaLoad">
            </button>
            <!-- Outro arquivo: cartão que abre ao tocar -->
            <a
              v-else-if="row.m.attachment" class="cp-file" :href="row.m.attachment.url" target="_blank" rel="noopener"
              :title="`Abrir ${row.m.attachment.name}`"
            >
              <span class="cp-file-ic" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
                <b>{{ extOf(row.m.attachment.name) }}</b>
              </span>
              <span class="cp-file-meta">
                <span class="cp-file-name">{{ row.m.attachment.name }}</span>
                <span class="cp-file-size">{{ fmtSize(row.m.attachment.size) }}</span>
              </span>
            </a>
            <p v-else-if="!row.m.body" class="cp-gone">Arquivo apagado</p>

            <p v-if="row.m.body" class="cp-text">{{ row.m.body }}</p>
            <RouterLink
              v-if="row.m.task" class="cp-task" :to="taskLink(row.m.task.id)"
              :title="`Abrir a tarefa ${row.m.task.title} no Kanban`"
            >
              <span class="cp-dot" :style="{ background: columnHex(row.m.task.column_color) }" />
              <b class="cp-task-title">{{ row.m.task.title }}</b>
              <span class="cp-task-col">{{ row.m.task.column_label }}</span>
            </RouterLink>
            <time class="cp-time" :datetime="row.m.created_at">{{ timeOf(row.m.created_at) }}</time>
          </div>
        </div>
      </template>

      <!-- Enviando (foto ou arquivo subindo) -->
      <div v-for="p in pending" :key="`p-${p.key}`" class="cp-row me first">
        <div class="cp-bubble cp-pending" :class="{ failed: !!p.error }">
          <span v-if="p.preview" class="cp-img is-pending"><img :src="p.preview" :alt="p.name" @load="onMediaLoad"></span>
          <span v-else class="cp-file">
            <span class="cp-file-ic" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
              <b>{{ extOf(p.name) }}</b>
            </span>
            <span class="cp-file-meta">
              <span class="cp-file-name">{{ p.name }}</span>
              <span class="cp-file-size">{{ fmtSize(p.size) }}</span>
            </span>
          </span>
          <p v-if="p.body" class="cp-text">{{ p.body }}</p>

          <template v-if="!p.error">
            <span class="cp-bar" role="progressbar" aria-label="Enviando" />
            <span class="cp-time">enviando…</span>
          </template>
          <template v-else>
            <p class="cp-err" role="alert">{{ p.error }}</p>
            <span class="cp-err-actions">
              <button type="button" @click="dropPending(p)">Descartar</button>
              <button type="button" class="strong" @click="deliver(p)">Tentar de novo</button>
            </span>
          </template>
        </div>
      </div>

      <!-- Espaço para o campo de mensagem, que fica preso embaixo -->
      <div class="cp-spacer" :style="{ height: `${spacerHeight}px` }" />
    </section>

    <!-- Campo de mensagem (fora do conteúdo que se mexe na troca de tela) -->
    <Teleport to="body">
      <div ref="dockEl" class="cp-dock" :style="dockStyle">
        <button v-if="unseen > 0" type="button" class="cp-unseen" @click="scrollToBottom(true)">
          {{ unseen }} {{ unseen === 1 ? 'mensagem nova' : 'mensagens novas' }}
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        </button>

        <p v-if="typingText" class="cp-typing" aria-live="polite"><i /><i /><i />{{ typingText }}</p>

        <!-- Lista de tarefas ao digitar #: abre acima do campo, dentro do que dá para ver -->
        <div
          v-if="picker.open" class="cp-picker" role="listbox" aria-label="Citar uma tarefa"
          :style="{ '--cp-room': `${room}px` }"
        >
          <p class="cp-picker-head">Citar tarefa<span v-if="picker.query"> · "{{ picker.query }}"</span></p>
          <p v-if="tasksLoading" class="cp-picker-empty">Carregando tarefas…</p>
          <p v-else-if="!pickerItems.length" class="cp-picker-empty">Nenhuma tarefa com esse nome.</p>
          <button
            v-for="(t, i) in pickerItems" :key="t.id" type="button" role="option" class="cp-pick"
            :class="{ on: i === picker.index }" :aria-selected="i === picker.index"
            @mousedown.prevent="chooseTask(t)" @mouseenter="picker.index = i"
          >
            <span class="cp-dot" :style="{ background: columnHex(t.color) }" />
            <span class="cp-pick-title">{{ t.title }}</span>
            <span class="cp-pick-col">{{ t.label }}</span>
          </button>
        </div>

        <form ref="formEl" class="cp-composer" @submit.prevent="send">
          <!-- Menu do clipe: foto, galeria ou arquivo -->
          <div v-if="attachMenu" ref="menuEl" class="cp-menu" role="menu" aria-label="Anexar">
            <button type="button" role="menuitem" class="cp-menu-item" @mousedown.prevent @click="pickFrom('camera')">
              <span class="cp-menu-ic"><svg viewBox="0 0 24 24"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.5" r="3.4" /></svg></span>
              Tirar foto
            </button>
            <button type="button" role="menuitem" class="cp-menu-item" @mousedown.prevent @click="pickFrom('gallery')">
              <span class="cp-menu-ic"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 15.5 15.5 11 6 19.5" /></svg></span>
              Escolher da galeria
            </button>
            <button type="button" role="menuitem" class="cp-menu-item" @mousedown.prevent @click="pickFrom('file')">
              <span class="cp-menu-ic"><svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 16.5h4" /></svg></span>
              Anexar arquivo
            </button>
          </div>
          <input ref="cameraIn" type="file" accept="image/*" capture="environment" class="cp-file-in" tabindex="-1" aria-hidden="true" @change="onPick($event, 'camera')">
          <input ref="galleryIn" type="file" accept="image/*" class="cp-file-in" tabindex="-1" aria-hidden="true" @change="onPick($event, 'gallery')">
          <input ref="fileIn" type="file" class="cp-file-in" tabindex="-1" aria-hidden="true" @change="onPick($event, 'file')">

          <div v-if="attached" class="cp-chip">
            <img v-if="attached.preview" :src="attached.preview" alt="" class="cp-chip-thumb">
            <span v-else class="cp-chip-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg></span>
            <span class="cp-chip-title">{{ attached.name }}</span>
            <span class="cp-chip-size">{{ fmtSize(attached.size) }}</span>
            <button type="button" class="cp-chip-x" aria-label="Tirar o anexo" @mousedown.prevent @click="clearAttached">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div v-if="cited" class="cp-chip">
            <span class="cp-dot" :style="{ background: columnHex(cited.color) }" />
            <span class="cp-chip-title">{{ cited.title }}</span>
            <span class="cp-pick-col">{{ cited.label }}</span>
            <button type="button" class="cp-chip-x" aria-label="Tirar a tarefa citada" @mousedown.prevent @click="cited = null">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <div class="cp-input-row">
            <button
              ref="clipEl" type="button" class="cp-tool" :class="{ on: attachMenu }" title="Anexar foto ou arquivo"
              aria-label="Anexar foto ou arquivo" aria-haspopup="menu" :aria-expanded="attachMenu"
              @mousedown.prevent @click="toggleAttachMenu"
            >
              <svg viewBox="0 0 24 24"><path d="M20 11.5 12.2 19.3a5 5 0 0 1-7.1-7.1l8.1-8.1a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3" /></svg>
            </button>
            <button type="button" class="cp-tool cp-hash" title="Citar uma tarefa" aria-label="Citar uma tarefa" @mousedown.prevent @click="startHash">#</button>
            <textarea
              ref="inputEl" v-model="text" rows="1" class="cp-input" maxlength="2000"
              :placeholder="attached ? 'Legenda (opcional)…' : cited ? 'Diga algo sobre essa tarefa…' : business ? 'Mensagem para a equipe…' : 'Mensagem para o grupo…'"
              :aria-label="business ? 'Mensagem para a equipe' : 'Mensagem para o grupo'" enterkeyhint="send"
              @input="onInput" @keydown="onKeydown" @click="detectHash" @focus="onInputFocus" @blur="onInputBlur"
            />
            <button type="submit" class="cp-send" :disabled="!canSend" aria-label="Enviar mensagem" @mousedown.prevent>
              <svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
            </button>
          </div>
        </form>
      </div>

      <!-- Foto em tela cheia -->
      <Transition name="cp-fade">
        <div v-if="viewer" class="cp-viewer" role="dialog" aria-modal="true" :aria-label="viewer.name" @click.self="viewer = null">
          <div class="cp-viewer-bar">
            <span class="cp-viewer-name">{{ viewer.name }}</span>
            <a :href="attachmentsApi.downloadUrl(projectId, viewer.id)" class="cp-viewer-btn">Baixar</a>
            <button ref="viewerCloseEl" type="button" class="cp-viewer-btn icon" aria-label="Fechar a foto" @click="viewer = null">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
          <img :src="viewer.url" :alt="viewer.name" class="cp-viewer-img" @click="viewer = null">
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import echo from '@/echo'
import { messagesApi, type MessageAttachment, type ProjectMessage } from '@/api/messages'
import { attachmentsApi, columnsApi, tasksApi, DEFAULT_UPLOAD_MAX_MB } from '@/api/projects'
import { useAuthStore } from '@/stores/auth'
import { useProjectsStore } from '@/stores/projects'
import { useToast } from '@/composables/useToast'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Conversa do grupo: uma conversa por projeto, ao vivo. As mensagens chegam
 * pelo canal privado do projeto (o mesmo do Kanban, por isso nunca saímos dele);
 * "fulano está digitando" vai direto entre os navegadores (whisper). Digitar #
 * abre as tarefas do projeto; a escolhida vira um cartão na mensagem. O clipe
 * anexa foto (câmera ou galeria) ou arquivo: ele sobe pelo fluxo de Arquivos do
 * projeto (mesmos limites do plano) e a mensagem leva só o id do anexo.
 */
const route = useRoute()
const toast = useToast()
const auth = useAuthStore()
const projects = useProjectsStore()
const business = useBusinessUi()
const projectId = Number(route.params.id)
const meId = computed(() => auth.user?.id ?? 0)
const meName = computed(() => auth.user?.display_name || auth.user?.name || 'Alguém')

const project = computed(() => (projects.currentProject?.id === projectId ? projects.currentProject : null))
const projectName = computed(() => project.value?.name ?? '')
const peopleCount = computed(() => project.value?.members?.length ?? 0)
const live = !!echo

/* ── Mensagens ──────────────────────────────────────────────────── */
const messages = ref<ProjectMessage[]>([])
const loaded = ref(false)
const hasMore = ref(false)
const loadingOlder = ref(false)
const unseen = ref(0)
const freshIds = reactive(new Set<number>())

function upsert(m: ProjectMessage) {
  const msg = { ...m, attachment: m.attachment ?? null, mine: !!m.user && m.user.id === meId.value }
  const list = messages.value
  const i = list.findIndex(x => x.id === msg.id)
  if (i >= 0) { list[i] = msg; return false }
  // Quase sempre entra no fim; se chegar fora de ordem, acha o lugar pelo id
  let at = list.length
  while (at > 0 && list[at - 1].id > msg.id) at--
  list.splice(at, 0, msg)
  return true
}

type ApiError = { response?: { status?: number; data?: { message?: string; errors?: Record<string, string[]> } } }
const errMsg = (e: unknown, fallback: string) => (e as ApiError)?.response?.data?.message ?? fallback

async function loadLatest(initial = false) {
  try {
    const { data } = await messagesApi.list(projectId)
    const nearBottom = isNearBottom()
    let added = 0
    for (const m of data.messages) if (upsert(m)) added++
    if (initial) {
      hasMore.value = data.has_more
      loaded.value = true
      await nextTick()
      scrollToBottom(false)
      requestAnimationFrame(() => {
        scrollToBottom(false)
        // Tela alta e poucas mensagens: já traz as anteriores
        const sc = scroller()
        if (hasMore.value && sc.scrollHeight <= sc.clientHeight + 120) loadOlder()
      })
    } else if (added) {
      await nextTick()
      if (nearBottom) scrollToBottom(true)
      else unseen.value += added
    }
  } catch (e) {
    if (initial) { loaded.value = true; toast.error(errMsg(e, 'Não foi possível carregar a conversa.')) }
  }
}

async function loadOlder() {
  if (loadingOlder.value || !hasMore.value || !messages.value.length) return
  const sc = scroller()
  loadingOlder.value = true
  try {
    const { data } = await messagesApi.list(projectId, messages.value[0].id)
    const prevHeight = sc.scrollHeight, prevTop = sc.scrollTop
    for (const m of data.messages) upsert(m)
    hasMore.value = data.has_more
    loadingOlder.value = false
    await nextTick()
    // Mantém a pessoa exatamente onde estava lendo
    sc.scrollTop = prevTop + (sc.scrollHeight - prevHeight)
  } catch (e) {
    toast.error(errMsg(e, 'Não foi possível carregar as mensagens anteriores.'))
  } finally {
    loadingOlder.value = false
  }
}

/* ── Enviar ─────────────────────────────────────────────────────── */
const text = ref('')
const sending = ref(false)
const canSend = computed(() => (!!text.value.trim() || !!attached.value) && !sending.value)

async function send() {
  const body = text.value.trim()
  const file = attached.value
  if ((!body && !file) || sending.value) return
  if (body.length > 2000) { toast.error('A mensagem pode ter até 2000 caracteres.'); return }
  const task = cited.value

  // Com anexo: vira uma bolha "enviando" e o campo já fica livre
  if (file) {
    attached.value = null
    text.value = ''; cited.value = null; closePicker()
    await nextTick(); autoGrow()
    queueUpload(file, body, task)
    return
  }

  sending.value = true
  text.value = ''; cited.value = null; closePicker()
  await nextTick(); autoGrow()
  try {
    const { data } = await messagesApi.send(projectId, { body, taskId: task?.id })
    upsert(data)
    flash(data.id)
    await nextTick()
    scrollToBottom(true)
  } catch (e) {
    // Devolve o texto para não perder o que foi escrito
    if (!text.value) text.value = body
    if (!cited.value) cited.value = task
    await nextTick(); autoGrow()
    toast.error(errMsg(e, 'Não foi possível enviar a mensagem.'))
  } finally {
    sending.value = false
    inputEl.value?.focus()
  }
}

function flash(id: number) {
  freshIds.add(id)
  setTimeout(() => freshIds.delete(id), 700)
}

/* ── Anexos: câmera, galeria ou arquivo ─────────────────────────── */
type PickSource = 'camera' | 'gallery' | 'file'
interface Attached { file: File; name: string; size: number; preview: string | null }
interface PendingSend {
  key: number; file: File; name: string; size: number; preview: string | null
  body: string; task: PickTask | null; attachmentId: number | null; error: string
}

/** Maior arquivo deste projeto (plano do dono + armazenamento); o servidor confere de novo. */
const maxUploadMb = computed(() => project.value?.upload_max_mb ?? DEFAULT_UPLOAD_MAX_MB)
const attached = shallowRef<Attached | null>(null)
const pending = ref<PendingSend[]>([])
const attachMenu = ref(false)
const menuEl = ref<HTMLElement | null>(null)
const clipEl = ref<HTMLElement | null>(null)
const cameraIn = ref<HTMLInputElement | null>(null)
const galleryIn = ref<HTMLInputElement | null>(null)
const fileIn = ref<HTMLInputElement | null>(null)
let pendingSeq = 0

function toggleAttachMenu() {
  attachMenu.value = !attachMenu.value
  if (attachMenu.value) closePicker()
}

function pickFrom(source: PickSource) {
  attachMenu.value = false
  const input = source === 'camera' ? cameraIn.value : source === 'gallery' ? galleryIn.value : fileIn.value
  input?.click()
}

function onOutside(e: PointerEvent) {
  if (!attachMenu.value) return
  const t = e.target as Node
  if (menuEl.value?.contains(t) || clipEl.value?.contains(t)) return
  attachMenu.value = false
}

/** Prévia só para imagem que o navegador mostra (HEIC fica como arquivo). */
const showsAsImage = (f: File) => /^image\//i.test(f.type) && !/hei[cf]|tiff/i.test(f.type)

const pad2 = (n: number) => String(n).padStart(2, '0')

/** A câmera do iPhone entrega "image.jpg"; vira "Foto 03-11-2026 14h05.jpg". */
function namedPhoto(f: File, d = new Date()): File {
  let ext = (f.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
  if (!ext) ext = f.type === 'image/png' ? 'png' : f.type === 'image/heic' ? 'heic' : 'jpg'
  if (ext === 'jpeg') ext = 'jpg'
  const name = `Foto ${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()} ${pad2(d.getHours())}h${pad2(d.getMinutes())}.${ext}`
  return new File([f], name, { type: f.type || 'image/jpeg', lastModified: f.lastModified })
}

function onPick(e: Event, source: PickSource) {
  const input = e.target as HTMLInputElement
  const picked = input.files?.[0]
  input.value = '' // deixa escolher o mesmo arquivo de novo
  attachMenu.value = false
  if (!picked) return
  if (picked.size > maxUploadMb.value * 1048576) { toast.error(`O arquivo pode ter até ${maxUploadMb.value} MB.`); return }
  const genericName = /^image\.[a-z0-9]+$/i.test(picked.name)
  const file = (source === 'camera' || genericName) && /^image\//i.test(picked.type || 'image/') ? namedPhoto(picked) : picked
  clearAttached()
  attached.value = { file, name: file.name, size: file.size, preview: showsAsImage(file) ? URL.createObjectURL(file) : null }
  // No computador já deixa escrever a legenda; no celular não abre o teclado sozinho
  if (!mobile.value) nextTick(() => inputEl.value?.focus())
}

function clearAttached() {
  if (attached.value?.preview) URL.revokeObjectURL(attached.value.preview)
  attached.value = null
}

async function queueUpload(a: Attached, body: string, task: PickTask | null) {
  const item = reactive<PendingSend>({
    key: ++pendingSeq, file: a.file, name: a.name, size: a.size, preview: a.preview,
    body, task, attachmentId: null, error: '',
  })
  pending.value.push(item)
  await nextTick()
  scrollToBottom(true)
  deliver(item)
}

async function deliver(p: PendingSend) {
  p.error = ''
  try {
    // 1) Sobe pelo fluxo de Arquivos (limites do plano do dono); 2) manda a mensagem com o id
    if (!p.attachmentId) {
      const { data } = await attachmentsApi.upload(projectId, p.file)
      p.attachmentId = data.id
    }
    const { data } = await messagesApi.send(projectId, { body: p.body, taskId: p.task?.id, attachmentId: p.attachmentId })
    upsert(data)
    flash(data.id)
    dropPending(p)
    await nextTick()
    scrollToBottom(true)
  } catch (e) {
    p.error = uploadError(e, !p.attachmentId)
    toast.error(p.error)
  }
}

function dropPending(p: PendingSend) {
  // A prévia local some depois que a foto do servidor já teve tempo de carregar
  const url = p.preview
  if (url) setTimeout(() => URL.revokeObjectURL(url), 4000)
  pending.value = pending.value.filter(x => x.key !== p.key)
}

/** Limite do plano (403), arquivo grande demais (413) ou recusado (422): mostra o que o servidor disse. */
function uploadError(e: unknown, uploading: boolean): string {
  const res = (e as ApiError)?.response
  if (!res) return 'Sem conexão. Confira a internet e tente de novo.'
  const firstError = res.data?.errors ? Object.values(res.data.errors)[0]?.[0] : undefined
  if (res.status === 413) return res.data?.message ?? 'Esse arquivo é grande demais para enviar.'
  if (res.status === 422) return firstError ?? res.data?.message ?? 'Esse arquivo não pode ser enviado.'
  return res.data?.message ?? (uploading ? 'Não foi possível enviar o arquivo.' : 'Não foi possível enviar a mensagem.')
}

/* Foto em tela cheia */
const viewer = ref<MessageAttachment | null>(null)
const viewerCloseEl = ref<HTMLElement | null>(null)

function openViewer(a: MessageAttachment) {
  viewer.value = a
  nextTick(() => viewerCloseEl.value?.focus())
}

function onGlobalKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (viewer.value) { viewer.value = null; return }
  if (attachMenu.value) attachMenu.value = false
}

const isMediaOnly = (m: ProjectMessage) => !!m.attachment?.is_image && !m.body && !m.task

function extOf(name: string) {
  const ext = name.match(/\.([a-z0-9]{1,5})$/i)?.[1]
  return ext ? ext.toUpperCase() : 'ARQ'
}

function fmtSize(bytes: number) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb < 10 ? 1 : 0).replace('.', ',')} MB`
}

/* ── Ao vivo ────────────────────────────────────────────────────── */
const channelName = `project.${projectId}`
const channel = echo ? echo.private(channelName) : null

function onMessage(m: ProjectMessage) {
  if (!m || typeof m.id !== 'number') return
  const nearBottom = isNearBottom()
  const isNew = upsert(m)
  if (m.user) stopTyping(m.user.id)
  if (!isNew) return
  flash(m.id)
  nextTick(() => {
    if (nearBottom || (m.user && m.user.id === meId.value)) scrollToBottom(true)
    else unseen.value++
  })
}

/* Digitando: avisa no máximo a cada 2,5 s; o aviso some sozinho depois de 3 s. */
const typers = ref<Array<{ id: number; name: string }>>([])
const typerTimers = new Map<number, ReturnType<typeof setTimeout>>()
let lastTypingSent = 0

function onTyping(e: { id?: number; name?: string }) {
  if (!e?.id || e.id === meId.value) return
  const id = e.id
  if (!typers.value.some(t => t.id === id)) typers.value.push({ id, name: firstName(e.name || 'Alguém') })
  clearTimeout(typerTimers.get(id))
  typerTimers.set(id, setTimeout(() => stopTyping(id), 3000))
}

function stopTyping(id: number) {
  clearTimeout(typerTimers.get(id))
  typerTimers.delete(id)
  typers.value = typers.value.filter(t => t.id !== id)
}

function sendTyping() {
  if (!channel || !text.value.trim()) return
  const now = Date.now()
  if (now - lastTypingSent < 2500) return
  lastTypingSent = now
  try { channel.whisper('typing', { id: meId.value, name: meName.value }) } catch { /* sem tempo real: segue sem aviso */ }
}

const typingText = computed(() => {
  const t = typers.value
  if (!t.length) return ''
  if (t.length === 1) return `${t[0].name} está digitando`
  if (t.length === 2) return `${t[0].name} e ${t[1].name} estão digitando`
  return 'Várias pessoas estão digitando'
})

/* ── Citar tarefa com # ─────────────────────────────────────────── */
interface PickTask { id: number; title: string; label: string; color: string | null }
const tasks = ref<PickTask[] | null>(null)
const tasksLoading = ref(false)
const cited = ref<PickTask | null>(null)
const picker = reactive({ open: false, query: '', start: -1, index: 0 })

async function ensureTasks() {
  if (tasks.value || tasksLoading.value) return
  tasksLoading.value = true
  try {
    const [t, c] = await Promise.all([tasksApi.list(projectId), columnsApi.list(projectId).catch(() => ({ data: [] }))])
    const cols = new Map(c.data.map(col => [col.key, col]))
    tasks.value = t.data.map(task => ({
      id: task.id,
      title: task.title,
      label: cols.get(task.status)?.label ?? task.status,
      color: cols.get(task.status)?.color ?? null,
    }))
  } catch {
    tasks.value = []
    toast.error('Não foi possível carregar as tarefas do projeto.')
  } finally {
    tasksLoading.value = false
  }
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

const pickerItems = computed(() => {
  const all = tasks.value ?? []
  const q = norm(picker.query)
  if (!q) return all.slice(0, 8)
  const starts: PickTask[] = [], has: PickTask[] = []
  for (const t of all) {
    const n = norm(t.title)
    if (n.startsWith(q)) starts.push(t)
    else if (n.includes(q)) has.push(t)
  }
  return [...starts, ...has].slice(0, 8)
})

watch(() => picker.query, () => { picker.index = 0 })
watch(() => picker.open, open => { if (open) { attachMenu.value = false; nextTick(measureRoom) } })

function detectHash() {
  const el = inputEl.value
  if (!el) return
  const caret = el.selectionStart ?? text.value.length
  const before = text.value.slice(0, caret)
  const m = before.match(/(?:^|\s)#([^\n#]{0,40})$/)
  if (!m) { closePicker(); return }
  picker.query = m[1]
  picker.start = caret - m[1].length - 1
  if (!picker.open) { picker.open = true; picker.index = 0 }
  ensureTasks()
}

function closePicker() {
  picker.open = false
  picker.query = ''
  picker.start = -1
}

function closePickerSoon() {
  setTimeout(() => { if (document.activeElement !== inputEl.value) closePicker() }, 120)
}

async function chooseTask(t: PickTask) {
  const el = inputEl.value
  const caret = el?.selectionStart ?? text.value.length
  const start = picker.start >= 0 ? picker.start : caret
  // Tira o "#busca" do texto; a tarefa vira o chip acima do campo
  let head = text.value.slice(0, start)
  const tail = text.value.slice(caret)
  if (head.endsWith(' ') && tail.startsWith(' ')) head = head.slice(0, -1)
  text.value = head + tail
  cited.value = t
  closePicker()
  await nextTick()
  autoGrow()
  el?.focus()
  el?.setSelectionRange(head.length, head.length)
}

async function startHash() {
  const el = inputEl.value
  if (!el) return
  const caret = el.selectionStart ?? text.value.length
  const head = text.value.slice(0, caret)
  const glue = head && !/\s$/.test(head) ? ' #' : '#'
  text.value = head + glue + text.value.slice(caret)
  await nextTick()
  el.focus()
  const pos = head.length + glue.length
  el.setSelectionRange(pos, pos)
  autoGrow()
  detectHash()
}

/* ── Campo de mensagem ──────────────────────────────────────────── */
const inputEl = ref<HTMLTextAreaElement | null>(null)

function autoGrow() {
  const el = inputEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`
}

function onInput() {
  autoGrow()
  detectHash()
  sendTyping()
}

function onKeydown(e: KeyboardEvent) {
  if (picker.open && pickerItems.value.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); picker.index = (picker.index + 1) % pickerItems.value.length; return }
    if (e.key === 'ArrowUp') { e.preventDefault(); picker.index = (picker.index - 1 + pickerItems.value.length) % pickerItems.value.length; return }
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { e.preventDefault(); chooseTask(pickerItems.value[picker.index]); return }
  }
  if (picker.open && e.key === 'Escape') { e.preventDefault(); closePicker(); return }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send() }
}

/* ── Teclado do celular ─────────────────────────────────────────────
 * No iPhone a tela "de layout" não encolhe quando o teclado abre; só a parte
 * visível (visualViewport) encolhe. Enquanto o campo está focado no celular:
 * a barra de baixo do app some (html.chat-typing), o campo encosta logo acima
 * do teclado e a conversa rola até a última mensagem. */
const mobileQuery = window.matchMedia('(max-width: 1023px)')
const mobile = ref(mobileQuery.matches)
const kb = reactive({ focused: false, offset: 0 })
const typingMobile = computed(() => kb.focused && mobile.value)
const keyboardOpen = computed(() => typingMobile.value && kb.offset > 40)

function onMobileChange(e: MediaQueryListEvent) { mobile.value = e.matches; setTypingClass() }

function setTypingClass() {
  document.documentElement.classList.toggle('chat-typing', typingMobile.value)
}

function readViewport() {
  const vv = window.visualViewport
  // Com zoom de pinça a conta não vale: fica na posição normal
  if (!vv || vv.scale > 1.01) { kb.offset = 0; return }
  kb.offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
}

let vvFrame = 0
function onViewport() {
  if (vvFrame) return
  vvFrame = requestAnimationFrame(() => {
    vvFrame = 0
    const vv = window.visualViewport
    // O Safari empurra a página para cima ao focar o campo (some o cabeçalho).
    // Com o campo já encostado no teclado, desfaz o empurrão.
    if (vv && typingMobile.value && vv.offsetTop > 0 && vv.scale <= 1.01) window.scrollTo(0, 0)
    readViewport()
    nextTick(measureRoom)
  })
}

function onInputFocus() {
  kb.focused = true
  setTypingClass()
  readViewport()
  nextTick(measureRoom)
}

function onInputBlur() {
  closePickerSoon()
  // Tocar em # ou no clipe não tira o foco; trocar de campo ou fechar o teclado sim
  setTimeout(() => {
    if (document.activeElement === inputEl.value) return
    kb.focused = false
    setTypingClass()
    readViewport()
  }, 150)
}

// Teclado acabou de abrir: mostra a última mensagem logo acima do campo
watch(keyboardOpen, open => {
  if (open) nextTick(() => requestAnimationFrame(() => scrollToBottom(false)))
})

/* ── Rolagem ────────────────────────────────────────────────────── */
const rootEl = ref<HTMLElement | null>(null)
const dockEl = ref<HTMLElement | null>(null)
const formEl = ref<HTMLElement | null>(null)
const composerHeight = ref(76)
const dockBox = reactive({ left: '16px', width: 'calc(100% - 32px)' })
/** Distância do campo ao fim da tela quando o teclado está fechado (medida). */
const restBottom = ref(74)
/** Espaço livre acima do campo, para a lista do # não sair da tela. */
const room = ref(320)

const dockStyle = computed(() => {
  const style: Record<string, string> = { left: dockBox.left, width: dockBox.width }
  if (typingMobile.value) {
    style.bottom = kb.offset > 0 ? `${kb.offset + 8}px` : 'calc(env(safe-area-inset-bottom) + 8px)'
  }
  return style
})

// Com o teclado aberto, o fim da conversa precisa subir junto com o campo
const spacerHeight = computed(() => {
  const extra = typingMobile.value && kb.offset > 0 ? Math.max(0, kb.offset + 8 - restBottom.value) : 0
  return composerHeight.value + 16 + extra
})

function scroller(): HTMLElement {
  return (rootEl.value?.closest('main') as HTMLElement | null) ?? (document.scrollingElement as HTMLElement)
}

function isNearBottom() {
  const sc = scroller()
  return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140
}

let pinnedUntil = 0
let pinned = true

function scrollToBottom(smooth: boolean) {
  const sc = scroller()
  sc.scrollTo({ top: sc.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  unseen.value = 0
  pinned = true
  pinnedUntil = Date.now() + 700
}

function onScroll() {
  const sc = scroller()
  if (Date.now() > pinnedUntil) pinned = isNearBottom()
  if (sc.scrollTop < 120) loadOlder()
  if (unseen.value && isNearBottom()) unseen.value = 0
}

/** Foto terminou de carregar e empurrou a conversa: se estava no fim, continua no fim. */
function onMediaLoad() {
  if (pinned) scrollToBottom(false)
}

function measureRoom() {
  const form = formEl.value
  if (!form) return
  const vvTop = window.visualViewport?.offsetTop ?? 0
  const above = (typingText.value ? 30 : 0) + (unseen.value ? 38 : 0)
  room.value = Math.max(120, Math.floor(form.getBoundingClientRect().top - vvTop - 18 - above))
}

/* O campo fica preso na tela, alinhado à coluna da conversa. */
function syncDock() {
  const r = rootEl.value?.getBoundingClientRect()
  if (r && r.width) { dockBox.left = `${r.left}px`; dockBox.width = `${r.width}px` }
  const dock = dockEl.value
  if (dock) {
    composerHeight.value = formEl.value?.offsetHeight ?? dock.offsetHeight
    if (!typingMobile.value) {
      const gap = window.innerHeight - dock.getBoundingClientRect().bottom
      if (gap > 0 && gap < 240) restBottom.value = gap
    }
  }
  measureRoom()
}

function onResize() {
  readViewport()
  syncDock()
}

let ro: ResizeObserver | null = null
let poll: ReturnType<typeof setInterval> | null = null
let scrollTarget: HTMLElement | null = null
let prevAnchor = ''

function onFocusBack() {
  if (document.visibilityState === 'visible') loadLatest()
}

onMounted(async () => {
  scrollTarget = scroller()
  scrollTarget.addEventListener('scroll', onScroll, { passive: true })
  // O navegador não "segura" a rolagem sozinho: quem mantém a posição ao
  // carregar as anteriores é o loadOlder (senão a tela pularia duas vezes)
  prevAnchor = scrollTarget.style.overflowAnchor
  scrollTarget.style.overflowAnchor = 'none'
  syncDock()
  ro = new ResizeObserver(syncDock)
  if (rootEl.value) ro.observe(rootEl.value)
  if (dockEl.value) ro.observe(dockEl.value)
  window.addEventListener('resize', onResize)
  window.visualViewport?.addEventListener('resize', onViewport)
  window.visualViewport?.addEventListener('scroll', onViewport)
  mobileQuery.addEventListener('change', onMobileChange)
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('keydown', onGlobalKey)
  // A troca de tela desliza o conteúdo; alinha de novo quando ela termina
  setTimeout(syncDock, 350)
  document.addEventListener('visibilitychange', onFocusBack)

  if (channel) {
    channel.listen('.message.sent', onMessage)
    channel.listenForWhisper('typing', onTyping)
  } else {
    // Sem tempo real: confere de tempos em tempos
    poll = setInterval(() => loadLatest(), 12000)
  }

  await loadLatest(true)
})

onBeforeUnmount(() => {
  scrollTarget?.removeEventListener('scroll', onScroll)
  if (scrollTarget) scrollTarget.style.overflowAnchor = prevAnchor
  ro?.disconnect()
  window.removeEventListener('resize', onResize)
  window.visualViewport?.removeEventListener('resize', onViewport)
  window.visualViewport?.removeEventListener('scroll', onViewport)
  if (vvFrame) cancelAnimationFrame(vvFrame)
  mobileQuery.removeEventListener('change', onMobileChange)
  document.removeEventListener('pointerdown', onOutside, true)
  document.removeEventListener('keydown', onGlobalKey)
  document.removeEventListener('visibilitychange', onFocusBack)
  document.documentElement.classList.remove('chat-typing')
  clearAttached()
  for (const p of pending.value) if (p.preview) URL.revokeObjectURL(p.preview)
  if (poll) clearInterval(poll)
  typerTimers.forEach(t => clearTimeout(t))
  if (channel) {
    // Nunca sai do canal: ele é o mesmo do Kanban
    channel.stopListening('.message.sent', onMessage)
    channel.stopListeningForWhisper('typing', onTyping)
  }
})

/* ── Apresentação ───────────────────────────────────────────────── */
type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; m: ProjectMessage; first: boolean }

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

function dayLabel(d: Date) {
  const today = new Date()
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1)
  if (dayKey(d) === dayKey(today)) return 'Hoje'
  if (dayKey(d) === dayKey(yesterday)) return 'Ontem'
  return d.toLocaleDateString('pt-BR', d.getFullYear() === today.getFullYear()
    ? { day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
}

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  let lastDay = ''
  let prev: ProjectMessage | null = null
  for (const m of messages.value) {
    const d = new Date(m.created_at)
    const k = dayKey(d)
    if (k !== lastDay) {
      out.push({ kind: 'day', key: `d-${k}`, label: dayLabel(d) })
      lastDay = k
      prev = null
    }
    const sameRun = !!prev && prev.user?.id === m.user?.id
      && d.getTime() - new Date(prev.created_at).getTime() < 5 * 60 * 1000
    out.push({ kind: 'msg', key: `m-${m.id}`, m, first: !sameRun })
    prev = m
  }
  return out
})

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
const taskLink = (taskId: number) => ({ path: `/projects/${projectId}/kanban`, query: { tarefa: String(taskId) } })

const NAME_COLORS = ['#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6', '#f97316', '#8b5cf6', '#ef4444', '#06b6d4', '#84cc16']
const nameColor = (id?: number) => (id ? NAME_COLORS[id % NAME_COLORS.length] : 'rgb(var(--d-400))')

// Cor da coluna do Kanban vem como classe ("text-blue-400"); aqui vira cor de verdade.
const COLUMN_HEX: Record<string, string> = {
  slate: '#94a3b8', gray: '#9ca3af', zinc: '#a1a1aa', yellow: '#facc15', amber: '#fbbf24', orange: '#fb923c',
  red: '#f87171', rose: '#fb7185', pink: '#f472b6', fuchsia: '#e879f9', purple: '#c084fc', violet: '#a78bfa',
  indigo: '#818cf8', blue: '#60a5fa', sky: '#38bdf8', cyan: '#22d3ee', teal: '#2dd4bf', emerald: '#34d399',
  green: '#4ade80', lime: '#a3e635',
}
function columnHex(color: string | null | undefined) {
  if (!color) return '#9b5cff'
  if (color.startsWith('#')) return color
  const name = color.match(/(?:text|bg)-([a-z]+)-\d{2,3}/)?.[1]
  return (name && COLUMN_HEX[name]) || '#9b5cff'
}
</script>

<style>
/* Digitando no celular: a barra de baixo do app sai para o campo encostar no teclado */
@media (max-width: 1023px) {
  html.chat-typing .mtb { display: none !important; }
}
</style>

<style scoped>
.cp-root { max-width: 820px; margin: 0 auto; }
.cp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 0.75rem; margin-bottom: 0.75rem; }
.cp-sub { margin-top: 0.15rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; font-size: 13px; color: rgb(var(--d-400)); min-width: 0; }
.cp-live { display: inline-flex; align-items: center; gap: 0.35rem; margin-left: 0.25rem; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; color: rgb(var(--ink-strong)); background: rgb(34 197 94 / 0.12); border: 1px solid rgb(34 197 94 / 0.3); }
.cp-live i { width: 6px; height: 6px; border-radius: 999px; background: #22c55e; box-shadow: 0 0 8px #22c55e; animation: cp-pulse 2s infinite; }

.cp-list { display: flex; flex-direction: column; gap: 3px; }
.cp-older, .cp-start { display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.5rem 0 0.75rem; font-size: 12px; color: rgb(var(--d-400)); }
.cp-spin { width: 13px; height: 13px; border-radius: 999px; border: 2px solid rgb(var(--d-700)); border-top-color: rgb(var(--accent-500)); animation: cp-rot 0.8s linear infinite; }

.cp-day { display: flex; justify-content: center; margin: 0.9rem 0 0.5rem; position: sticky; top: 0; z-index: 2; pointer-events: none; }
.cp-day span { padding: 3px 11px; border-radius: 999px; font-size: 11.5px; font-weight: 700; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(8px); }

.cp-row { display: flex; justify-content: flex-start; }
.cp-row.first { margin-top: 0.45rem; }
.cp-row.me { justify-content: flex-end; }
.cp-bubble {
  position: relative; max-width: min(82%, 560px); padding: 0.5rem 0.8rem 0.4rem; border-radius: 18px;
  color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700));
  overflow-wrap: anywhere;
}
.cp-row:not(.me).first .cp-bubble { border-top-left-radius: 6px; }
.cp-row.me .cp-bubble { color: #fff; background: linear-gradient(135deg, rgb(var(--accent-600)), rgb(var(--accent-500))); border-color: transparent; box-shadow: 0 8px 22px -14px rgb(var(--accent-500)); }
.cp-row.me.first .cp-bubble { border-top-right-radius: 6px; }
.cp-row.fresh .cp-bubble { animation: cp-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
.cp-bubble.media { padding: 4px 4px 0.3rem; }
.cp-bubble.media .cp-name { padding: 2px 6px 0; }
.cp-bubble.media .cp-time { padding: 0 6px; }
.cp-name { display: block; margin-bottom: 1px; font-size: 11.5px; font-weight: 800; }
.cp-text { font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
.cp-time { display: block; margin-top: 2px; text-align: right; font-size: 10.5px; color: rgb(var(--d-400)); }
.cp-row.me .cp-time { color: rgb(255 255 255 / 0.7); }
.cp-gone { font-size: 13px; font-style: italic; color: rgb(var(--d-400)); }
.cp-row.me .cp-gone { color: rgb(255 255 255 / 0.75); }

/* Foto na bolha */
.cp-img {
  display: block; position: relative; margin: 2px 0 4px; max-width: 240px; min-width: 120px; min-height: 90px; overflow: hidden;
  border-radius: 14px; background: rgb(var(--d-900)); cursor: zoom-in;
}
.cp-img img { display: block; width: 100%; max-width: 240px; max-height: 320px; object-fit: cover; }
.cp-row.me .cp-img { background: rgb(255 255 255 / 0.12); }
.cp-img:focus-visible { outline: 2px solid rgb(var(--accent-400)); outline-offset: 2px; }
.cp-img.is-pending { cursor: default; }
.cp-img.is-pending img { opacity: 0.6; filter: saturate(0.8); }

/* Arquivo na bolha */
.cp-file {
  display: flex; align-items: center; gap: 0.6rem; min-width: 200px; max-width: 280px; margin: 2px 0 4px; padding: 0.5rem 0.65rem 0.5rem 0.5rem;
  border-radius: 13px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: border-color 0.15s, transform 0.15s;
}
a.cp-file:hover { border-color: rgb(var(--accent-500) / 0.6); transform: translateY(-1px); }
.cp-row.me .cp-file { color: #fff; background: rgb(255 255 255 / 0.14); border-color: rgb(255 255 255 / 0.22); }
.cp-row.me a.cp-file:hover { border-color: rgb(255 255 255 / 0.5); }
.cp-file-ic { position: relative; flex: 0 0 auto; display: grid; place-items: center; width: 38px; height: 44px; color: rgb(var(--accent-500)); }
.cp-row.me .cp-file-ic { color: #fff; }
.cp-file-ic svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; }
.cp-file-ic b { position: relative; top: 5px; font-size: 8.5px; font-weight: 900; letter-spacing: 0.02em; }
.cp-file-meta { display: flex; min-width: 0; flex-direction: column; }
.cp-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 700; }
.cp-file-size { font-size: 11.5px; color: rgb(var(--d-400)); }
.cp-row.me .cp-file-size { color: rgb(255 255 255 / 0.72); }

/* Enviando */
.cp-pending { min-width: 160px; }
.cp-bar { position: relative; display: block; height: 3px; margin-top: 6px; overflow: hidden; border-radius: 999px; background: rgb(255 255 255 / 0.22); }
.cp-bar::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 40%; border-radius: inherit; background: rgb(255 255 255 / 0.9); animation: cp-indet 1.1s ease-in-out infinite; }
.cp-row.me .cp-pending.failed { background: rgb(var(--d-800)); color: rgb(var(--ink-strong)); border: 1px solid rgb(239 68 68 / 0.5); box-shadow: none; }
.cp-pending.failed .cp-file { color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border-color: rgb(var(--d-700)); }
.cp-pending.failed .cp-file-ic { color: rgb(var(--accent-500)); }
.cp-pending.failed .cp-file-size { color: rgb(var(--d-400)); }
.cp-err { margin-top: 4px; font-size: 12.5px; line-height: 1.4; font-weight: 600; color: #ef4444; }
.cp-err-actions { display: flex; justify-content: flex-end; gap: 0.4rem; margin-top: 6px; }
.cp-err-actions button { padding: 4px 10px; border-radius: 9px; font-size: 12px; font-weight: 700; color: rgb(var(--d-400)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); }
.cp-err-actions button.strong { color: #fff; background: rgb(var(--accent-500)); border-color: transparent; }

.cp-task {
  display: flex; align-items: center; gap: 0.5rem; margin-top: 0.4rem; padding: 0.5rem 0.6rem; border-radius: 12px;
  font-size: 12.5px; background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: transform 0.15s, border-color 0.15s;
}
.cp-task:hover { border-color: rgb(var(--accent-500) / 0.6); transform: translateY(-1px); }
.cp-row.me .cp-task { background: rgb(255 255 255 / 0.14); border-color: rgb(255 255 255 / 0.22); color: #fff; }
.cp-row.me .cp-task:hover { border-color: rgb(255 255 255 / 0.5); }
.cp-dot { flex: 0 0 auto; width: 9px; height: 9px; border-radius: 999px; box-shadow: 0 0 0 3px rgb(var(--d-700) / 0.5); }
.cp-task-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.cp-task-col, .cp-pick-col {
  margin-left: auto; flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700;
  color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.14);
}
.cp-row.me .cp-task-col { color: #fff; background: rgb(255 255 255 / 0.2); }

.cp-skeleton { display: flex; flex-direction: column; gap: 0.6rem; padding-top: 0.5rem; }
.cp-sk { height: 38px; border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); animation: cp-shimmer 1.4s ease-in-out infinite; }
.cp-sk.me { align-self: flex-end; background: rgb(var(--accent-500) / 0.18); border-color: transparent; }

.cp-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 0.25rem; padding: 3.5rem 1rem 2rem; }
.cp-empty-art { position: relative; display: grid; place-items: center; width: 84px; height: 84px; margin-bottom: 0.75rem; border-radius: 28px; background: radial-gradient(circle at 30% 25%, rgb(255 255 255 / 0.25), transparent 50%), linear-gradient(135deg, #7b4dff, #ff5fa2); box-shadow: 0 18px 40px -18px #7b4dff; animation: cp-float 4s ease-in-out infinite; }
.cp-empty-art svg { width: 44px; height: 44px; fill: none; stroke: #fff; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.cp-empty-art i { position: absolute; bottom: -10px; width: 7px; height: 7px; border-radius: 999px; background: rgb(var(--accent-500)); animation: cp-blink 1.2s infinite; }
.cp-empty-art i:nth-of-type(1) { left: 28px; }
.cp-empty-art i:nth-of-type(2) { left: 39px; animation-delay: 0.2s; }
.cp-empty-art i:nth-of-type(3) { left: 50px; animation-delay: 0.4s; }
.cp-empty-tip { margin-top: 0.75rem; font-size: 12.5px; color: rgb(var(--d-400)); }
.cp-empty-tip kbd { padding: 1px 6px; border-radius: 6px; font-weight: 800; color: rgb(var(--ink-strong)); background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); }

/* Campo preso embaixo: no celular, logo acima da barra de baixo do app (ou do teclado, via style) */
.cp-dock { position: fixed; z-index: 35; bottom: calc(var(--mtb-top) + 10px); display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.cp-dock > * { pointer-events: auto; }
@media (min-width: 1024px) { .cp-dock { bottom: calc(16px + env(safe-area-inset-bottom)); } }

.cp-composer {
  position: relative; display: flex; flex-direction: column; gap: 6px; padding: 6px; border-radius: 20px;
  background: rgb(var(--d-800) / 0.94); border: 1px solid rgb(var(--d-700)); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 14px 40px -20px rgb(var(--accent-700) / 0.45), 0 2px 6px -2px rgb(var(--d-950) / 0.35);
  transition: border-color 0.15s, box-shadow 0.15s;
}
.cp-composer:focus-within { border-color: rgb(var(--accent-500) / 0.55); box-shadow: 0 0 0 3px rgb(var(--accent-500) / 0.12), 0 14px 40px -20px rgb(var(--accent-700) / 0.5); }
.cp-input-row { display: flex; align-items: flex-end; gap: 6px; }
.cp-input {
  flex: 1 1 auto; min-width: 0; min-height: 40px; max-height: 150px; resize: none; padding: 9px 4px; border: 0; border-radius: 0; outline: none;
  background: transparent; -webkit-appearance: none; appearance: none; box-shadow: none; scrollbar-width: none;
  font-size: 16px; line-height: 1.4; color: rgb(var(--ink-strong)); caret-color: rgb(var(--accent-500));
}
.cp-input::placeholder { color: rgb(var(--d-400)); opacity: 1; }
@media (min-width: 1024px) { .cp-input { font-size: 14.5px; } }
.cp-tool {
  flex: 0 0 auto; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px;
  color: rgb(var(--d-400)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); transition: color 0.15s, border-color 0.15s, background 0.15s;
}
.cp-tool:hover, .cp-tool.on { color: rgb(var(--accent-500)); border-color: rgb(var(--accent-500) / 0.5); }
.cp-tool.on { background: rgb(var(--accent-500) / 0.12); }
.cp-tool:focus-visible, .cp-send:focus-visible { outline: 2px solid rgb(var(--accent-500)); outline-offset: 2px; }
.cp-tool svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.cp-hash { font-size: 17px; font-weight: 800; }
@media (max-width: 380px) { .cp-tool, .cp-send { width: 36px; } .cp-input-row { gap: 4px; } }
.cp-send {
  flex: 0 0 auto; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; color: #fff;
  background: linear-gradient(135deg, rgb(var(--accent-500)), rgb(var(--accent-700))); box-shadow: 0 8px 20px -10px rgb(var(--accent-500));
  transition: transform 0.15s, background 0.15s, color 0.15s;
}
.cp-send:hover:not(:disabled) { transform: translateY(-1px); }
.cp-send:disabled { color: rgb(var(--d-400)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--d-700)); box-shadow: none; }
.cp-send svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }

/* Chips acima do campo: anexo escolhido e tarefa citada */
.cp-chip { display: flex; align-items: center; gap: 0.5rem; margin: 2px 2px 0; padding: 0.35rem 0.4rem 0.35rem 0.6rem; border-radius: 13px; font-size: 12.5px; color: rgb(var(--ink-strong)); background: rgb(var(--d-900)); border: 1px solid rgb(var(--accent-500) / 0.35); }
.cp-chip-thumb { flex: 0 0 auto; width: 34px; height: 34px; margin-left: -0.25rem; border-radius: 9px; object-fit: cover; }
.cp-chip-ic { flex: 0 0 auto; display: grid; place-items: center; width: 28px; height: 28px; margin-left: -0.15rem; border-radius: 8px; color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.12); }
.cp-chip-ic svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
.cp-chip-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.cp-chip-size { margin-left: auto; flex: 0 0 auto; font-size: 11px; color: rgb(var(--d-400)); }
.cp-chip-x { flex: 0 0 auto; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; color: rgb(var(--d-400)); }
.cp-chip-x:hover { color: rgb(var(--ink-strong)); background: rgb(var(--d-700)); }
.cp-chip-x svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
.cp-chip .cp-pick-col { margin-left: auto; }

/* Menu do clipe (abre acima do campo) */
.cp-menu {
  position: absolute; left: 6px; bottom: calc(100% + 8px); z-index: 2; display: flex; flex-direction: column; min-width: 210px; padding: 6px;
  border-radius: 16px; background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); box-shadow: 0 18px 44px -18px rgb(var(--accent-700) / 0.55);
  animation: cp-up 0.16s ease-out;
}
.cp-menu-item { display: flex; align-items: center; gap: 0.6rem; padding: 0.55rem 0.6rem; border-radius: 11px; text-align: left; font-size: 14px; font-weight: 600; color: rgb(var(--ink-strong)); }
.cp-menu-item:hover, .cp-menu-item:focus-visible { outline: none; background: rgb(var(--accent-500) / 0.12); }
.cp-menu-ic { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.12); }
.cp-menu-ic svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.cp-file-in { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; overflow: hidden; clip: rect(0 0 0 0); }

.cp-picker {
  max-height: min(320px, calc(var(--cp-room, 320px) - env(safe-area-inset-top))); overflow-y: auto; overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch; padding: 6px; border-radius: 18px;
  background: rgb(var(--d-800)); border: 1px solid rgb(var(--d-700)); box-shadow: 0 18px 44px -18px rgb(var(--accent-700) / 0.55);
  animation: cp-up 0.18s ease-out;
}
.cp-picker-head { position: sticky; top: -6px; margin: -6px -6px 0; padding: 10px 14px 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: rgb(var(--d-400)); background: rgb(var(--d-800)); }
.cp-picker-empty { padding: 10px 8px; font-size: 13px; color: rgb(var(--d-400)); }
.cp-pick { display: flex; width: 100%; align-items: center; gap: 0.55rem; padding: 0.55rem 0.6rem; border-radius: 12px; text-align: left; font-size: 13.5px; color: rgb(var(--ink-strong)); }
.cp-pick.on { background: rgb(var(--accent-500) / 0.14); }
.cp-pick-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }

.cp-typing { display: flex; align-items: center; gap: 3px; align-self: flex-start; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; color: rgb(var(--d-400)); background: rgb(var(--d-900) / 0.85); border: 1px solid rgb(var(--d-700)); }
.cp-typing i { width: 5px; height: 5px; border-radius: 999px; background: rgb(var(--d-400)); animation: cp-blink 1.2s infinite; }
.cp-typing i:nth-of-type(2) { animation-delay: 0.2s; }
.cp-typing i:nth-of-type(3) { animation-delay: 0.4s; margin-right: 4px; }

.cp-unseen {
  align-self: center; display: inline-flex; align-items: center; gap: 0.35rem; padding: 5px 12px; border-radius: 999px;
  font-size: 12px; font-weight: 700; color: #fff; background: linear-gradient(135deg, rgb(var(--accent-600)), rgb(var(--accent-500))); box-shadow: 0 10px 24px -12px rgb(var(--accent-500));
  animation: cp-up 0.2s ease-out;
}
.cp-unseen svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }

/* Foto em tela cheia */
.cp-viewer {
  position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center;
  padding: calc(64px + env(safe-area-inset-top)) 12px calc(16px + env(safe-area-inset-bottom));
  background: rgb(0 0 0 / 0.92); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
}
.cp-viewer-bar {
  position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 0.5rem;
  padding: calc(10px + env(safe-area-inset-top)) 12px 10px 16px; color: #fff;
}
.cp-viewer-name { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700; }
.cp-viewer-btn { flex: 0 0 auto; display: grid; place-items: center; height: 38px; padding: 0 14px; border-radius: 12px; font-size: 13px; font-weight: 700; color: #fff; background: rgb(255 255 255 / 0.12); }
.cp-viewer-btn:hover { background: rgb(255 255 255 / 0.2); }
.cp-viewer-btn.icon { width: 38px; padding: 0; }
.cp-viewer-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
.cp-viewer-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 10px; box-shadow: 0 30px 80px -30px rgb(0 0 0 / 0.8); }
.cp-fade-enter-active, .cp-fade-leave-active { transition: opacity 0.18s ease; }
.cp-fade-enter-active .cp-viewer-img { transition: transform 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.1); }
.cp-fade-enter-from, .cp-fade-leave-to { opacity: 0; }
.cp-fade-enter-from .cp-viewer-img { transform: scale(0.94); }

@keyframes cp-blink { 0%, 80%, 100% { opacity: 0.25; } 40% { opacity: 1; } }
@keyframes cp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
@keyframes cp-rot { to { transform: rotate(360deg); } }
@keyframes cp-in { from { opacity: 0; transform: translateY(8px) scale(0.97); } to { opacity: 1; transform: none; } }
@keyframes cp-up { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes cp-float { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-6px) rotate(3deg); } }
@keyframes cp-shimmer { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
@keyframes cp-indet { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) {
  .cp-row.fresh .cp-bubble, .cp-empty-art, .cp-sk, .cp-picker, .cp-unseen, .cp-menu { animation: none; }
  .cp-bar::after { animation-duration: 2.4s; }
}
</style>
