import { reactive } from 'vue'
import { achievementsApi, type AchievementsData, type AchievementItem } from '@/api/projects'

/**
 * Ícones das conquistas como "path" de SVG (grade 24×24): os mesmos traços
 * servem para o SVG da galeria e para desenhar a face da medalha 3D (Path2D).
 */
export const ACH_ICONS: Record<string, string> = {
  check: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M8 12.5l2.7 2.7L16.5 9.5',
  layers: 'M12 3 2 8l10 5 10-5-10-5Z M2 16l10 5 10-5 M2 12l10 5 10-5',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4z M8 6H5a3 3 0 0 0 3 4 M16 6h3a3 3 0 0 1-3 4 M12 13v4 M8 21h8 M10 17h4',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  users: 'M9 4.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5 M16 4.6a3.5 3.5 0 0 1 0 6.8 M18 14.8c1.8.7 3 2.5 3.5 5.2',
  target: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z',
  flame: 'M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.6 1.2 2.6 2.3 3C11 8.5 11.3 5.6 12 3z',
  sparkles: 'M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2',
  chat: 'M4 5h16v11H9l-5 4z M8 10h8 M8 13h5',
  calendar: 'M6 4.5h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3z M3 9.5h18 M8 2.5v4 M16 2.5v4',
}

/** Cores de cada nível: [claro, escuro]. */
export const TIERS: Record<string, { label: string; colors: [string, string] }> = {
  bronze: { label: 'Bronze', colors: ['#f6b98a', '#9a4f22'] },
  silver: { label: 'Prata', colors: ['#eef0fa', '#7d84a3'] },
  gold: { label: 'Ouro', colors: ['#ffe48f', '#c98a10'] },
}

/** Estado compartilhado: dados das conquistas e a fila de medalhas a mostrar. */
export const achievementsState = reactive<{ data: AchievementsData | null; queue: AchievementItem[]; checking: boolean }>({
  data: null, queue: [], checking: false,
})

/** Recalcula no servidor; as recém-desbloqueadas entram na fila da tela cheia. */
export async function checkAchievements() {
  if (achievementsState.checking) return
  achievementsState.checking = true
  try {
    const { data } = await achievementsApi.get()
    achievementsState.data = data
    achievementsState.queue.push(...data.items.filter(i => i.new && !achievementsState.queue.some(q => q.key === i.key)))
  } catch {
    /* conquistas são extras: falhar aqui não atrapalha o app */
  } finally {
    achievementsState.checking = false
  }
}
