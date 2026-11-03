<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pro sem pagar: o teste de 7 dias (uma vez por conta) e os meses ganhos
 * indicando amigos. Fica fora da assinatura do Asaas, que continua igual.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('trial_ends_at')->nullable()->after('plan_expires_at');
            $table->timestamp('bonus_pro_until')->nullable()->after('trial_ends_at');
            $table->string('referral_code', 16)->nullable()->unique()->after('bonus_pro_until');
            // Sem chave estrangeira: quem indicou pode apagar a conta depois.
            $table->unsignedBigInteger('referred_by')->nullable()->index()->after('referral_code');
            $table->timestamp('referral_rewarded_at')->nullable()->after('referred_by');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['referral_code']);
            $table->dropIndex(['referred_by']);
            $table->dropColumn(['trial_ends_at', 'bonus_pro_until', 'referral_code', 'referred_by', 'referral_rewarded_at']);
        });
    }
};
