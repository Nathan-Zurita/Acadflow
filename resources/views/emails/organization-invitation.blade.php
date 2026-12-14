<x-mail::message>
# Convite para {{ $organization }}

**{{ $inviter }}** convidou você para entrar na organização **{{ $organization }}** no AcadFlow, como **{{ $role }}**.

Na organização você participa dos projetos da equipe, com as tarefas, os arquivos e as reuniões no mesmo lugar.

<x-mail::button :url="$url" color="primary">Ver convite</x-mail::button>

O convite vale por {{ $days }} dias. Se você ainda não tem conta, dá para criar uma na hora, com este mesmo e-mail.

Se não esperava este convite, é só ignorar este e-mail.

Equipe AcadFlow
</x-mail::message>
