<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
      @click.self="$emit('close')">
      <div class="w-full max-w-2xl bg-dark-800 border border-dark-700 rounded-2xl shadow-2xl animate-slide-up max-h-[90vh] flex flex-col">

        <!-- Header -->
        <div class="flex items-center justify-between px-6 py-4 border-b border-dark-700 flex-shrink-0">
          <h2 class="font-semibold text-strong flex items-center gap-2">
            Gerar plano com IA
          </h2>
          <button aria-label="Fechar" @click="$emit('close')" class="p-1 rounded-lg hover:bg-dark-700 text-dark-400">
            <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Esfera: caos enquanto a IA lê o enunciado, Kanban quando o plano chega -->
        <div v-if="!business" ref="orbBox" class="relative h-32 flex-shrink-0 overflow-hidden border-b border-dark-700 sm:h-40">
          <LivingOrbView
            ref="orbRef" class="h-full w-full" :count="2200"
            :fraction="generating ? 0 : step === 'preview' ? 1 : 0.45"
            :shape="step === 'preview' ? 'kanban' : 'sphere'"
          />
          <p class="pointer-events-none absolute bottom-2.5 left-4 z-10 text-xs font-medium text-dark-300">{{ orbCaption }}</p>
        </div>

        <!-- ── Etapa 1: entrada ───────────────────────────── -->
        <div v-if="step === 'input'" class="p-6 space-y-4 overflow-y-auto">
          <!-- Visual Business: aviso discreto enquanto a IA trabalha -->
          <div v-if="business && generating" class="ai-biz-load" role="status">
            <span class="ai-biz-spin" aria-hidden="true" />
            <div class="min-w-0">
              <p class="text-sm font-medium text-strong">Analisando o escopo…</p>
              <p class="text-xs text-dark-400">A IA está montando as tarefas. Você revisa tudo antes de criar.</p>
            </div>
          </div>
          <p class="text-sm text-dark-400">
            {{ business ? 'Cole o escopo do projeto (ou anexe o PDF) e a IA monta as tarefas do Kanban. Você revisa tudo antes de criar.' : 'Cole o enunciado do trabalho (ou anexe o PDF) e a IA monta as tarefas do Kanban. Você revisa tudo antes de criar.' }}
          </p>

          <div>
            <label class="label" for="ai-1">{{ business ? 'Escopo do projeto' : 'Enunciado do trabalho' }}</label>
            <textarea id="ai-1" ref="textArea" v-model="content" rows="7" class="input resize-none" :class="{ 'storm-out': generating && !business }" :readonly="generating && business"
              :placeholder="business ? 'Cole aqui o escopo, requisitos, critérios de aceite...' : 'Cole aqui o enunciado, requisitos, critérios de avaliação...'" />
          </div>

          <div>
            <label class="label" for="ai-2">Ou anexe um PDF <span class="text-dark-600 font-normal">(opcional)</span></label>
            <input id="ai-2" ref="fileInput" type="file" accept="application/pdf" class="hidden" @change="onFile" />
            <div class="flex items-center gap-2">
              <button type="button" @click="fileInput?.click()" class="btn-secondary text-sm">
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                    d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
                Escolher PDF
              </button>
              <span v-if="file" class="text-xs text-dark-300 truncate flex-1">{{ file.name }}</span>
              <button v-if="file" @click="file = null" class="text-dark-500 hover:text-red-400 text-xs">remover</button>
            </div>
          </div>

          <div>
            <label class="label" for="ai-3">Data de entrega <span class="text-dark-600 font-normal">(opcional)</span></label>
            <input id="ai-3" v-model="dueDate" type="date" class="input" />
          </div>

          <p v-if="aiLocked" class="text-sm text-amber-300 bg-amber-400/10 border border-amber-400/20 rounded-lg px-3 py-2">
            A IA que monta o plano do trabalho faz parte dos planos Pro Grupo, Ultra Grupo e Business.
            <router-link to="/settings/plans" class="underline font-medium" @click="$emit('close')">Ver planos</router-link>
          </p>
          <p v-if="error" class="text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">{{ error }}</p>

          <div class="flex gap-3 pt-1">
            <button @click="$emit('close')" class="btn-secondary flex-1 justify-center">Cancelar</button>
            <button @click="generate" :disabled="aiLocked || generating || (!content.trim() && !file)" class="btn-primary flex-1 justify-center disabled:opacity-50">
              <span v-if="generating" class="flex items-center gap-2">
                <span class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Gerando...
              </span>
              <span v-else>Gerar plano</span>
            </button>
          </div>
        </div>

        <!-- ── Etapa 2: preview editável ──────────────────── -->
        <template v-else>
          <div class="px-6 py-3 border-b border-dark-700 flex-shrink-0">
            <p class="text-sm text-dark-300">
              <span class="font-semibold text-strong">{{ tasks.length }}</span> tarefa{{ tasks.length !== 1 ? 's' : '' }} gerada{{ tasks.length !== 1 ? 's' : '' }} — revise e edite antes de criar.
            </p>
          </div>

          <div class="flex-1 overflow-y-auto px-6 py-4 space-y-3">
            <div v-for="(t, idx) in tasks" :key="idx" :class="{ 'ai-row-in': !business }" class="rounded-xl border border-dark-700 bg-dark-900/40 p-3 space-y-2.5" :style="{ animationDelay: idx * 80 + 'ms' }">
              <div class="flex items-start gap-2">
                <input aria-label="Título da tarefa" v-model="t.title" class="input flex-1 font-medium" placeholder="Título da tarefa" />
                <button @click="tasks.splice(idx, 1)" class="p-2 rounded-lg hover:bg-red-600/20 text-dark-500 hover:text-red-400 flex-shrink-0" title="Remover">
                  <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>

              <textarea aria-label="Descrição da tarefa" v-model="t.description" rows="2" class="input resize-none text-xs" placeholder="Descrição (opcional)" />

              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select aria-label="Status da tarefa" v-model="t.status" class="input text-xs">
                  <option value="backlog">Backlog</option>
                  <option value="pending">Pendente</option>
                  <option value="in_progress">Em andamento</option>
                  <option value="review">Revisão</option>
                  <option value="done">Concluída</option>
                </select>
                <select aria-label="Prioridade da tarefa" v-model="t.priority" class="input text-xs">
                  <option value="low">Baixa</option>
                  <option value="medium">Média</option>
                  <option value="high">Alta</option>
                  <option value="urgent">Urgente</option>
                </select>
                <input aria-label="Prazo da tarefa" v-model="t.due_date" type="date" class="input text-xs" />
                <select aria-label="Responsável sugerido" v-model="t.assignee_id" class="input text-xs">
                  <option :value="null">Sem responsável</option>
                  <option v-for="m in members" :key="m.id" :value="m.id">{{ m.name.split(' ')[0] }}</option>
                </select>
              </div>

              <div>
                <label class="text-[11px] text-dark-500">Subtarefas (uma por linha)</label>
                <textarea aria-label="Subtarefas, uma por linha" v-model="t.subtasksText" rows="2" class="input resize-none text-xs mt-1" :placeholder="business ? 'Ex: Levantar requisitos\nMontar a proposta' : 'Ex: Pesquisar referências\nEscrever introdução'" />
              </div>
            </div>

            <p v-if="!tasks.length" class="text-sm text-dark-500 text-center py-6">Todas as tarefas foram removidas.</p>
          </div>

          <div class="px-6 py-4 border-t border-dark-700 flex-shrink-0">
            <p v-if="error" class="text-sm text-red-400 mb-2">{{ error }}</p>
            <div class="flex gap-3">
              <button @click="step = 'input'" class="btn-secondary flex-1 justify-center">Voltar</button>
              <button @click="apply" :disabled="applying || !tasks.length" class="btn-primary flex-1 justify-center disabled:opacity-50">
                <span v-if="applying" class="flex items-center gap-2">
                  <span class="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Criando...
                </span>
                <span v-else>Criar {{ tasks.length }} tarefa{{ tasks.length !== 1 ? 's' : '' }}</span>
              </button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useProjectsStore } from '@/stores/projects'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { aiApi, type AiPlanTask } from '@/api/projects'
