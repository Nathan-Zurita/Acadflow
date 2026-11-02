<?php

use App\Models\Task;
use App\Models\TaskComment;
use App\Models\TaskTimeLog;
use App\Models\User;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

it('mostra a fatia de cada membro no trabalho do grupo', function () {
    Carbon::setTestNow('2026-11-20 15:00:00');
    [$me, $project] = createLeaderAndProject();
    $bruna = User::factory()->create(['name' => 'Bruna Lima']);
    $caio = User::factory()->create(['name' => 'Caio Souza']);
    $project->members()->attach($bruna->id, ['role' => 'member']);
    $project->members()->attach($caio->id, ['role' => 'member']);

    // Eu concluo 3 tarefas no prazo; a Bruna, 1 dividida comigo; o Caio, nada
    foreach (range(1, 3) as $i) {
        $t = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $me->id, 'status' => 'done', 'priority' => 'medium', 'due_date' => '2026-11-18']);
        $t->forceFill(['updated_at' => '2026-11-17 10:00'])->saveQuietly();
    }
    $shared = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $bruna->id, 'status' => 'done', 'priority' => 'high', 'due_date' => null]);
    $shared->assignees()->attach($me->id);
    TaskTimeLog::create(['task_id' => $shared->id, 'user_id' => $bruna->id, 'seconds' => 2 * 3600]);
    foreach (range(1, 3) as $i) TaskComment::create(['task_id' => $shared->id, 'user_id' => $bruna->id, 'content' => 'ok']);

    $res = $this->actingAs($caio)->getJson("/api/projects/{$project->id}/xray")->assertOk()->json();

    $byName = collect($res['members'])->keyBy('name');
    expect(collect($res['members'])->sum('share'))->toBe(100)
        ->and($res['members'][0]['name'])->toBe($me->name)
        ->and($byName[$me->name]['done'])->toBe(4)
        ->and($byName[$me->name]['on_time'])->toBe(3)
        ->and($byName['Bruna Lima']['focus_minutes'])->toBe(120)
        ->and($byName['Bruna Lima']['persona']['key'])->toBe('foco')
        ->and($byName['Caio Souza']['share'])->toBe(0)
        ->and($byName['Caio Souza']['persona']['key'])->toBe('aviao')
        ->and($res['has_activity'])->toBeTrue()
        ->and($res['balance'])->toBeGreaterThan(0)->toBeLessThan(100);
});

it('funciona para um projeto sem atividade', function () {
    [$me, $project] = createLeaderAndProject();

    $this->actingAs($me)->getJson("/api/projects/{$project->id}/xray")->assertOk()
        ->assertJsonPath('has_activity', false)
        ->assertJsonPath('members.0.share', 0)
        ->assertJsonPath('members.0.persona.key', 'orbita');
});

it('só membros do projeto veem o raio-x', function () {
    [, $project] = createLeaderAndProject();
    $stranger = User::factory()->create();

    $this->actingAs($stranger)->getJson("/api/projects/{$project->id}/xray")->assertForbidden();
});
