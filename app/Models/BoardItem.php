<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Item do mural do projeto: post-it (note) ou traço de caneta (stroke). */
class BoardItem extends Model
{
    public const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'white', 'black', 'red'];

    public const TYPES = ['note', 'stroke', 'shape', 'text', 'list', 'section', 'arrow'];

    protected $fillable = ['project_id', 'user_id', 'type', 'data', 'z'];

    protected $casts = ['data' => 'array'];

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