import LivingOrbView from '@/components/orb/LivingOrbView.vue'
import { confetti } from '@/components/orb/confetti'
import { startWordStorm } from '@/components/orb/wordStorm'
import { useBusinessUi } from '@/composables/useBusinessUi'

const props = defineProps<{ projectId: number }>()
const emit = defineEmits(['close', 'created'])

const projectsStore = useProjectsStore()
const { currentProject } = storeToRefs(projectsStore)
const toast = useToast()
const auth = useAuthStore()

const members = computed(() => currentProject.value?.members ?? [])
// Visual Business: sem esfera, redemoinho de palavras nem confete; carregamento discreto
const business = useBusinessUi()
// O plano grátis não tem IA (config/plans.php); `plan` já vem como o plano efetivo.
const aiLocked = computed(() => (auth.user?.plan ?? 'free') === 'free')

const orbRef = ref<InstanceType<typeof LivingOrbView> | null>(null)
const orbBox = ref<HTMLElement | null>(null)
const textArea = ref<HTMLTextAreaElement | null>(null)
const orbCaption = computed(() => generating.value
  ? 'A IA está lendo o enunciado…'
  : step.value === 'preview' ? 'Do caos ao plano: revise e crie as tarefas.' : 'Cole o enunciado e veja o caos virar plano.')
