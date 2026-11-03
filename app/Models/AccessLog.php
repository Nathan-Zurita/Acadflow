<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

/**
 * Registro de acesso (Marco Civil da Internet, art. 15): data, hora e IP de
 * quem usou o app, guardados por 6 meses e apagados depois (access-logs:prune).
 */
class AccessLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['user_id', 'ip', 'event', 'user_agent', 'created_at'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    public static function record(?int $userId, ?string $ip, string $event = 'access', ?string $userAgent = null): void
    {
        if (! $ip) {
            return;
        }
        static::create([
            'user_id'    => $userId,
            'ip'         => $ip,
            'event'      => $event,
            'user_agent' => $userAgent ? mb_substr($userAgent, 0, 255) : null,
            'created_at' => now(),
        ]);
    }

    /** Uso normal do app: no máximo um registro por pessoa e IP a cada 30 minutos. */
    public static function recordThrottled(int $userId, ?string $ip, ?string $userAgent = null): void
    {
        if ($ip && Cache::add("access-log:{$userId}:{$ip}", 1, now()->addMinutes(30))) {
            static::record($userId, $ip, 'access', $userAgent);
        }
    }
}
