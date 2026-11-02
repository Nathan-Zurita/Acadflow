/**
 * Gera a imagem da retrospectiva (1080×1920, formato de story do Instagram)
 * desenhando num canvas, para baixar ou compartilhar.
 */
export interface WrappedSummary {
  period: string
  name: string
  done: number
  streak: number
  bestDay: string | null
  persona: string
  topProject: string | null
  comments: number
  meetings: number
}

export async function renderWrappedImage(s: WrappedSummary): Promise<Blob> {
  const W = 1080, H = 1920
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  try { await Promise.all(['800 90px "Bricolage Grotesque"', '600 40px "Geist"'].map(f => document.fonts.load(f))) } catch { /* usa a fonte do sistema */ }
  const display = '"Bricolage Grotesque", "Geist", sans-serif'
  const body = '"Geist", system-ui, sans-serif'

  // Fundo: noite arroxeada com manchas de aurora
  g.fillStyle = '#0b0a14'; g.fillRect(0, 0, W, H)
  const blob = (x: number, y: number, r: number, c: string) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(11,10,20,0)')
    g.fillStyle = gr; g.fillRect(0, 0, W, H)
  }
  blob(180, 260, 620, 'rgba(123,77,255,0.55)')
  blob(960, 820, 560, 'rgba(255,95,162,0.38)')
  blob(300, 1620, 640, 'rgba(62,199,255,0.3)')

  // Anel de partículas (a esfera do AcadFlow)
  const cx = 820, cy = 360
  for (let i = 0; i < 520; i++) {
    const y = 1 - (i / 519) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963
    const x3 = Math.cos(th) * r, z3 = Math.sin(th) * r
    const px = cx + x3 * 190, py = cy + y * 190
    g.globalAlpha = 0.35 + (z3 + 1) * 0.3
    g.fillStyle = ['#7b4dff', '#ff5fa2', '#3ec7ff', '#ffb547'][i % 4]
    g.beginPath(); g.arc(px, py, 3 + (z3 + 1) * 1.6, 0, Math.PI * 2); g.fill()
  }
  g.globalAlpha = 1

  // Cabeçalho
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = `600 34px ${body}`
  g.fillText('ACADFLOW · RETROSPECTIVA', 80, 140)
  g.fillStyle = '#c4b5ff'; g.font = `600 38px ${body}`
  g.fillText(s.period, 80, 200)
  g.fillStyle = '#ffffff'; g.font = `800 96px ${display}`
  g.fillText(`${s.name},`, 80, 640)
  g.font = `800 80px ${display}`
  g.fillText('seu semestre', 80, 740)
  const grad = g.createLinearGradient(80, 0, 760, 0)
  grad.addColorStop(0, '#7b4dff'); grad.addColorStop(0.55, '#ff5fa2'); grad.addColorStop(1, '#ffb547')
  g.fillStyle = grad
  g.fillText('em números.', 80, 836)

  // Cartões de números
  const card = (x: number, y: number, w: number, h: number, big: string, label: string, color: string) => {
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2
    g.beginPath(); g.roundRect(x, y, w, h, 36); g.fill(); g.stroke()
    g.fillStyle = color; g.font = `800 ${big.length > 9 ? 54 : 84}px ${display}`
    g.fillText(big, x + 40, y + h / 2 + 18, w - 80)
    g.fillStyle = 'rgba(255,255,255,0.72)'; g.font = `500 32px ${body}`
    g.fillText(label, x + 40, y + h - 40, w - 80)
  }
  card(80, 940, 440, 260, String(s.done), 'tarefas concluídas', '#c4b5ff')
  card(560, 940, 440, 260, `${s.streak} dia${s.streak === 1 ? '' : 's'}`, 'seguidos entregando', '#ff9ec9')
  card(80, 1240, 440, 260, s.bestDay ?? '—', 'dia mais produtivo', '#9ee7ff')
  card(560, 1240, 440, 260, String(s.comments + s.meetings), 'comentários e reuniões', '#ffd27a')
  card(80, 1540, 920, 200, s.persona, s.topProject ? `projeto destaque: ${s.topProject}` : 'seu estilo no semestre', '#ffffff')

  g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 32px ${body}`
  g.fillText('acadflow.online', 80, 1840)

  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('canvas'))), 'image/png'))
}
