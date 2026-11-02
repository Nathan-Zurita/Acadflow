<?php

use Illuminate\Console\Events\ScheduledTaskStarting;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Event;


function countRuns(string $command, callable $between): int
{
    $runs = 0;
    Event::listen(ScheduledTaskStarting::class, function ($e) use (&$runs, $command) {
        if (str_contains((string) $e->task->command, $command)) $runs++;
    });
    $between();
    return $runs;
}

beforeEach(fn () => config(['app.schedule_timezone' => 'America/Sao_Paulo']));

test('daily reminder does not run before 08:00', function () {
    $this->travelTo(Carbon::parse('2026-11-03 07:30', 'America/Sao_Paulo'));
    expect(countRuns('tasks:notify-due', fn () => $this->artisan('schedule:run')))->toBe(0);
});

test('missed 08:00 is recovered later the same day, only once', function () {
    $runs = countRuns('tasks:notify-due', function () {
        $this->travelTo(Carbon::parse('2026-11-03 10:17', 'America/Sao_Paulo'));
        $this->artisan('schedule:run');
        $this->travelTo(Carbon::parse('2026-11-03 10:18', 'America/Sao_Paulo'));
        $this->artisan('schedule:run');
    });
    expect($runs)->toBe(1);
});

test('weekly report runs once in the week even if monday was missed', function () {
    $runs = countRuns('reports:weekly', function () {
        $this->travelTo(Carbon::parse('2026-11-03 09:00', 'America/Sao_Paulo')); // terça
        $this->artisan('schedule:run');
        $this->travelTo(Carbon::parse('2026-11-04 09:00', 'America/Sao_Paulo')); // quarta
        $this->artisan('schedule:run');
    });
    expect($runs)->toBe(1);
});
