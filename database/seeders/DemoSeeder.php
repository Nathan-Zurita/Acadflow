<?php

namespace Database\Seeders;

use App\Models\Meeting;
use App\Models\Notification;
use App\Models\ProjectNote;
use App\Models\Task;
use App\Models\User;
use App\Services\ProjectService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

/**
 * Dados de DEMONSTRAÇÃO para revisar as telas localmente (nunca em produção).
 *
 *   php artisan migrate:fresh --seed
 *
 * Login local: demo@acadflow.test / demo-acadflow-2026 (colegas: colega0..2@acadflow.test,
 * mesma senha). Para abrir o painel de admin: php artisan app:admin demo@acadflow.test
 *
 * Se a conta de demonstração já existir, não faz nada: para recriar, use migrate:fresh.
 */
class DemoSeeder extends Seeder
{
    public const EMAIL = 'demo@acadflow.test';
    public const PASSWORD = 'demo-acadflow-2026';

    public function run(ProjectService $projects): void
    {
        if (app()->environment('production')) {
            throw new RuntimeException('DemoSeeder não pode rodar em produção.');
        }

        if (User::where('email', self::EMAIL)->exists()) {
            $this->command?->warn('Os dados de demonstração já existem. Para recriar: php artisan migrate:fresh --seed');

            return;
        }

        $password = Hash::make(self::PASSWORD);

        $demo = User::create([
            'name'              => 'Ana Demonstração',
            'email'             => self::EMAIL,
            'password'          => $password,
            'email_verified_at' => now(),
            'plan'              => 'pro',
            'plan_status'       => 'active',
            'plan_expires_at'   => now()->addMonth(),
        ]);

        $mates = collect([
            'Bruno Carvalho', 'Carla Mendes', 'Diego Rocha de Albuquerque Figueiredo',
        ])->map(fn ($name, $i) => User::create([
            'name'              => $name,
            'email'             => "colega{$i}@acadflow.test",
            'password'          => $password,
            'email_verified_at' => now(),
        ]));

        $project = $projects->createProject($demo, [
            'name'        => 'TCC — Energia Solar em Comunidades Rurais do Nordeste Brasileiro',
            'description' => 'Trabalho de conclusão de curso com revisão bibliográfica, estudo de caso e apresentação final para a banca.',
            'category'    => 'TCC',
            'deadline'    => now()->addDays(40)->toDateString(),
        ]);
        $projects->createProject($demo, ['name' => 'Seminário de Física', 'category' => 'Seminário', 'deadline' => now()->addDays(9)->toDateString()]);

        foreach ($mates as $mate) {
            $projects->addMember($project, $mate->id);
        }
        // collect() novo: prepend() alteraria $mates e trocaria os autores abaixo.
        $people = collect([$demo])->concat($mates);

        $titles = [
            ['Definir tema e pergunta de pesquisa', 'done', 'high'],
            ['Levantamento bibliográfico (artigos 2018–2026)', 'done', 'medium'],
            ['Fichamento dos 12 artigos principais', 'review', 'medium'],
            ['Escrever a introdução', 'in_progress', 'high'],
            ['Metodologia: questionário com 40 famílias', 'in_progress', 'urgent'],
            ['Montar cronograma de visitas de campo', 'pending', 'low'],
            ['Análise estatística dos dados coletados com intervalo de confiança de 95%', 'pending', 'high'],
            ['Revisão de normas ABNT', 'backlog', 'low'],
            ['Slides da apresentação', 'backlog', 'medium'],
            ['Ensaiar a defesa', 'backlog', 'medium'],
            ['Resumo e abstract', 'backlog', 'low'],
            ['Agradecimentos', 'pending', 'low'],
        ];

        foreach ($titles as $i => [$title, $status, $priority]) {
            $assignee = $people[$i % $people->count()];
            $task = Task::create([
                'project_id'  => $project->id,
                'created_by'  => $demo->id,
                'assignee_id' => $assignee->id,
                'title'       => $title,
                'description' => $i % 3 === 0 ? 'Detalhar os critérios com o orientador antes de começar. Incluir referências no formato ABNT.' : null,
                'status'      => $status,
                'priority'    => $priority,
                'due_date'    => now()->addDays($i * 3 - 6)->toDateString(),
                'start_date'  => now()->addDays($i * 3 - 10)->toDateString(),
                'position'    => $i,
                'approval_status' => $status === 'review' ? 'pending' : null,
            ]);
            $task->assignees()->sync([$assignee->id]);

            foreach (['Separar material', 'Rascunho', 'Revisão final'] as $p => $item) {
                $task->checklists()->create(['title' => $item, 'completed' => $p < ($i % 4), 'position' => $p]);
            }
            if ($i < 5) {
                $task->comments()->create(['user_id' => $mates[$i % 3]->id, 'content' => 'Pessoal, deixei um rascunho na pasta de arquivos. Podem revisar até sexta?']);
            }
        }
        $project->recalculateProgress();

        ProjectNote::create(['project_id' => $project->id, 'user_id' => $demo->id, 'title' => 'Decisões da reunião com o orientador',
            'content' => "# Decisões\n\n- Foco em **3 comunidades** do sertão\n- Prazo da qualificação: fim do mês\n\n## Pendências\n1. Validar questionário\n2. Agendar visitas"]);
        ProjectNote::create(['project_id' => $project->id, 'user_id' => $mates[0]->id, 'title' => 'Links úteis', 'content' => 'Base de dados da ANEEL e artigos da SciELO.']);

        Meeting::create(['project_id' => $project->id, 'created_by' => $demo->id, 'title' => 'Alinhamento semanal',
            'description' => 'Revisar o andamento de cada capítulo.', 'scheduled_at' => now()->addDays(2)->setTime(14, 0), 'location' => 'Google Meet']);
        Meeting::create(['project_id' => $project->id, 'created_by' => $mates[1]->id, 'title' => 'Reunião com o orientador',
            'scheduled_at' => now()->subDays(3)->setTime(10, 30), 'location' => 'Sala 204 — Bloco B']);

        foreach ([
            ['task_assigned', 'Você foi alocado em uma tarefa', 'Bruno alocou você em "Escrever a introdução".'],
            ['task_comment', 'Novo comentário na tarefa', 'Carla comentou em "Fichamento dos 12 artigos principais".'],
            ['meeting_scheduled', 'Nova reunião agendada', 'Alinhamento semanal em 2 dias às 14:00.'],
        ] as [$type, $title, $message]) {
            Notification::create(['user_id' => $demo->id, 'type' => $type, 'title' => $title, 'message' => $message,
                'data' => ['project_id' => $project->id]]);
        }
    }
}
