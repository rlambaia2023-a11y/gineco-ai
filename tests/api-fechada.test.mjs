// Teste da API fechada (22/12/2026): IA, protocolos, histórico, upload,
// arquivos e entidades só para profissional logada e aprovada.
// Sobe o servidor real com banco temporário, contas simuladas e um
// modelo de IA simulado local que conta as chamadas: nenhuma conta é
// criada em produção e nenhum crédito/cota de IA é gasto. Rodar: npm test
import { spawn } from 'node:child_process'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gineco-api-fechada-'))
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true })
fs.writeFileSync(path.join(dir, 'uploads', 'arquivo-teste.pdf'), '%PDF-teste-simulado')
const porta = 18600 + Math.floor(Math.random() * 400)
const base = `http://127.0.0.1:${porta}`
const hash = (senha, salt) => crypto.scryptSync(senha, salt, 64).toString('hex')
const conta = (senha, extra = {}) => {
  const salt = crypto.randomBytes(16).toString('hex')
  return { salt, hash: hash(senha, salt), created_date: new Date().toISOString(), ...extra }
}
const agora = new Date().toISOString()
// Banco simulado: master, profissional aprovada, pendente e recusada.
// Pendente/recusada têm token gravado de propósito: mesmo com token na
// mão, conta não aprovada não pode usar a API nem gastar cota.
fs.writeFileSync(path.join(dir, 'gineco-db.json'), JSON.stringify({
  users: {
    'rlambaia2023@gmail.com': conta('senha-master-teste', { status: 'aprovado' }),
    'aprovada@exemplo.com': conta('senha-aprovada-teste', { status: 'aprovado' }),
    'pendente@exemplo.com': conta('senha-pendente-teste', { status: 'pendente' }),
    'recusada@exemplo.com': conta('senha-recusada-teste', { status: 'recusado' }),
  },
  tokens: {
    'token-pendente-teste': 'pendente@exemplo.com',
    'token-recusada-teste': 'recusada@exemplo.com',
  },
  protocols: [{ id: 'protocolo-do-master', name: 'Protocolo simulado', category: 'ginecologia', summary: 'Resumo simulado', full_content: '', tags: [], file_url: '/uploads/arquivo-teste.pdf', created_by: 'rlambaia2023@gmail.com', created_date: agora, updated_date: agora }],
  advertisements: [{ id: 'propaganda-do-master', title: 'Propaganda simulada', description: 'Descrição simulada', clinic_name: 'Clínica simulada', created_by: 'rlambaia2023@gmail.com', created_date: agora, updated_date: agora }],
  history: [{ id: 'historico-do-master', query: 'pergunta simulada antiga', result: 'resposta simulada antiga', created_by: 'rlambaia2023@gmail.com', created_date: agora, updated_date: agora }],
  cases: [],
}))

// Modelo simulado: conta cada chamada e responde no formato do Gemini.
let chamadasIa = 0
const modeloSimulado = http.createServer(async (req, res) => {
  chamadasIa++
  let corpo = ''
  for await (const parte of req) corpo += parte
  const ehImagem = String(req.url).includes('flash-image')
  const parts = ehImagem
    ? [{ inlineData: { data: Buffer.from('imagem-simulada').toString('base64') } }]
    : [{ text: 'Resposta do modelo simulado, sem gastar cota.' }]
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ candidates: [{ content: { parts } }] }))
})
await new Promise((r) => modeloSimulado.listen(0, '127.0.0.1', r))
const portaModelo = modeloSimulado.address().port

