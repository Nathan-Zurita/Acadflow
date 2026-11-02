<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PollIdea extends Model
{
    protected $fillable = ['poll_id', 'user_id', 'text'];

    public function poll(): BelongsTo
    {
        return $this->belongsTo(Poll::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    public function votes(): HasMany
    {
        return $this->hasMany(PollVote::class);
    }
}
