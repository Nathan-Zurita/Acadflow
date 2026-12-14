<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;

class Task extends Model
{
    use HasFactory;

    protected $fillable = [
        'project_id',
        'assignee_id',
        'created_by',
        'title',
        'description',
        'status',
        'priority',
        'due_date',
        'start_date',
        'position',
        'approval_status',
        'rejection_note',
    ];

    protected function casts(): array
    {
        return [
            'due_date' => 'date',
            'start_date' => 'date',
            'position' => 'integer',
            'completed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        // Data de conclusão acompanha o status: marca ao entrar em Concluída
        // e limpa ao reabrir (vale para toda gravação pelo modelo).
        static::saving(function (Task $task) {
            if ($task->exists && ! $task->isDirty('status')) return;
            if ($task->status !== 'done') {
                $task->completed_at = null;
            } elseif (! $task->exists || $task->getOriginal('status') !== 'done' || ! $task->completed_at) {
                $task->completed_at = now();
            }
        });
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assignee_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class, 'task_tags');
    }

    public function checklists(): HasMany
    {
        return $this->hasMany(TaskChecklist::class)->orderBy('position');
    }

    public function comments(): HasMany
    {
        return $this->hasMany(TaskComment::class)->oldest();
    }

    public function attachments(): MorphMany
    {
        return $this->morphMany(Attachment::class, 'attachable');
    }

    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'task_assignees')->withTimestamps();
    }

    public function timeLogs(): HasMany
    {
        return $this->hasMany(TaskTimeLog::class);
    }

    public function isOverdue(): bool
    {
        // Vence hoje ainda não está atrasada: só a partir do dia seguinte (igual ao CURRENT_DATE das consultas)
        return $this->due_date && $this->due_date->lt(today()) && $this->status !== 'done';
    }

    /**
     * Fonte única de verdade para "atribuída a este usuário":
     * cobre tanto o assignee principal (assignee_id) quanto o pivot assignees.
     */
    public function scopeAssignedTo($query, int $userId)
    {
        return $query->where(function ($q) use ($userId) {
            $q->where('assignee_id', $userId)
              ->orWhereHas('assignees', fn($a) => $a->where('users.id', $userId));
        });
    }
}
