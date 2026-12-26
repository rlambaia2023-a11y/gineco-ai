// Teste da auditoria clínica de acesso e uso (26/12/2026).
// Sobe o servidor real com banco temporário, contas simuladas e modelo
// de IA simulado local: nenhuma conta é criada em produção e nenhum
// crédito/cota de IA é gasto. Confere: só metadado (sem senha, token,
// texto do caso ou resposta da IA), leitura só do master, banco antigo
// sem a lista de eventos, lista parcial/estragada, teto de login_falha
// e reinício repetido sem quebrar. Rodar: npm test
import { spawn } from 'node:child_process'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert'

let verificacoes = 0
const ok = (cond, msg) => { verificacoes += 1; assert.ok(cond, msg) }
const igual = (a, b, msg) => { verificacoes += 1; assert.equal(a, b, msg) }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gineco-auditoria-'))
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true })
fs.writeFileSync(path.join(dir, 'uploads', 'protocolo-teste.pdf'), '%PDF-teste-simulado')
const hash = (senha, salt) => crypto.scryptSync(senha, salt, 64).toString('hex')
const conta = (senha, extra = {}) => {
  const salt = crypto.randomBytes(16).toString('hex')
  return { salt, hash: hash(senha, salt), created_date: new Date().toISOString(), ...extra }
}
const dbFile = path.join(dir, 'gineco-db.json')
// Banco "antigo": SEM eventos_auditoria (autocura na subida/uso).
fs.writeFileSync(dbFile, JSON.stringify({
  users: {
    'rlambaia2023@gmail.com': conta('senha-master-teste', { status: 'aprovado' }),
    'aprovada@exemplo.com': conta('senha-aprovada-teste', { status: 'aprovado' }),
    'nunca@exemplo.com': conta('senha-nunca-teste', { status: 'aprovado' }),
    'pendente@exemplo.com': conta('senha-pendente-teste', { status: 'pendente' }),
  },
  tokens: { 'token-pendente-teste': 'pendente@exemplo.com' },
  protocols: [], advertisements: [], history: [], cases: [],
}))

// Modelo simulado: análise de caso devolve JSON válido; resto, texto.
const modeloSimulado = http.createServer(async (req, res) => {
  let corpo = ''
  for await (const parte of req) corpo += parte
  const ehCaso = corpo.includes('hipoteses')
  const texto = ehCaso
    ? JSON.stringify({
      alertas: [], hipoteses: [{ nome: 'Hipótese simulada', probabilidade: 'media', aFavor: [], contra: [], proximoPasso: '' }],
      exames: [], conduta: [], prescricaoRascunho: '', referencias: [], resumo: 'Resumo simulado.',
    })
    : 'Resposta simulada da IA, sem gastar cota.'
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }))
})
await new Promise((r) => modeloSimulado.listen(0, '127.0.0.1', r))

const porta = 19100 + Math.floor(Math.random() * 400)
const base = `http://127.0.0.1:${porta}`
let servidor = null
const subir = async () => {
  servidor = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(import.meta.dirname, '..'),
    env: {
      ...process.env, PORT: String(porta), DATA_DIR: dir,
      GEMINI_API_KEY: 'chave-simulada-teste',
      GEMINI_NATIVE_BASE_URL: `http://127.0.0.1:${modeloSimulado.address().port}`,
    },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/health')).ok) return } catch { /* subindo */ }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('servidor não subiu')
}
const chamar = async (rota, metodo = 'GET', corpo, token) => {
  const res = await fetch(base + rota, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: res.status, dados: await res.json().catch(() => ({})) }
}
const eventos = () => JSON.parse(fs.readFileSync(dbFile, 'utf-8')).eventos_auditoria || []
const MARCA_CASO = 'MARCADOR-SECRETO-DO-CASO-12345'
const SENHA_ERRADA = 'senha-errada-marcador-999'

