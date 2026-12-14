<?php

use App\Models\User;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;

/*
 * Cartão com renovação automática (checkout recorrente do Asaas).
 * O Asaas é simulado: nada aqui fala com a API de verdade.
 */

beforeEach(function () {
    config([
        'services.asaas.key'           => 'chave-de-teste',
        'services.asaas.base_url'      => 'https://asaas.test/v3',
        'services.asaas.webhook_token' => 'tok-secreto',
        'services.asaas.card_checkout' => true,
    ]);
});

function cardHook($test, string $event, array $body)
{
    return $test->postJson('/api/webhooks/asaas', ['event' => $event] + $body, ['asaas-access-token' => 'tok-secreto']);
}

function fakeCheckout(string $id = 'chk_1'): void
{
    Http::fake([
        'asaas.test/v3/customers' => Http::response(['id' => 'cus_1']),
        'asaas.test/v3/checkouts' => Http::response(['id' => $id, 'link' => "https://sandbox.asaas.com/checkoutSession/show/{$id}", 'status' => 'ACTIVE']),
        'asaas.test/v3/checkouts/*/cancel' => Http::response(['status' => 'CANCELED']),
        'asaas.test/v3/subscriptions/*' => Http::response(['deleted' => true]),
    ]);
}

it('com o cartão desligado, só existe a fatura', function () {
    config(['services.asaas.card_checkout' => false]);
    $user = User::factory()->create();

    $this->actingAs($user)->postJson('/api/subscriptions', ['plan' => 'pro', 'cycle' => 'monthly', 'cpf_cnpj' => '52998224725', 'method' => 'card'])
        ->assertStatus(422);
    $this->actingAs($user)->getJson('/api/plans')->assertJsonPath('card_checkout', false);
});

it('assinar no cartão abre o checkout recorrente sem pedir CPF e não mexe no plano antes de pagar', function () {
    fakeCheckout();
    $user = User::factory()->create(['plan' => 'free']);

    $this->actingAs($user)->postJson('/api/subscriptions', ['plan' => 'pro', 'cycle' => 'monthly', 'method' => 'card'])
        ->assertOk()
        ->assertJsonPath('checkout_url', 'https://sandbox.asaas.com/checkoutSession/show/chk_1');

    Http::assertSent(function (HttpRequest $r) {
        if ($r->url() !== 'https://asaas.test/v3/checkouts') {
            return false;
        }
        $d = $r->data();

        return $d['billingTypes'] === ['CREDIT_CARD']
            && $d['chargeTypes'] === ['RECURRENT']
            && ! isset($d['customer']) && ! isset($d['customerData']) && ! isset($d['subscription']['endDate'])
            && $d['subscription']['cycle'] === 'MONTHLY'
            && $d['subscription']['nextDueDate'] === now()->format('Y-m-d')
            && (float) $d['items'][0]['value'] === (float) config('plans.plans.pro.prices.monthly')
            && str_ends_with($d['callback']['successUrl'], '/settings/plans?cartao=ok')
            && ! isset($d['creditCard']);
    });
    // O documento e o endereço a pessoa informa na página do Asaas
    Http::assertNotSent(fn (HttpRequest $r) => str_contains($r->url(), '/customers'));

    $fresh = $user->fresh();
    expect($fresh->asaas_checkout_id)->toBe('chk_1')
        ->and($fresh->asaas_checkout)->toBe(['kind' => 'subscribe', 'plan' => 'pro', 'cycle' => 'monthly'])
        ->and($fresh->plan)->toBe('free')
        ->and($fresh->asaas_subscription_id)->toBeNull();

    $this->actingAs($user)->getJson('/api/plans')->assertJsonPath('current.card_pending', true);
});

