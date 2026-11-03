import type { BoardColor, BoardData, BoardType } from '@/api/projects'

/**
 * Modelos prontos do mural. Cada um devolve os itens em volta de (cx, cy) e,
 * à parte, as setas que ligam itens (pelos índices na lista), que só podem ser
 * criadas depois que os itens existirem (precisam dos ids).
 */
export interface TemplateItem { type: BoardType; data: Partial<BoardData> }
export interface TemplateArrow { from: number; to: number; style?: 'straight' | 'curve'; color?: BoardColor }
export interface BoardTemplate { key: string; name: string; desc: string; build: (cx: number, cy: number, ctx: { members: string[]; project: string }) => { items: TemplateItem[]; arrows: TemplateArrow[] } }

const note = (x: number, y: number, color: BoardColor, text: string): TemplateItem => ({ type: 'note', data: { x, y, w: 180, h: 150, color, text } })
const section = (x: number, y: number, w: number, h: number, color: BoardColor, title: string): TemplateItem => ({ type: 'section', data: { x, y, w, h, color, title } })
const title = (x: number, y: number, text: string, w = 700): TemplateItem => ({ type: 'text', data: { x, y, w, h: 70, color: 'white', text, size: 'xl' } })

export const BOARD_TEMPLATES: BoardTemplate[] = [
  {
    key: 'brainstorm', name: 'Brainstorm', desc: 'Ideias, dúvidas e próximos passos',
    build: (cx, cy, { project }) => {
      const x0 = cx - 570, y0 = cy - 230
      return {
        items: [
          title(x0, y0 - 100, `Brainstorm · ${project}`, 1100),
          section(x0, y0, 360, 460, 'yellow', 'Ideias'),
          section(x0 + 390, y0, 360, 460, 'pink', 'Dúvidas'),
          section(x0 + 780, y0, 360, 460, 'green', 'Próximos passos'),
          note(x0 + 30, y0 + 70, 'yellow', 'Joguem aqui qualquer ideia, sem filtro'),
          note(x0 + 420, y0 + 70, 'pink', 'O que ainda não sabemos?'),
          note(x0 + 810, y0 + 70, 'green', 'O que fazemos primeiro?'),
        ],
        arrows: [],
      }
    },
  },
  {
    key: 'mindmap', name: 'Mapa mental', desc: 'Tema no centro e ramos em volta',
    build: (cx, cy) => {
      const items: TemplateItem[] = [{ type: 'shape', data: { x: cx - 120, y: cy - 65, w: 240, h: 130, color: 'purple', kind: 'ellipse', text: 'Tema central' } }]
      const colors: BoardColor[] = ['yellow', 'pink', 'blue', 'green', 'purple', 'red']
      const labels = ['Conceitos', 'Exemplos', 'Autores', 'Dados', 'Perguntas', 'Conclusões']
      labels.forEach((t, i) => {
        const a = (i / labels.length) * Math.PI * 2 - Math.PI / 2
        items.push(note(cx + Math.cos(a) * 380 - 90, cy + Math.sin(a) * 270 - 75, colors[i], t))
      })
      return { items, arrows: labels.map((_, i) => ({ from: 0, to: i + 1, style: 'curve' as const })) }
    },
  },
  {
    key: 'matrix', name: 'Matriz de prioridade', desc: 'Urgente × importante',
    build: (cx, cy) => {
      const w = 380, h = 300, x0 = cx - w - 10, y0 = cy - h - 10
      return {
        items: [
          title(x0, y0 - 100, 'O que fazer primeiro?', 800),
          section(x0, y0, w, h, 'red', 'Fazer agora (urgente e importante)'),
          section(x0 + w + 20, y0, w, h, 'blue', 'Agendar (importante)'),
          section(x0, y0 + h + 20, w, h, 'yellow', 'Delegar (urgente)'),
          section(x0 + w + 20, y0 + h + 20, w, h, 'white', 'Deixar para depois'),
        ],
        arrows: [],
      }
    },
  },
  {
    key: 'timeline', name: 'Linha do tempo', desc: 'Cinco semanas até a entrega',
    build: (cx, cy) => {
      const items: TemplateItem[] = [title(cx - 560, cy - 230, 'Linha do tempo do trabalho', 900)]
      for (let i = 0; i < 5; i++) {
        items.push({ type: 'shape', data: { x: cx - 560 + i * 230, y: cy - 110, w: 180, h: 90, color: (['purple', 'blue', 'green', 'yellow', 'pink'] as BoardColor[])[i], kind: 'rect', text: i === 4 ? 'Entrega!' : `Semana ${i + 1}` } })
      }
      for (let i = 0; i < 5; i++) items.push(note(cx - 560 + i * 230, cy + 30, 'white', i === 4 ? 'Revisar e entregar' : 'O que fica pronto?'))
      return { items, arrows: [0, 1, 2, 3].map(i => ({ from: i + 1, to: i + 2, style: 'straight' as const })) }
    },
  },
  {
    key: 'members', name: 'Divisão por membro', desc: 'Uma área para cada pessoa',
    build: (cx, cy, { members }) => {
      const people = members.length ? members : ['Pessoa 1', 'Pessoa 2', 'Pessoa 3']
      const cols = Math.min(3, people.length), w = 340, h = 380
      const colors: BoardColor[] = ['purple', 'blue', 'green', 'yellow', 'pink', 'red']
      const x0 = cx - (cols * (w + 30)) / 2, y0 = cy - Math.ceil(people.length / cols) * (h + 30) / 2
      const items: TemplateItem[] = []
      people.forEach((name, i) => {
        const x = x0 + (i % cols) * (w + 30), y = y0 + Math.floor(i / cols) * (h + 30)
        items.push(section(x, y, w, h, colors[i % colors.length], name))
        items.push({ type: 'list', data: { x: x + 30, y: y + 70, w: w - 60, h: 220, color: colors[i % colors.length], title: `Tarefas de ${name}`, items: [{ t: '', d: false }] } })
      })
      return { items, arrows: [] }
    },
  },
]
