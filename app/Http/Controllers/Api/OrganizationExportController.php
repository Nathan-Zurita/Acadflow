<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\OrganizationAuditLog;
use App\Models\Project;
use App\Models\ProjectColumn;
use App\Models\Task;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * GET /organization/export/{tipo} — planilha CSV dos dados da organização
 * (dono e admins): pessoas, projetos, tarefas ou o registro de atividade.
 *
 * Separada por ponto e vírgula e com BOM, para o Excel em português abrir com
 * colunas e acentos certos. Cada exportação fica no registro de atividade.
 */
class OrganizationExportController extends Controller
{
    public const TYPES = ['pessoas', 'projetos', 'tarefas', 'atividade'];

    private const ROLES = ['owner' => 'Dono', 'admin' => 'Administrador', 'member' => 'Membro'];

    private const PROJECT_STATUS = [
        'planning' => 'Planejamento', 'active' => 'Em andamento', 'paused' => 'Pausado', 'on_hold' => 'Em pausa',
        'completed' => 'Concluído', 'cancelled' => 'Cancelado', 'archived' => 'Arquivado',
    ];

    private const PRIORITY = ['low' => 'Baixa', 'medium' => 'Média', 'high' => 'Alta', 'urgent' => 'Urgente'];

    private const TIMEZONE = 'America/Sao_Paulo';

