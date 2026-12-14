<template>
  <div class="space-y-6" :class="embedded ? '' : 'max-w-5xl mx-auto'">
    <!-- Header (oculto quando embutido nas Configurações) -->
    <div v-if="!embedded">
      <h1 class="text-xl font-bold text-strong">Planos & Assinatura</h1>
      <p class="text-dark-400 text-sm mt-0.5">
        <template v-if="cardCheckout">Escolha o plano ideal para o seu grupo. No cartão, a renovação é automática; também dá para pagar com Pix ou boleto.</template>
        <template v-else>Escolha o plano ideal para o seu grupo. Pague com Pix, cartão ou boleto.</template>
      </p>
    </div>

    <!-- Plano atual -->
    <div v-if="current" class="card flex items-center justify-between gap-3">
      <div>
        <p class="text-xs text-dark-400">Seu plano atual</p>
        <p class="text-lg font-bold text-strong capitalize">
          {{ currentPlanName }}
          <span v-if="current.status === 'overdue'" class="text-xs text-red-400 font-medium ml-2">pagamento atrasado</span>
          <span v-else-if="current.status === 'canceled'" class="text-xs text-amber-400 font-medium ml-2">cancelado</span>
        </p>
        <!-- Aviso de vigência: até quando o acesso continua válido -->
        <p v-if="statusNote" class="text-xs mt-1" :class="statusNoteClass">{{ statusNote }}</p>
        <p v-if="billingNote" class="mt-1 flex items-center gap-1.5 text-xs text-dark-300">
          <Icon :name="current.billing === 'card' ? 'credit_card' : 'receipt_long'" :size="14" class="flex-shrink-0 text-dark-400" />
          {{ billingNote }}
        </p>
        <p v-if="pendingNote" class="text-xs text-accent-300 mt-1">{{ pendingNote }}</p>
        <p v-if="current.card_pending && !pendingNote" class="text-xs text-accent-300 mt-1">
          Aguardando o Asaas confirmar o cartão. Se você fechou a página antes de terminar, é só começar de novo.
        </p>
      </div>
      <div class="flex flex-shrink-0 flex-col items-end gap-2">
        <!-- Direito de arrependimento: até 7 dias da contratação, com reembolso total -->
        <button v-if="current.withdraw_until" class="btn-secondary text-sm" :disabled="busy" @click="onWithdraw">
          Desistir da compra
        </button>
        <!-- Cartão com renovação automática para a assinatura atual (ou troca do cartão) -->
        <button v-if="canUseCard" class="btn-secondary text-sm" :disabled="busy" @click="onCard">
          {{ current.billing === 'card' ? 'Trocar cartão' : 'Passar para o cartão' }}
        </button>
        <button
          v-if="current.plan !== 'free' && current.status !== 'canceled'"
          class="btn-danger text-sm"
          :disabled="busy"
          @click="onCancel"
        >
          Cancelar assinatura
        </button>
      </div>
    </div>
    <p v-if="current?.withdraw_until" class="-mt-3 text-xs text-dark-400">
      Mudou de ideia? Até {{ formatDate(current.withdraw_until) }} você pode desistir da compra e receber o valor de volta, integralmente.
    </p>

    <!-- Teste grátis e "Indique e ganhe" -->
    <FreeProCard />

    <!-- Alternância Mensal / Anual -->
    <div class="flex items-center justify-center gap-2">
      <div class="inline-flex rounded-lg bg-dark-800 p-1">
        <button
          class="px-4 py-1.5 text-sm font-medium rounded-md transition-colors"
          :class="cycle === 'monthly' ? 'bg-accent-500 text-white' : 'text-dark-300 hover:text-strong'"
          @click="cycle = 'monthly'"
        >Mensal</button>
        <button
          class="px-4 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-1.5"
          :class="cycle === 'annual' ? 'bg-accent-500 text-white' : 'text-dark-300 hover:text-strong'"
          @click="cycle = 'annual'"
        >
          Anual
          <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-green-500/20 text-green-400">2 MESES GRÁTIS</span>
        </button>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      <div v-for="i in 4" :key="i" class="card animate-pulse h-72" />
    </div>

    <!-- Erro ao carregar -->
    <div v-else-if="error" class="card text-center py-10">
      <p class="text-dark-200 font-medium">Não foi possível carregar os planos.</p>
      <p class="text-dark-500 text-sm mt-1">Verifique sua conexão e tente novamente.</p>
      <button class="btn-primary mt-4" @click="load()">Tentar novamente</button>
    </div>

    <!-- Planos -->
    <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      <div
        v-for="plan in plans"
        :key="plan.key"
        class="card flex flex-col relative"
        :class="plan.key === 'pro' ? 'ring-2 ring-accent-500' : ''"
      >
        <span
          v-if="plan.key === 'pro'"
          class="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-accent-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full"
        >MAIS POPULAR</span>

        <h3 class="text-base font-bold text-strong">{{ plan.name }}</h3>
        <p class="text-xs text-dark-400 mt-1 min-h-[2rem]">{{ plan.description }}</p>

        <div class="my-4">
          <span class="text-2xl font-bold text-strong">
            {{ priceFor(plan) === 0 ? 'Grátis' : formatPrice(priceFor(plan)) }}
          </span>
          <span v-if="priceFor(plan) > 0" class="text-xs text-dark-400">
            /{{ cycle === 'annual' ? 'ano' : 'mês' }}
          </span>
          <p v-if="cycle === 'annual' && plan.prices.annual > 0" class="text-[11px] text-green-400 mt-1">
            Economize {{ formatPrice(annualSavings(plan)) }} por ano
          </p>
        </div>

        <ul class="space-y-2 text-sm text-dark-200 flex-1">
          <li v-if="plan.limits.seats" class="flex items-center gap-2 font-medium text-dark-100">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            Organização com até {{ plan.limits.seats }} pessoas
          </li>
          <li class="flex items-center gap-2">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ formatLimit(plan.limits.projects) }} projetos
          </li>
          <li class="flex items-center gap-2">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ formatLimit(plan.limits.members) }} membros por grupo
          </li>
          <li v-if="plan.limits.ai_per_month === 0" class="flex items-center gap-2 text-dark-500">
            <Icon name="close" :size="16" class="text-dark-500 flex-shrink-0" />
            IA que monta o plano do trabalho
          </li>
          <li v-else class="flex items-center gap-2">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ formatLimit(plan.limits.ai_per_month) }} usos de IA / mês
            <span v-if="plan.limits.ai_pdf_pages" class="text-dark-400">(PDF até {{ plan.limits.ai_pdf_pages }} págs.)</span>
          </li>
          <li class="flex items-center gap-2">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ formatStorage(plan.limits.storage_mb) }} de arquivos
            <span v-if="plan.limits.file_mb" class="text-dark-400">(até {{ plan.limits.file_mb }} MB cada)</span>
          </li>
          <li class="flex items-center gap-2">
            <Icon name="check" :size="16" class="text-green-400 flex-shrink-0" />
            {{ plan.limits.polls == null ? 'Votações de ideias ilimitadas' : `${plan.limits.polls} votações de ideias por projeto` }}
          </li>
          <li
            v-for="f in ([['board', 'Mural do grupo'], ['rehearsal', 'Ensaio da apresentação'], ['report', 'Relatório para o professor (PDF)'], ['live_cursors', 'Cursores dos colegas ao vivo']] as const)"
            :key="f[0]" class="flex items-center gap-2" :class="plan.features?.[f[0]] ? '' : 'text-dark-500'"
          >
            <Icon
              :name="plan.features?.[f[0]] ? 'check' : 'close'"
              :size="16"
              class="flex-shrink-0"
              :class="plan.features?.[f[0]] ? 'text-green-400' : 'text-dark-500'"
            />
            {{ f[1] }}
          </li>
        </ul>

        <button
          class="mt-5 text-sm w-full justify-center"
          :class="buttonInfo(plan).disabled ? 'btn-secondary cursor-default' : 'btn-primary'"
          :disabled="busy || buttonInfo(plan).disabled"
          @click="onSelect(plan)"
        >
          {{ buttonInfo(plan).label }}
        </button>
      </div>
    </div>

    <!-- Assinar ou trocar de plano: forma de pagamento, CPF (só na 1ª vez) e aceite -->
    <Teleport to="body">
    <div v-if="selected" class="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-4" @click.self="selected = null">
      <div class="card w-full max-w-md space-y-4" role="dialog" aria-modal="true" :aria-label="modalTitle">
        <div>
          <h3 class="text-base font-bold text-strong">{{ modalTitle }}</h3>
          <p class="text-xs text-dark-400 mt-1">
            {{ formatPrice(priceFor(selected)) }}/{{ cycle === 'annual' ? 'ano' : 'mês' }}.
            <template v-if="changing">A assinatura atual é substituída, e você mantém o plano atual até o novo pagamento ser confirmado.</template>
          </p>
        </div>

        <fieldset v-if="cardCheckout" class="space-y-2">
          <legend class="mb-1.5 text-xs text-dark-300">Forma de pagamento</legend>
          <label
            v-for="m in METHODS"
            :key="m.key"
            class="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors"
            :class="method === m.key ? 'border-accent-500 bg-accent-500/10' : 'border-dark-700 hover:border-dark-500'"
          >
            <input v-model="method" type="radio" name="billing-method" :value="m.key" class="mt-1 h-4 w-4 flex-shrink-0 accent-[rgb(var(--accent-500))]" />
            <Icon :name="m.icon" :size="18" class="mt-0.5 flex-shrink-0 text-dark-300" />
            <span class="min-w-0">
              <span class="block text-sm font-medium text-strong">{{ m.title }}</span>
              <span class="block text-xs leading-relaxed text-dark-400">{{ m.key === 'card' ? cardHint : m.hint }}</span>
            </span>
          </label>
        </fieldset>

        <div v-if="needsDocument">
          <label for="plans-cpf" class="text-xs text-dark-300">CPF ou CNPJ</label>
          <input
            id="plans-cpf"
            v-model="cpf"
            type="text"
            inputmode="numeric"
            placeholder="000.000.000-00"
            class="input mt-1 w-full"
            @keyup.enter="confirmSubscribe"
          />
        </div>

        <label v-if="!changing" class="flex items-start gap-2 text-xs leading-relaxed text-dark-300">
          <input v-model="adult" type="checkbox" class="mt-0.5 h-4 w-4 flex-shrink-0 accent-[rgb(var(--accent-500))]">
          <span>
            Tenho 18 anos ou mais (ou sou o responsável pelo estudante) e li os
            <RouterLink to="/termos" target="_blank" class="text-accent-400 hover:text-accent-300">Termos</RouterLink>:
            a assinatura renova sozinha até eu cancelar, e posso desistir em até 7 dias com reembolso total.
          </span>
        </label>

        <div class="flex gap-2 justify-end">
          <button class="btn-secondary text-sm" :disabled="busy" @click="selected = null">Cancelar</button>
          <button class="btn-primary text-sm" :disabled="busy || !canConfirm" @click="confirmSubscribe">
            {{ busy ? 'Abrindo…' : method === 'card' ? 'Cadastrar cartão' : 'Gerar cobrança' }}
          </button>
        </div>
        <p v-if="method === 'card'" class="text-[11px] leading-relaxed text-dark-500">
          Na página segura do Asaas você informa o cartão, o CPF e o endereço da cobrança. O AcadFlow não vê nem guarda os dados do cartão.
        </p>
      </div>
    </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { billingApi, type BillingMethod, type PlansResponse } from '@/api/billing'
