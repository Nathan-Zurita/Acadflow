<?php

use App\Models\Meeting;
use App\Models\Notification;
use App\Models\Project;
use App\Models\ProjectNote;
use App\Models\Task;
use App\Models\TaskComment;
use App\Models\User;
use Database\Seeders\DemoSeeder;

it('monta a demonstração e não duplica ao rodar de novo', function () {
    $this->seed();
    $this->seed();

    $demo = User::where('email', DemoSeeder::EMAIL)->firstOrFail();

    expect(User::count())->toBe(4)
        ->and(Project::where('owner_id', $demo->id)->count())->toBe(2)
        ->and(Task::count())->toBe(12)
        ->and(Task::whereNull('assignee_id')->count())->toBe(0)
        ->and(Meeting::count())->toBe(2)
        ->and(Notification::where('user_id', $demo->id)->count())->toBe(3)
        ->and(Project::where('category', 'TCC')->firstOrFail()->members()->count())->toBe(4);
});

it('atribui comentários, notas e reuniões aos colegas certos', function () {
    $this->seed();

    $demo = User::where('email', DemoSeeder::EMAIL)->firstOrFail();
    $bruno = User::where('email', 'colega0@acadflow.test')->firstOrFail();
    $carla = User::where('email', 'colega1@acadflow.test')->firstOrFail();

    expect(TaskComment::where('user_id', $demo->id)->exists())->toBeFalse()
        ->and(ProjectNote::where('title', 'Links úteis')->value('user_id'))->toEqual($bruno->id)
        ->and(Meeting::where('title', 'Reunião com o orientador')->value('created_by'))->toEqual($carla->id);
});

it('não roda em produção', function () {
    app()['env'] = 'production';

    expect(fn () => app(DemoSeeder::class)->setContainer(app())->__invoke())
        ->toThrow(RuntimeException::class);

    expect(User::count())->toBe(0);
});
