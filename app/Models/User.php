<?php

namespace App\Models;

use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable implements MustVerifyEmail
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    /** Mascotes 3D que a pessoa pode escolher (o primeiro é o padrão). */
    public const MASCOTS = ['bolinha', 'dino', 'gatinho', 'robo', 'pinguim', 'coruja', 'fantasma', 'polvo', 'sapo', 'cogumelo'];

    protected $fillable = [
        'name',
        'display_name',
        'email',
        'password',
        'avatar',
        'mascot',
        'role',
        'google_id',
        'plan',
        'plan_status',
        'pending_plan',
        'plan_cycle',
        'plan_expires_at',
        'plan_contracted_at',
        'asaas_customer_id',
        'asaas_subscription_id',
        'cpf_cnpj',
        'ai_usage_count',
        'ai_usage_period',
        'last_login_at',
        'last_login_ip',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'plan_expires_at'   => 'datetime',
            'last_login_at'     => 'datetime',
            'terms_accepted_at' => 'datetime',
            'plan_contracted_at' => 'datetime',
            'asaas_last_payment_at' => 'datetime',
            'asaas_checkout_at' => 'datetime',
            'asaas_checkout'    => 'array',
            'trial_ends_at'     => 'datetime',
            'bonus_pro_until'   => 'datetime',
            'referral_rewarded_at' => 'datetime',
            'password'          => 'hashed',
        ];
    }

    /**
     * Admin "supremo": acesso total e gratuito, sem passar por cobrança.
     * Vale para role=admin ou para e-mail listado em ADMIN_EMAILS (desde que
     * confirmado), assim o dono já entra como admin ao se cadastrar.
     */
    public function isAdmin(): bool
    {
        if ($this->role === 'admin') {
            return true;
        }

        return $this->email_verified_at !== null
            && in_array(strtolower((string) $this->email), config('app.admin_emails', []), true);
    }

    /**
     * Plano efetivo do usuário: o que ele paga ou, sem assinatura, o Pro do
     * teste grátis / dos meses ganhos indicando amigos.
     */
    public function effectivePlan(): string
    {
        $paid = $this->paidPlan();

        return $paid === 'free' && $this->freeProSource() ? 'pro' : $paid;
    }

    /** De onde vem o Pro sem pagar agora: 'trial' (teste de 7 dias), 'bonus' (indicações) ou null. */
    public function freeProSource(): ?string
    {
        if ($this->trial_ends_at?->isFuture()) {
            return 'trial';
        }

        return $this->bonus_pro_until?->isFuture() ? 'bonus' : null;
    }

    /** Até quando vai o Pro sem pagar (o maior entre o teste e as indicações). */
    public function freeProUntil(): ?\Illuminate\Support\Carbon
    {
        $dates = array_filter([$this->trial_ends_at, $this->bonus_pro_until], fn ($d) => $d?->isFuture());

        return $dates ? max($dates) : null;
    }

    /** Ainda pode começar o teste grátis (uma vez por conta, só sem assinatura). */
    public function canStartTrial(): bool
    {
        return $this->trial_ends_at === null && $this->paidPlan() === 'free';
    }

    /**
     * Plano da assinatura (Asaas). Se venceu sem renovar dentro da tolerância,
     * cai automaticamente para "free". A cobrança decide tudo por aqui.
     */
    public function paidPlan(): string
    {
        // Admin tem tudo liberado, independentemente de assinatura.
        if ($this->isAdmin()) {
            return 'ultra';
        }

        $plan = $this->plan ?: 'free';

        if ($plan === 'free') {
            return 'free';
        }

        // Ainda não pagou (assinatura criada mas sem confirmação) ou foi
        // estornada/removida → sem acesso ao plano pago.
        if ($this->plan_status === 'pending' || $this->plan_status === 'inactive') {
            return 'free';
        }

        // Para 'active', 'overdue' e 'canceled' o acesso vale até a data que já
        // foi paga (plan_expires_at). Ao cancelar, o usuário NÃO perde o plano na
        // hora: continua usando até o fim do período que pagou.
        if (! $this->plan_expires_at || $this->plan_expires_at->isPast()) {
            return 'free';
        }

        return $plan;
    }

    public function isPro(): bool
    {
        return in_array($this->effectivePlan(), ['pro', 'ultra', 'business'], true);
    }

    public function isUltra(): bool
    {
        return $this->effectivePlan() === 'ultra';
    }

    public function isBusiness(): bool
    {
        return $this->effectivePlan() === 'business';
    }

    /** Limites configurados (config/plans.php) para o plano efetivo. */
    public function planLimits(): array
    {
        $plan = $this->effectivePlan();

        return config("plans.plans.{$plan}.limits", config('plans.plans.free.limits'));
    }

    /**
     * Retorna o limite de um recurso para o plano atual.
     * `null` significa ilimitado. Admin não tem limite (o Ultra tem uso justo).
     */
    public function limitFor(string $key): ?int
    {
        if ($this->isAdmin()) {
            return null;
        }

        return $this->planLimits()[$key] ?? null;
    }

    /** Verifica se ainda está dentro do limite de um recurso. */
    public function withinLimit(string $key, int $current): bool
    {
        $limit = $this->limitFor($key);

        return $limit === null || $current < $limit;
    }

    /** Recurso liberado no plano atual (config/plans.php → features)? */
    public function hasFeature(string $key): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        $plan = $this->effectivePlan();

        return (bool) config("plans.plans.{$plan}.features.{$key}", false);
    }

    /**
     * Bytes já usados pelos arquivos dos grupos pessoais que o usuário criou.
     * Projetos de organização contam no espaço da organização (Project::storageUsedBytes).
     */
    public function storageUsedBytes(): int
    {
        return (int) Attachment::whereIn('project_id', $this->ownedProjects()->whereNull('organization_id')->select('id'))->sum('size');
    }

    /** Vínculo com a organização (cada pessoa está em no máximo uma). */
    public function organizationMembership(): HasOne
    {
        return $this->hasOne(OrganizationMember::class);
    }

    /**
     * Organização da pessoa (null = não faz parte de nenhuma). Sempre consulta
     * o banco: entrar ou sair muda isso no meio da mesma sessão.
     */
    public function organization(): ?Organization
    {
        return Organization::whereHas('memberships', fn ($q) => $q->where('user_id', $this->id))->first();
    }

    public function ownedProjects(): HasMany
    {
        return $this->hasMany(Project::class, 'owner_id');
    }

    public function projects(): BelongsToMany
    {
        return $this->belongsToMany(Project::class, 'project_members')
            ->withPivot('role')
            ->withTimestamps();
    }

    public function assignedTasks(): HasMany
    {
        return $this->hasMany(Task::class, 'assignee_id');
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(Notification::class);
    }

    public function emailVerificationCode(): HasOne
    {
        return $this->hasOne(EmailVerificationCode::class);
    }

    public function passwordResetCode(): HasOne
    {
        return $this->hasOne(PasswordResetCode::class);
    }

    public function emailChangeCode(): HasOne
    {
        return $this->hasOne(EmailChangeCode::class);
    }

    public function authLogs(): HasMany
    {
        return $this->hasMany(AuthLog::class);
    }

    /** Registra o último login (data + IP) sem disparar eventos do model. */
    public function recordLogin(?string $ip): void
    {
        $this->forceFill([
            'last_login_at' => now(),
            'last_login_ip' => $ip,
        ])->saveQuietly();
        // Registro de acesso (Marco Civil): todo login fica anotado por 6 meses
        try {
            AccessLog::record($this->id, $ip, 'login', request()?->userAgent());
        } catch (\Throwable) {
            // nunca impede o login
        }
    }

    /** Aceitou a versão atual dos Termos e da Privacidade? */
    public function acceptedCurrentTerms(): bool
    {
        return $this->terms_version === config('legal.terms_version');
    }

    public function acceptTerms(): void
    {
        $this->forceFill(['terms_accepted_at' => now(), 'terms_version' => config('legal.terms_version')])->saveQuietly();
    }

    /**
     * Até quando dá para desistir da compra com reembolso total (CDC, art. 49):
     * 7 dias da contratação, se já houve pagamento dessa contratação.
     */
    public function withdrawalDeadline(): ?\Illuminate\Support\Carbon
    {
        if (! $this->plan_contracted_at || ! $this->asaas_last_payment_id || ! $this->asaas_last_payment_at
            || $this->asaas_last_payment_at->lt($this->plan_contracted_at)) {
            return null;
        }
        $until = $this->plan_contracted_at->copy()->addDays((int) config('legal.withdrawal_days'));

        return $until->isFuture() ? $until : null;
    }
}