import { useToast } from '@/composables/useToast'
import { useConfirm } from '@/composables/useConfirm'
import { useAuthStore } from '@/stores/auth'
import Icon from '@/components/ui/Icon.vue'
import FreeProCard from '@/components/billing/FreeProCard.vue'
import type { Plan, BillingCycle } from '@/types'

defineProps<{ embedded?: boolean }>()

const route = useRoute()
const router = useRouter()
const toast = useToast()
const { confirm } = useConfirm()
const auth = useAuthStore()

const loading = ref(true)
const error = ref(false)
const busy = ref(false)
const plans = ref<Plan[]>([])
const current = ref<PlansResponse['current'] | null>(null)
const cycle = ref<BillingCycle>('monthly')
const selected = ref<Plan | null>(null)
const cpf = ref('')
// Contratação só por maior de idade (ou responsável), ciente da renovação e do arrependimento
const adult = ref(false)
// Cartão com renovação automática (checkout do Asaas), quando estiver ligado
const cardCheckout = ref(false)
const method = ref<BillingMethod>('invoice')

const RANK: Record<string, number> = { free: 0, pro: 1, ultra: 2, business: 3 }

const METHODS = [
  { key: 'card', icon: 'credit_card', title: 'Cartão de crédito', hint: '' },
  { key: 'invoice', icon: 'receipt_long', title: 'Pix ou boleto', hint: 'Você recebe cada cobrança por e-mail e paga até o vencimento.' },
] as const

