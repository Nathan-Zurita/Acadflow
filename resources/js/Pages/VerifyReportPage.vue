<template>
  <main class="vr">
    <section class="vr-card">
      <RouterLink to="/" class="vr-brand"><i />AcadFlow</RouterLink>
      <h1>Conferir relatório de contribuição</h1>
      <p class="vr-sub">Digite o código que está no rodapé da folha. Se ele existir, mostramos os números como foram gerados no AcadFlow.</p>

      <form class="vr-form" @submit.prevent="check">
        <input v-model="code" class="vr-input" maxlength="16" placeholder="AF-XXXX-XXXX" aria-label="Código de verificação" autocomplete="off" spellcheck="false">
        <button type="submit" class="vr-btn" :disabled="loading || code.trim().length < 6">{{ loading ? 'Conferindo…' : 'Conferir' }}</button>
      </form>

      <p v-if="error" class="vr-error">{{ error }}</p>

      <div v-if="result" class="vr-result">
        <p class="vr-ok">Relatório original</p>
        <h2>{{ result.project.name }}</h2>
        <p class="vr-meta">Gerado em {{ new Date(result.generated_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) }} · {{ result.totals.done }} de {{ result.totals.tasks }} tarefas concluídas</p>
        <ul>
          <li v-for="(m, i) in result.members" :key="i">
            <span>{{ m.name }}</span>
            <i><s :style="{ width: `${m.share}%` }" /></i>
            <b>{{ m.share }}%</b>
            <em>{{ m.done }} {{ m.done === 1 ? 'tarefa' : 'tarefas' }}</em>
          </li>
        </ul>
        <p class="vr-hint">Se os números da folha forem diferentes destes, a folha foi alterada depois de gerada.</p>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { reportsApi, type VerifiedReport } from '@/api/reports'

/** Página pública: o professor confere o código impresso no relatório. */
const route = useRoute()
const router = useRouter()
const code = ref(String(route.params.code ?? ''))
const loading = ref(false)
const error = ref('')
const result = ref<VerifiedReport | null>(null)

async function check() {
  const c = code.value.trim().toUpperCase()
  if (!c) return
  loading.value = true
  error.value = ''
  result.value = null
  try {
    result.value = (await reportsApi.verify(c)).data
    if (route.params.code !== c) router.replace(`/verificar/${c}`)
  } catch (e: any) {
    error.value = e?.response?.status === 404 ? 'Não encontramos um relatório com esse código. Confira se digitou igual ao da folha.' : 'Não foi possível conferir agora. Tente de novo em instantes.'
  } finally {
    loading.value = false
  }
}

onMounted(() => { if (code.value) check() })
</script>

<style scoped>
.vr { min-height: 100vh; display: grid; place-items: start center; padding: 56px 16px; background: radial-gradient(80% 60% at 50% 0%, #efe9ff, #f7f6fb 60%); color: #16131f; font-family: Geist, Inter, system-ui, sans-serif; }
.vr-card { width: 100%; max-width: 560px; padding: 28px 24px; border-radius: 24px; background: #fff; border: 1px solid #e7e4ef; box-shadow: 0 30px 60px -40px rgb(60 30 140 / 0.45); }
.vr-brand { display: inline-flex; align-items: center; gap: 8px; font-weight: 800; font-size: 14px; color: #6b6880; }
.vr-brand i { width: 22px; height: 22px; border-radius: 7px; background: linear-gradient(135deg, #7b4dff, #ff5fa2); }
h1 { margin: 14px 0 6px; font-family: "Bricolage Grotesque", Geist, Inter, sans-serif; font-weight: 800; font-size: 24px; line-height: 1.2; }
.vr-sub { margin: 0; font-size: 14px; color: #6b6880; line-height: 1.5; }
.vr-form { display: flex; gap: 8px; margin-top: 18px; }
.vr-input { flex: 1; min-width: 0; padding: 11px 14px; border-radius: 12px; border: 1px solid #d9d5e6; font: 700 15px ui-monospace, monospace; text-transform: uppercase; color: #16131f; background: #fff; }
.vr-input:focus { outline: 2px solid #7b4dff; outline-offset: 1px; }
.vr-btn { padding: 11px 18px; border: 0; border-radius: 12px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #7b4dff, #ff5fa2); cursor: pointer; }
.vr-btn:disabled { opacity: 0.55; cursor: default; }
.vr-error { margin: 14px 0 0; padding: 10px 12px; border-radius: 10px; font-size: 13.5px; color: #b91c1c; background: #fdecec; }
.vr-result { margin-top: 20px; padding-top: 18px; border-top: 1px solid #e7e4ef; }
.vr-ok { display: inline-block; margin: 0; padding: 3px 10px; border-radius: 99px; font-size: 12px; font-weight: 800; color: #15803d; background: #e8f7ee; }
h2 { margin: 10px 0 2px; font-size: 18px; font-weight: 800; }
.vr-meta { margin: 0 0 14px; font-size: 12.5px; color: #6b6880; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
li { display: grid; grid-template-columns: minmax(0, 1fr) 90px 40px 70px; align-items: center; gap: 10px; font-size: 13.5px; }
li span { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
li i { height: 7px; border-radius: 99px; background: #f1eef8; overflow: hidden; }
li s { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #7b4dff, #ff5fa2); }
li b { text-align: right; font-variant-numeric: tabular-nums; }
li em { font-style: normal; font-size: 12px; color: #6b6880; text-align: right; }
.vr-hint { margin: 16px 0 0; font-size: 12px; color: #6b6880; }
@media (max-width: 460px) { li { grid-template-columns: minmax(0, 1fr) 60px 36px; } li em { display: none; } }
</style>