try {
  await subir()

  // Leitura barrada: visitante 401, pendente com token 401, profissional 403.
  igual((await chamar('/api/admin/auditoria?dias=1')).status, 401, 'visitante não lê auditoria')
  igual((await chamar('/api/admin/auditoria?dias=1', 'GET', null, 'token-pendente-teste')).status, 401, 'pendente não lê auditoria')

  // Falhas de login: senha errada e conta pendente, sem guardar a senha.
  igual((await chamar('/api/auth/login', 'POST', { email: 'aprovada@exemplo.com', password: SENHA_ERRADA })).status, 401)
  igual((await chamar('/api/auth/login', 'POST', { email: 'pendente@exemplo.com', password: 'senha-pendente-teste' })).status, 403)

  // Cadastro novo + aprovação pelo master + login da aprovada.
  igual((await chamar('/api/auth/register', 'POST', { email: 'nova@exemplo.com', password: 'senha-nova-teste' })).status, 201)
  const loginMaster = await chamar('/api/auth/login', 'POST', { email: 'rlambaia2023@gmail.com', password: 'senha-master-teste' })
  igual(loginMaster.status, 200)
  const tokenMaster = loginMaster.dados.token
  igual((await chamar('/api/admin/usuarios/aprovar', 'POST', { email: 'nova@exemplo.com' }, tokenMaster)).status, 200)
  const loginNova = await chamar('/api/auth/login', 'POST', { email: 'nova@exemplo.com', password: 'senha-nova-teste' })
  igual(loginNova.status, 200)
  const tokenNova = loginNova.dados.token
  igual((await chamar('/api/admin/auditoria?dias=1', 'GET', null, tokenNova)).status, 403, 'profissional comum não lê auditoria')

  // Caso: criar (IA simulada), abrir, favoritar (editar), excluir.
  const analise = await chamar('/api/casos/analisar', 'POST',
    { caso: `Gestante com sangramento uterino, ${MARCA_CASO}, sem identificadores.`, examesTexto: '' }, tokenNova)
  igual(analise.status, 201, 'análise de caso simulada cria o caso')
  const casoId = analise.dados.id
  ok(casoId, 'caso tem ID interno')
  igual((await chamar(`/api/casos/${casoId}`, 'GET', null, tokenNova)).status, 200)
  igual((await chamar(`/api/casos/${casoId}/favorito`, 'POST', {}, tokenNova)).status, 200)

  // IA geral com marcador no prompt: evento só com tema genérico.
  const ia = await chamar('/api/ai/invoke', 'POST', { prompt: `Pergunta ${MARCA_CASO} sobre ginecologia` }, tokenNova)
  igual(ia.status, 200)

  // Documento baixado: PDF de /uploads/ só com tipo + nome interno.
  const pdf = await fetch(`${base}/uploads/protocolo-teste.pdf`, { headers: { authorization: `Bearer ${tokenNova}` } })
  igual(pdf.status, 200)

  igual((await chamar(`/api/casos/${casoId}`, 'DELETE', null, tokenNova)).status, 200)
  igual((await chamar('/api/auth/logout', 'POST', {}, tokenNova)).status, 200)

  // Resumo do master: contagens, blocos e nunca-entraram.
  const resumo = await chamar('/api/admin/auditoria?dias=1', 'GET', null, tokenMaster)
  igual(resumo.status, 200)
  const d = resumo.dados
  igual(d.totais.falhas, 2, 'duas falhas de login')
  igual(d.totais.cadastros, 1, 'um cadastro criado')
  igual(d.totais.aprovados, 1, 'um cadastro aprovado')
  igual(d.totais.casos_criados, 1, 'um caso criado')
  igual(d.totais.casos_abertos, 1, 'um caso aberto')
  igual(d.totais.casos_editados, 1, 'um caso editado')
  igual(d.totais.casos_excluidos, 1, 'um caso excluído')
  igual(d.totais.ia, 2, 'duas consultas à IA (caso + geral)')
  igual(d.totais.documentos, 1, 'um documento baixado')
  ok(d.totais.logins >= 2, 'logins do master e da aprovada')
  ok(d.nunca_entraram.some((u) => u.email === 'nunca@exemplo.com'), 'aprovada que nunca entrou aparece')
  ok(!d.nunca_entraram.some((u) => u.email === 'nova@exemplo.com'), 'quem entrou não aparece em nunca-entraram')
  ok(d.casos_recentes.every((e) => e.caso_id === casoId), 'casos recentes só com o ID interno')
  ok(d.cadastros_recentes.some((e) => e.tipo === 'cadastro_aprovado' && e.quem === 'rlambaia2023@gmail.com' && e.cadastro === 'nova@exemplo.com'),
    'aprovação registra quem fez e qual cadastro')
  ok(d.falhas_por_email.length >= 1 && d.falhas_por_email[0].falhas >= 1, 'falhas agrupadas por e-mail')
  igual(d.avisos.length, 0, 'nenhum bloco falhou')

  // Segredos e conteúdo clínico fora do registro e do resumo.
  const registroTexto = JSON.stringify(eventos())
  const resumoTexto = JSON.stringify(d)
  for (const segredo of [MARCA_CASO, SENHA_ERRADA, 'senha-nova-teste', 'senha-master-teste', tokenNova, tokenMaster, 'Resposta simulada da IA']) {
    ok(!registroTexto.includes(segredo), `registro sem segredo/conteúdo: ${segredo.slice(0, 18)}...`)
    ok(!resumoTexto.includes(segredo), `resumo sem segredo/conteúdo: ${segredo.slice(0, 18)}...`)
  }
  ok(eventos().every((e) => !e.ip_hash || /^[0-9a-f]{64}$/.test(e.ip_hash)), 'IP só como hash')
  ok(eventos().some((e) => e.tipo === 'logout' && e.email === 'nova@exemplo.com'), 'logout registrado')
  ok(eventos().every((e) => ['master', 'profissional', 'anonimo'].includes(e.papel)), 'papel resolvido no servidor')

  // Reinício 1: lista parcial/estragada + teto de login_falha já cheio.
  servidor.kill(); await new Promise((r) => setTimeout(r, 300))
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf-8'))
  const agora = new Date().toISOString()
  db.eventos_auditoria = [
    ...db.eventos_auditoria,
    { tipo: 'login_sucesso' }, // parcial: sem data, é ignorado no resumo
    'lixo', null, 42,
    ...Array.from({ length: 60 }, () => ({
      id: crypto.randomUUID(), criado_em: agora, email: 'alvo@exemplo.com',
      papel: 'anonimo', tipo: 'login_falha', detalhe: { motivo: 'credencial_invalida' },
    })),
  ]
  fs.writeFileSync(dbFile, JSON.stringify(db))
  await subir()
  const loginMaster2 = await chamar('/api/auth/login', 'POST', { email: 'rlambaia2023@gmail.com', password: 'senha-master-teste' })
  igual(loginMaster2.status, 200, 'login segue funcionando com lista parcial')
  const antes = eventos().filter((e) => e && e.tipo === 'login_falha' && e.email === 'alvo@exemplo.com').length
  igual((await chamar('/api/auth/login', 'POST', { email: 'alvo@exemplo.com', password: SENHA_ERRADA })).status, 401)
  const depois = eventos().filter((e) => e && e.tipo === 'login_falha' && e.email === 'alvo@exemplo.com').length
  igual(depois, antes, 'teto de 60 falhas/hora por e-mail segura a enxurrada')
  const resumo2 = await chamar('/api/admin/auditoria?dias=7', 'GET', null, loginMaster2.dados.token)
  igual(resumo2.status, 200, 'resumo não quebra com evento parcial')
  ok(resumo2.dados.totais.eventos > 0, 'resumo conta os eventos válidos')

  // Reinício 2 (migração/autocura repetida): nada quebra, nada some.
  servidor.kill(); await new Promise((r) => setTimeout(r, 300))
  await subir()
  const loginMaster3 = await chamar('/api/auth/login', 'POST', { email: 'rlambaia2023@gmail.com', password: 'senha-master-teste' })
  igual(loginMaster3.status, 200)
  const resumo3 = await chamar('/api/admin/auditoria?dias=30', 'GET', null, loginMaster3.dados.token)
  igual(resumo3.status, 200)
  ok(resumo3.dados.totais.logins >= 3, 'eventos antigos continuam guardados (sem exclusão automática)')

  console.log(`auditoria-clinica: ${verificacoes} verificações passaram`)
} finally {
  if (servidor) servidor.kill()
  modeloSimulado.close()
  fs.rmSync(dir, { recursive: true, force: true })
}
