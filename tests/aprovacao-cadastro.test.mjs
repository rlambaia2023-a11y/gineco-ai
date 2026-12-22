// Teste automatizado do fluxo de aprovação do master (22/12/2026).
// Sobe o servidor real com banco temporário e contas simuladas:
// nenhuma conta é criada em produção. Rodar: npm test
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gineco-teste-'))
const porta = 18100 + Math.floor(Math.random() * 500)
const base = `http://127.0.0.1:${porta}`
const hash = (senha, salt) => crypto.scryptSync(senha, salt, 64).toString('hex')
const conta = (senha, extra = {}) => {
  const salt = crypto.randomBytes(16).toString('hex')
  return { salt, hash: hash(senha, salt), created_date: new Date().toISOString(), ...extra }
}
// Banco simulado: master já existente e conta antiga SEM status
// (criada antes da regra) — as duas têm de continuar entrando.
fs.writeFileSync(path.join(dir, 'gineco-db.json'), JSON.stringify({
  users: {
    'rlambaia2023@gmail.com': conta('senha-master-teste', { status: 'aprovado' }),
    'antiga@exemplo.com': conta('senha-antiga-teste'),
  },
  tokens: {}, protocols: [], advertisements: [], history: [], cases: [],
}))
const servidor = spawn(process.execPath, ['server.mjs'], {
  cwd: path.join(import.meta.dirname, '..'),
  env: { ...process.env, PORT: String(porta), DATA_DIR: dir, GEMINI_API_KEY: '' },
  stdio: 'ignore',
})
const chamar = async (rota, metodo = 'GET', corpo, token) => {
  const res = await fetch(base + rota, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  return { status: res.status, dados: await res.json().catch(() => ({})) }
}
try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/health')).ok) break } catch { /* subindo */ }
    await new Promise((r) => setTimeout(r, 200))
  }
  // 1) Cadastro novo: pendente, sem token, com aviso claro.
  let r = await chamar('/api/auth/register', 'POST', { email: 'nova@exemplo.com', password: 'senha-nova-teste' })
  assert.equal(r.status, 201); assert.equal(r.dados.pendente, true); assert.ok(!r.dados.token)
  assert.match(r.dados.mensagem, /aguardando a aprovação do administrador master/)
  // 2) Pendente tentando entrar: mensagem clara, sem travar (403).
  r = await chamar('/api/auth/login', 'POST', { email: 'nova@exemplo.com', password: 'senha-nova-teste' })
  assert.equal(r.status, 403); assert.equal(r.dados.pendente, true); assert.ok(!r.dados.token)
  // Senha errada continua 401, sem revelar o status.
  r = await chamar('/api/auth/login', 'POST', { email: 'nova@exemplo.com', password: 'errada123' })
  assert.equal(r.status, 401)
  // 3) Quem já estava ativo (sem status) entra normalmente.
  r = await chamar('/api/auth/login', 'POST', { email: 'antiga@exemplo.com', password: 'senha-antiga-teste' })
  assert.equal(r.status, 200); assert.ok(r.dados.token)
  const tokenAntiga = r.dados.token
  // Conta comum não aprova ninguém.
  r = await chamar('/api/admin/usuarios', 'GET', null, tokenAntiga)
  assert.equal(r.status, 403)
  // 4) Master entra, vê a pendente e aprova.
  r = await chamar('/api/auth/login', 'POST', { email: 'rlambaia2023@gmail.com', password: 'senha-master-teste' })
  assert.equal(r.status, 200)
  const tokenMaster = r.dados.token
  r = await chamar('/api/admin/usuarios', 'GET', null, tokenMaster)
  assert.equal(r.status, 200)
  const pendente = r.dados.usuarios.find((u) => u.email === 'nova@exemplo.com')
  assert.equal(pendente.status, 'pendente'); assert.ok(!('hash' in pendente) && !('salt' in pendente))
  assert.equal(r.dados.usuarios.find((u) => u.email === 'antiga@exemplo.com').status, 'aprovado')
  r = await chamar('/api/admin/usuarios/aprovar', 'POST', { email: 'nova@exemplo.com' }, tokenMaster)
  assert.equal(r.status, 200); assert.equal(r.dados.status, 'aprovado')
  // 5) Aprovada entra normalmente e acessa a área clínica logada.
  r = await chamar('/api/auth/login', 'POST', { email: 'nova@exemplo.com', password: 'senha-nova-teste' })
  assert.equal(r.status, 200); assert.ok(r.dados.token)
  const tokenNova = r.dados.token
  r = await chamar('/api/casos', 'GET', null, tokenNova)
  assert.equal(r.status, 200)
  // 6) Sem login, dado clínico continua fechado.
  r = await chamar('/api/casos', 'GET')
  assert.equal(r.status, 401)
  // 7) Recusada não entra; master pode aprovar depois.
  await chamar('/api/auth/register', 'POST', { email: 'outra@exemplo.com', password: 'senha-outra-teste' })
  r = await chamar('/api/admin/usuarios/recusar', 'POST', { email: 'outra@exemplo.com' }, tokenMaster)
  assert.equal(r.dados.status, 'recusado')
  r = await chamar('/api/auth/login', 'POST', { email: 'outra@exemplo.com', password: 'senha-outra-teste' })
  assert.equal(r.status, 403)
  console.log('aprovacao-cadastro: todos os cenários passaram')
} finally {
  servidor.kill()
  fs.rmSync(dir, { recursive: true, force: true })
}
