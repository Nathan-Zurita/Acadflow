<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Votação de ideias do projeto (cada membro tem até 3 votos). */
class Poll extends Model
{
    public const VOTES_PER_MEMBER = 3;

    protected $fillable = ['project_id', 'created_by', 'title', 'winner_id', 'closed_at'];

    protected $casts = ['closed_at' => 'datetime'];

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function ideas(): HasMany
    {
        return $this->hasMany(PollIdea::class);
    }

    public function isOpen(): bool
    {
        return $this->closed_at === null;
    }
}
