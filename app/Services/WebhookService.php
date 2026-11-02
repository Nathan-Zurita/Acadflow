<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectWebhook;
use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class WebhookService
{
    /** Eventos que um projeto pode assinar (mesma lista validada no WebhookController). */
    public const EVENTS = ['task_created', 'task_updated', 'task_approved', 'task_rejected', 'member_added', 'meeting_scheduled'];

    /**
     * Envia o evento para os webhooks ativos do projeto que o assinam.
     * Roda depois da resposta (defer) para não atrasar quem fez a ação.
     */
    public function dispatch(Project $project, string $event, array $payload): void
    {
        $webhooks = $project->webhooks()
            ->where('active', true)
            ->get()
            ->filter(fn ($w) => in_array($event, $w->events ?? [], true));

        if ($webhooks->isEmpty()) {
            return;
        }

        $snapshot = ['id' => $project->id, 'name' => $project->name];
        \Illuminate\Support\defer(function () use ($webhooks, $event, $payload, $snapshot) {
            foreach ($webhooks as $webhook) {
                $this->send($webhook->url, $event, $payload, $snapshot);
            }
        });
    }

    /** Dados de tarefa enviados nos eventos task_* (sem dados pessoais além do nome). */
    public static function taskPayload(\App\Models\Task $task): array
    {
        return [
            'id'              => $task->id,
            'title'           => $task->title,
            'status'          => $task->status,
            'priority'        => $task->priority,
            'due_date'        => $task->due_date?->toDateString(),
            'approval_status' => $task->approval_status,
            'assignees'       => $task->assignees->pluck('name')->values()->all(),
        ];
    }

    public function sendTest(ProjectWebhook $webhook, Project $project, User $sender): bool
    {
        return $this->send($webhook->url, 'test', [
            'message' => 'Teste de webhook do AcadFlow',
            'sent_by' => $sender->name,
        ], ['id' => $project->id, 'name' => $project->name]);
    }

    /** @param array{id:int,name:string} $project */
    private function send(string $url, string $event, array $payload, array $project): bool
    {
        if (! self::isPublicUrl($url)) {
            Log::warning("Webhook bloqueado (destino não público) no projeto {$project['id']}: {$url}");
            return false;
        }

        try {
            $response = Http::timeout(5)->connectTimeout(3)
                ->withoutRedirecting() // um redirect poderia levar a um endereço interno
                ->post($url, [
                    'event'      => $event,
                    'project_id' => $project['id'],
                    'project'    => $project['name'],
                    'data'       => $payload,
                    'timestamp'  => now()->toISOString(),
                ]);

            if (! $response->successful()) {
                Log::warning("Webhook do projeto {$project['id']} respondeu HTTP {$response->status()}");
            }

            return $response->successful();
        } catch (\Throwable $e) {
            Log::warning("Webhook delivery failed for project {$project['id']}: {$e->getMessage()}");
            return false;
        }
    }

    /**
     * Proteção contra SSRF: só http(s) e só para hosts que resolvem para IPs
     * públicos (bloqueia localhost, redes privadas, link-local/metadata etc.).
     */
    public static function isPublicUrl(string $url): bool
    {
        $parts = parse_url($url);
        $scheme = strtolower($parts['scheme'] ?? '');
        $host = $parts['host'] ?? '';

        if (! in_array($scheme, ['http', 'https'], true) || $host === '') {
            return false;
        }

        $host = trim($host, '[]');
        $ips = filter_var($host, FILTER_VALIDATE_IP)
            ? [$host]
            : array_merge(
                gethostbynamel($host) ?: [],
                array_column(@dns_get_record($host, DNS_AAAA) ?: [], 'ipv6'),
            );

        if ($ips === []) {
            return false;
        }

        foreach ($ips as $ip) {
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return false;
            }
        }

        return true;
    }
}
