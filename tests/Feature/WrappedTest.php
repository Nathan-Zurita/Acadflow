<?php

use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

it('monta a retrospectiva do semestre com as tarefas concluídas do usuário', function () {
    Carbon::setTestNow('2026-11-20 15:00:00');
    [$me, $project] = createLeaderAndProject();
    $colega = User::factory()->create(['name' => 'Bruna Lima']);
    $project->members()->attach($colega->id, ['role' => 'member']);

    // 3 dias seguidos concluindo tarefas (quinta, sexta, sábado)
    foreach (['2026-11-12 10:00', '2026-11-13 10:00', '2026-11-14 10:00'] as $when) {
        $t = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $me->id, 'status' => 'done']);
        $t->forceFill(['updated_at' => $when])->saveQuietly();
    }
    // Concluída pela colega, e uma antiga (semestre passado) que não conta
    $c = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $colega->id, 'status' => 'done']);
    $c->forceFill(['updated_at' => '2026-11-15 20:00'])->saveQuietly();
    $old = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $me->id, 'status' => 'done']);
    $old->forceFill(['updated_at' => '2026-03-01 10:00'])->saveQuietly();

    $res = $this->actingAs($me)->getJson('/api/wrapped')->assertOk()->json();

    expect($res['period']['label'])->toBe('2º semestre de 2026')
        ->and($res['done'])->toBe(3)
        ->and($res['team_done'])->toBe(4)
        ->and($res['streak'])->toBe(3)
        ->and($res['projects'])->toBe(1)
        ->and($res['top_colleague']['name'])->toBe('Bruna Lima')
        ->and($res['top_colleague']['done'])->toBe(1)
        ->and($res['persona']['title'])->toBeString();
});

it('funciona para quem ainda não concluiu nada', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->getJson('/api/wrapped')->assertOk()
        ->assertJsonPath('done', 0)
        ->assertJsonPath('top_project', null)
        ->assertJsonPath('persona.key', 'comeco');
});

it('exige login', function () {
    $this->getJson('/api/wrapped')->assertUnauthorized();
});