it('o webhook liga a assinatura do checkout à conta e o pagamento libera o plano', function () {
    $user = User::factory()->create([
        'plan' => 'free', 'asaas_customer_id' => 'cus_1',
        'asaas_checkout_id' => 'chk_1', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'pro', 'cycle' => 'monthly'],
    ]);
    Http::fake(['asaas.test/v3/subscriptions/sub_card' => Http::response([
        'id' => 'sub_card', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD', 'checkoutSession' => 'chk_1',
    ])]);

    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_1', 'subscription' => 'sub_card', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD']])
        ->assertOk();

    $fresh = $user->fresh();
    expect($fresh->asaas_subscription_id)->toBe('sub_card')
        ->and($fresh->plan_billing)->toBe('card')
        ->and($fresh->plan)->toBe('pro')
        ->and($fresh->plan_status)->toBe('active')
        ->and($fresh->plan_expires_at->isFuture())->toBeTrue()
        ->and($fresh->asaas_checkout_id)->toBeNull();

    // O mês seguinte chega pela mesma assinatura, sem consultar o Asaas de novo
    Http::fake();
    $this->travel(1)->month();
    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_2', 'subscription' => 'sub_card', 'customer' => 'cus_1']])->assertOk();
    expect($user->fresh()->asaas_last_payment_id)->toBe('pay_2');
    Http::assertNothingSent();
});

