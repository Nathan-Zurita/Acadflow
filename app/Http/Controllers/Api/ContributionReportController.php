<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ContributionReport;
use App\Models\Project;
use App\Services\GroupContribution;
use Carbon\CarbonImmutable;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

/**
 * Relatório de contribuição para entregar ao professor: quanto cada um
 * participou e quem fez cada tarefa. Recurso do Pro (plano do dono do grupo).
 * Cada versão fica guardada com um código, conferível em /verificar.
 */
class ContributionReportController extends Controller
{
    public const LOCKED = 'O relatório de contribuição faz parte do plano Pro. O dono do grupo pode assinar ou começar o teste grátis.';

    private const MAX_TASKS = 200;

    public function store(Request $request, Project $project, GroupContribution $contribution): JsonResponse
    {
        return response()->json($this->snapshot($request, $project, $contribution));
    }

    /** O mesmo relatório já em PDF (baixa direto, com texto de verdade). */
    public function pdf(Request $request, Project $project, GroupContribution $contribution): Response
    {
        $r = $this->snapshot($request, $project, $contribution);

        $dompdf = new Dompdf(new Options(['defaultFont' => 'DejaVu Sans', 'isRemoteEnabled' => false]));
        $dompdf->loadHtml(view('pdf.contribution-report', [
            'r' => $r,
            // Projeto de empresa: "equipe" no lugar de "grupo"
            'team' => $project->planHolder()?->isBusiness() ? 'equipe' : null,
            'verifyHost' => preg_replace('#^https?://#', '', url('/verificar')),
        ])->render(), 'UTF-8');
        $dompdf->setPaper('A4');
        $dompdf->render();

        $name = 'Relatorio de contribuicao - '.Str::of(Str::ascii($r['project']['name']))->replaceMatches('/[^A-Za-z0-9 ._-]+/', ' ')->squish()->limit(80, '').'.pdf';

        return response($dompdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$name.'"',
        ]);
    }

    /** Monta o relatório; se nada mudou desde o último, reaproveita o mesmo código. */
    private function snapshot(Request $request, Project $project, GroupContribution $contribution): array
    {
        $this->authorize('view', $project);
        abort_unless($project->allows('report'), 403, self::LOCKED);

        $payload = $this->build($project, $contribution->for($project));
        $hash = sha1(json_encode($payload));

        $report = ContributionReport::where('project_id', $project->id)->latest('id')->first();
        if (! $report || $report->hash !== $hash) {
            $report = ContributionReport::create([
                'code' => $this->newCode(),
                'project_id' => $project->id,
                'generated_by' => $request->user()->id,
                'hash' => $hash,
                'payload' => $payload,
            ]);
        }

        return $report->payload + [
            'code' => $report->code,
            'generated_at' => $report->created_at->toIso8601String(),
            'verify_url' => url('/verificar/'.$report->code),
        ];
    }

    /** Página pública /verificar: só o essencial para o professor conferir a folha. */
    public function verify(string $code): JsonResponse
    {
        $report = ContributionReport::where('code', Str::upper(trim($code)))->first();
        abort_unless($report, 404, 'Não encontramos um relatório com esse código.');
        $p = $report->payload;

        return response()->json([
            'code' => $report->code,
            'generated_at' => $report->created_at->toIso8601String(),
            'project' => ['name' => $p['project']['name']],
            'totals' => ['done' => $p['totals']['done'], 'tasks' => $p['totals']['tasks']],
            'members' => array_map(fn ($m) => ['name' => $m['name'], 'share' => $m['share'], 'done' => $m['done']], $p['members']),
        ]);
    }

    private function build(Project $project, array $x): array
    {
        $today = CarbonImmutable::today();
        $leaderIds = $project->members()->wherePivot('role', 'leader')->pluck('users.id')->push($project->owner_id)->all();
        $labels = $project->columns()->pluck('label', 'key');
        $firstName = fn ($u) => Str::of($u->display_name ?: $u->name)->before(' ')->toString();

        $members = array_map(fn ($m) => [
            'name' => $m['name'],
            'leader' => in_array($m['id'], $leaderIds, true),
            'share' => $m['share'],
            'done' => $m['done'],
            'on_time' => $m['on_time'],
            'dated_done' => $m['dated_done'],
            'overdue' => $m['overdue'],
            'focus_minutes' => $m['focus_minutes'],
            'comments' => $m['comments'],
            'files' => $m['files'],
        ], $x['members']);

        $tasks = $project->tasks()->with(['assignee:id,name,display_name', 'assignees:users.id,users.name,users.display_name'])
            ->get(['id', 'title', 'status', 'assignee_id', 'due_date', 'updated_at'])
            ->map(function ($t) use ($today, $labels, $firstName) {
                $who = $t->assignees->push($t->assignee)->filter()->unique('id')->map($firstName)->values()->all();
                $done = $t->status === 'done';
                $due = $t->due_date ? CarbonImmutable::parse($t->due_date) : null;
                $doneAt = $done ? CarbonImmutable::parse($t->updated_at) : null;
                $situation = match (true) {
                    $done && $due && $doneAt->gt($due->endOfDay()) => ['late', (int) $due->startOfDay()->diffInDays($doneAt->startOfDay())],
                    $done => ['on_time', 0],
                    $due && $due->lt($today) => ['overdue', (int) $due->diffInDays($today)],
                    default => ['open', 0],
                };

                return [
                    'title' => $t->title,
                    'who' => $who,
                    'due_date' => $due?->toDateString(),
                    'done_at' => $doneAt?->toDateString(),
                    'status' => $labels[$t->status] ?? $t->status,
                    'situation' => $situation[0],
                    'days' => $situation[1],
                ];
            })
            // Concluídas primeiro (na ordem em que terminaram), depois as abertas pelo prazo.
            ->sortBy(fn ($t) => [$t['done_at'] ? 0 : 1, $t['done_at'] ?? $t['due_date'] ?? '9999'])
            ->take(self::MAX_TASKS)->values()->all();

        $dated = array_sum(array_column($members, 'dated_done'));

        return [
            'project' => [
                'name' => $project->name,
                'category' => $project->category,
                'deadline' => $project->deadline?->toDateString(),
                'started_at' => $project->created_at->toDateString(),
                'progress' => (int) $project->progress,
            ],
            'leader' => $project->owner ? ($project->owner->display_name ?: $project->owner->name) : null,
            'totals' => [
                'done' => $x['totals']['done'],
                'tasks' => $x['totals']['tasks'],
                'focus_minutes' => $x['totals']['focus_minutes'],
                'on_time_pct' => $dated > 0 ? (int) round(array_sum(array_column($members, 'on_time')) / $dated * 100) : null,
                'balance' => $x['has_activity'] ? $x['balance'] : null,
            ],
            'members' => $members,
            'tasks' => $tasks,
        ];
    }

    private function newCode(): string
    {
        do {
            $raw = Str::upper(Str::random(8));
            $code = 'AF-'.substr($raw, 0, 4).'-'.substr($raw, 4);
        } while (preg_match('/[0O1IL]/', $raw) || ContributionReport::where('code', $code)->exists());

        return $code;
    }
}
