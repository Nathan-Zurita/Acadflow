<?php

use App\Models\User;

function upgradeToPro(User $user): void
{
    $user->forceFill(['plan' => 'pro', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();
}

it('no Gratuito o mural e o ensaio ficam travados para o grupo todo', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    $this->actingAs($leader)->getJson("/api/projects/{$project->id}")
        ->assertOk()
        ->assertJsonPath('plan_access.board', false)
        ->assertJsonPath('plan_access.rehearsal', false)
        ->assertJsonPath('plan_access.polls_limit', 3);

    $this->actingAs($member)->getJson("/api/projects/{$project->id}/board")->assertForbidden();
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/board", [
        'type' => 'note', 'data' => ['x' => 0, 'y' => 0, 'w' => 180, 'h' => 150, 'color' => 'yellow', 'text' => 'Oi'],
    ])->assertForbidden();
    $this->actingAs($leader)->getJson("/api/projects/{$project->id}/rehearsal")->assertForbidden();
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/rehearsal/action", ['action' => 'start'])->assertForbidden();
});

it('quando o dono assina o Pro, o grupo todo ganha mural e ensaio', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    upgradeToPro($leader);

    $this->actingAs($member)->getJson("/api/projects/{$project->id}")
        ->assertOk()
        ->assertJsonPath('plan_access.board', true)
        ->assertJsonPath('plan_access.rehearsal', true)
        ->assertJsonPath('plan_access.polls_limit', null);
    $this->actingAs($member)->getJson("/api/projects/{$project->id}/board")->assertOk();
    $this->actingAs($member)->getJson("/api/projects/{$project->id}/rehearsal")->assertOk();
});

it('o plano do membro não destrava o projeto de um dono no Gratuito', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    upgradeToPro($member);

    $this->actingAs($member)->getJson("/api/projects/{$project->id}/board")->assertForbidden();
});

it('no Gratuito o grupo cria até 3 votações; no Pro, sem limite', function () {
    [$leader, $project] = createLeaderAndProject();

    foreach (['Tema', 'Título', 'Nome do grupo'] as $title) {
        $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls", ['title' => $title])->assertCreated();
    }
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls", ['title' => 'Mais uma'])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'No plano Gratuito o grupo cria até 3 votações. Com o Pro, são ilimitadas.');

    upgradeToPro($leader);
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/polls", ['title' => 'Mais uma'])->assertCreated();
});

it('mostra mural, ensaio e votações na tabela de planos', function () {
    $plans = collect($this->getJson('/api/public/plans')->assertOk()->json('plans'))->keyBy('key');

    expect($plans['free']['features']['board'])->toBeFalse()
        ->and($plans['free']['features']['rehearsal'])->toBeFalse()
        ->and($plans['free']['limits']['polls'])->toBe(3)
        ->and($plans['pro']['features']['board'])->toBeTrue()
        ->and($plans['pro']['limits']['polls'])->toBeNull()
        ->and($plans['business']['limits']['members'])->toBe(50)
        ->and($plans['business']['limits']['ai_per_month'])->toBe(1500)
        ->and($plans['business']['limits']['storage_mb'])->toBe(102400)
        ->and($plans['business']['limits']['file_mb'])->toBe(250);
});

it('aceita a assinatura Business e envia o valor correto para a cobrança', function () {
    $user = User::factory()->create();

    $this->mock(\App\Services\AsaasService::class, function ($mock) {
        $mock->shouldReceive('ensureCustomer')->once()->andReturn('cus_business');
        $mock->shouldReceive('createSubscription')->once()->withArgs(function ($customerId, $value, $description, $cycle) {
            return $customerId === 'cus_business'
                && $value === 1899.0
                && str_contains($description, 'Business')
                && $cycle === 'MONTHLY';
        })->andReturn(['id' => 'sub_business']);
        $mock->shouldReceive('firstInvoiceUrl')->once()->with('sub_business')->andReturn('https://pagar');
    });

    $this->actingAs($user)
        ->postJson('/api/subscriptions', ['plan' => 'business', 'cycle' => 'monthly', 'cpf_cnpj' => '52998224725'])
        ->assertOk();

    expect($user->fresh()->plan)->toBe('business')
        ->and($user->fresh()->plan_status)->toBe('pending');
});
