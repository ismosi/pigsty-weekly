import MarkdownIt from 'markdown-it'
import { headingPlainText, makeHeadingId } from './headings.js'

const md = new MarkdownIt({ html: false, linkify: true })

// 正文图片以 /images/ 绝对路径存储；站点用相对 base 构建（GitHub Pages 子路径），
// 渲染时按 BASE_URL 重写，本地开发与线上部署都能正确显示
const defaultRenderImage =
  md.renderer.rules.image ??
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options))
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const src = tokens[idx].attrGet('src')
  if (src?.startsWith('/images/')) {
    tokens[idx].attrSet('src', import.meta.env.BASE_URL + src.slice(1))
  }
  return defaultRenderImage(tokens, idx, options, env, self)
}

// 表格单元格内换行（规则须先于 heading_anchor 执行：标题里的 <br> 转为
// html_inline 后会被 headingPlainText 忽略，不污染锚点 id）：
// 1) 全局放行 <br>（兼容 <br/>、<br />、大小写）：html 保持 false，仅把文本中的
//    <br> 切出来构造 html_inline token 输出真换行，其余 HTML 照旧转义；
//    行内代码与代码块内是字面量，不转换。
// 2) 单元格末尾 `\` 视为换行（Pandoc 风格）：仅限表格单元格最后一个文本 token、
//    `\` 位于管道前（中间只隔空白）时生效，避免与转义符 `\|`、`\*` 冲突。
const BR_SPLIT_RE = /(<br\s*\/?>)/gi
const BR_PIECE_RE = /^<br\s*\/?>$/i
// 单元格内 `\` 视为换行（Pandoc 风格）：`\` 后需跟空白或位于单元格末尾才生效，
// `\` 前后的空白随换行一起吃掉；`\|`、`\*` 等转义在此之前已被解析层消费，不受影响；
// `\` 后紧跟非空白（如 `a\b`）不转换，保留转义写法的空间
const BACKSLASH_SPLIT_RE = /([ \t]*\\(?:[ \t]+|$))/g
const BACKSLASH_PIECE_RE = /^[ \t]*\\(?:[ \t]+|$)$/

function makeBreakToken(state) {
  const token = new state.Token('html_inline', '', 0)
  token.content = '<br>'
  return token
}

function applyLineBreaks(children, state, inTable) {
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (child.type !== 'text') continue
    const pieces = inTable ? child.content.split(BACKSLASH_SPLIT_RE) : [child.content]
    // 末尾的 `\`（如 "1\ 2\ 3\" 最后的 "\"）是书写习惯上的分隔符，不产生尾随空行
    let end = pieces.length
    while (end > 0 && !pieces[end - 1]) end--
    if (end > 0 && BACKSLASH_PIECE_RE.test(pieces[end - 1])) end--
    const replacements = []
    for (const piece of pieces.slice(0, end)) {
      if (!piece) continue
      if (BACKSLASH_PIECE_RE.test(piece)) {
        replacements.push(makeBreakToken(state))
        continue
      }
      for (const sub of piece.split(BR_SPLIT_RE)) {
        if (!sub) continue
        if (BR_PIECE_RE.test(sub)) {
          replacements.push(makeBreakToken(state))
        } else {
          const text = new state.Token('text', '', 0)
          text.content = sub
          replacements.push(text)
        }
      }
    }
    children.splice(i, 1, ...replacements)
    i += replacements.length - 1
  }
}

// 仅顶层扫描块级 token：表格外的段落、标题同样放行 <br>（与 GitHub 行为一致）；
// `\` 尾缀只在表格内生效，表格外的行尾 `\` 由 CommonMark 硬换行规则原生处理。
md.core.ruler.push('cell_line_breaks', state => {
  let inTable = false
  for (const token of state.tokens) {
    if (token.type === 'table_open') inTable = true
    else if (token.type === 'table_close') inTable = false
    else if (token.type === 'inline' && token.children?.length) {
      applyLineBreaks(token.children, state, inTable)
    }
  }
})

// 给每个标题注入锚点 id，供文章目录跳转定位；
// toc.js 的 extractToc 走同一条规则，目录条目与正文锚点天然一致。
// `used` 每次解析独立，重复标题自动追加 -2、-3，跨文章互不影响。
md.core.ruler.push('heading_anchor', state => {
  const used = new Set()
  for (let i = 0; i < state.tokens.length; i++) {
    const token = state.tokens[i]
    if (token.type !== 'heading_open') continue
    const text = headingPlainText(state.tokens[i + 1])
    token.attrSet('id', makeHeadingId(text, used))
  }
})

export default md
