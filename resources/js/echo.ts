import Echo from 'laravel-echo'
import Pusher from 'pusher-js'

;(window as any).Pusher = Pusher

let echo!: Echo<any>

try {
  // Produção usa o Pusher (chave pública + cluster entram no build);
  // no ambiente local, o Reverb.
  const pusherKey = import.meta.env.VITE_PUSHER_APP_KEY as string | undefined
  const key = pusherKey || import.meta.env.VITE_REVERB_APP_KEY
  if (!key) throw new Error('Tempo real não configurado')

  const transport = pusherKey
    ? {
        broadcaster: 'pusher' as const,
        key: pusherKey,
        cluster: (import.meta.env.VITE_PUSHER_APP_CLUSTER as string) || 'sa1',
        forceTLS: true,
      }
    : {
        broadcaster: 'reverb' as const,
        key: key as string,
        wsHost: import.meta.env.VITE_REVERB_HOST as string,
        wsPort: Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
        wssPort: Number(import.meta.env.VITE_REVERB_PORT ?? 8080),
        forceTLS: (import.meta.env.VITE_REVERB_SCHEME ?? 'http') === 'https',
        enabledTransports: ['ws', 'wss'] as ('ws' | 'wss')[],
      }

  echo = new Echo({
    ...transport,
    // Cast localizado: a assinatura do authorizer por sessão é a "deprecated"
    // do laravel-echo v2 (funciona em runtime), mas os tipos v2 reclamam dela.
    authorizer: ((channel: { name: string }) => ({
      authorize: (socketId: string, callback: (error: unknown, data: unknown) => void) => {
        // Autenticação por SESSÃO/cookie: envia o cookie de sessão + o header CSRF.
        const xsrf = decodeURIComponent(
          document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)?.[1] ?? ''
        )
        fetch('/api/broadcasting/auth', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-XSRF-TOKEN': xsrf,
          },
          body: JSON.stringify({ socket_id: socketId, channel_name: channel.name }),
        })
          .then(r => r.json())
          .then(data => callback(false, data))
          .catch(err => callback(true, err))
      },
    })) as any,
  })
} catch {
  // Reverb not configured — AppLayout gracefully degrades to polling
  echo = null as unknown as Echo<any>
}

export default echo
