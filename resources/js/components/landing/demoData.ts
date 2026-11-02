// Dados de demonstração da página inicial (nada aqui vai para o servidor).
export type DemoCol = 'todo' | 'doing' | 'done'
export type DemoTag = 'Alta' | 'Média' | 'Baixa' | 'Urgente'
export interface DemoTask { id: number; t: string; tag: DemoTag; who: number; col: DemoCol }
export interface DemoPlan { title: string; plan: [string, DemoTag, number][] }

export const PEOPLE: [initial: string, color: string, name: string][] = [
  ['A', '#7b4dff', 'Ana'], ['B', '#ff5fa2', 'Bruno'], ['C', '#16b8f3', 'Carla'], ['D', '#f59e0b', 'Diego'],
]

export const TAGS: Record<DemoTag, [bg: string, fg: string]> = {
  Alta: ['#ffe4ef', '#c0266b'], Média: ['#efe7ff', '#6a3cff'], Baixa: ['#e3f6ff', '#0b7fb3'], Urgente: ['#fff0d9', '#b45309'],
}

let seq = 0
export const newId = () => ++seq

export function startTasks(): DemoTask[] {
  return ([
    ['Ler os 4 textos da disciplina', 'Alta', 0, 'todo'],
    ['Entrevistar 10 usuários de ônibus', 'Urgente', 2, 'todo'],
    ['Slides da apresentação', 'Baixa', 3, 'todo'],
    ['Roteiro da fala de cada um', 'Alta', 1, 'doing'],
    ['Referências em ABNT', 'Média', 0, 'doing'],
    ['Definir o recorte do tema', 'Alta', 2, 'done'],
  ] as const).map(([t, tag, who, col]) => ({ id: newId(), t, tag, who, col }))
}

export const PRESETS: (DemoPlan & { key: string; label: string; text: string })[] = [
  {
    key: 'artigo', label: 'Artigo de energia solar', title: 'Artigo · Energia Solar',
    text: 'Artigo científico de 10 páginas sobre energia solar no Nordeste, com revisão bibliográfica, coleta de dados com famílias e apresentação de 15 minutos. Entrega em 04/12.',
    plan: [['Definir pergunta de pesquisa', 'Alta', 2], ['Revisão bibliográfica (12 fontes)', 'Alta', 0], ['Questionário com as famílias', 'Urgente', 1], ['Análise dos dados', 'Média', 3], ['Escrever o artigo em ABNT', 'Alta', 0], ['Slides de 15 minutos', 'Baixa', 1]],
  },
  {
    key: 'seminario', label: 'Seminário de Física', title: 'Seminário · Física',
    text: 'Seminário de Física sobre as leis de Newton, com um experimento ao vivo, vídeo de 3 minutos e roteiro entregue ao professor. Apresentação em 9 dias.',
    plan: [['Escolher o experimento', 'Alta', 3], ['Roteiro do seminário', 'Média', 0], ['Gravar o vídeo de 3 min', 'Média', 2], ['Ensaio geral do grupo', 'Alta', 1], ['Entregar o roteiro ao professor', 'Urgente', 0]],
  },
  {
    key: 'feira', label: 'Feira de Ciências', title: 'Feira · Maquete solar',
    text: 'Maquete de uma casa com placa solar para a Feira de Ciências: montar o circuito, testar a geração de energia e fazer o cartaz explicativo. Feira em 5 dias.',
    plan: [['Lista e compra de materiais', 'Alta', 3], ['Montar a casa e o circuito', 'Alta', 0], ['Testar a placa solar', 'Urgente', 2], ['Cartaz explicativo', 'Média', 1], ['Treinar a explicação da banca', 'Baixa', 3]],
  },
]

/** Escolhe o plano pelo texto: um dos exemplos ou um plano genérico com o tema digitado. */
export function pickPlan(text: string): DemoPlan {
  const low = text.toLowerCase()
  const hit = PRESETS.find(p => p.text === text)
    ?? PRESETS.find(p =>
      (p.key === 'artigo' && /solar|artigo/.test(low) && !/maquete|feira/.test(low))
      || (p.key === 'seminario' && /semin|f[ií]sica/.test(low))
      || (p.key === 'feira' && /feira|maquete/.test(low)))
  if (hit) return hit
  const theme = text.trim().split(/\s+/).slice(0, 4).join(' ') || 'o trabalho'
  return {
    title: 'Plano · ' + theme,
    plan: [['Entender o enunciado', 'Alta', 0], ['Dividir as partes do trabalho', 'Média', 1], [`Pesquisa sobre ${theme}`, 'Alta', 2], ['Montar a primeira versão', 'Média', 3], ['Revisão final e entrega', 'Urgente', 0]],
  }
}
