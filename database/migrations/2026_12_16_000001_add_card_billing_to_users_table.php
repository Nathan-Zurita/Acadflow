<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cartão com renovação automática (checkout recorrente do Asaas).
 *
 * - plan_billing: como a assinatura atual é paga ('card' renova sozinha no
 *   cartão; 'invoice'/null é a fatura por Pix, boleto ou cartão avulso).
 * - asaas_checkout_*: checkout de cartão aberto e ainda não ligado. A
 *   assinatura nasce no Asaas quando a pessoa paga; o webhook usa estes
 *   campos para descobrir de quem ela é.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('plan_billing', 10)->nullable()->after('plan_cycle');
            $table->string('asaas_checkout_id')->nullable()->index()->after('asaas_subscription_id');
            $table->timestamp('asaas_checkout_at')->nullable()->after('asaas_checkout_id');
            $table->json('asaas_checkout')->nullable()->after('asaas_checkout_at');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['asaas_checkout_id']);
            $table->dropColumn(['plan_billing', 'asaas_checkout_id', 'asaas_checkout_at', 'asaas_checkout']);
        });
    }
};
