<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * Convite por e-mail para a organização. Guarda só o hash do token: o link
 * vai no e-mail e não pode ser lido do banco.
 */
class OrganizationInvitation extends Model
{
    public const DAYS_VALID = 7;

    protected $fillable = ['organization_id', 'email', 'role', 'token_hash', 'invited_by', 'expires_at'];

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime'];
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function inviter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'invited_by');
    }

    public function isValid(): bool
    {
        return $this->expires_at->isFuture();
    }

    /** Gera um token novo (e o prazo), devolvendo o valor em texto para o e-mail. */
    public function refreshToken(): string
    {
        $token = Str::random(48);
        $this->forceFill([
            'token_hash' => self::hash($token),
            'expires_at' => now()->addDays(self::DAYS_VALID),
        ]);

        return $token;
    }

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function findByToken(string $token): ?self
    {
        return self::where('token_hash', self::hash($token))->first();
    }
}
