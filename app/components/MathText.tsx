
'use client'

import React from 'react'
import 'katex/dist/katex.min.css'
import { InlineMath, BlockMath } from 'react-katex'

/**
 * Выводит текст задания: HTML (p, b, sup, table…) + формулы $...$ и $$...$$
 *
 * HTML не прогоняется через dangerouslySetInnerHTML — строка разбирается в дерево,
 * теги маппятся по белому списку, атрибуты отбрасываются. Поэтому:
 *   • нет XSS из загруженных данных;
 *   • одинаковый результат на сервере и в браузере (нет hydration mismatch);
 *   • неизвестные теги не ломают вывод — их содержимое остаётся текстом.
 */

type ElNode = { tag: string; children: Node[] }
type TxtNode = { text: string }
type Node = ElNode | TxtNode

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input'])
const TAG_RE = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”',
  mdash: '—', ndash: '–', hellip: '…', times: '×', divide: '÷',
  minus: '−', plusmn: '±', rarr: '→', larr: '←', le: '≤', ge: '≥', ne: '≠', deg: '°',
}

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, code: string) => {
    if (code[0] === '#') {
      const isHex = code[1] === 'x' || code[1] === 'X'
      const num = isHex ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(num) && num > 0 && num <= 0x10ffff ? String.fromCodePoint(num) : all
    }
    return ENTITIES[code] ?? all
  })
}

function parseHtml(src: string): Node[] {
  const root: ElNode = { tag: '#root', children: [] }
  const stack: ElNode[] = [root]
  let last = 0
  let m: RegExpExecArray | null

  TAG_RE.lastIndex = 0
  while ((m = TAG_RE.exec(src)) !== null) {
    const text = src.slice(last, m.index)
    if (text) stack[stack.length - 1].children.push({ text })
    last = TAG_RE.lastIndex

    const tag = m[1].toLowerCase()
    const isClosing = m[0].startsWith('</')

    if (isClosing) {
      // закрываем ближайший открытый тег с таким именем
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) { stack.length = i; break }
      }
    } else if (VOID_TAGS.has(tag) || m[2] === '/') {
      stack[stack.length - 1].children.push({ tag, children: [] })
    } else {
      const el: ElNode = { tag, children: [] }
      stack[stack.length - 1].children.push(el)
      stack.push(el)
    }
  }

  const rest = src.slice(last)
  if (rest) stack[stack.length - 1].children.push({ text: rest })
  return root.children
}

const MATH_SPLIT = /(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g

/** Текст внутри тега: формулы через KaTeX, переводы строк через <br /> */
function renderText(value: string, key: string, preview: boolean): React.ReactNode[] {
  // новый перевод строки между блочными тегами (<p>...</p>\n<p>) — не абзац
  if (!value.trim()) return []

  const clean = decodeEntities(value)
  const out: React.ReactNode[] = []

  clean.split('\n').forEach((line, lineIndex) => {
    if (lineIndex > 0) out.push(<br key={`${key}-br${lineIndex}`} />)

    line.split(MATH_SPLIT).forEach((part, i) => {
      const k = `${key}-${lineIndex}-${i}`
      if (!part) return

      if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
        if (preview) { out.push(<React.Fragment key={k}>{part.slice(2, -2)}</React.Fragment>); return }
        out.push(
          <span key={k} className="math-block">
            <BlockMath math={part.slice(2, -2)} />
          </span>
        )
        return
      }
      if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
        if (preview) { out.push(<React.Fragment key={k}>{part.slice(1, -1)}</React.Fragment>); return }
        out.push(<InlineMath key={k} math={part.slice(1, -1)} />)
        return
      }
      out.push(<React.Fragment key={k}>{part}</React.Fragment>)
    })
  })

  return out
}

function renderNode(node: Node, key: string, preview: boolean): React.ReactNode {
  if ('text' in node) return <React.Fragment key={key}>{renderText(node.text, key, preview)}</React.Fragment>

  const { tag } = node
  const kids = node.children.map((child, i) => renderNode(child, `${key}-${i}`, preview))

  switch (tag) {
    case 'br': return <br key={key} />
    case 'hr': return <hr key={key} />
    case 'p': return <p key={key}>{kids}</p>
    case 'b': case 'strong': return <strong key={key}>{kids}</strong>
    case 'i': case 'em': return <em key={key}>{kids}</em>
    case 'u': return <u key={key}>{kids}</u>
    case 's': case 'strike': return <s key={key}>{kids}</s>
    case 'sup': return <sup key={key}>{kids}</sup>
    case 'sub': return <sub key={key}>{kids}</sub>
    case 'ul': return <ul key={key} className="list-disc pl-6">{kids}</ul>
    case 'ol': return <ol key={key} className="list-decimal pl-6">{kids}</ol>
    case 'li': return <li key={key}>{kids}</li>
    case 'code': return <code key={key} className="rounded bg-gray-100 px-1 py-0.5 text-[0.9em]">{kids}</code>
    case 'pre': return <pre key={key} className="my-2 overflow-x-auto rounded bg-gray-100 p-3 text-sm">{kids}</pre>
    case 'table': return <div key={key} className="math-table"><table>{kids}</table></div>
    case 'thead': return <thead key={key}>{kids}</thead>
    case 'tbody': return <tbody key={key}>{kids}</tbody>
    case 'tr': return <tr key={key}>{kids}</tr>
    case 'th': return <th key={key}>{kids}</th>
    case 'td': return <td key={key}>{kids}</td>
    case 'div': case 'span': case '#root':
      return <React.Fragment key={key}>{kids}</React.Fragment>
    default:
      // неизвестный тег выкидываем, содержимое оставляем
      return <React.Fragment key={key}>{kids}</React.Fragment>
  }
}

/** Плоский текст без разметки — для превью в списках */
function toPlainText(nodes: Node[]): string {
  let out = ''
  for (const node of nodes) {
    if ('text' in node) {
      out += decodeEntities(node.text).replace(/\$\$/g, '').replace(/\$/g, '')
      continue
    }
    switch (node.tag) {
      case 'br': out += '\n'; break
      case 'p': case 'div': case 'li': case 'tr':
        out += toPlainText(node.children) + '\n'; break
      case 'td': case 'th':
        out += toPlainText(node.children) + ' | '; break
      default:
        out += toPlainText(node.children)
    }
  }
  return out
}

type Props = {
  text?: string | null
  /** true — только текст одной строкой, без разметки и формул (для карточек в списке) */
  preview?: boolean
  className?: string
}

export default function MathText({ text, preview = false, className = '' }: Props) {
  if (!text) return null

  const source = String(text)
  const nodes = parseHtml(source)

  if (preview) {
    const plain = toPlainText(nodes)
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/\s*\n\s*/g, ' ')
      .trim()
    return <span className={className}>{plain}</span>
  }

  return <div className={`math-text ${className}`.trim()}>{nodes.map((n, i) => renderNode(n, `n${i}`, false))}</div>
}
