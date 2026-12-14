<?php

namespace App\Http\Controllers\Api;

use App\Events\Auth\SubscriptionCanceled;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\Billing\SubscriptionActivatedNotification;
use App\Notifications\Billing\SubscriptionCanceledNotification;
use App\Notifications\Billing\SubscriptionOverdueNotification;
use App\Services\AsaasService;
use App\Support\SafeNotify;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SubscriptionController extends Controller
{
    public function __construct(private readonly AsaasService $asaas)
    {
    }

    /**
     * Catálogo de planos + situação atual do usuário.
     * GET /api/plans
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'current' => [
                'plan'         => $user->paidPlan(),
                'status'       => $user->plan_status,
                'cycle'        => $user->plan_cycle ?? 'monthly',
                'pending_plan' => $user->pending_plan,
                'expires_at'   => $user->plan_expires_at,
                // Dia da próxima cobrança (a validade inclui os dias de tolerância)
                'renews_at'    => $user->plan_expires_at?->copy()->subDays((int) config('plans.grace_days'))->toIso8601String(),
                // Ainda dá para desistir com reembolso total até esta data (CDC, art. 49)
                'withdraw_until' => $user->withdrawalDeadline()?->toIso8601String(),
                // 'card' renova sozinha no cartão; 'invoice' é a fatura por Pix, boleto ou cartão avulso
                'billing'        => $user->asaas_subscription_id ? ($user->plan_billing ?: 'invoice') : null,
                // Já existe cliente no Asaas: não pede o CPF de novo
                'has_document'   => (bool) $user->asaas_customer_id,
                // Abriu um checkout de cartão há pouco e o Asaas ainda não confirmou
                'card_pending'   => $this->pendingCheckout($user),
            ],
            'card_checkout' => (bool) config('services.asaas.card_checkout'),
            'plans' => $this->catalogList(),
        ]);
    }

    /**
     * Catálogo público (página inicial): os mesmos preços e limites que a
     * cobrança usa, sem nada da conta de ninguém.
     *
     * GET /api/public/plans
     */
    public function catalog(): JsonResponse
    {
        return response()->json(['plans' => $this->catalogList()]);
    }

    /** @return \Illuminate\Support\Collection<int, array<string, mixed>> */
    private function catalogList()
    {
        return collect(config('plans.plans'))->map(fn ($plan, $key) => [
            'key'         => $key,
            'name'        => $plan['name'],
            'prices'      => $plan['prices'],
            'description' => $plan['description'],
            'limits'      => $plan['limits'],
            'features'    => $plan['features'] ?? [],
        ])->values();
    }

    /**
     * Cria/inicia uma assinatura paga e devolve o link de pagamento.
     * Serve tanto para a 1ª assinatura quanto para upgrade/downgrade/troca de
     * ciclo e reativação de um plano cancelado.
     *
     * POST /api/subscriptions  { plan: 'pro'|'ultra'|'business', cycle: 'monthly'|'annual', cpf_cnpj: '...' }
     */
    public function subscribe(Request $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'plan'     => ['required', 'string', 'in:pro,ultra,business'],
            'cycle'    => ['required', 'string', 'in:monthly,annual'],
            // CPF/CNPJ só é obrigatório na 1ª assinatura por fatura; em upgrade/troca
            // de ciclo o cliente do ASAAS já existe e o documento é reaproveitado.
            // No cartão, a pessoa informa o documento na própria página do Asaas.
            'cpf_cnpj' => [
                $user->asaas_customer_id || $request->input('method') === 'card' ? 'nullable' : 'required',
                'string', 'min:11', 'max:18',
            ],
            // card = cartão com renovação automática; invoice (padrão) = fatura por Pix, boleto ou cartão avulso
            'method'   => ['nullable', 'string', 'in:card,invoice'],
        ]);

        $plan = config("plans.plans.{$data['plan']}");
        $value = $plan['prices'][$data['cycle']] ?? 0;

        if (! $plan || $value <= 0) {
            return response()->json(['message' => 'Plano inválido.'], 422);
        }

        if (($data['method'] ?? 'invoice') === 'card') {
            return $this->startCardCheckout($user, $data['plan'], $data['cycle'], 'subscribe');
        }

        try {
            $customerId = $this->asaas->ensureCustomer($user, $data['cpf_cnpj'] ?? '');

            // Troca de plano/ciclo: cancela a assinatura anterior no ASAAS para
            // não gerar cobrança dupla. (Reativação de um plano já cancelado
            // aponta para uma assinatura inativa — cancelar de novo é inofensivo.)
            // Se o cancelamento falhar, não cria a nova (evita cobrança dupla).
            // Já cancelada antes (reativação): o DELETE daria 404, então pula.
            if ($user->asaas_subscription_id && $user->plan_status !== 'canceled'
                && ! $this->asaas->cancelSubscription($user->asaas_subscription_id)) {
                throw new \RuntimeException('Falha ao cancelar a assinatura anterior no ASAAS.');
            }

            $cycleLabel = $data['cycle'] === 'annual' ? ' (anual)' : '';
            $subscription = $this->asaas->createSubscription(
                customerId: $customerId,
                value: (float) $value,
                description: 'AcadFlow — Plano ' . $plan['name'] . $cycleLabel,
                cycle: $data['cycle'] === 'annual' ? 'YEARLY' : 'MONTHLY',
            );

            // Se o usuário JÁ tem acesso pago vigente (upgrade/troca/reativação),
            // mantemos o plano atual até o novo pagamento confirmar — sem cair
            // para o gratuito no meio do caminho. O novo plano fica "pendente".
            // Para quem está no gratuito, é o fluxo normal: pending até pagar.
            $keepsCurrentAccess = $user->paidPlan() !== 'free';

            // Escolheu a fatura depois de abrir um checkout de cartão: o checkout
            // deixa de valer. (Se o Asaas não deixar cancelar, é porque já foi
            // pago: fica guardado para o webhook ligar a assinatura do cartão.)
            if ($user->asaas_checkout_id && $this->asaas->cancelCheckout($user->asaas_checkout_id)) {
                $user->forceFill(['asaas_checkout_id' => null, 'asaas_checkout_at' => null, 'asaas_checkout' => null]);
            }

            $user->forceFill(array_merge(
                [
                    'asaas_subscription_id' => $subscription['id'],
                    'plan_billing'          => 'invoice',
                    'plan_cycle'            => $data['cycle'],
                    // Começa a contar o prazo de arrependimento (CDC, art. 49)
                    'plan_contracted_at'    => now(),
                ],
                $keepsCurrentAccess
                    ? ['pending_plan' => $data['plan']]
                    : ['plan' => $data['plan'], 'plan_status' => 'pending', 'pending_plan' => null],
            ))->save();

            $invoiceUrl = $this->asaas->firstInvoiceUrl($subscription['id']);

            return response()->json([
                'message'     => 'Assinatura criada. Conclua o pagamento.',
                'invoice_url' => $invoiceUrl,
                'subscription_id' => $subscription['id'],
            ]);
        } catch (\Throwable $e) {
            Log::error('Erro ao assinar plano', ['user' => $user->id, 'error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Não foi possível iniciar a assinatura. Tente novamente.',
            ], 502);
        }
    }

    /**
     * Passa a assinatura atual para o cartão com renovação automática, ou troca
     * o cartão de quem já paga assim. Mesmo plano e ciclo: a primeira cobrança
     * no cartão fica para o próximo vencimento (ninguém paga o período duas
     * vezes); com o pagamento atrasado, cobra já.
     *
     * POST /api/subscriptions/card
     */
    public function card(Request $request): JsonResponse
    {
        $user = $request->user();
        $plan = $user->paidPlan();

        if ($plan === 'free' || ! $user->asaas_subscription_id || ! in_array($user->plan_status, ['active', 'overdue'], true)) {
            return response()->json(['message' => 'Você não tem uma assinatura ativa para passar para o cartão.'], 422);
        }

        return $this->startCardCheckout($user, $plan, $user->plan_cycle ?? 'monthly', 'card');
    }

    /**
     * Abre o checkout de cartão no Asaas e guarda de quem ele é. Nada muda no
     * plano agora: a assinatura nova só é ligada à conta quando o Asaas avisa
     * pelo webhook que ela nasceu (aí a antiga é cancelada).
     *
     * @param  'subscribe'|'card'  $kind
     */
    private function startCardCheckout(User $user, string $planKey, string $cycle, string $kind): JsonResponse
    {
        if (! config('services.asaas.card_checkout')) {
            return response()->json(['message' => 'O pagamento automático no cartão ainda não está disponível. Use Pix ou boleto.'], 422);
        }

        $plan = config("plans.plans.{$planKey}");
        $value = (float) ($plan['prices'][$cycle] ?? 0);
        if ($value <= 0) {
            return response()->json(['message' => 'Plano inválido.'], 422);
        }

        try {
            // Primeira cobrança: hoje ao assinar ou com pagamento atrasado; ao
            // trocar de forma de pagamento, no próximo vencimento da assinatura atual.
            $firstDue = now()->startOfDay();
            if ($kind === 'card' && $user->plan_status === 'active') {
                $firstDue = $this->nextDueDate($user) ?? $firstDue;
            }

            // Um checkout aberto por vez: o anterior deixa de valer
            if ($user->asaas_checkout_id) {
                $this->asaas->cancelCheckout($user->asaas_checkout_id);
            }

            $cycleLabel = $cycle === 'annual' ? ' (anual)' : '';
            $checkout = $this->asaas->createCardCheckout(
                customerId: $user->asaas_customer_id,
                value: $value,
                itemName: 'AcadFlow ' . $plan['name'] . $cycleLabel,
                description: 'Plano ' . $plan['name'] . $cycleLabel . ', renovação automática no cartão. Cancele quando quiser em Planos.',
                cycle: $cycle === 'annual' ? 'YEARLY' : 'MONTHLY',
                firstDueDate: $firstDue->format('Y-m-d'),
                externalReference: "acadflow:user:{$user->id}",
            );

            $user->forceFill([
                'asaas_checkout_id' => $checkout['id'],
                'asaas_checkout_at' => now(),
                'asaas_checkout'    => ['kind' => $kind, 'plan' => $planKey, 'cycle' => $cycle],
            ])->save();

            return response()->json([
                'message'      => 'Cadastre o cartão na página do Asaas.',
                'checkout_url' => $checkout['link'],
                'invoice_url'  => null,
            ]);
        } catch (\Throwable $e) {
            Log::error('Erro ao abrir checkout de cartão', ['user' => $user->id, 'error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Não foi possível abrir o pagamento no cartão agora. Tente de novo ou pague por Pix ou boleto.',
            ], 502);
        }
    }

    /** Próximo vencimento da assinatura atual (sem dias de tolerância), nunca antes de hoje. */
    private function nextDueDate(User $user): ?\Illuminate\Support\Carbon
    {
        try {
            $fromAsaas = $this->asaas->getSubscription($user->asaas_subscription_id)['nextDueDate'] ?? null;
        } catch (\Throwable) {
            $fromAsaas = null; // sem resposta do Asaas: usa a data de vencimento guardada aqui
        }

        $date = $fromAsaas
            ? \Illuminate\Support\Carbon::parse($fromAsaas)
            : $user->plan_expires_at?->copy()->subDays((int) config('plans.grace_days'));

        return $date ? $date->startOfDay()->max(now()->startOfDay()) : null;
    }

    /** O checkout de cartão aberto ainda pode virar assinatura (vale por até 3 dias). */
    private function pendingCheckout(User $user): bool
    {
        return (bool) ($user->asaas_checkout_id && $user->asaas_checkout_at?->gt(now()->subDays(3)));
    }

    /**
     * Direito de arrependimento (CDC, art. 49): até 7 dias depois de contratar,
     * desiste da compra com reembolso total. Cancela a assinatura, estorna o
     * pagamento e volta para o gratuito na hora.
     * POST /api/subscriptions/withdraw
     */
    public function withdraw(Request $request): JsonResponse
    {
        $user = $request->user();
        $deadline = $user->withdrawalDeadline();

        if (! $deadline) {
            return response()->json([
                'message' => 'O prazo de 7 dias para desistir desta compra já passou (ou ainda não houve pagamento). Você ainda pode cancelar a renovação.',
            ], 422);
        }

        if ($user->plan_status !== 'canceled' && $user->asaas_subscription_id
            && ! $this->asaas->cancelSubscription($user->asaas_subscription_id)) {
            Log::error('Arrependimento: falha ao cancelar assinatura', ['user' => $user->id]);

            return response()->json(['message' => 'Não foi possível concluir agora. Tente de novo em instantes.'], 502);
        }

        if (! $this->asaas->refundPayment($user->asaas_last_payment_id, 'Direito de arrependimento (CDC, art. 49)')) {
            // A assinatura já foi cancelada: o estorno fica para o atendimento resolver
            Log::error('Arrependimento: falha ao estornar', ['user' => $user->id, 'payment' => $user->asaas_last_payment_id]);
            $user->update(['plan_status' => 'canceled', 'pending_plan' => null]);

            return response()->json([
                'message' => 'Cancelamos a assinatura, mas o estorno automático falhou. Escreva para ' . config('legal.support_email') . ' que devolvemos o valor em até 5 dias úteis.',
            ], 502);
        }

        $user->update([
            'plan'               => 'free',
            'plan_status'        => 'inactive',
            'pending_plan'       => null,
            'plan_contracted_at' => null,
        ]);

        return response()->json(['message' => 'Pronto: a compra foi desfeita e o valor total será devolvido pela mesma forma de pagamento.']);
    }

    /**
     * Cancela a assinatura paga. O usuário mantém o plano até a data de expiração.
     * POST /api/subscriptions/cancel
     */
    public function cancel(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user->asaas_subscription_id) {
            return response()->json(['message' => 'Você não possui assinatura ativa.'], 422);
        }

        // Já cancelada antes: nada a fazer no ASAAS (o DELETE daria 404).
        if ($user->plan_status !== 'canceled' && ! $this->asaas->cancelSubscription($user->asaas_subscription_id)) {
            Log::error('Falha ao cancelar assinatura no ASAAS', ['user' => $user->id]);

            return response()->json([
                'message' => 'Não foi possível cancelar agora. Tente novamente em instantes.',
            ], 502);
        }

        // Um checkout de cartão aberto também deixa de valer
        if ($user->asaas_checkout_id && $this->asaas->cancelCheckout($user->asaas_checkout_id)) {
            $user->forceFill(['asaas_checkout_id' => null, 'asaas_checkout_at' => null, 'asaas_checkout' => null]);
        }

        // Mantém o plano atual até expirar; abandona qualquer troca pendente.
        $user->forceFill(['plan_status' => 'canceled', 'pending_plan' => null])->save();

        event(new SubscriptionCanceled($user));

        SafeNotify::attempt(
            fn () => $user->notify(new SubscriptionCanceledNotification()),
            'subscription_canceled_email',
        );

        return response()->json(['message' => 'Assinatura cancelada.']);
    }

    /**
     * Webhook do ASAAS. Aqui é onde o plano realmente é liberado/bloqueado,
     * com base na confirmação de pagamento.
     * POST /api/webhooks/asaas  (rota pública, protegida por token)
     */
    public function webhook(Request $request): JsonResponse
    {
        // 1) Autenticação: o ASAAS reenvia o token que você cadastrou no painel.
        //    Sem token configurado o webhook fica fechado (nunca aberto).
        $expected = (string) config('services.asaas.webhook_token');
        if ($expected === '' || ! hash_equals($expected, (string) $request->header('asaas-access-token'))) {
            return response()->json(['message' => 'Não autorizado.'], 401);
        }

        $event = (string) $request->input('event');

        // Checkout de cartão expirou ou foi cancelado sem pagar: deixa de valer.
        if (str_starts_with($event, 'CHECKOUT_')) {
            return $this->checkoutEvent($event, (array) $request->input('checkout', []));
        }

        $payment = (array) $request->input('payment', []);
        // Eventos de assinatura (SUBSCRIPTION_CREATED…) trazem a assinatura no lugar da cobrança
        $subscription = str_starts_with($event, 'SUBSCRIPTION_') ? (array) $request->input('subscription', []) : [];

        $paymentId      = $payment['id'] ?? null;
        $subscriptionId = $payment['subscription'] ?? ($subscription['id'] ?? null);
        $customerId     = $payment['customer'] ?? ($subscription['customer'] ?? null);

        // Sem identificação não dá para saber de quem é (evita cair no 1º usuário).
        if (! $subscriptionId && ! $customerId) {
            return response()->json(['message' => 'Ignorado.']);
        }

        if ($subscriptionId) {
            $user = User::query()->where('asaas_subscription_id', $subscriptionId)->first();

            // Assinatura ainda desconhecida: pode ter nascido de um checkout de cartão
            if (! $user) {
                try {
                    $user = $this->adoptCardSubscription($subscriptionId);
                } catch (\Throwable $e) {
                    // Não deu para consultar o Asaas agora: erro para ele reenviar depois
                    Log::warning('Webhook ASAAS: falha ao ligar assinatura de cartão', ['subscription' => $subscriptionId, 'error' => $e->getMessage()]);

                    return response()->json(['message' => 'Tente de novo.'], 503);
                }
            }
        } else {
            $user = User::query()->where('asaas_customer_id', $customerId)->first();
        }

        if (! $user) {
            // Não achou o usuário: respondemos 200 para o ASAAS não ficar reenviando.
            return response()->json(['message' => 'Ignorado.']);
        }

        switch ($event) {
            // Pagamento confirmado/recebido → libera o plano por 1 ciclo + tolerância.
            // Promove o plano pendente (upgrade/troca/reativação), se houver.
            case 'PAYMENT_CONFIRMED':
            case 'PAYMENT_RECEIVED':
                // Mesma cobrança já processada (CONFIRMED + RECEIVED) → não estende de novo.
                if ($paymentId && $user->asaas_last_payment_id === $paymentId) {
                    break;
                }
                // Cancelou e não pediu reativação: um evento atrasado não reativa.
                if ($user->plan_status === 'canceled' && ! $user->pending_plan) {
                    break;
                }

                $cycle = $user->plan_cycle ?? 'monthly';
                $expiresAt = $cycle === 'annual' ? now()->addYear() : now()->addMonth();
                $wasActive = $user->plan_status === 'active';

                $user->forceFill([
                    'plan'                  => $user->pending_plan ?: $user->plan,
                    'pending_plan'          => null,
                    'plan_status'           => 'active',
                    'plan_expires_at'       => $expiresAt->addDays((int) config('plans.grace_days')),
                    'asaas_last_payment_id' => $paymentId,
                    'asaas_last_payment_at' => now(),
                ])->save();

                // Dedupe: CONFIRMED e RECEIVED chegam para o mesmo pagamento — envia só na 1ª vez.
                if (! $wasActive) {
                    SafeNotify::attempt(
                        fn () => $user->notify(new SubscriptionActivatedNotification()),
                        'subscription_activated_email',
                    );
                }
                break;

            // Venceu sem pagar → marca como atrasado (effectivePlan derruba após expirar).
            case 'PAYMENT_OVERDUE':
                $wasOverdue = $user->plan_status === 'overdue';
                $user->update(['plan_status' => 'overdue']);
                if (! $wasOverdue) {
                    SafeNotify::attempt(
                        fn () => $user->notify(new SubscriptionOverdueNotification()),
                        'subscription_overdue_email',
                    );
                }
                break;

            // Estorno → o dinheiro voltou: volta para o gratuito.
            case 'PAYMENT_REFUNDED':
                $user->update([
                    'plan'         => 'free',
                    'plan_status'  => 'inactive',
                    'pending_plan' => null,
                ]);
                break;

            // Cobrança removida (sem pagamento). Acontece ao cancelar a assinatura
            // (o ASAAS apaga a próxima cobrança) ou ao abandonar um upgrade.
            // Quem já pagou o período mantém o acesso até expirar.
            case 'PAYMENT_DELETED':
                $paidPeriodValid = $user->plan_expires_at && $user->plan_expires_at->isFuture()
                    && in_array($user->plan_status, ['active', 'canceled', 'overdue'], true);

                $user->update($paidPeriodValid
                    ? ['pending_plan' => null]
                    : ['plan' => 'free', 'plan_status' => 'inactive', 'pending_plan' => null]);
                break;
        }

        return response()->json(['message' => 'ok']);
    }

    /**
     * Assinatura que o AcadFlow ainda não conhece pode ter nascido de um
     * checkout de cartão. Liga à conta que abriu o checkout (pela sessão do
     * checkout gravada na assinatura ou, sem ela, pelo cliente), cancela a
     * assinatura antiga e devolve a pessoa. Null quando não é de ninguém.
     */
    private function adoptCardSubscription(string $subscriptionId): ?User
    {
        $open = fn () => User::query()
            ->whereNotNull('asaas_checkout_id')
            ->where('asaas_checkout_at', '>', now()->subDays(3));

        // Ninguém com checkout aberto: nem consulta o Asaas
        if (! $open()->exists()) {
            return null;
        }

        $sub = $this->asaas->getSubscription($subscriptionId);
        // Só assinatura de cartão vem de checkout (a de fatura é criada aqui e já tem dono)
        if (! $sub || ($sub['billingType'] ?? null) !== 'CREDIT_CARD' || ! empty($sub['deleted'])) {
            return null;
        }

        $session = $sub['checkoutSession'] ?? null;
        $customer = $sub['customer'] ?? null;

        $owner = ($session ? $open()->where('asaas_checkout_id', $session)->first() : null)
            ?? ($customer ? $open()->where('asaas_customer_id', $customer)->first() : null);

        if (! $owner) {
            return null;
        }

        $previous = null;
        $dropNew = false;

        $user = DB::transaction(function () use ($owner, $subscriptionId, $customer, &$previous, &$dropNew) {
            $user = User::query()->lockForUpdate()->find($owner->id);

            // Outro evento da mesma assinatura chegou antes e já ligou
            if ($user->asaas_subscription_id === $subscriptionId) {
                return $user;
            }
            if (! $user->asaas_checkout_id) {
                return null;
            }

            $meta = $user->asaas_checkout ?? [];
            $kind = $meta['kind'] ?? 'subscribe';

            // Pediu para trocar o cartão e cancelou a assinatura logo depois:
            // a assinatura nova não vale (a 1ª cobrança dela ainda não venceu)
            if ($kind === 'card' && $user->plan_status === 'canceled') {
                $user->forceFill(['asaas_checkout_id' => null, 'asaas_checkout_at' => null, 'asaas_checkout' => null])->save();
                $dropNew = true;

                return null;
            }

            $previous = $user->plan_status !== 'canceled' ? $user->asaas_subscription_id : null;

            $fill = [
                'asaas_subscription_id' => $subscriptionId,
                'plan_billing'          => 'card',
                'asaas_checkout_id'     => null,
                'asaas_checkout_at'     => null,
                'asaas_checkout'        => null,
            ];
            if ($customer) {
                $fill['asaas_customer_id'] = $customer;
            }

            // Assinatura nova (1ª, troca de plano ou reativação): mesma regra da
            // fatura. Quem já tem acesso pago mantém o plano até o cartão passar.
            if ($kind === 'subscribe') {
                $plan = $meta['plan'] ?? $user->plan;
                $fill['plan_cycle'] = $meta['cycle'] ?? ($user->plan_cycle ?? 'monthly');
                $fill['plan_contracted_at'] = now();
                $fill += $user->paidPlan() !== 'free'
                    ? ['pending_plan' => $plan]
                    : ['plan' => $plan, 'plan_status' => 'pending', 'pending_plan' => null];
            }

            $user->forceFill($fill)->save();

            return $user;
        });

        if ($dropNew && ! $this->asaas->cancelSubscription($subscriptionId)) {
            Log::error('Cartão: falha ao cancelar assinatura de quem já tinha cancelado', ['user' => $owner->id, 'subscription' => $subscriptionId]);
        }

        // Só uma assinatura por pessoa: a antiga (fatura ou cartão anterior) para de cobrar
        if ($previous && $previous !== $subscriptionId && ! $this->asaas->cancelSubscription($previous)) {
            Log::error('Cartão: falha ao cancelar a assinatura anterior', ['user' => $owner->id, 'subscription' => $previous]);
        }

        return $user;
    }

    /** Checkout cancelado ou expirado sem pagamento: a conta deixa de esperar por ele. */
    private function checkoutEvent(string $event, array $checkout): JsonResponse
    {
        $id = $checkout['id'] ?? null;

        if ($id && in_array($event, ['CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED'], true)) {
            User::query()->where('asaas_checkout_id', $id)
                ->update(['asaas_checkout_id' => null, 'asaas_checkout_at' => null, 'asaas_checkout' => null]);
        }

        return response()->json(['message' => 'ok']);
    }
}
