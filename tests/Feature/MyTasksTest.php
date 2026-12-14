<?php

use App\Models\Task;
use App\Models\User;

it('mantém todas as abertas na lista mesmo com muitas concluídas antigas', function () {
    [$leader, $project] = createLeaderAndProject();

    // Concluídas com prazo vencido vinham primeiro e ocupavam o limite
    Task::factory()->count(60)->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id,
        'status' => 'done', 'due_date' => now()->subMonth()->toDateString(),
    ]);
    $open = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id,
        'status' => 'pending', 'due_date' => now()->addWeek()->toDateString(),
    ]);

    $rows = collect($this->actingAs($leader)->getJson('/api/my-tasks')->assertOk()->json());

    expect($rows->first()['id'])->toBe($open->id)
        ->and($rows->where('status', 'done')->count())->toBe(50);
});

it('marca a data de conclusão ao concluir e limpa ao reabrir', function () {
    [$leader, $project] = createLeaderAndProject();
    $task = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id, 'status' => 'pending',
    ]);
    expect($task->fresh()->completed_at)->toBeNull();

    $this->actingAs($leader)->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['status' => 'done'])->assertOk();
    $doneAt = $task->fresh()->completed_at;
    expect($doneAt)->not->toBeNull();

    // Editar outra coisa não muda a data
    $this->travel(2)->hours();
    $this->actingAs($leader)->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['priority' => 'high'])->assertOk();
    expect($task->fresh()->completed_at->equalTo($doneAt))->toBeTrue();

    $this->actingAs($leader)->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['status' => 'pending'])->assertOk();
    expect($task->fresh()->completed_at)->toBeNull();
});

it('pagina as concluídas da mais recente para a mais antiga, só as do usuário', function () {
    [$leader, $project] = createLeaderAndProject();
    $tasks = Task::factory()->count(35)->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id, 'status' => 'done',
    ]);
    foreach ($tasks->values() as $i => $t) {
        Task::whereKey($t->id)->update(['completed_at' => now()->subDays(40 - $i)]);
    }
    $other = User::factory()->create();
    $project->members()->attach($other->id, ['role' => 'member']);
    $foreign = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $other->id, 'assignee_id' => $other->id, 'status' => 'done',
    ]);

    $page1 = $this->actingAs($leader)->getJson('/api/my-tasks/done')->assertOk();
    expect($page1->json('data'))->toHaveCount(30)
        ->and($page1->json('has_more'))->toBeTrue()
        ->and($page1->json('data.0.id'))->toBe($tasks->last()->id)
        ->and($page1->json('data.0.completed_at'))->not->toBeNull();

    $page2 = $this->actingAs($leader)->getJson('/api/my-tasks/done?page=2')->assertOk();
    expect($page2->json('data'))->toHaveCount(5)
        ->and($page2->json('has_more'))->toBeFalse()
        ->and(collect($page1->json('data'))->concat($page2->json('data'))->pluck('id'))->not->toContain($foreign->id);
});

it('não conta como atrasada a tarefa que vence hoje', function () {
    [$leader, $project] = createLeaderAndProject();
    $today = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id,
        'status' => 'pending', 'due_date' => now()->toDateString(),
    ]);
    $yesterday = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id,
        'status' => 'pending', 'due_date' => now()->subDay()->toDateString(),
    ]);

    $rows = collect($this->actingAs($leader)->getJson('/api/my-tasks')->assertOk()->json())->keyBy('id');
    expect($rows[$today->id]['is_overdue'])->toBeFalse()
        ->and($rows[$yesterday->id]['is_overdue'])->toBeTrue();
});

it('mostra o status com o nome que o grupo deu à coluna', function () {
    [$leader, $project] = createLeaderAndProject();
    $project->columns()->where('key', 'pending')->update(['label' => 'A fazer']);
    $task = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'assignee_id' => $leader->id, 'status' => 'pending',
    ]);

    $rows = collect($this->actingAs($leader)->getJson('/api/my-tasks')->assertOk()->json())->keyBy('id');
    expect($rows[$task->id]['status_label'])->toBe('A fazer');
});