it('trocar de plano no cartão cancela a assinatura antiga só quando a nova nasce', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'plan_cycle' => 'monthly', 'plan_expires_at' => now()->addDays(12),
        'asaas_customer_id' => 'cus_1', 'asaas_subscription_id' => 'sub_old', 'plan_billing' => 'invoice',
        'asaas_checkout_id' => 'chk_2', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'ultra', 'cycle' => 'monthly'],
    ]);
    Http::fake([
        'asaas.test/v3/subscriptions/sub_new' => Http::response(['id' => 'sub_new', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD', 'checkoutSession' => 'chk_2']),
        'asaas.test/v3/subscriptions/sub_old' => Http::response(['deleted' => true]),
    ]);

    cardHook($this, 'SUBSCRIPTION_CREATED', ['subscription' => ['id' => 'sub_new', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD']])->assertOk();

    $fresh = $user->fresh();
    expect($fresh->asaas_subscription_id)->toBe('sub_new')
        ->and($fresh->plan)->toBe('pro')            // mantém o Pro até o cartão passar
        ->and($fresh->pending_plan)->toBe('ultra');
    Http::assertSent(fn (HttpRequest $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/subscriptions/sub_old'));

    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_9', 'subscription' => 'sub_new', 'customer' => 'cus_1']])->assertOk();
    expect($user->fresh()->plan)->toBe('ultra')->and($user->fresh()->pending_plan)->toBeNull();

    // A cobrança apagada da assinatura antiga não derruba ninguém
    cardHook($this, 'PAYMENT_DELETED', ['payment' => ['id' => 'pay_old', 'subscription' => 'sub_old', 'customer' => 'cus_1']])->assertOk();
    expect($user->fresh()->plan)->toBe('ultra');
});

it('passar a assinatura atual para o cartão deixa a 1ª cobrança para o próximo vencimento', function () {
    $due = now()->addDays(20)->format('Y-m-d');
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'plan_cycle' => 'monthly', 'plan_expires_at' => now()->addDays(23),
        'asaas_customer_id' => 'cus_1', 'asaas_subscription_id' => 'sub_old', 'plan_billing' => 'invoice',
    ]);
    Http::fake([
        'asaas.test/v3/subscriptions/sub_old' => Http::response(['id' => 'sub_old', 'nextDueDate' => $due, 'billingType' => 'UNDEFINED']),
        'asaas.test/v3/checkouts' => Http::response(['id' => 'chk_3', 'link' => 'https://sandbox.asaas.com/checkoutSession/show/chk_3']),
    ]);

    $this->actingAs($user)->postJson('/api/subscriptions/card')->assertOk()->assertJsonPath('checkout_url', 'https://sandbox.asaas.com/checkoutSession/show/chk_3');

    Http::assertSent(fn (HttpRequest $r) => $r->url() === 'https://asaas.test/v3/checkouts'
        && $r['subscription']['nextDueDate'] === $due
        && (float) $r['items'][0]['value'] === (float) config('plans.plans.pro.prices.monthly'));
    expect($user->fresh()->asaas_checkout)->toBe(['kind' => 'card', 'plan' => 'pro', 'cycle' => 'monthly']);

    // A assinatura do cartão nasce: troca a forma de pagamento sem mexer no plano nem na validade
    $expires = $user->fresh()->plan_expires_at;
    Http::fake([
        'asaas.test/v3/subscriptions/sub_card' => Http::response(['id' => 'sub_card', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD', 'checkoutSession' => 'chk_3']),
        'asaas.test/v3/subscriptions/sub_old' => Http::response(['deleted' => true]),
    ]);
    cardHook($this, 'PAYMENT_CREATED', ['payment' => ['id' => 'pay_next', 'subscription' => 'sub_card', 'customer' => 'cus_1']])->assertOk();

    $fresh = $user->fresh();
    expect($fresh->asaas_subscription_id)->toBe('sub_card')
        ->and($fresh->plan_billing)->toBe('card')
        ->and($fresh->plan)->toBe('pro')
        ->and($fresh->plan_status)->toBe('active')
        ->and($fresh->pending_plan)->toBeNull()
        ->and($fresh->plan_expires_at->equalTo($expires))->toBeTrue();
    Http::assertSent(fn (HttpRequest $r) => $r->method() === 'DELETE' && str_ends_with($r->url(), '/subscriptions/sub_old'));
});

it('com o pagamento atrasado, o cartão novo cobra na hora', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'overdue', 'plan_cycle' => 'monthly', 'plan_expires_at' => now()->addDays(2),
        'asaas_customer_id' => 'cus_1', 'asaas_subscription_id' => 'sub_old', 'plan_billing' => 'card',
    ]);
    Http::fake(['asaas.test/v3/checkouts' => Http::response(['id' => 'chk_4', 'link' => 'https://sandbox.asaas.com/checkoutSession/show/chk_4'])]);

    $this->actingAs($user)->postJson('/api/subscriptions/card')->assertOk();

    Http::assertSent(fn (HttpRequest $r) => $r->url() === 'https://asaas.test/v3/checkouts'
        && $r['subscription']['nextDueDate'] === now()->format('Y-m-d'));
});

it('sem assinatura não há o que passar para o cartão', function () {
    $user = User::factory()->create(['plan' => 'free']);
    $this->actingAs($user)->postJson('/api/subscriptions/card')->assertStatus(422);
});

it('assinatura desconhecida sem checkout aberto é ignorada sem consultar o Asaas', function () {
    Http::fake();
    $user = User::factory()->create(['plan' => 'free', 'asaas_customer_id' => 'cus_1']);

    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_x', 'subscription' => 'sub_x', 'customer' => 'cus_1']])->assertOk();

    expect($user->fresh()->plan)->toBe('free');
    Http::assertNothingSent();
});

it('assinatura de fatura não é confundida com a do checkout', function () {
    $user = User::factory()->create([
        'plan' => 'free', 'asaas_customer_id' => 'cus_1',
        'asaas_checkout_id' => 'chk_1', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'pro', 'cycle' => 'monthly'],
    ]);
    Http::fake(['asaas.test/v3/subscriptions/sub_inv' => Http::response(['id' => 'sub_inv', 'customer' => 'cus_1', 'billingType' => 'UNDEFINED'])]);

    cardHook($this, 'PAYMENT_CREATED', ['payment' => ['id' => 'pay_i', 'subscription' => 'sub_inv', 'customer' => 'cus_1']])->assertOk();

    expect($user->fresh()->asaas_subscription_id)->toBeNull()->and($user->fresh()->asaas_checkout_id)->toBe('chk_1');
});

it('sem a sessão do checkout na assinatura, liga pelo cliente de quem abriu o checkout', function () {
    $user = User::factory()->create([
        'plan' => 'free', 'asaas_customer_id' => 'cus_1',
        'asaas_checkout_id' => 'chk_1', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'ultra', 'cycle' => 'annual'],
    ]);
    Http::fake(['asaas.test/v3/subscriptions/sub_card' => Http::response(['id' => 'sub_card', 'customer' => 'cus_1', 'billingType' => 'CREDIT_CARD'])]);

    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_1', 'subscription' => 'sub_card', 'customer' => 'cus_1']])->assertOk();

    $fresh = $user->fresh();
    expect($fresh->plan)->toBe('ultra')->and($fresh->plan_cycle)->toBe('annual')->and($fresh->plan_status)->toBe('active')
        ->and($fresh->plan_expires_at->gt(now()->addMonths(11)))->toBeTrue();
});

