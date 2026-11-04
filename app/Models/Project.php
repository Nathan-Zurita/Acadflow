<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    use HasFactory;

    protected $fillable = [
        'owner_id',
        'name',
        'description',
        'category',
        'status',
        'deadline',
        'progress',
    ];

    protected function casts(): array
    {
        return [
            'deadline' => 'date',
            'progress' => 'integer',
            'rehearsal' => 'array',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'project_members')
            ->withPivot('role')
            ->withTimestamps();
    }

    /** O grupo já está no limite de membros do plano do dono (config/plans.php)? */
    public function memberLimitReached(): bool
    {
        return ! $this->owner->withinLimit('members', $this->members()->count());
    }

    public const MEMBER_LIMIT_MESSAGE = 'Este grupo atingiu o limite de membros do plano do dono. Faça upgrade para adicionar mais.';

    /** Recurso liberado para o grupo? Vale o plano do dono (mural, ensaio...). */
    public function allows(string $feature): bool
    {
        return (bool) $this->owner?->hasFeature($feature);
    }

    /** Quantas votações de "Ideias do grupo" o plano do dono permite (null = sem limite). */
    public function pollsLimit(): ?int
    {
        return $this->owner ? $this->owner->limitFor('polls') : config('plans.plans.free.limits.polls');
    }

    /** O que o plano do dono libera para o grupo (o app usa para mostrar o cadeado). */
    public function planAccess(): array
    {
        return [
            'board' => $this->allows('board'),
            'rehearsal' => $this->allows('rehearsal'),
            'report' => $this->allows('report'),
            'polls_limit' => $this->pollsLimit(),
        ];
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    public function columns(): HasMany
    {
        return $this->hasMany(ProjectColumn::class)->orderBy('position');
    }

    /**
     * Cria as colunas padrão do Kanban para este projeto.
     * Fonte única usada na criação de projeto (ProjectService), no seeder e nas
     * factories — todo projeto SEMPRE nasce com as colunas, e o status de tarefa
     * é validado contra elas.
     */
    public function seedDefaultColumns(): void
    {
        foreach (ProjectColumn::DEFAULTS as $pos => $col) {
            $this->columns()->create([
                'key'        => $col['key'],
                'label'      => $col['label'],
                'color'      => $col['color'],
                'position'   => $pos,
                'is_default' => true,
            ]);
        }
    }

    public function tags(): HasMany
    {
        return $this->hasMany(Tag::class);
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(Attachment::class);
    }

    public function meetings(): HasMany
    {
        return $this->hasMany(Meeting::class);
    }

    public function activityLogs(): HasMany
    {
        return $this->hasMany(ActivityLog::class);
    }

    public function notes(): HasMany
    {
        return $this->hasMany(ProjectNote::class);
    }

    public function polls(): HasMany
    {
        return $this->hasMany(Poll::class);
    }

    public function messages(): HasMany
    {
        return $this->hasMany(ProjectMessage::class);
    }

    public function boardItems(): HasMany
    {
        return $this->hasMany(BoardItem::class);
    }

    public function webhooks(): HasMany
    {
        return $this->hasMany(ProjectWebhook::class);
    }

    public function recalculateProgress(): void
    {
        $total = $this->tasks()->count();
        if ($total === 0) {
            $this->update(['progress' => 0]);
            return;
        }
        $done = $this->tasks()->where('status', 'done')->count();
        $this->update(['progress' => (int) round(($done / $total) * 100)]);
    }
}