    public function __invoke(Request $request, string $type): StreamedResponse
    {
        abort_unless(in_array($type, self::TYPES, true), 404);

        $user = $request->user();
        $org = $user->organization();
        abort_unless($org, 404, 'Você não faz parte de uma organização.');
        abort_unless($org->isManager($user), 403, 'Só o dono e os administradores da organização podem exportar dados.');

        $org->audit($user, 'data.exported', ['type' => $type]);

        $file = (Str::slug($org->name) ?: 'organizacao') . "-{$type}-" . now()->format('Y-m-d') . '.csv';

        return response()->streamDownload(function () use ($org, $type) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            match ($type) {
                'pessoas' => $this->people($out, $org),
                'projetos' => $this->projects($out, $org),
                'tarefas' => $this->tasks($out, $org),
                'atividade' => $this->activity($out, $org),
            };
            fclose($out);
        }, $file, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    /** @param resource $out */
    private function people($out, Organization $org): void
    {
        $projectIds = $org->projects()->pluck('id');
        $projectsBy = DB::table('project_members')->whereIn('project_id', $projectIds)
            ->select('user_id', DB::raw('COUNT(*) as c'))->groupBy('user_id')->pluck('c', 'user_id');

        $open = Task::whereIn('project_id', $projectIds)->where('status', '!=', 'done')->get(['id', 'assignee_id']);
        $tasksBy = [];
        foreach ($open as $t) {
            if ($t->assignee_id) $tasksBy[$t->assignee_id][$t->id] = true;
        }
        foreach (DB::table('task_assignees')->whereIn('task_id', $open->pluck('id'))->get(['task_id', 'user_id']) as $row) {
            $tasksBy[$row->user_id][$row->task_id] = true;
        }

        $this->row($out, ['Nome', 'E-mail', 'Papel', 'Entrou em', 'Último acesso', 'Projetos', 'Tarefas abertas']);
        foreach ($org->members()->orderBy('name')->get() as $u) {
            $this->row($out, [
                $u->display_name ?: $u->name,
                $u->email,
                self::ROLES[$u->pivot->role] ?? $u->pivot->role,
                $this->date($u->pivot->created_at, true),
                $this->date($u->last_login_at, true),
                (int) ($projectsBy[$u->id] ?? 0),
                count($tasksBy[$u->id] ?? []),
            ]);
        }
    }

    /** @param resource $out */
    private function projects($out, Organization $org): void
    {
        $this->row($out, ['Projeto', 'Status', 'Progresso (%)', 'Prazo', 'Responsável', 'Pessoas', 'Tarefas abertas', 'Tarefas atrasadas', 'Criado em']);

        $org->projects()->with('owner')
            ->withCount([
                'members',
                'tasks as open_tasks' => fn ($q) => $q->where('status', '!=', 'done'),
                'tasks as late_tasks' => fn ($q) => $q->where('status', '!=', 'done')->whereNotNull('due_date')->where('due_date', '<', today()),
            ])
            ->orderBy('name')
            ->get()
            ->each(fn (Project $p) => $this->row($out, [
                $p->name,
                self::PROJECT_STATUS[$p->status] ?? $p->status,
                (int) $p->progress,
                $this->day($p->deadline),
                $p->owner ? ($p->owner->display_name ?: $p->owner->name) : '',
                (int) $p->members_count,
                (int) $p->open_tasks,
                (int) $p->late_tasks,
                $this->date($p->created_at),
            ]));
    }

    /** @param resource $out */
    private function tasks($out, Organization $org): void
    {
        $projectIds = $org->projects()->pluck('id');

        // Nome de cada coluna do Kanban, por projeto (as colunas podem ter sido renomeadas)
        $defaults = collect(ProjectColumn::DEFAULTS)->pluck('label', 'key');
        $labels = ProjectColumn::whereIn('project_id', $projectIds)->get(['project_id', 'key', 'label'])
            ->groupBy('project_id')->map(fn ($cols) => $cols->pluck('label', 'key'));

        $this->row($out, ['Projeto', 'Tarefa', 'Status', 'Prioridade', 'Responsáveis', 'Prazo', 'Concluída em', 'Criada em', 'Criada por']);

        $name = fn (?User $u) => $u ? ($u->display_name ?: $u->name) : null;

        Task::whereIn('project_id', $projectIds)
            ->with(['project:id,name', 'assignee', 'assignees', 'creator'])
            ->orderBy('project_id')->orderBy('id')
            ->chunk(500, function ($tasks) use ($out, $labels, $defaults, $name) {
                foreach ($tasks as $t) {
                    // toBase(): com a lista vazia, o map do Eloquent ainda devolveria uma
                    // coleção de modelos, e o unique() quebraria com os nomes (texto).
                    $people = $t->assignees->toBase()->map($name)->push($name($t->assignee))->filter()->unique()->values();
                    $this->row($out, [
                        $t->project?->name,
                        $t->title,
                        $labels->get($t->project_id)?->get($t->status) ?? $defaults->get($t->status) ?? $t->status,
                        self::PRIORITY[$t->priority] ?? $t->priority,
                        $people->implode(', '),
                        $this->day($t->due_date),
                        $this->date($t->completed_at),
                        $this->date($t->created_at),
                        $name($t->creator),
                    ]);
                }
            });
    }

    /** @param resource $out */
    private function activity($out, Organization $org): void
    {
        $this->row($out, ['Data', 'Pessoa', 'O que fez']);

        $org->auditLogs()->orderBy('id')->chunk(500, function ($entries) use ($out) {
            foreach ($entries as $e) {
                /** @var OrganizationAuditLog $e */
                $this->row($out, [$this->date($e->created_at, true), $e->actorLabel(), $e->describe()]);
            }
        });
    }

    /**
     * @param resource $out
     * @param array<int, mixed> $cells
     */
    private function row($out, array $cells): void
    {
        fputcsv($out, array_map(fn ($v) => $this->cell($v), $cells), ';', '"', '', "\r\n");
    }

    /** Texto que começa com = + - @ vira fórmula no Excel: um apóstrofo na frente impede. */
    private function cell(mixed $value): string|int|float
    {
        if ($value === null) {
            return '';
        }
        if (is_int($value) || is_float($value)) {
            return $value;
        }
        $value = (string) $value;

        return preg_match('/^[=+\-@\t\r]/', $value) ? "'" . $value : $value;
    }

    /**
     * Horários gravados (criado em, último acesso...) saem no horário de Brasília.
     * Datas puras (prazo) não têm fuso: converter faria o prazo voltar um dia.
     */
    private function date(mixed $value, bool $withTime = false, bool $dateOnly = false): string
    {
        if (! $value instanceof CarbonInterface) {
            return $value ? (string) $value : '';
        }

        $local = $dateOnly ? $value : $value->copy()->setTimezone(self::TIMEZONE);

        return $local->format($withTime ? 'd/m/Y H:i' : 'd/m/Y');
    }

    private function day(mixed $value): string
    {
        return $this->date($value, false, true);
    }
}
