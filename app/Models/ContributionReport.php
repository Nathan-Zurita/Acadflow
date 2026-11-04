<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Relatório de contribuição já gerado (o código vai impresso na folha). */
class ContributionReport extends Model
{
    protected $fillable = ['code', 'project_id', 'generated_by', 'hash', 'payload'];

    protected function casts(): array
    {
        return ['payload' => 'array'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
