<template>
  <section id="precos" class="pr">
    <div class="sec-head pr-head">
      <h2>Planos para todo tipo de grupo</h2>
      <p>Comece grátis. Mude de plano quando o trabalho apertar, e volte quando quiser.</p>
      <div class="pr-cycle" role="group" aria-label="Forma de pagamento">
        <button type="button" :aria-pressed="cycle === 'monthly'" @click="cycle = 'monthly'">Mensal</button>
        <button type="button" :aria-pressed="cycle === 'annual'" @click="cycle = 'annual'">Anual <span class="pr-save">2 meses grátis</span></button>
      </div>
    </div>

    <div v-if="plans.length" class="pr-grid">
      <article v-for="p in plans" :key="p.key" class="pr-card" :class="{ hot: p.key === 'pro' }">
        <span v-if="p.key === 'pro'" class="pr-badge">Recomendado</span>
        <h3>{{ p.name }}</h3>
        <p class="pr-desc">{{ p.description }}</p>

        <div class="pr-price">
          <template v-if="price(p) === 0">
            <span class="pr-val">R$ 0</span><span class="pr-per">para sempre</span>
          </template>
          <template v-else-if="cycle === 'monthly'">
            <span class="pr-val">{{ brl(price(p)) }}</span><span class="pr-per">/mês</span>
          </template>
          <template v-else>
            <span class="pr-val">{{ brl(price(p) / 12) }}</span><span class="pr-per">/mês</span>
          </template>
        </div>
        <p class="pr-note">
          <template v-if="price(p) === 0">Sem cartão, sem prazo.</template>
          <template v-else-if="cycle === 'annual'">{{ brl(price(p)) }} por ano, pagos de uma vez</template>
          <template v-else>Renova todo mês, cancele quando quiser</template>
        </p>

        <RouterLink :to="p.key === 'free' ? '/register' : { path: '/register', query: { redirect: '/plans' } }" class="btn pr-cta" :class="p.key === 'pro' ? 'primary' : 'ghost'">
          {{ p.key === 'free' ? 'Começar grátis' : `Assinar o ${p.name}` }}
        </RouterLink>

        <ul class="pr-list">
          <li v-for="f in featuresOf(p)" :key="f.text" :class="{ off: !f.on }">
            <i class="pr-mark" aria-hidden="true">
              <svg v-if="f.on" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
              <svg v-else viewBox="0 0 24 24"><path d="M7 12h10" /></svg>
            </i>
            <span>{{ f.text }}</span>
          </li>
        </ul>
      </article>
    </div>
    <p v-else-if="failed" class="pr-fail">Não deu para carregar os preços agora. <RouterLink to="/register">Crie sua conta grátis</RouterLink> e veja os planos lá dentro.</p>
    <div v-else class="pr-grid" aria-hidden="true"><div v-for="i in 4" :key="i" class="pr-card pr-skel" /></div>

    <p class="pr-foot">Pagamento por Pix, boleto ou cartão, processado pelo Asaas. Todo plano inclui Kanban, calendário, mural, reuniões, notas e o ensaio da apresentação.</p>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import api from '@/api/client'

/**
 * Preços na página inicial. Os valores vêm do mesmo catálogo que a cobrança
 * usa (config/plans.php), então mudou lá, muda aqui.
 */
interface CatalogPlan {
  key: string; name: string; description: string
  prices: { monthly: number; annual: number }
  limits: Record<'projects' | 'members' | 'ai_per_month' | 'ai_pdf_pages' | 'storage_mb' | 'file_mb' | 'polls', number | null> & { seats?: number | null }
  features: { live_cursors?: boolean; board?: boolean; rehearsal?: boolean; report?: boolean }
}

