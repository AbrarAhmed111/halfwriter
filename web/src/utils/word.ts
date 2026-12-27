import type { Manuscript } from './export'
import { languageOf, rightToLeft } from './language'
import { plain, xml, type Line, type Run } from './prose'
import { countWords } from './text'
import { zip } from './zip'

export const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const OFFICE = 'application/vnd.openxmlformats-officedocument.wordprocessingml'

/** Without this, Word opens the file as if an old version had made it. */
const SETTINGS = `${HEAD}<w:settings ${W}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`

/** Half an inch, in the twentieths of a point that Word counts in. */
const STEP = 720

const text = (words: string) =>
  words
    .split('\n')
    .map(part => (part ? `<w:t xml:space="preserve">${xml(part)}</w:t>` : ''))
    .join('<w:br/>')

const run = ({ text: words, bold, italic, under, strike }: Run, rtl: boolean) => {
  const look = [
    bold && '<w:b/><w:bCs/>',
    italic && '<w:i/><w:iCs/>',
    strike && '<w:strike/>',
    under && '<w:u w:val="single"/>',
    rtl && '<w:rtl/>',
  ]
    .filter(Boolean)
    .join('')
  return `<w:r>${look && `<w:rPr>${look}</w:rPr>`}${text(words)}</w:r>`
}

