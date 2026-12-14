<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Ensaio da apresentação: o grupo combina a ordem de quem fala e o tempo de
 * cada um; no ensaio, um cronômetro passa a vez como um bastão.
 *
 * O relógio é do servidor (todos veem o mesmo tempo). O estado do ensaio só
 * muda quando alguém age (começar, passar, pausar, voltar, terminar); quem
 * está falando agora sai das contas: a partir de `base_at` (início da vez de
 * `index`) e, com a passagem automática, cada tempo que acaba passa a vez
 * sozinho. Por isso não precisa de nada rodando no servidor.
 *
 * Formato (coluna projects.rehearsal):
 *  plan: { auto, speakers: [{ user_id, seconds, topic }] }
 *  live: { index, base_at (ms), paused_at (ms|null), done: [segundos de cada vez já passada] } | null
 *  last: { finished_at, total, speakers: [{ user_id, topic, planned, actual }] } | null
 */
class RehearsalController extends Controller
{
    public const LOCKED = 'O ensaio da apresentação faz parte do plano Pro. O dono do grupo pode assinar para liberar para todo mundo.';

    public function show(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('rehearsal'), 403, self::LOCKED);

        return response()->json($this->payload($project));
    }

    /** Monta a ordem e os tempos (fora do ensaio). */
    public function plan(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('rehearsal'), 403, self::LOCKED);
        $ids = $this->memberIds($project);
        $data = $request->validate([
            'auto' => ['required', 'boolean'],
            'speakers' => ['required', 'array', 'min:1', 'max:20'],
            'speakers.*.user_id' => ['required', 'integer', Rule::in($ids)],
            'speakers.*.seconds' => ['required', 'integer', 'between:15,3600'],
            'speakers.*.topic' => ['nullable', 'string', 'max:80'],
        ]);

        return DB::transaction(function () use ($project, $data) {
            $project = Project::lockForUpdate()->findOrFail($project->id);
            $r = $project->rehearsal ?? [];
            abort_if(! empty($r['live']), 422, 'O ensaio está rolando. Termine antes de mudar a ordem.');
            $r['plan'] = [
                'auto' => (bool) $data['auto'],
                'speakers' => array_map(fn ($s) => ['user_id' => (int) $s['user_id'], 'seconds' => (int) $s['seconds'], 'topic' => trim((string) ($s['topic'] ?? ''))], $data['speakers']),
            ];
            $project->rehearsal = $r;
            $project->save();

            return response()->json($this->payload($project));
        });
    }

    /** Começar, passar a vez, pausar, voltar e terminar. */
    public function action(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('rehearsal'), 403, self::LOCKED);
        $action = $request->validate(['action' => ['required', Rule::in(['start', 'next', 'pause', 'resume', 'stop'])]])['action'];

        return DB::transaction(function () use ($project, $action) {
            $project = Project::lockForUpdate()->findOrFail($project->id);
            $r = $project->rehearsal ?? [];
            $plan = $r['plan'] ?? $this->defaultPlan($project);
            $live = $r['live'] ?? null;
            $now = $this->now();

            if ($action === 'start') {
                $r['plan'] = $plan;
                $r['live'] = ['index' => 0, 'base_at' => $now, 'paused_at' => null, 'done' => []];
            } elseif ($live) {
                [$i, $t, $done] = $this->derive($plan, $live, $now);
                $n = count($plan['speakers']);
                if ($action === 'stop' || $i >= $n) {
                    if ($i < $n) $done[] = $t; // quem estava falando conta o que já falou
                    $r['last'] = $this->result($plan, $done);
                    $r['live'] = null;
                } elseif ($action === 'next') {
                    $done[] = $t;
                    $r['live'] = ['index' => $i + 1, 'base_at' => $now, 'paused_at' => null, 'done' => $done];
                    if ($i + 1 >= $n) { $r['last'] = $this->result($plan, $done); $r['live'] = null; }
                } elseif ($action === 'pause' && $live['paused_at'] === null) {
                    $r['live']['paused_at'] = $now;
                } elseif ($action === 'resume' && $live['paused_at'] !== null) {
                    $r['live']['base_at'] += $now - $live['paused_at'];
                    $r['live']['paused_at'] = null;
                }
            }

            $project->rehearsal = $r;
            $project->save();

            return response()->json($this->payload($project));
        });
    }

    /**
     * Quem fala agora e há quanto tempo (s); com passagem automática, as vezes
     * que já estouraram o tempo contam como faladas no tempo combinado.
     *
     * @return array{0: int, 1: float, 2: list<float>}
     */
    private function derive(array $plan, array $live, int $now): array
    {
        $secs = array_column($plan['speakers'], 'seconds');
        $i = (int) $live['index'];
        $t = ((($live['paused_at'] ?? null) ?? $now) - $live['base_at']) / 1000;
        $done = $live['done'] ?? [];
        while ($plan['auto'] && $i < count($secs) && $t >= $secs[$i]) {
            $done[] = $secs[$i];
            $t -= $secs[$i];
            $i++;
        }

        return [$i, max(0, $t), $done];
    }

    private function result(array $plan, array $done): array
    {
        $speakers = [];
        foreach ($plan['speakers'] as $k => $s) {
            $speakers[] = ['user_id' => $s['user_id'], 'topic' => $s['topic'], 'planned' => $s['seconds'], 'actual' => isset($done[$k]) ? (int) round($done[$k]) : null];
        }

        return ['finished_at' => now()->toIso8601String(), 'total' => (int) round(array_sum($done)), 'speakers' => $speakers];
    }

    /** Sem ordem combinada ainda: todo mundo, 2 minutos cada. */
    private function defaultPlan(Project $project): array
    {
        return ['auto' => true, 'speakers' => array_map(fn ($id) => ['user_id' => $id, 'seconds' => 120, 'topic' => ''], $this->memberIds($project))];
    }

    /** @return list<int> */
    private function memberIds(Project $project): array
    {
        return $project->members()->orderBy('project_members.created_at')->pluck('users.id')->push($project->owner_id)->unique()->values()->all();
    }

    private function now(): int
    {
        return (int) now()->getTimestampMs();
    }

    private function payload(Project $project): array
    {
        $r = $project->rehearsal ?? [];
        $users = User::whereIn('id', $this->memberIds($project))->get(['id', 'name', 'display_name', 'mascot', 'avatar']);

        return [
            'plan' => $r['plan'] ?? $this->defaultPlan($project),
            'live' => $r['live'] ?? null,
            'last' => $r['last'] ?? null,
            // A foto aparece na lista de quem fala (visual Business); o mascote, no palco 3D.
            'members' => $users->map(fn (User $u) => ['id' => $u->id, 'name' => $u->display_name ?: $u->name, 'avatar' => $u->avatar, 'mascot' => $u->mascot ?: 'bolinha'])->values(),
            'now' => $this->now(),
        ];
    }
}
