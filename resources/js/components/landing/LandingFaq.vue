<template>
  <section id="duvidas" class="fq">
    <div class="sec-head fq-head">
      <h2>Perguntas frequentes</h2>
      <p>O que todo mundo pergunta antes de criar a conta.</p>
    </div>
    <div class="fq-list">
      <details v-for="(q, i) in FAQ" :key="i" class="fq-item" :open="i === 0">
        <summary>
          <span>{{ q.q }}</span>
          <i class="fq-plus" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></i>
        </summary>
        <p>{{ q.a }}</p>
      </details>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Perguntas frequentes da página inicial (as respostas seguem as regras dos planos). */
const FAQ = [
  { q: 'Dá para usar de graça?', a: 'Sim. O plano Gratuito não expira: você cria até 2 projetos, chama até 4 pessoas por grupo e usa Kanban, calendário, mural, reuniões, notas e o ensaio da apresentação. Não pedimos cartão para começar.' },
  { q: 'Como funciona o pagamento?', a: 'A cobrança é feita pelo Asaas, e você escolhe pagar por Pix, boleto ou cartão. Dá para pagar por mês ou por ano; no anual, você paga 10 meses e usa 12.' },
  { q: 'Posso cancelar quando quiser?', a: 'Pode, a qualquer momento, na tela de Planos. Não há novas cobranças, e você continua com o plano até o fim do período que já pagou.' },
  { q: 'O que acontece se eu voltar para o Gratuito?', a: 'Nada é apagado: projetos, tarefas e arquivos continuam lá. Você só não consegue criar coisas novas além dos limites do plano Gratuito (projetos, pessoas por grupo e espaço de arquivos).' },
  { q: 'Todo mundo do grupo precisa assinar?', a: 'Não. O limite de pessoas e o espaço de arquivos de um projeto seguem o plano de quem criou o projeto, então o resto do grupo pode estar no Gratuito. Já os planos com IA contam por pessoa.' },
  { q: 'O que é a organização do plano Business?', a: 'É o espaço da empresa ou instituição: você convida até 50 pessoas por e-mail ou por link, define quem administra e todos usam o plano Business nos projetos da organização, com a IA compartilhada. Quando alguém sai, os projetos e as tarefas ficam com a organização.' },
  { q: 'Como a IA monta o plano do trabalho?', a: 'Você cola ou envia o enunciado (nos planos pagos, até em PDF) e a IA monta as tarefas do trabalho. Você revisa tudo antes de criar no Kanban.' },
  { q: 'Meus dados ficam seguros?', a: 'A conexão é sempre segura (HTTPS), só quem é do grupo vê o projeto e você pode apagar sua conta quando quiser nas configurações. Os detalhes estão na Política de Privacidade.' },
]
</script>

<style scoped>
.fq { scroll-margin-top: 80px; }
.fq-head { text-align: center; }
.fq-list { max-width: 820px; margin: 26px auto 0; display: grid; gap: 10px; }
.fq-item { border-radius: 18px; background: var(--glass); border: 1px solid var(--edge); backdrop-filter: blur(12px); overflow: hidden; transition: box-shadow .25s; }
.fq-item[open] { box-shadow: 0 20px 40px -28px rgba(60,30,140,0.4); }
.fq-item summary { display: flex; align-items: center; gap: 14px; padding: 18px 20px; cursor: pointer; list-style: none; font-family: "Bricolage Grotesque", sans-serif; font-weight: 700; font-size: 17px; letter-spacing: -0.01em; }
.fq-item summary::-webkit-details-marker { display: none; }
.fq-item summary span { flex: 1; }
.fq-plus { flex: 0 0 auto; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: var(--soft); border: 1px solid var(--line); transition: transform .35s cubic-bezier(.3,1.6,.5,1), background .2s; }
.fq-plus svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; }
.fq-item[open] .fq-plus { transform: rotate(45deg); background: rgba(123,77,255,0.16); }
.fq-item p { margin: 0; padding: 0 20px 20px; max-width: 70ch; font-size: 15px; line-height: 1.6; color: var(--muted); }
</style>
