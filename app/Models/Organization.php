<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Organização do plano Business (o "espaço da empresa").
 *
 * O dono (owner_id) é quem assina o Business e responde pela cobrança: o plano
 * dele vale para a organização inteira (projetos, armazenamento e a cota de IA
 * compartilhada). Sem CNPJ e sem nota fiscal por enquanto: a cobrança continua
 * a mesma assinatura do Asaas, em nome do dono.
 */
class Organization extends Model
{
    public const ROLE_OWNER = 'owner';
    public const ROLE_ADMIN = 'admin';
    public const ROLE_MEMBER = 'member';

    protected $fillable = ['name', 'owner_id', 'invite_token', 'ai_usage_period', 'ai_usage_count'];

    protected $hidden = ['invite_token'];

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'organization_members')
            ->withPivot('role')
            ->withTimestamps();
    }

    public function memberships(): HasMany
    {
        return $this->hasMany(OrganizationMember::class);
    }

    public function invitations(): HasMany
    {
        return $this->hasMany(OrganizationInvitation::class);
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class);
    }

    public function auditLogs(): HasMany
    {
        return $this->hasMany(OrganizationAuditLog::class);
    }

    /** Grava uma ação no registro de auditoria. */
    public function audit(?User $actor, string $action, array $meta = []): void
    {
        OrganizationAuditLog::record($this, $actor, $action, $meta);
    }

    /** O plano do dono está no Business? (é o que mantém a organização funcionando) */
    public function isBusiness(): bool
    {
        return (bool) $this->owner?->isBusiness();
    }

    /** Papel da pessoa nesta organização (null = não faz parte). */
    public function roleOf(User $user): ?string
    {
        return $this->memberships()->where('user_id', $user->id)->value('role');
    }

    /** Dono ou admin: gerencia pessoas, convites e projetos. */
    public function isManager(User $user): bool
    {
        return in_array($this->roleOf($user), [self::ROLE_OWNER, self::ROLE_ADMIN], true);
    }

    /** Quantas pessoas a organização comporta (null = sem limite). */
    public function seatLimit(): ?int
    {
        return $this->owner?->limitFor('seats');
    }

    /** Pessoas + convites ainda válidos: o que já está "reservado" das vagas. */
    public function seatsTaken(): int
    {
        return $this->memberships()->count() + $this->invitations()->where('expires_at', '>', now())->count();
    }

    /** Vagas livres para novos convites (null = sem limite). */
    public function seatsLeft(): ?int
    {
        $limit = $this->seatLimit();

        return $limit === null ? null : max(0, $limit - $this->seatsTaken());
    }

    /** Usos de IA da organização no mês corrente. */
    public function aiUsed(): int
    {
        return $this->ai_usage_period === now()->format('Y-m') ? (int) $this->ai_usage_count : 0;
    }
}
