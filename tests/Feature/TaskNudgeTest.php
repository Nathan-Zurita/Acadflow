<?php

use App\Models\Notification;
use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Facades\Cache;

beforeEach(fn () => Cache::flush());

it('cutucar avisa quem está com a tarefa (e não quem cutucou)', function () {
    [$leader, $project] = createLeaderAndProject();
    $bruna = User::factory()->create(['name' => 'Bruna Lima']);
    $project->members()->attach($bruna->id, ['role' => 'member']);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $bruna->id, 'status' => 'pending', 'due_date' => now()->subDays(2), 'title' => 'Slides']);
    $task->assignees()->attach([$bruna->id, $leader->id]);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$task->id}/nudge")
        ->assertOk()->assertJsonPath('nudged', 1);

    $n = Notification::where('user_id', $bruna->id)->first();
    expect($n->type)->toBe('task_nudge')
        ->and($n->message)->toContain('Slides')
        ->and($n->data['task_id'])->toBe($task->id)
        ->and(Notification::where('user_id', $leader->id)->count())->toBe(0);
});

it('não deixa cutucar a mesma tarefa várias vezes seguidas', function () {
    [$leader, $project] = createLeaderAndProject();
    $bruna = User::factory()->create();
    $project->members()->attach($bruna->id, ['role' => 'member']);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $bruna->id, 'status' => 'pending']);

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$task->id}/nudge")->assertOk();
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$task->id}/nudge")->assertStatus(429);
});

it('não cutuca tarefa concluída, sem responsável ou de fora do projeto', function () {
    [$leader, $project] = createLeaderAndProject();
    $done = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id, 'status' => 'done']);
    $mine = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id, 'status' => 'pending']);
    $stranger = User::factory()->create();

    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$done->id}/nudge")->assertStatus(422);
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/tasks/{$mine->id}/nudge")->assertStatus(422);
    $this->actingAs($stranger)->postJson("/api/projects/{$project->id}/tasks/{$mine->id}/nudge")->assertForbidden();
});