const plans = ref<CatalogPlan[]>([])
const failed = ref(false)
const cycle = ref<'monthly' | 'annual'>('annual')

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const price = (p: CatalogPlan) => p.prices[cycle.value]
const size = (mb: number) => (mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`)
const many = (n: number | null, one: string, other: string) => (n === null ? `${other.replace(/^./, c => c.toUpperCase())} ilimitados` : `${n} ${n === 1 ? one : other}`)

function featuresOf(p: CatalogPlan) {
  const l = p.limits
  return [
    // Só o Business tem organização: aparece primeiro, é o que diferencia o plano
    ...(l.seats ? [{ on: true, text: `Organização da empresa com até ${l.seats} pessoas` }] : []),
    { on: true, text: `${many(l.projects, 'projeto criado', 'projetos criados')}` },
    { on: true, text: l.members === null ? 'Grupos de qualquer tamanho' : `Até ${l.members} pessoas por grupo` },
    { on: !!l.ai_per_month, text: l.ai_per_month ? `${l.ai_per_month} planos com IA por mês` : 'Plano com IA' },
    { on: !!l.ai_pdf_pages, text: l.ai_pdf_pages ? `IA lê o enunciado em PDF (até ${l.ai_pdf_pages} páginas)` : 'IA lendo o PDF do enunciado' },
    { on: true, text: `${size(l.storage_mb ?? 0)} para arquivos (até ${size(l.file_mb ?? 0)} cada)` },
    { on: true, text: l.polls === null ? 'Ideias do grupo: votações ilimitadas' : `Ideias do grupo: ${l.polls} votações por projeto` },
    { on: !!p.features.board, text: 'Mural do grupo para desenhar junto' },
    { on: !!p.features.rehearsal, text: 'Ensaio da apresentação com relógio do grupo' },
    { on: !!p.features.report, text: 'Relatório de contribuição em PDF para o professor' },
    { on: !!p.features.live_cursors, text: 'Cursores dos colegas ao vivo no Kanban e no mural' },
  ]
}

onMounted(async () => {
  try { plans.value = (await api.get<{ plans: CatalogPlan[] }>('/public/plans')).data.plans } catch { failed.value = true }
})
</script>

<style scoped>
.pr { scroll-margin-top: 80px; }
.pr-head { display: grid; justify-items: center; text-align: center; }
.pr-cycle { display: inline-flex; gap: 4px; margin-top: 22px; padding: 5px; border-radius: 16px; background: var(--glass); border: 1px solid var(--line); backdrop-filter: blur(10px); }
.pr-cycle button { display: inline-flex; align-items: center; gap: 8px; padding: 9px 16px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font-weight: 700; font-size: 14.5px; transition: background .2s, color .2s; }
.pr-cycle button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.pr-save { padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 800; color: #14532d; background: var(--lime); }

.pr-grid { margin-top: 28px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.pr-card {
  position: relative; display: flex; flex-direction: column; padding: 26px 24px; border-radius: 24px; min-width: 0;
  background: var(--glass); border: 1px solid var(--edge); backdrop-filter: blur(14px); box-shadow: 0 20px 40px -28px rgba(60,30,140,0.35);
}
.pr-card.hot { border: 1.5px solid transparent; background: linear-gradient(var(--card), var(--card)) padding-box, linear-gradient(140deg, var(--violet), var(--pink)) border-box; box-shadow: 0 30px 60px -26px rgba(123,77,255,0.55); }
.pr-badge { position: absolute; top: -12px; left: 24px; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; color: #fff; background: linear-gradient(135deg, var(--violet), var(--pink)); }
.pr-card h3 { margin: 0; font-family: "Bricolage Grotesque", sans-serif; font-weight: 800; font-size: 22px; letter-spacing: -0.02em; }
.pr-desc { margin: 6px 0 0; min-height: 2.9em; font-size: 14px; line-height: 1.45; color: var(--muted); }
.pr-price { display: flex; align-items: baseline; gap: 6px; margin-top: 18px; }
.pr-val { font-family: "Bricolage Grotesque", sans-serif; font-weight: 800; font-size: 40px; letter-spacing: -0.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.pr-per { font-size: 14.5px; font-weight: 600; color: var(--muted); }
.pr-note { margin: 6px 0 0; min-height: 1.4em; font-size: 13px; color: var(--muted); }
.pr-cta { justify-content: center; margin-top: 18px; }
.pr-list { margin: 22px 0 0; padding: 18px 0 0; list-style: none; display: grid; gap: 11px; border-top: 1px solid var(--line); }
.pr-list li { display: flex; gap: 10px; font-size: 14.5px; line-height: 1.4; }
.pr-list li.off { color: var(--muted); opacity: .65; }
.pr-mark { flex: 0 0 auto; display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: rgba(123,77,255,0.14); color: var(--violet); }
.pr-list li.off .pr-mark { background: var(--soft); color: var(--muted); }
.pr-mark svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.pr-skel { min-height: 460px; opacity: .5; }
.pr-fail { margin-top: 24px; text-align: center; color: var(--muted); }
.pr-fail a { color: var(--violet); font-weight: 700; }
.pr-foot { margin: 18px auto 0; max-width: 64ch; text-align: center; font-size: 13.5px; color: var(--muted); }
@media (max-width: 1100px) { .pr-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 640px) { .pr-grid { grid-template-columns: 1fr; max-width: 460px; margin-inline: auto; } .pr-desc { min-height: 0; } }
</style>
