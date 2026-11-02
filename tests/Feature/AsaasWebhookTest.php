<?php

use App\Models\User;

beforeEach(fn () => config(['services.asaas.webhook_token' => 'tok-secreto']));

function asaasHook($test, string $event, array $payment, ?string $token = 'tok-secreto')
{
    return $test->postJson('/api/webhooks/asaas', ['event' => $event, 'payment' => $payment],
        $token === null ? [] : ['asaas-access-token' => $token]);
}

test('webhook rejects missing or wrong token', function () {
    asaasHook($this, 'PAYMENT_CONFIRMED', ['subscription' => 'sub_1'], null)->assertStatus(401);
    asaasHook($this, 'PAYMENT_CONFIRMED', ['subscription' => 'sub_1'], 'errado')->assertStatus(401);
});

test('webhook is closed when no token is configured', function () {
    config(['services.asaas.webhook_token' => '']);
    asaasHook($this, 'PAYMENT_CONFIRMED', ['subscription' => 'sub_1'], '')->assertStatus(401);
});

test('payload without ids does not touch any user', function () {
    $user = User::factory()->create(['plan' => 'free']);
    asaasHook($this, 'PAYMENT_CONFIRMED', ['id' => 'pay_x'])->assertOk();
    expect($user->fresh()->plan)->toBe('free');
});

test('confirmed payment activates a pending plan', function () {
    $user = User::factory()->create(['plan' => 'pro', 'plan_status' => 'pending', 'asaas_subscription_id' => 'sub_1', 'plan_cycle' => 'monthly']);
    asaasHook($this, 'PAYMENT_CONFIRMED', ['id' => 'pay_1', 'subscription' => 'sub_1'])->assertOk();

    $fresh = $user->fresh();
    expect($fresh->plan_status)->toBe('active')->and($fresh->plan_expires_at->isFuture())->toBeTrue();
});

test('received after confirmed for the same payment does not extend again', function () {
    $user = User::factory()->create(['plan' => 'pro', 'plan_status' => 'pending', 'asaas_subscription_id' => 'sub_1', 'plan_cycle' => 'monthly']);
    asaasHook($this, 'PAYMENT_CONFIRMED', ['id' => 'pay_1', 'subscription' => 'sub_1']);
    $firstExpiry = $user->fresh()->plan_expires_at;

    $this->travel(20)->days();
    asaasHook($this, 'PAYMENT_RECEIVED', ['id' => 'pay_1', 'subscription' => 'sub_1'])->assertOk();

    expect($user->fresh()->plan_expires_at->equalTo($firstExpiry))->toBeTrue();
});

test('late payment event does not reactivate a canceled subscription', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'canceled', 'asaas_subscription_id' => 'sub_1',
        'plan_expires_at' => now()->addDays(10), 'asaas_last_payment_id' => 'pay_1',
    ]);
    asaasHook($this, 'PAYMENT_RECEIVED', ['id' => 'pay_2', 'subscription' => 'sub_1'])->assertOk();

    expect($user->fresh()->plan_status)->toBe('canceled');
});

test('payment deleted after cancel keeps the paid period', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'canceled', 'asaas_subscription_id' => 'sub_1',
        'plan_expires_at' => now()->addDays(10),
    ]);
    asaasHook($this, 'PAYMENT_DELETED', ['id' => 'pay_next', 'subscription' => 'sub_1'])->assertOk();

    expect($user->fresh()->plan)->toBe('pro')->and($user->fresh()->effectivePlan())->toBe('pro');
});

test('refund drops to free', function () {
    $user = User::factory()->create([
        'plan' => 'pro', 'plan_status' => 'active', 'asaas_subscription_id' => 'sub_1',
        'plan_expires_at' => now()->addDays(10),
    ]);
    asaasHook($this, 'PAYMENT_REFUNDED', ['id' => 'pay_1', 'subscription' => 'sub_1'])->assertOk();

    expect($user->fresh()->plan)->toBe('free');
});
