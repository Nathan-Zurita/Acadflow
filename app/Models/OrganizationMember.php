<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Vínculo de uma pessoa com a organização (no máximo uma por pessoa). */
class OrganizationMember extends Model
{
    protected $fillable = ['organization_id', 'user_id', 'role'];

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
