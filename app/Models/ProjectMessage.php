<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Mensagem da "Conversa do grupo" (pode citar uma tarefa e levar um anexo do projeto). */
class ProjectMessage extends Model
{
    protected $fillable = ['project_id', 'user_id', 'body', 'task_id', 'attachment_id'];

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    /** Foto ou arquivo enviado junto (fica também em Arquivos do projeto). */
    public function attachment(): BelongsTo
    {
        return $this->belongsTo(Attachment::class);
    }
}