function burst(amount = 90) {
  const r = orbBox.value?.getBoundingClientRect()
  confetti(r ? r.left + r.width / 2 : innerWidth / 2, r ? r.top + r.height / 2 : innerHeight / 3, amount)
}

interface EditableTask {
  title: string
  description: string
  status: string
  priority: string
  due_date: string | null
  assignee_id: number | null
  subtasksText: string
}

const step       = ref<'input' | 'preview'>('input')
const content    = ref('')
const file       = ref<File | null>(null)
const dueDate    = ref<string>(currentProject.value?.deadline ?? '')
const generating = ref(false)
const applying   = ref(false)
const error      = ref('')
const tasks      = ref<EditableTask[]>([])
const fileInput  = ref<HTMLInputElement | null>(null)

function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) file.value = f
}

async function generate() {
  error.value = ''
  generating.value = true
  // As palavras do enunciado saem da caixa e giram até a esfera enquanto a IA lê
  const box = textArea.value?.getBoundingClientRect()
  const storm = box && content.value.trim() && !business.value
    ? startWordStorm(box, () => {
        const r = orbBox.value?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: 120 }
      }, content.value)
    : null
  try {
    const { data } = await aiApi.generatePlan(props.projectId, {
      content: content.value.trim() || undefined,
      file: file.value,
      due_date: dueDate.value || undefined,
    })
    tasks.value = (data.tasks as AiPlanTask[]).map(t => ({
      title: t.title,
      description: t.description ?? '',
      status: t.status,
      priority: t.priority,
      due_date: t.due_date,
      assignee_id: t.suggested_assignee_id,
      subtasksText: (t.subtasks ?? []).join('\n'),
    }))
    await storm?.stop()
    step.value = 'preview'
    orbRef.value?.pulse()
    burst()
  } catch (e: any) {
    await storm?.stop()
    error.value = e.response?.data?.message ?? 'Erro ao gerar o plano.'
  } finally {
    generating.value = false
  }
}

async function apply() {
  error.value = ''
  applying.value = true
  try {
    const payload = tasks.value.map(t => ({
      title: t.title.trim(),
      description: t.description.trim(),
      status: t.status,
      priority: t.priority,
      due_date: t.due_date || null,
      assignee_id: t.assignee_id || null,
      subtasks: t.subtasksText.split('\n').map(s => s.trim()).filter(Boolean),
    })).filter(t => t.title)

    if (!payload.length) { error.value = 'Adicione ao menos uma tarefa com título.'; return }

    await aiApi.applyPlan(props.projectId, payload)
    toast.success(`${payload.length} tarefa${payload.length !== 1 ? 's' : ''} criada${payload.length !== 1 ? 's' : ''} com sucesso!`)
    burst(150)
    emit('created')
    emit('close')
  } catch (e: any) {
    error.value = e.response?.data?.message ?? 'Erro ao criar as tarefas.'
  } finally {
    applying.value = false
  }
}
</script>

<style scoped>
/* Enquanto a IA lê, o texto "sai" da caixa (as palavras viram o redemoinho) */
.storm-out { color: transparent !important; caret-color: transparent; transition: color 0.4s ease; }
/* Tarefas do plano surgem uma a uma, vindas da esfera */
.ai-row-in { animation: ai-row-in 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes ai-row-in {
  from { opacity: 0; transform: translateY(-14px) scale(0.96); filter: blur(6px); }
}
@media (prefers-reduced-motion: reduce) { .ai-row-in { animation: none; } }
/* Visual Business: carregamento discreto */
.ai-biz-load { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgb(var(--d-700)); background: rgb(var(--d-900) / 0.5); }
.ai-biz-spin { width: 18px; height: 18px; flex: 0 0 auto; border-radius: 99px; border: 2px solid rgb(var(--accent-500) / 0.25); border-top-color: rgb(var(--accent-500)); animation: ai-spin 0.8s linear infinite; }
@keyframes ai-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .ai-biz-spin { animation-duration: 2.4s; } }
</style>