const servidor = spawn(process.execPath, ['server.mjs'], {
  cwd: path.join(import.meta.dirname, '..'),
  env: {
    ...process.env, PORT: String(porta), DATA_DIR: dir,
    GEMINI_API_KEY: 'chave-simulada-de-teste',
    GEMINI_NATIVE_BASE_URL: `http://127.0.0.1:${portaModelo}/v1beta`,
    BRAVE_API_KEY: '',
  },
  stdio: 'ignore',
})
const chamar = async (rota, metodo = 'GET', corpo, token, cookie) => {
  const res = await fetch(base + rota, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: res.status, dados: await res.json().catch(() => ({})), cookie: res.headers.get('set-cookie') || '' }
}
const enviarArquivo = async (token) => {
  const form = new FormData()
  form.append('file', new Blob(['imagem-simulada'], { type: 'image/png' }), 'teste.png')
  const res = await fetch(base + '/api/upload', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
  })
  return { status: res.status, dados: await res.json().catch(() => ({})) }
}
try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/health')).ok) break } catch { /* subindo */ }
    await new Promise((r) => setTimeout(r, 200))
  }

  // 1) Visitante, pendente e recusada: tudo fechado, sem gastar cota.
  const rotasFechadas = [
    ['/api/entities/Protocol', 'GET'],
    ['/api/entities/Protocol/protocolo-do-master', 'GET'],
    ['/api/entities/Protocol', 'POST', { name: 'Invasão', summary: 'sem login' }],
    ['/api/entities/Protocol/protocolo-do-master', 'PUT', { summary: 'adulterado' }],
    ['/api/entities/Protocol/protocolo-do-master', 'DELETE'],
    ['/api/entities/Advertisement', 'GET'],
    ['/api/entities/Advertisement', 'POST', { title: 'x', description: 'y', clinic_name: 'z' }],
    ['/api/entities/Advertisement/propaganda-do-master', 'DELETE'],
    ['/api/entities/SearchHistory', 'GET'],
    ['/api/entities/SearchHistory', 'POST', { query: 'q', result: 'r' }],
    ['/api/entities/SearchHistory/historico-do-master', 'DELETE'],
    ['/api/ai/invoke', 'POST', { prompt: 'Explique pré-eclâmpsia na gestação' }],
    ['/api/ai/image', 'POST', { prompt: 'clínica' }],
    ['/api/casos', 'GET'],
  ]
  for (const token of [null, 'token-pendente-teste', 'token-recusada-teste', 'token-inventado']) {
    for (const [rota, metodo, corpo] of rotasFechadas) {
      const r = await chamar(rota, metodo, corpo, token)
      assert.equal(r.status, 401, `${metodo} ${rota} com token ${token} deveria ser 401, foi ${r.status}`)
    }
    const up = await enviarArquivo(token)
    assert.equal(up.status, 401, `upload com token ${token} deveria ser 401`)
    const arquivo = await fetch(base + '/uploads/arquivo-teste.pdf', {
      headers: token ? { authorization: `Bearer ${token}`, cookie: `ginecoai_token=${token}` } : {},
    })
    assert.equal(arquivo.status, 401, `arquivo com token ${token} deveria ser 401`)
  }
  assert.equal(chamadasIa, 0, 'visitante/pendente não pode chamar o modelo nenhuma vez')

  // Pendente nem entra pela tela de login.
  let r = await chamar('/api/auth/login', 'POST', { email: 'pendente@exemplo.com', password: 'senha-pendente-teste' })
  assert.equal(r.status, 403); assert.ok(!r.dados.token)

  // 2) Profissional aprovada entra (com cookie de arquivos) e usa tudo.
  r = await chamar('/api/auth/login', 'POST', { email: 'aprovada@exemplo.com', password: 'senha-aprovada-teste' })
  assert.equal(r.status, 200); assert.ok(r.dados.token)
  assert.match(r.cookie, /ginecoai_token=/); assert.match(r.cookie, /HttpOnly/)
  const tokenAprovada = r.dados.token
  const cookieAprovada = r.cookie.split(';')[0]

  r = await chamar('/api/entities/Protocol', 'GET', null, tokenAprovada)
  assert.equal(r.status, 200); assert.equal(r.dados.length, 1)
  assert.equal(r.dados[0].summary, 'Resumo simulado', 'tentativa sem login não pode ter alterado o protocolo')
  r = await chamar('/api/entities/Protocol', 'POST', { name: 'Protocolo da aprovada', summary: 'Resumo dela' }, tokenAprovada)
  assert.equal(r.status, 201); assert.equal(r.dados.created_by, 'aprovada@exemplo.com')
  const protocoloDela = r.dados.id
  r = await chamar('/api/entities/SearchHistory', 'POST', { query: 'pergunta dela', result: 'resposta dela' }, tokenAprovada)
  assert.equal(r.status, 201)
  const historicoDela = r.dados.id
  r = await chamar('/api/entities/Advertisement', 'POST', { title: 'Propaganda dela', description: 'Descrição', clinic_name: 'Clínica dela' }, tokenAprovada)
  assert.equal(r.status, 201)

  // Aprovada não apaga nem edita registro de outra pessoa; o próprio, sim.
  r = await chamar('/api/entities/Protocol/protocolo-do-master', 'DELETE', null, tokenAprovada)
  assert.equal(r.status, 403)
  r = await chamar('/api/entities/Advertisement/propaganda-do-master', 'PUT', { title: 'adulterada' }, tokenAprovada)
  assert.equal(r.status, 403)
  r = await chamar(`/api/entities/SearchHistory/${historicoDela}`, 'DELETE', null, tokenAprovada)
  assert.equal(r.status, 200)
  // Dono e identidade não mudam por atualização.
  r = await chamar(`/api/entities/Protocol/${protocoloDela}`, 'PUT', { summary: 'Resumo atualizado', created_by: 'outra@exemplo.com', id: 'trocado' }, tokenAprovada)
  assert.equal(r.status, 200); assert.equal(r.dados.created_by, 'aprovada@exemplo.com'); assert.equal(r.dados.id, protocoloDela)

  // IA só agora, com login aprovado: uma chamada ao modelo simulado.
  r = await chamar('/api/ai/invoke', 'POST', { prompt: 'Explique um tema novo de obstetrícia, sem repetir o histórico' }, tokenAprovada)
  assert.equal(r.status, 200); assert.match(String(r.dados.result), /modelo simulado/)
  assert.equal(chamadasIa, 1)
  r = await chamar('/api/ai/image', 'POST', { prompt: 'clínica' }, tokenAprovada)
  assert.equal(r.status, 200); assert.match(r.dados.url, /^\/uploads\/ia-/)
  assert.equal(chamadasIa, 2)
  const imagemGerada = r.dados.url

  // Upload e leitura de arquivo: Bearer ou cookie do login; sem nada, 401.
  const up = await enviarArquivo(tokenAprovada)
  assert.equal(up.status, 200); assert.match(up.dados.file_url, /^\/uploads\//)
  for (const rotaArquivo of ['/uploads/arquivo-teste.pdf', up.dados.file_url, imagemGerada]) {
    assert.equal((await fetch(base + rotaArquivo)).status, 401)
    assert.equal((await fetch(base + rotaArquivo, { headers: { cookie: cookieAprovada } })).status, 200)
    assert.equal((await fetch(base + rotaArquivo, { headers: { authorization: `Bearer ${tokenAprovada}` } })).status, 200)
  }
  // Sessão antiga ganha o cookie de arquivos ao conferir o login.
  r = await chamar('/api/auth/me', 'GET', null, tokenAprovada)
  assert.equal(r.status, 200); assert.match(r.cookie, /ginecoai_token=/)

  // 3) Master continua podendo excluir; logout fecha token e cookie.
  r = await chamar('/api/auth/login', 'POST', { email: 'rlambaia2023@gmail.com', password: 'senha-master-teste' })
  assert.equal(r.status, 200)
  const tokenMaster = r.dados.token
  r = await chamar('/api/entities/Protocol/protocolo-do-master', 'DELETE', null, tokenMaster)
  assert.equal(r.status, 200)
  r = await chamar('/api/auth/logout', 'POST', {}, tokenAprovada)
  assert.equal(r.status, 200); assert.match(r.cookie, /Max-Age=0/)
  r = await chamar('/api/entities/Protocol', 'GET', null, tokenAprovada)
  assert.equal(r.status, 401)
  assert.equal((await fetch(base + '/uploads/arquivo-teste.pdf', { headers: { cookie: cookieAprovada } })).status, 401)
  assert.equal(chamadasIa, 2, 'só as duas chamadas da conta aprovada podem ter chegado ao modelo')
  console.log('api-fechada: todos os cenários passaram (visitante/pendente/recusada 401, cota intacta, aprovada e master funcionando)')
} finally {
  servidor.kill()
  modeloSimulado.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
