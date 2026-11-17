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
                // Ainda dá para desistir com reembolso total até esta data (CDC, art. 49)
                'withdraw_until' => $user->withdrawalDeadline()?->toIso8601String(),
            ],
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
            // CPF/CNPJ só é obrigatório na 1ª assinatura; em upgrade/troca de
            // ciclo o cliente do ASAAS já existe e o documento é reaproveitado.
            'cpf_cnpj' => [$user->asaas_customer_id ? 'nullable' : 'required', 'string', 'min:11', 'max:18'],
        ]);

        $plan = config("plans.plans.{$data['plan']}");
        $value = $plan['prices'][$data['cycle']] ?? 0;

        if (! $plan || $value <= 0) {
            return response()->json(['message' => 'Plano inválido.'], 422);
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

            $user->update(array_merge(
                [
                    'asaas_subscription_id' => $subscription['id'],
                    'plan_cycle'            => $data['cycle'],
                    // Começa a contar o prazo de arrependimento (CDC, art. 49)
                    'plan_contracted_at'    => now(),
                ],
                $keepsCurrentAccess
                    ? ['pending_plan' => $data['plan']]
                    : ['plan' => $data['plan'], 'plan_status' => 'pending', 'pending_plan' => null],
            ));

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

        // Mantém o plano atual até expirar; abandona qualquer troca pendente.
        $user->update(['plan_status' => 'canceled', 'pending_plan' => null]);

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

        $event   = $request->input('event');
        $payment = $request->input('payment', []);

        $paymentId      = $payment['id'] ?? null;
        $subscriptionId = $payment['subscription'] ?? null;
        $customerId     = $payment['customer'] ?? null;

        // Sem identificação não dá para saber de quem é (evita cair no 1º usuário).
        if (! $subscriptionId && ! $customerId) {
            return response()->json(['message' => 'Ignorado.']);
        }

        $user = User::query()
            ->when($subscriptionId, fn ($q) => $q->where('asaas_subscription_id', $subscriptionId))
            ->when(! $subscriptionId && $customerId, fn ($q) => $q->where('asaas_customer_id', $customerId))
            ->first();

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
}
