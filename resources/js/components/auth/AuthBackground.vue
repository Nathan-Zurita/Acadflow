<template>
  <div class="auth-bg pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    <!-- Aurora da identidade nova: manchas de cor em movimento lento + granulado -->
    <span class="blob b1" />
    <span class="blob b2" />
    <span class="blob b3" />
    <span class="blob b4" />
    <span class="grain" />
  </div>
</template>

<style scoped>
.blob {
  position: absolute;
  border-radius: 9999px;
  filter: blur(80px) saturate(1.2);
  opacity: 0.42;
  animation: drift 18s ease-in-out infinite alternate;
  will-change: transform;
}
.b1 { width: 560px; height: 560px; left: -6%; top: -8%; background: #4b2fc0; }
.b2 { width: 480px; height: 480px; left: 44%; top: -14%; background: #a02d6e; animation-duration: 22s; }
.b3 { width: 520px; height: 520px; right: -10%; top: 30%; background: #136e9e; animation-duration: 26s; }
.b4 { width: 400px; height: 400px; left: 18%; bottom: -12%; background: #2f5a0c; opacity: 0.3; animation-duration: 20s; }

/* Tema claro (só dentro da identidade Aurora): manchas pastel */
:global(html[data-theme="light"] .aurora-theme .auth-bg .blob) { opacity: 0.7; mix-blend-mode: multiply; }
:global(html[data-theme="light"] .aurora-theme .auth-bg .b1) { background: #c9b6ff; }
:global(html[data-theme="light"] .aurora-theme .auth-bg .b2) { background: #ffc2dd; }
:global(html[data-theme="light"] .aurora-theme .auth-bg .b3) { background: #b9ecff; }
:global(html[data-theme="light"] .aurora-theme .auth-bg .b4) { background: #e8ffa8; opacity: 0.6; }

.grain {
  position: absolute;
  inset: 0;
  opacity: 0.14;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 0.3 0 0 0 0 0.2 0 0 0 0 0.5 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E");
}
:global(html[data-theme="light"] .aurora-theme .auth-bg .grain) { opacity: 0.35; }

@keyframes drift { to { transform: translate(60px, 40px) scale(1.12); } }
@media (prefers-reduced-motion: reduce) { .blob { animation: none; } }
</style>
