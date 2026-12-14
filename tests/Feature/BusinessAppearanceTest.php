<?php

use App\Models\User;

/*
 * Visual profissional do Business: dentro de um projeto vale o plano do DONO,
 * para todo mundo do grupo. O campo é só visual: não muda o que cada plano libera.
 */

function subscribe(User $user, string $plan): void
{
    $user->forceFill(['plan' => $plan, 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();
}

it('projeto de dono no Business abre com o visual profissional para convidado de qualquer plano', function () {
    [$owner, $project] = createLeaderAndProject();
    subscribe($owner, 'business');
    $guest = User::factory()->create(); // Gratuito
    $project->members()->attach($guest->id, ['role' => 'member']);

    $this->actingAs($owner)->getJson("/api/projects/{$project->id}")->assertOk()->assertJsonPath('owner_business', true);
    $this->actingAs($guest)->getJson("/api/projects/{$project->id}")->assertOk()->assertJsonPath('owner_business', true);
    $this->actingAs($guest)->getJson("/api/projects/{$project->id}/dashboard")->assertOk()->assertJsonPath('project.owner_business', true);
    $this->actingAs($guest)->getJson('/api/projects')->assertOk()->assertJsonPath('0.owner_business', true);

    // O plano do convidado continua o dele (o dashboard pessoal segue o Gratuito)
    $this->actingAs($guest)->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.plan', 'free');
});

it('assinante Business convidado para projeto de outro plano vê o visual desse projeto', function () {
    [$owner, $project] = createLeaderAndProject();
    subscribe($owner, 'pro');
    $guest = User::factory()->create();
    subscribe($guest, 'business');
    $project->members()->attach($guest->id, ['role' => 'member']);

    $this->actingAs($guest)->getJson("/api/projects/{$project->id}")->assertOk()->assertJsonPath('owner_business', false);
    $this->actingAs($guest)->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.plan', 'business');
});

it('Business vencido volta ao visual padrão (vale o plano efetivo do dono)', function () {
    [$owner, $project] = createLeaderAndProject();
    $owner->forceFill(['plan' => 'business', 'plan_status' => 'active', 'plan_expires_at' => now()->subDay()])->save();

    $this->actingAs($owner)->getJson("/api/projects/{$project->id}")->assertOk()->assertJsonPath('owner_business', false);
});

it('o visual Business não muda os recursos liberados pelo plano', function () {
    [$owner, $project] = createLeaderAndProject();
    subscribe($owner, 'business');

    $this->actingAs($owner)->getJson("/api/projects/{$project->id}")->assertOk()
        ->assertJsonPath('plan_access', $project->fresh()->planAccess())
        ->assertJsonPath('live_cursors', true);
});

it('o ensaio manda a foto de cada participante', function () {
    config(['plans.plans.free.features.rehearsal' => true]);
    [$owner, $project] = createLeaderAndProject();
    $owner->forceFill(['avatar' => 'https://exemplo.test/foto.png'])->save();

    $members = $this->actingAs($owner)->getJson("/api/projects/{$project->id}/rehearsal")->assertOk()->json('members');
    expect(collect($members)->firstWhere('id', $owner->id)['avatar'])->toBe('https://exemplo.test/foto.png');
});
