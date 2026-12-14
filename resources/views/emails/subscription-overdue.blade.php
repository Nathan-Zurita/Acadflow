<x-mail::message>
# Pagamento pendente ⚠️

@if ($card ?? false)
Olá, {{ $name }}. A cobrança da sua assinatura **{{ $plan }}** no cartão não foi aprovada. Para manter seus recursos ativos, troque o cartão em Planos.

<x-mail::button :url="$url" color="error">Trocar cartão</x-mail::button>
@else
Olá, {{ $name }}. Não identificamos o pagamento da sua assinatura **{{ $plan }}**. Para manter seus recursos ativos, regularize o quanto antes.

<x-mail::button :url="$url" color="error">Regularizar pagamento</x-mail::button>
@endif

Se você já pagou, pode ignorar este aviso — a confirmação pode levar alguns minutos.

Equipe AcadFlow
</x-mail::message>
