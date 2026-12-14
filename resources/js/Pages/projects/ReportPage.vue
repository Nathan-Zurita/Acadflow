<template>
  <div class="rp" :class="{ locked }">
    <!-- Barra da tela (não sai no PDF) -->
    <div class="rp-bar">
      <RouterLink :to="`/projects/${projectId}/raio-x`" class="rp-back">
        <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" /></svg>
        Voltar ao Raio-X
      </RouterLink>
      <button v-if="report" type="button" class="rp-print" :disabled="downloading" @click="download">{{ downloading ? 'Gerando PDF…' : 'Baixar PDF' }}</button>
    </div>

    <!-- Plano sem o relatório: cadeado com teste grátis -->
    <div v-if="locked && project" class="rp-locked">
      <PlanLocked feature="report" :project="project" />
    </div>

    <p v-else-if="error" class="rp-msg">{{ error }}</p>
    <p v-else-if="!report" class="rp-msg">Montando o relatório…</p>

    <!-- A folha -->
    <article v-else class="sheet">
      <header class="head">
        <div>
          <div class="brand"><i />AcadFlow</div>
          <h1>{{ business ? 'Relatório de contribuição da equipe' : 'Relatório de contribuição do grupo' }}</h1>
          <p class="sub">{{ report.project.name }}<template v-if="report.project.category"> · {{ report.project.category }}</template></p>
        </div>
        <div class="meta">
          Período: <b>{{ d(report.project.started_at) }} a {{ d(report.generated_at) }}</b><br>
          <template v-if="report.project.deadline">Prazo de entrega: <b>{{ d(report.project.deadline) }}</b><br></template>
          <template v-if="report.leader">Líder: <b>{{ report.leader }}</b><br></template>
          Gerado em <b>{{ dt(report.generated_at) }}</b>
        </div>
      </header>

      <div class="kpis">
        <div class="kpi"><b>{{ report.totals.done }} de {{ report.totals.tasks }}</b><span>tarefas concluídas</span></div>
        <div class="kpi"><b>{{ hm(report.totals.focus_minutes, true) }}</b><span>de foco registrado</span></div>
        <div class="kpi"><b>{{ report.totals.on_time_pct === null ? '—' : `${report.totals.on_time_pct}%` }}</b><span>entregues no prazo</span></div>
        <div class="kpi"><b>{{ report.totals.balance === null ? '—' : `${report.totals.balance}/100` }}</b><span>{{ business ? 'equilíbrio da equipe' : 'equilíbrio do grupo' }}</span></div>
      </div>

      <h2>Participação de cada um</h2>
      <table>
        <thead>
          <tr><th>Membro</th><th>Participação</th><th class="num">Concluídas</th><th class="num">No prazo</th><th class="num">Foco</th><th class="num">Comentários</th><th class="num">Arquivos</th></tr>
        </thead>
        <tbody>
          <tr v-for="(m, i) in report.members" :key="m.name + i">
            <td><div class="who"><span class="av" :style="{ background: COLORS[i % COLORS.length] }">{{ m.name.charAt(0).toUpperCase() }}</span>{{ m.name }}<span v-if="m.leader" class="role">líder</span></div></td>
            <td><div class="share"><div class="bar"><i :style="{ width: `${m.share}%` }" /></div><b>{{ m.share }}%</b></div></td>
            <td class="num">{{ m.done }}</td>
            <td class="num">{{ m.dated_done ? `${m.on_time} de ${m.dated_done}` : '—' }}</td>
            <td class="num">{{ m.focus_minutes ? hm(m.focus_minutes) : '—' }}</td>
            <td class="num">{{ m.comments }}</td>
            <td class="num">{{ m.files }}</td>
          </tr>
        </tbody>
      </table>

      <h2>Quem fez cada tarefa</h2>
      <table v-if="report.tasks.length">
        <thead><tr><th>Tarefa</th><th>Responsável</th><th>Prazo</th><th>Concluída em</th><th>Situação</th></tr></thead>
        <tbody>
          <tr v-for="(t, i) in report.tasks" :key="i">
            <td>{{ t.title }}</td>
            <td>{{ t.who.length ? t.who.join(', ') : '—' }}</td>
            <td class="nowrap">{{ t.due_date ? short(t.due_date) : '—' }}</td>
            <td class="nowrap">{{ t.done_at ? short(t.done_at) : '—' }}</td>
            <td><span class="tag" :class="t.situation">{{ situation(t) }}</span></td>
          </tr>
        </tbody>
      </table>
      <p v-else class="empty">{{ business ? 'A equipe ainda não criou tarefas.' : 'O grupo ainda não criou tarefas.' }}</p>

      <div class="note">
        <b>Como a participação é calculada:</b> tarefas concluídas (divididas entre os responsáveis, com peso pela prioridade),
        horas de foco registradas no cronômetro, comentários nas tarefas e arquivos enviados, descontando tarefas atrasadas em aberto.
        {{ business ? 'Os números vêm do que a equipe registrou no AcadFlow durante o projeto.' : 'Os números vêm do que o grupo registrou no AcadFlow durante o trabalho.' }}
      </div>

      <div class="signs">
        <div v-for="(m, i) in report.members" :key="i" class="sign">{{ m.name }}</div>
      </div>

      <footer class="foot">
        <span>Código de verificação: <span class="code">{{ report.code }}</span> · confira em {{ verifyHost }}</span>
        <span>acadflow.online</span>
      </footer>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { reportsApi, type ContributionReport } from '@/api/reports'