/** Standard manuscript format: 12 point Times New Roman, double spaced, one inch margins. */
function styles(language: string | undefined, rtl: boolean) {
  const style = (id: string, name: string, para: string, look = '', more = '') =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${more}<w:qFormat/><w:pPr>${para}</w:pPr>${look && `<w:rPr>${look}</w:rPr>`}</w:style>`
  const next = '<w:next w:val="BodyText"/>'
  const bold = '<w:b/><w:bCs/>'
  const heading = (n: number, para: string, look = bold) =>
    style(`Heading${n}`, `heading ${n}`, `<w:keepNext/>${para}<w:outlineLvl w:val="${n - 1}"/>`, look, next)
  const lang = language ? `<w:lang w:val="${language}" w:eastAsia="${language}" w:bidi="${language}"/>` : ''
  return `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/>${lang}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="480" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>${[
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>${rtl ? '<w:pPr><w:bidi/></w:pPr>' : ''}</w:style>`,
    style('BodyText', 'Body Text', `<w:ind w:firstLine="${STEP}"/>`),
    style('Title', 'Title', '<w:spacing w:before="4320"/><w:jc w:val="center"/>', bold, next),
    style('Author', 'Author', '<w:jc w:val="center"/>'),
    // Each chapter starts on a new page.
    heading(1, '<w:pageBreakBefore/><w:spacing w:after="480"/><w:jc w:val="center"/>'),
    heading(2, '<w:spacing w:before="240"/>'),
    ...[3, 4, 5, 6, 7, 8].map(n => heading(n, '<w:spacing w:before="240"/>', n % 2 ? `${bold}<w:i/><w:iCs/>` : '<w:i/><w:iCs/>')),
    // Further in than a first line, or a short quote would look like any other paragraph.
    style('Quote', 'Quote', `<w:ind w:left="${STEP * 1.5}" w:right="${STEP * 1.5}"/>`),
    style('SceneBreak', 'Scene Break', '<w:jc w:val="center"/>', '', next),
    style('ListParagraph', 'List Paragraph', ''),
    style('Header', 'header', '<w:spacing w:line="240" w:lineRule="auto"/><w:jc w:val="right"/>'),
  ].join('')}</w:styles>`
}

interface List {
  id: number
  ordered: boolean
  depth: number
  from: number
}

/** The lists of a story. Each numbered one needs its own entry, or it counts on from the last. */
function numbering(lists: List[]) {
  const levels = (ordered: boolean) =>
    Array.from({ length: 9 }, (_, n) => {
      const sign = ordered ? ['decimal', `%${n + 1}.`] : ['bullet', '•']
      return `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${sign[0]}"/><w:lvlText w:val="${sign[1]}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${STEP * (n + 1)}" w:hanging="360"/></w:pPr></w:lvl>`
    }).join('')
  const kinds = [false, true].map(
    (ordered, i) => `<w:abstractNum w:abstractNumId="${i}"><w:multiLevelType w:val="multilevel"/>${levels(ordered)}</w:abstractNum>`,
  )
  const each = lists.map(({ id, ordered, depth, from }) => {
    const start = `<w:lvlOverride w:ilvl="${depth}"><w:startOverride w:val="${from}"/></w:lvlOverride>`
    return `<w:num w:numId="${id}"><w:abstractNumId w:val="${ordered ? 1 : 0}"/>${ordered ? start : ''}</w:num>`
  })
  return `${HEAD}<w:numbering ${W}>${kinds.join('')}${each.join('')}</w:numbering>`
}

/** The story as a Word file, set the way editors and agents expect a manuscript. */
export async function toWord(book: Manuscript): Promise<Blob> {
  const { title, author, sceneTitles, chapters } = book
  const all = chapters.flatMap(c => c.scenes.flatMap(s => s.lines.map(plain))).join('\n')
  const language = languageOf(all || title)
  const rtl = rightToLeft(language)
  const byline = !language || language === 'en' ? `by ${author}` : author
  const lists = new Map<string, List>()

  const paragraph = (style: string, runs: Run[], more = '') =>
    `<w:p><w:pPr><w:pStyle w:val="${style}"/>${more}</w:pPr>${runs.map(r => run(r, rtl)).join('')}</w:p>`
  const words = (style: string, line: string) => paragraph(style, [{ text: line }])

  /** Scenes so far. Each counts its own lists. */
  let count = 0
  const place = (line: Line) => {
    const deep = line.quotes.length
    if (line.kind === 'divider') return words('SceneBreak', '#')
    const inset = (n: number) => `<w:ind w:left="${STEP * n}"${deep ? ` w:right="${STEP * deep}"` : ''}`
    if (line.kind === 'heading')
      return paragraph(`Heading${line.level + 2}`, line.runs, deep ? `${inset(deep)}/>` : '')
    const { item } = line
    if (!item) return paragraph(deep ? 'Quote' : 'BodyText', line.runs, deep > 1 ? `${inset(deep)}/>` : '')
    const depth = Math.min(8, item.depth)
    const key = `${count}/${item.list}`
    const list = lists.get(key) ?? { id: lists.size + 1, ordered: item.ordered, depth, from: item.from }
    lists.set(key, list)
    return paragraph(
      'ListParagraph',
      line.runs,
      item.first
        ? `<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${list.id}"/></w:numPr>${deep ? `${inset(deep + depth + 1)} w:hanging="360"/>` : ''}`
        : `${inset(deep + depth + 1)}/>`,
    )
  }

  const body = [words('Title', title), ...(author ? [words('Author', byline)] : [])]
  for (const { heading, scenes } of chapters) {
    body.push(words('Heading1', heading))
    scenes.forEach((scene, i) => {
      count++
      if (sceneTitles) body.push(words('Heading2', scene.title))
      else if (i) body.push(words('SceneBreak', '#'))
      body.push(...scene.lines.map(place))
    })
  }

  const document = `${HEAD}<w:document ${W} xmlns:r="${R}"><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`
  const field = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`
  const header = `${HEAD}<w:hdr ${W}><w:p><w:pPr><w:pStyle w:val="Header"/></w:pPr>${run({ text: `${[author, title].filter(Boolean).join(' / ')} / ` }, rtl)}${field('begin')}<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>${field('separate')}<w:r><w:t>2</w:t></w:r>${field('end')}</w:p></w:hdr>`
  const now = `${new Date().toISOString().slice(0, 19)}Z`
  const core = `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(title)}</dc:title><dc:creator>${xml(author)}</dc:creator>${language ? `<dc:language>${language}</dc:language>` : ''}<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`
  const app = `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Words>${countWords(all)}</Words><Application>HalfWriter</Application></Properties>`

  const types = [
    ['word/document.xml', `${OFFICE}.document.main+xml`],
    ['word/styles.xml', `${OFFICE}.styles+xml`],
    ['word/numbering.xml', `${OFFICE}.numbering+xml`],
    ['word/header1.xml', `${OFFICE}.header+xml`],
    ['word/settings.xml', `${OFFICE}.settings+xml`],
    ['docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ]
  const links = (list: [type: string, target: string][]) =>
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
      .map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${type}" Target="${target}"/>`)
      .join('')}</Relationships>`

  return zip(
    [
      [
        '[Content_Types].xml',
        `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types
          .map(([name, type]) => `<Override PartName="/${name}" ContentType="${type}"/>`)
          .join('')}</Types>`,
      ],
      [
        '_rels/.rels',
        links([
          [`${R}/officeDocument`, 'word/document.xml'],
          ['http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'],
          [`${R}/extended-properties`, 'docProps/app.xml'],
        ]),
      ],
      ['word/document.xml', document],
      [
        'word/_rels/document.xml.rels',
        links([
          [`${R}/styles`, 'styles.xml'],
          [`${R}/numbering`, 'numbering.xml'],
          [`${R}/header`, 'header1.xml'],
          [`${R}/settings`, 'settings.xml'],
        ]),
      ],
      ['word/styles.xml', styles(language, rtl)],
      ['word/numbering.xml', numbering([...lists.values()])],
      ['word/header1.xml', header],
      ['word/settings.xml', SETTINGS],
      ['docProps/core.xml', core],
      ['docProps/app.xml', app],
    ],
    WORD_TYPE,
  )
}