const cardHint = computed(() =>
  `Renova sozinho a cada ${cycle.value === 'annual' ? 'ano' : 'mês'}, sem precisar lembrar. Cancele quando quiser.`)

/** Já tem plano pago: escolher outro substitui a assinatura atual. */
const changing = computed(() => !!current.value && current.value.plan !== 'free')
// No cartão o documento é informado na página do Asaas
const needsDocument = computed(() => !current.value?.has_document && !(cardCheckout.value && method.value === 'card'))
const canConfirm = computed(() => (!needsDocument.value || cpf.value.length >= 11) && (changing.value || adult.value))

const modalTitle = computed(() => {
  const p = selected.value
  if (!p) return ''
  if (!changing.value) return `Assinar ${p.name}`
  return current.value?.plan === p.key ? buttonInfo(p).label : `Mudar para ${p.name}`
})

const billingNote = computed(() => {
  const c = current.value
  if (!c?.billing || c.plan === 'free') return ''
  return c.billing === 'card' ? 'Cartão de crédito, com renovação automática' : 'Pix ou boleto, a cada cobrança'
})

/** Passar para o cartão (ou trocar o cartão) vale para assinatura em dia ou atrasada. */
const canUseCard = computed(() => {
  const c = current.value
  return cardCheckout.value && !!c?.billing && c.plan !== 'free' && (c.status === 'active' || c.status === 'overdue')
})

