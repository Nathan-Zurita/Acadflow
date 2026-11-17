<template>
  <LegalDocument title="Termos de Uso" updated-at="3 de novembro de 2026">
    <p>
      Bem-vindo(a) ao <strong>AcadFlow</strong>. Estes Termos de Uso regulam o acesso e o uso da
      nossa plataforma de organização de trabalhos acadêmicos. Ao criar uma conta ou usar o serviço,
      você concorda com as condições abaixo e com a nossa
      <RouterLink to="/privacidade">Política de Privacidade</RouterLink>.
    </p>

    <h2>1. Quem oferece o serviço</h2>
    <p>
      O AcadFlow é oferecido
      <template v-if="legal.provider_name">por <strong>{{ legal.provider_name }}</strong><template v-if="legal.provider_document"> ({{ legal.provider_document }})</template><template v-if="legal.provider_address">, com endereço em {{ legal.provider_address }}</template></template>
      <template v-else>pelo responsável pelo AcadFlow</template>.
      Atendimento: <a :href="`mailto:${legal.support_email}`">{{ legal.support_email }}</a>. Respondemos em até 5 dias.
    </p>

    <h2>2. Aceitação</h2>
    <p>
      Ao se cadastrar, você declara ter lido e aceito estes Termos e a Política de Privacidade. Guardamos
      a data e a versão que você aceitou. Se não concordar, não use a plataforma.
    </p>

    <h2>3. Idade e conta</h2>
    <ul>
      <li>O AcadFlow pode ser usado a partir dos <strong>13 anos</strong>. Quem tem menos de 18 anos precisa da autorização dos pais ou responsáveis.</li>
      <li>Planos pagos só podem ser contratados por <strong>maiores de 18 anos</strong>. Se o estudante for menor, a assinatura deve ser feita pelo responsável.</li>
      <li>Você é responsável por manter sua senha em sigilo e por manter seus dados de cadastro verdadeiros e atualizados.</li>
      <li>É preciso confirmar o e-mail para liberar o uso completo dos recursos.</li>
    </ul>

    <h2>4. Uso aceitável</h2>
    <p>Você concorda em não usar o AcadFlow para:</p>
    <ul>
      <li>Violar leis, direitos de terceiros ou propriedade intelectual;</li>
      <li>Enviar conteúdo ilícito, ofensivo, fraudulento ou malicioso;</li>
      <li>Comprometer a segurança, a integridade ou o desempenho do serviço;</li>
      <li>Usar a inteligência artificial para produzir conteúdo enganoso ou burlar regras da sua instituição de ensino.</li>
    </ul>

    <h2>5. Seu conteúdo</h2>
    <p>
      Você continua dono dos projetos, tarefas, arquivos e demais conteúdos que criar. Você nos dá apenas
      a permissão necessária para armazenar e processar esse conteúdo para fazer a plataforma funcionar
      (por exemplo, enviar o enunciado para a IA quando você pede um plano). Os planos sugeridos pela IA
      são sugestões: confira antes de usar.
    </p>

    <h2>6. Planos, pagamento e renovação</h2>
    <ul>
      <li>O plano Gratuito não tem custo nem prazo. Os planos pagos (Pro Grupo, Ultra Grupo e Business) têm os preços e limites mostrados na página de preços e na tela de Planos antes da contratação.</li>
      <li>O pagamento é processado pelo <strong>Asaas</strong>, por Pix, boleto ou cartão. Não guardamos dados do seu cartão.</li>
      <li>A assinatura <strong>renova automaticamente</strong> ao fim de cada ciclo (mensal ou anual), pelo mesmo valor contratado, até você cancelar.</li>
      <li>Se o pagamento não for feito, o plano continua por {{ GRACE }} dias de tolerância e depois volta para o Gratuito. Nada é apagado.</li>
    </ul>

    <h2>7. Direito de arrependimento (7 dias)</h2>
    <p>
      Como a contratação é feita pela internet, você pode <strong>desistir da compra em até {{ legal.withdrawal_days }} dias</strong>
      a partir da contratação, com <strong>devolução integral</strong> do valor pago (Código de Defesa do Consumidor, art. 49).
      Basta usar o botão <strong>Desistir da compra</strong> na tela de Planos, ou escrever para
      <a :href="`mailto:${legal.support_email}`">{{ legal.support_email }}</a>. O valor volta pela mesma forma de pagamento,
      e o plano volta para o Gratuito na hora.
    </p>

    <h2>8. Cancelamento</h2>
    <p>
      Depois dos {{ legal.withdrawal_days }} dias, você pode cancelar a renovação quando quiser, na tela de Planos. Não há multa
      nem novas cobranças, e você continua com o plano até o fim do período já pago; o valor desse período não
      é devolvido de forma proporcional.
    </p>

    <h2>9. Disponibilidade</h2>
    <p>
      Trabalhamos para manter o serviço disponível e seguro, mas podem ocorrer manutenções, atualizações ou
      falhas temporárias.
    </p>

    <h2>10. Encerramento da conta</h2>
    <p>
      Você pode excluir sua conta a qualquer momento em Configurações → Segurança; ela é apagada em definitivo depois de
      30 dias (nesse prazo, dá para desfazer). Podemos suspender ou encerrar contas que violem estes Termos,
      respeitados os seus direitos previstos em lei.
    </p>

    <h2>11. Alterações</h2>
    <p>
      Se estes Termos mudarem de forma relevante, avisaremos no próprio app e pediremos que você aceite a
      nova versão antes de continuar.
    </p>

    <h2>12. Lei e foro</h2>
    <p>
      Estes Termos seguem as leis brasileiras, em especial o Código de Defesa do Consumidor, o Marco Civil da
      Internet e a Lei Geral de Proteção de Dados. Qualquer disputa pode ser resolvida no foro do seu domicílio.
    </p>
  </LegalDocument>
</template>

<script setup lang="ts">
import LegalDocument from '@/components/legal/LegalDocument.vue'
import { useLegalInfo } from '@/composables/useLegalInfo'

const legal = useLegalInfo()
const GRACE = 3 // dias de tolerância (config/plans.php → grace_days)
</script>
