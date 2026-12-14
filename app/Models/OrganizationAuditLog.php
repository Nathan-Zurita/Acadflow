<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Uma linha do registro de auditoria da organização. Só cresce: nada aqui é
 * editado depois de gravado.
 */
class OrganizationAuditLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['organization_id', 'user_id', 'actor_name', 'action', 'meta'];

    protected $casts = [
        'meta' => 'array',
        'created_at' => 'datetime',
    ];

    private const ROLE_LABELS = ['owner' => 'Dono', 'admin' => 'Administrador', 'member' => 'Membro'];

    private const EXPORT_LABELS = [
        'pessoas' => 'a lista de pessoas',
        'projetos' => 'a lista de projetos',
        'tarefas' => 'as tarefas',
        'atividade' => 'o registro de atividade',
    ];

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Grava uma ação. `$actor` null = feito pelo sistema. */
    public static function record(Organization $org, ?User $actor, string $action, array $meta = []): self
    {
        return static::create([
            'organization_id' => $org->id,
            'user_id' => $actor?->id,
            'actor_name' => $actor ? ($actor->display_name ?: $actor->name) : null,
            'action' => $action,
            'meta' => $meta ?: null,
        ]);
    }

    /** Nome de quem fez, como aparece na tela e na planilha. */
    public function actorLabel(): string
    {
        return $this->actor_name ?? 'Sistema';
    }

    /** O que foi feito, em português, para seguir o nome de quem fez. */
    public function describe(): string
    {
        $m = $this->meta ?? [];
        $role = fn (?string $r) => self::ROLE_LABELS[$r ?? ''] ?? $r;

        return match ($this->action) {
            'organization.created' => 'criou a organização "' . ($m['name'] ?? '') . '"',
            'organization.renamed' => 'mudou o nome da organização de "' . ($m['from'] ?? '') . '" para "' . ($m['to'] ?? '') . '"',
            'member.joined' => (($m['via'] ?? null) === 'link' ? 'entrou pelo link de convite' : 'aceitou o convite e entrou')
                . (($m['role'] ?? null) === 'admin' ? ' como Administrador' : ''),
            'member.left' => 'saiu da organização',
            'member.removed' => 'removeu ' . ($m['member'] ?? 'uma pessoa') . ' da organização'
                . (! empty($m['transfer_to']) ? ' e passou as tarefas abertas para ' . $m['transfer_to'] : ''),
            'member.role_changed' => 'mudou o papel de ' . ($m['member'] ?? 'uma pessoa') . ' para ' . $role($m['role'] ?? null),
            'ownership.transferred' => 'passou a organização para ' . ($m['to'] ?? 'outra pessoa'),
            'invitations.sent' => $this->describeInvites($m),
            'invitation.resent' => 'reenviou o convite para ' . ($m['email'] ?? ''),
            'invitation.canceled' => 'cancelou o convite de ' . ($m['email'] ?? ''),
            'invitation.declined' => 'recusou o convite',
            'invite_link.created' => 'criou um novo link de convite',
            'invite_link.disabled' => 'desligou o link de convite',
            'project.created' => 'criou o projeto "' . ($m['project'] ?? '') . '"',
            'project.deleted' => 'apagou o projeto "' . ($m['project'] ?? '') . '"',
            'project.joined' => 'entrou no projeto "' . ($m['project'] ?? '') . '" como líder',
            'data.exported' => 'exportou ' . (self::EXPORT_LABELS[$m['type'] ?? ''] ?? 'dados da organização'),
            default => $this->action,
        };
    }

    private function describeInvites(array $m): string
    {
        $emails = $m['emails'] ?? [];
        $as = ($m['role'] ?? null) === 'admin' ? ' como Administrador' : '';
        if (count($emails) <= 3) {
            return 'convidou ' . implode(', ', $emails) . $as;
        }

        return 'convidou ' . count($emails) . ' pessoas' . $as . ' (' . implode(', ', array_slice($emails, 0, 3)) . ' e mais ' . (count($emails) - 3) . ')';
    }
}