it('com o Asaas fora do ar, pede para o webhook ser reenviado', function () {
    User::factory()->create([
        'asaas_customer_id' => 'cus_1', 'asaas_checkout_id' => 'chk_1', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'pro', 'cycle' => 'monthly'],
    ]);
    Http::fake(['asaas.test/v3/subscriptions/*' => Http::response('erro', 500)]);

    cardHook($this, 'PAYMENT_CONFIRMED', ['payment' => ['id' => 'pay_1', 'subscription' => 'sub_card', 'customer' => 'cus_1']])->assertStatus(503);
});

it('checkout expirado deixa de ser esperado', function () {
    $user = User::factory()->create([
        'asaas_checkout_id' => 'chk_1', 'asaas_checkout_at' => now(),
        'asaas_checkout' => ['kind' => 'subscribe', 'plan' => 'pro', 'cycle' => 'monthly'],
    ]);

    cardHook($this, 'CHECKOUT_EXPIRED', ['checkout' => ['id' => 'chk_1', 'status' => 'EXPIRED']])->assertOk();

    expect($user->fresh()->asaas_checkout_id)->toBeNull()->and($user->fresh()->asaas_checkout)->toBeNull();
});

it('quem paga no cartão recebe o aviso de atraso pedindo para trocar o cartão', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'plan_expires_at' => now()->addDays(2),
        'asaas_subscription_id' => 'sub_card', 'plan_billing' => 'card',
    ]);

    $html = (new \App\Notifications\Billing\SubscriptionOverdueNotification())->toMail($user)->render();

    expect((string) $html)->toContain('Trocar cartão')->toContain('não foi aprovada');
});

it('usa o cliente do Asaas quando ele serve e segue sem ele quando faltam telefone e endereço', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'plan_cycle' => 'monthly', 'plan_expires_at' => now()->addDays(10),
        'asaas_customer_id' => 'cus_velho', 'asaas_subscription_id' => 'sub_old',
    ]);
    Http::fake([
        'asaas.test/v3/subscriptions/sub_old' => Http::response(['id' => 'sub_old', 'nextDueDate' => now()->addDays(7)->format('Y-m-d')]),
        'asaas.test/v3/checkouts' => Http::sequence()
            ->push(['errors' => [['code' => 'invalid_object', 'description' => 'O campo phone deve existir para o customer informado.']]], 400)
            ->push(['id' => 'chk_5', 'link' => 'https://sandbox.asaas.com/checkoutSession/show/chk_5']),
    ]);

    $this->actingAs($user)->postJson('/api/subscriptions/card')->assertOk()->assertJsonPath('checkout_url', 'https://sandbox.asaas.com/checkoutSession/show/chk_5');

    $posts = collect(Http::recorded())->map(fn ($pair) => $pair[0])->filter(fn (HttpRequest $r) => $r->url() === 'https://asaas.test/v3/checkouts')->values();
    expect($posts)->toHaveCount(2)
        ->and($posts[0]['customer'])->toBe('cus_velho')
        ->and(isset($posts[1]->data()['customer']))->toBeFalse();
});

it('outros erros do Asaas não disparam uma segunda tentativa', function () {
    $user = User::factory()->create(['plan' => 'free', 'asaas_customer_id' => 'cus_1']);
    Http::fake(['asaas.test/v3/checkouts' => Http::response(['errors' => [['description' => 'O campo successUrl é inválido.']]], 400)]);

    $this->actingAs($user)->postJson('/api/subscriptions', ['plan' => 'pro', 'cycle' => 'monthly', 'method' => 'card'])->assertStatus(502);

    Http::assertSentCount(1);
    expect($user->fresh()->asaas_checkout_id)->toBeNull();
});