import { useProjectsStore } from '@/stores/projects'
import PlanLocked from '@/components/billing/PlanLocked.vue'
import { useToast } from '@/composables/useToast'
import { useBusinessUi } from '@/composables/useBusinessUi'

/**
 * Relatório de contribuição em folha A4 para entregar ao professor. "Baixar
 * PDF" traz o arquivo pronto do servidor, com o texto selecionável. O código
 * no rodapé confere a folha em /verificar.
 */
const route = useRoute()
const projectId = Number(route.params.id)
const projects = useProjectsStore()
const business = useBusinessUi()
const project = computed(() => (projects.currentProject?.id === projectId ? projects.currentProject : null))

const report = ref<ContributionReport | null>(null)
const error = ref('')
const locked = computed(() => project.value?.plan_access?.report === false)

const COLORS = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7']

const d = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('pt-BR')
const short = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const dt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
function hm(min: number, long = false) {
  const h = Math.floor(min / 60)
  const m = String(min % 60).padStart(2, '0')
  if (long) return h ? `${h}h ${m}min` : `${min % 60}min`
  return h ? `${h}h ${m}` : `${min % 60}min`
}
function situation(t: ContributionReport['tasks'][number]) {
  const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`
  if (t.situation === 'on_time') return 'no prazo'
  if (t.situation === 'late') return `${days(t.days)} depois`
  if (t.situation === 'overdue') return `atrasada há ${days(t.days)}`
  return t.status.toLowerCase()
}
const verifyHost = computed(() => (report.value?.verify_url ?? '').replace(/^https?:\/\//, '').replace(/\/[^/]+$/, ''))

const toast = useToast()
const downloading = ref(false)

/** Baixa o PDF pronto, gerado no servidor (mesmo conteúdo e código desta folha). */
async function download() {
  if (downloading.value) return
  downloading.value = true
  try {
    const res = await reportsApi.pdf(projectId)
    const name = /filename="([^"]+)"/.exec(String(res.headers['content-disposition'] ?? ''))?.[1] ?? 'Relatorio de contribuicao.pdf'
    const url = URL.createObjectURL(res.data)
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch {
    toast.error('Não foi possível gerar o PDF agora. Tente de novo em instantes.')
  } finally {
    downloading.value = false
  }
}

const prevTitle = document.title
onMounted(async () => {
  if (locked.value) return
  try {
    report.value = (await reportsApi.create(projectId)).data
    document.title = `Relatório de contribuição - ${report.value.project.name}`
  } catch (e: any) {
    error.value = e?.response?.data?.message ?? 'Não foi possível montar o relatório agora.'
  }
})
onUnmounted(() => { document.title = prevTitle })
</script>

<style scoped>
.rp { min-height: 100vh; background: #d9d6e3; color: #16131f; font-family: Geist, Inter, system-ui, sans-serif; padding-bottom: 32px; }
.rp-bar {
  position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 16px; background: #16131f; color: #fff;
}
.rp-back { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 600; color: #d4cff0; }
.rp-back:hover { color: #fff; }
.rp-back svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.rp-print { margin-left: auto; padding: 9px 18px; border: 0; border-radius: 12px; font-weight: 800; font-size: 14px; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); cursor: pointer; }
.rp-print:disabled { opacity: 0.7; cursor: default; }
.rp-msg { text-align: center; padding: 80px 16px; color: #4b4760; font-weight: 600; }
.rp-locked { max-width: 960px; margin: 24px auto; padding: 0 16px; }
.rp.locked { background: rgb(var(--d-900)); color: rgb(var(--ink-strong)); }

.sheet {
  --ink: #16131f; --muted: #6b6880; --line: #e7e4ef; --soft: #f6f4fb; --violet: #7b4dff; --pink: #ff5fa2;
  width: 210mm; min-height: 297mm; margin: 24px auto 0; padding: 16mm 15mm 14mm; background: #fff; color: var(--ink);
  box-shadow: 0 20px 60px -30px rgba(30, 10, 80, 0.5);
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
@media (max-width: 820px) { .sheet { width: auto; min-height: 0; margin: 12px 8px 0; padding: 20px 14px; overflow-x: auto; } }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 14px; border-bottom: 3px solid; border-image: linear-gradient(90deg, var(--violet), var(--pink)) 1; }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 13px; color: var(--muted); }
.brand i { width: 22px; height: 22px; border-radius: 7px; background: linear-gradient(135deg, var(--violet), var(--pink)); display: inline-block; }
h1 { font-family: "Bricolage Grotesque", Geist, Inter, sans-serif; font-weight: 800; font-size: 23px; line-height: 1.15; margin: 10px 0 4px; letter-spacing: -0.01em; color: var(--ink); }
.sub { margin: 0; font-size: 12.5px; color: var(--muted); }
.meta { text-align: right; font-size: 11.5px; color: var(--muted); line-height: 1.6; white-space: nowrap; }
.meta b { color: var(--ink); }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0 18px; }
.kpi { padding: 11px 12px; border-radius: 12px; background: var(--soft); border: 1px solid var(--line); }
.kpi b { display: block; font-family: "Bricolage Grotesque", Geist, Inter, sans-serif; font-weight: 800; font-size: 20px; }
.kpi span { font-size: 11px; color: var(--muted); font-weight: 600; }
h2 { font-weight: 800; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--violet); margin: 20px 0 8px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th { text-align: left; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); font-weight: 700; padding: 6px; border-bottom: 1px solid var(--line); }
td { padding: 8px 6px; border-bottom: 1px solid var(--line); vertical-align: middle; }
tr { break-inside: avoid; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.nowrap { white-space: nowrap; }
.who { display: flex; align-items: center; gap: 8px; font-weight: 700; }
.av { width: 24px; height: 24px; border-radius: 99px; display: grid; place-items: center; color: #fff; font-size: 11px; font-weight: 800; flex: none; }
.role { font-size: 10px; font-weight: 700; color: var(--violet); background: #efe9ff; border-radius: 99px; padding: 1px 7px; }
.share { display: flex; align-items: center; gap: 8px; min-width: 130px; }
.bar { flex: 1; height: 7px; border-radius: 99px; background: var(--soft); overflow: hidden; }
.bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--violet), var(--pink)); }
.share b { width: 34px; text-align: right; font-variant-numeric: tabular-nums; }
.tag { font-size: 10.5px; font-weight: 700; border-radius: 99px; padding: 2px 8px; white-space: nowrap; }
.tag.on_time { color: #16a34a; background: #e8f7ee; }
.tag.late, .tag.overdue { color: #dc2626; background: #fdecec; }
.tag.open { color: #b45309; background: #fdf3e3; }
.empty { font-size: 12px; color: var(--muted); }
.note { margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: var(--soft); font-size: 11px; color: var(--muted); line-height: 1.55; break-inside: avoid; }
.signs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 26px 28px; margin-top: 30px; break-inside: avoid; }
.sign { border-top: 1px solid #b9b5c8; padding-top: 5px; font-size: 11px; color: var(--muted); }
.foot { display: flex; justify-content: space-between; gap: 12px; margin-top: 22px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 10.5px; color: var(--muted); }
.code { font-family: ui-monospace, monospace; color: var(--ink); font-weight: 700; }

@media print {
  .rp { background: #fff; padding: 0; min-height: 0; }
  .rp-bar { display: none; }
  .sheet { margin: 0; box-shadow: none; width: auto; min-height: 0; padding: 0; }
}
</style>

<style>
/* A folha já tem as margens dela: o PDF sai sem cabeçalho/rodapé do navegador. */
@media print { @page { size: A4; margin: 14mm 13mm; } html, body { background: #fff !important; } }
</style>