const currentPlanName = computed(() => {
  const p = plans.value.find(pl => pl.key === current.value?.plan)
  return p?.name ?? 'Gratuito'
})

// "acesso até DD/MM" — para cancelado/atrasado o usuário continua usando até vencer
const statusNote = computed(() => {
  const c = current.value
  if (!c || c.plan === 'free' || !c.expires_at) return ''
  const date = formatDate(c.expires_at)
  if (c.status === 'canceled') return `Acesso garantido até ${date}.`
  if (c.status === 'overdue') return `Regularize o pagamento. Acesso até ${date}.`
  if (c.status === 'active') {
    return c.billing === 'invoice'
      ? `Acesso até ${date}. A próxima cobrança chega por e-mail.`
      : `Renova automaticamente${c.billing === 'card' ? ' no cartão' : ''} em ${formatDate(c.renews_at ?? c.expires_at)}.`
  }
  return ''
})

const statusNoteClass = computed(() =>
  current.value?.status === 'overdue' ? 'text-red-400' : 'text-dark-400',
)

const pendingNote = computed(() => {
  const c = current.value
  if (!c?.pending_plan) return ''
  const p = plans.value.find(pl => pl.key === c.pending_plan)
  return `Mudança para ${p?.name ?? c.pending_plan} aguardando confirmação do pagamento.`
})

