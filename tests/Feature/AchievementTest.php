<?php

use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

function concluirTarefas(User $user, $project, array $dias): void
{
    foreach ($dias as $dia) {
        $t = Task::factory()->create(['project_id' => $project->id, 'created_by' => $user->id, 'assignee_id' => $user->id, 'status' => 'done']);
        $t->forceFill(['updated_at' => $dia])->saveQuietly();
    }
}

it('conta nova vê a primeira medalha como nova, e só uma vez', function () {
    Carbon::setTestNow('2026-11-20 12:00:00');
    [$me, $project] = createLeaderAndProject();
    concluirTarefas($me, $project, ['2026-11-20 10:00']);

    $first = $this->actingAs($me)->getJson('/api/achievements')->assertOk()->json();
    $item = collect($first['items'])->firstWhere('key', 'first_task');
    expect($item['unlocked'])->toBeTrue()->and($item['new'])->toBeTrue()
        ->and(collect($first['items'])->firstWhere('key', 'founder')['unlocked'])->toBeTrue();

    $again = $this->actingAs($me)->getJson('/api/achievements')->json();
    expect(collect($again['items'])->where('new', true))->toBeEmpty();
});

it('quem já usava o sistema recebe as antigas em silêncio na primeira vez', function () {
    Carbon::setTestNow('2026-11-20 12:00:00');
    [$me, $project] = createLeaderAndProject();
    $me->forceFill(['created_at' => '2026-08-01'])->saveQuietly();
    concluirTarefas($me, $project, ['2026-10-01 10:00']);

    $res = $this->actingAs($me)->getJson('/api/achievements')->json();
    expect(collect($res['items'])->firstWhere('key', 'first_task')['unlocked'])->toBeTrue()
        ->and(collect($res['items'])->where('new', true))->toBeEmpty()
        ->and($res['first_sync'])->toBeTrue();
});

it('calcula a sequência atual e a maior', function () {
    Carbon::setTestNow('2026-11-20 12:00:00');
    [$me, $project] = createLeaderAndProject();
    concluirTarefas($me, $project, ['2026-11-01 10:00', '2026-11-02 10:00', '2026-11-03 10:00', '2026-11-19 10:00', '2026-11-20 09:00']);

    $res = $this->actingAs($me)->getJson('/api/achievements')->json();
    expect($res['streak']['best'])->toBe(3)
        ->and($res['streak']['current'])->toBe(2)
        ->and($res['streak']['today'])->toBeTrue()
        ->and(collect($res['items'])->firstWhere('key', 'streak_3')['unlocked'])->toBeTrue();
});
