import type { GroupXray } from '@/api/projects'

/**
 * Imagem do Raio-X do grupo (1080×1350, bom para o WhatsApp e o feed):
 * a fatia de cada membro em barras, com o selo de cada um.
 */
const BAR_COLORS: [string, string][] = [
  ['#7b4dff', '#ff5fa2'], ['#3ec7ff', '#7b4dff'], ['#ffb547', '#ff5fa2'],
  ['#22c55e', '#3ec7ff'], ['#ff5fa2', '#ffb547'], ['#a78bfa', '#3ec7ff'],
]

export async function renderXrayImage(x: GroupXray, business = false): Promise<Blob> {
  const W = 1080, H = 1350
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  try { await Promise.all(['800 90px "Bricolage Grotesque"', '600 40px "Geist"'].map(f => document.fonts.load(f))) } catch { /* fonte do sistema */ }
  const display = '"Bricolage Grotesque", "Geist", sans-serif'
  const body = '"Geist", system-ui, sans-serif'

  // Fundo: noite com manchas de aurora
  g.fillStyle = '#0b0a14'; g.fillRect(0, 0, W, H)
  const blob = (bx: number, by: number, r: number, c: string) => {
    const gr = g.createRadialGradient(bx, by, 0, bx, by, r)
    gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(11,10,20,0)')
    g.fillStyle = gr; g.fillRect(0, 0, W, H)
  }
  blob(140, 160, 560, 'rgba(123,77,255,0.5)')
  blob(1000, 620, 520, 'rgba(255,95,162,0.3)')
  blob(260, 1260, 560, 'rgba(62,199,255,0.25)')

  const fit = (text: string, max: number) => {
    if (g.measureText(text).width <= max) return text
    let t = text
    while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1)
    return t + '…'
  }

  // Cabeçalho
  g.fillStyle = 'rgba(255,255,255,0.65)'; g.font = `600 30px ${body}`
  g.fillText(business ? 'ACADFLOW · RAIO-X DA EQUIPE' : 'ACADFLOW · RAIO-X DO GRUPO', 80, 120)
  // Nome do projeto em até duas linhas
  g.fillStyle = '#ffffff'; g.font = `800 66px ${display}`
  const lines: string[] = []
  let line = ''
  for (const word of x.project.name.split(/\s+/)) {
    const tryLine = line ? `${line} ${word}` : word
    if (g.measureText(tryLine).width > W - 160 && line) { lines.push(line); line = word } else line = tryLine
  }
  if (line) lines.push(line)
  const title = lines.slice(0, 2)
  if (lines.length > 2) title[1] = fit(`${title[1]} ${lines.slice(2).join(' ')}`, W - 160)
  title.forEach((l, i) => g.fillText(l, 80, 205 + i * 74))
  const sub = 205 + (title.length - 1) * 74 + 62
  g.fillStyle = '#c4b5ff'; g.font = `600 34px ${body}`
  g.fillText(`${x.project.progress}% concluído · divisão ${x.balance}% equilibrada`, 80, sub)

  // Barras de cada membro
  const list = x.members.slice(0, 6)
  const top = sub + 90, rowH = Math.min(150, (H - top - 170) / Math.max(1, list.length))
  list.forEach((m, i) => {
    const y = top + i * rowH
    const [c1, c2] = BAR_COLORS[i % BAR_COLORS.length]
    // Bolinha com a inicial
    const grad = g.createLinearGradient(80, y, 150, y + 70)
    grad.addColorStop(0, c1); grad.addColorStop(1, c2)
    g.fillStyle = grad; g.beginPath(); g.arc(115, y + 35, 35, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#ffffff'; g.font = `800 34px ${display}`; g.textAlign = 'center'
    g.fillText((m.name.trim()[0] ?? '?').toUpperCase(), 115, y + 47); g.textAlign = 'left'
    // Nome, selo e porcentagem
    g.fillStyle = '#ffffff'; g.font = `700 38px ${body}`
    g.fillText(fit(m.name.split(' ')[0], 420), 175, y + 30)
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `500 28px ${body}`
    g.fillText(m.persona.title, 175, y + 68)
    g.fillStyle = '#ffffff'; g.font = `800 64px ${display}`; g.textAlign = 'right'
    g.fillText(`${m.share}%`, W - 80, y + 58); g.textAlign = 'left'
    // Barra
    const bx = 175, bw = W - 80 - 175 - 190, by = y + 88
    g.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(g, bx, by, bw, 16, 8); g.fill()
    const bar = g.createLinearGradient(bx, 0, bx + bw, 0)
    bar.addColorStop(0, c1); bar.addColorStop(1, c2)
    g.fillStyle = bar; roundRect(g, bx, by, Math.max(16, bw * m.share / 100), 16, 8); g.fill()
  })

  // Grupo pequeno: um anel com a divisão do trabalho ocupa o espaço que sobra
  const free = H - 170 - (top + list.length * rowH)
  if (free > 300) {
    const r = Math.min(210, free / 2 - 30), cx = W / 2, cy = top + list.length * rowH + free / 2
    let a = -Math.PI / 2
    g.lineCap = 'butt'
    list.forEach((m, i) => {
      if (m.share <= 0) return
      const span = (m.share / 100) * Math.PI * 2, [c1, c2] = BAR_COLORS[i % BAR_COLORS.length]
      const gr = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
      gr.addColorStop(0, c1); gr.addColorStop(1, c2)
      g.strokeStyle = gr; g.lineWidth = 44
      g.beginPath(); g.arc(cx, cy, r, a + 0.03, a + span - 0.03); g.stroke()
      a += span
    })
    g.fillStyle = '#ffffff'; g.font = `800 84px ${display}`; g.textAlign = 'center'
    g.fillText(`${x.balance}%`, cx, cy + 22)
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `500 28px ${body}`
    g.fillText('equilíbrio', cx, cy + 66); g.textAlign = 'left'
  }

  // Rodapé
  const focus = x.totals.focus_minutes >= 60 ? `${Math.round(x.totals.focus_minutes / 60)} h de foco` : `${x.totals.focus_minutes} min de foco`
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.font = `500 28px ${body}`
  g.fillText(`${x.totals.done} tarefas concluídas · ${focus}`, 80, H - 80)
  g.fillStyle = '#ffffff'; g.font = `800 34px ${display}`; g.textAlign = 'right'
  g.fillText('acadflow.online', W - 80, H - 80); g.textAlign = 'left'

  return new Promise((resolve, reject) => cv.toBlob(b => (b ? resolve(b) : reject(new Error('canvas'))), 'image/png'))
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}