function formatPrice(value: number | null | undefined) {
  return (value ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR')
}

function formatLimit(value: number | null) {
  return value === null ? 'Ilimitados' : value
}

function formatStorage(mb: number | null) {
  if (mb === null) return 'Espaço ilimitado'
  return mb >= 1024 ? `${(mb / 1024).toLocaleString('pt-BR')} GB` : `${mb} MB`
}

function priceFor(plan: Plan) {
  return plan.prices[cycle.value]
}

function annualSavings(plan: Plan) {
  return plan.prices.monthly * 12 - plan.prices.annual
}

/** Rótulo + estado do botão de cada card conforme o plano/ciclo atual do usuário. */
function buttonInfo(plan: Plan): { label: string; disabled: boolean } {
  const c = current.value
  if (plan.key === 'free') return { label: 'Gratuito', disabled: true }
  if (c?.pending_plan === plan.key) return { label: 'Aguardando pagamento', disabled: true }

  const isCurrentPlan = c?.plan === plan.key
  const sameCycle = c?.cycle === cycle.value

  if (isCurrentPlan) {
    if (c?.status === 'canceled') return { label: `Reativar ${plan.name}`, disabled: false }
    if (sameCycle) return { label: 'Plano atual', disabled: true }
    return { label: cycle.value === 'annual' ? 'Mudar para anual' : 'Mudar para mensal', disabled: false }
  }

  if (c && c.plan !== 'free') {
    return RANK[plan.key] > RANK[c.plan]
      ? { label: 'Fazer upgrade', disabled: false }
      : { label: `Mudar para ${plan.name}`, disabled: false }
  }

  return { label: `Assinar ${plan.name}`, disabled: false }
}

/** quiet: recarrega sem o esqueleto (usado enquanto espera o Asaas confirmar o cartão). */
async function load(quiet = false) {
  if (!quiet) loading.value = true
  error.value = false
  try {
    const { data } = await billingApi.plans()
    plans.value = data.plans ?? []
    current.value = data.current ?? null
    cardCheckout.value = !!data.card_checkout
    if (!quiet) cycle.value = data.current?.cycle ?? 'monthly'
  } catch {
    if (!quiet) {
      error.value = true
      toast.error('Não foi possível carregar os planos.')
    }
  } finally {
    loading.value = false
  }
}

function onSelect(plan: Plan) {
  if (plan.key === 'free' || buttonInfo(plan).disabled) return
  selected.value = plan
  cpf.value = ''
  adult.value = false
  // Cartão por padrão; quem paga por fatura continua na fatura, a não ser que troque
  method.value = cardCheckout.value && current.value?.billing !== 'invoice' ? 'card' : 'invoice'
}

async function confirmSubscribe() {
  if (!selected.value || !canConfirm.value) return
  await submit(selected.value, needsDocument.value ? cpf.value : '', cardCheckout.value ? method.value : 'invoice')
}

async function submit(plan: Plan, cpfValue: string, how: BillingMethod) {
  busy.value = true
  try {
    const { data } = await billingApi.subscribe(plan.key, cycle.value, cpfValue, how)
    const url = data.checkout_url || data.invoice_url
    if (url) {
      // Página do Asaas: cadastro do cartão ou fatura (Pix, boleto ou cartão avulso)
      window.location.href = url
    } else {
      toast.success('Assinatura criada! Verifique seu e-mail para pagar.')
      selected.value = null
      await load()
    }
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível iniciar a assinatura.')
  } finally {
    busy.value = false
  }
}

/** Passa a assinatura atual para o cartão, ou troca o cartão. */
async function onCard() {
  const c = current.value
  if (!c) return
  const swap = c.billing === 'card'
  const now = c.status === 'overdue'
    ? 'A cobrança em atraso é feita no cartão assim que você terminar o cadastro.'
    : 'Nada é cobrado agora: a próxima cobrança cai no cartão, no vencimento de sempre.'
  if (!await confirm({
    title: swap ? 'Trocar o cartão' : 'Passar para o cartão',
    message: `${now} Você digita o cartão na página segura do Asaas${swap ? '.' : ', e as renovações passam a ser automáticas.'}`,
    confirmText: 'Continuar',
    cancelText: 'Voltar',
  })) return
  busy.value = true
  try {
    const { data } = await billingApi.card()
    if (data.checkout_url) window.location.href = data.checkout_url
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível abrir o pagamento no cartão.')
  } finally {
    busy.value = false
  }
}

/** Voltou do Asaas com o cartão cadastrado: o plano muda quando o webhook confirmar. */
let leaving = false
onUnmounted(() => { leaving = true })
async function waitForCard() {
  for (let i = 0; i < 10 && current.value?.card_pending; i++) {
    await new Promise(r => setTimeout(r, 3000))
    if (leaving) return
    await load(true)
  }
  await auth.fetchMe()
}

async function onWithdraw() {
  if (!await confirm({
    title: 'Desistir da compra',
    message: 'A assinatura é cancelada agora, o valor pago volta integralmente pela mesma forma de pagamento e você volta para o plano Gratuito. Nada dos seus projetos é apagado.',
    confirmText: 'Desistir e receber o valor', cancelText: 'Voltar', variant: 'danger',
  })) return
  busy.value = true
  try {
    const { data } = await billingApi.withdraw()
    toast.success(data.message)
  } catch (e: any) {
    toast.error(e?.response?.data?.message ?? 'Não foi possível concluir agora.')
  } finally {
    busy.value = false
    await load()
    await auth.fetchMe()
  }
}

async function onCancel() {
  if (!await confirm({ title: 'Cancelar assinatura', message: 'Tem certeza que deseja cancelar a assinatura? Você mantém o acesso até o fim do período já pago.', confirmText: 'Cancelar assinatura', cancelText: 'Voltar', variant: 'danger' })) return
  busy.value = true
  try {
    await billingApi.cancel()
    toast.success('Assinatura cancelada. Você mantém o acesso até o vencimento.')
    await load()
    await auth.fetchMe()
  } catch {
    toast.error('Não foi possível cancelar.')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await load()
  // Voltou do pagamento no ASAAS (callback successUrl).
  if (route.query.pagamento === 'sucesso') {
    toast.success('Pagamento recebido! Seu plano será ativado em instantes.')
    await auth.fetchMe()
  }
  // Voltou da página do cartão no Asaas (o pagamento só vale quando o webhook confirma)
  const back = route.query.cartao
  if (back === 'ok') {
    toast.success('Cartão cadastrado. O plano é atualizado assim que o Asaas confirmar.')
    void waitForCard()
  } else if (back === 'cancelado') {
    toast.info('O cadastro do cartão foi interrompido. Nada foi cobrado.')
  } else if (back === 'expirado') {
    toast.info('A página do cartão expirou antes do fim. Comece de novo quando quiser.')
  }
  if (back) router.replace({ query: { ...route.query, cartao: undefined } })
})
</script>
